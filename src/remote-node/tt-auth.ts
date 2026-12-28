/**
 * TauriTavern（TT）桥接路由的安全管道（fail-closed）。
 *
 * 与 `/node/v1/*` 的节点根密钥通道完全隔离：
 * - `/tt/health`：免 Bearer，但带 Origin 时必须在白名单；
 * - `/tt/pair`：白名单 Origin + 节点根密钥（与主速率限制器联动，防止爆破预算翻倍）；
 * - `/tt/ui/*`：白名单 Origin + 独立 uiToken 速率限制器；
 * - `/tt/v1/*`：**严禁任何 Origin 头** + 独立 v1ApiKey 速率限制器。
 *
 * 依赖纯度：仅 node:* 与本地模块，零第三方依赖。
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import net from 'node:net';
import {
  AuthRateLimiter,
  extractBearerToken,
  verifyBearerSecret,
} from './auth-rate-limit.js';

/** 默认允许的 TT 页面 Origin 白名单（与 TT 桌面 WebView 精确对应）。 */
export const TT_DEFAULT_ORIGINS: readonly string[] = Object.freeze([
  'http://tauri.localhost',
  'tauri://localhost',
  'https://tauri.localhost',
]);

/** 可通过环境变量追加允许 Origin（逗号分隔）。 */
export const TT_ORIGINS_ENV_NAME = 'AGY_REMOTE_NODE_TT_ORIGINS';

/** TT 显式路由白名单（除合法 OPTIONS 预检外，其余方法/路径一律 404）。 */
export const TT_ROUTE_METHODS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  '/tt/health': ['GET'],
  '/tt/pair': ['POST'],
  '/tt/ui/usage/delta': ['GET'],
  '/tt/ui/prompts': ['GET'],
  '/tt/ui/logs': ['GET'],
  '/tt/ui/auth/status': ['GET'],
  '/tt/ui/config/apply': ['POST'],
  '/tt/ui/preferences': ['POST'],
  '/tt/ui/keepalive-now': ['POST'],
  '/tt/ui/prompt-layers/chat-override': ['POST'],
  '/tt/ui/prompt-layers/trigger-tail': ['POST'],
  '/tt/ui/prompt-layers/tool-prompts/sync': ['POST'],
  '/tt/ui/logs/clear': ['POST'],
  '/tt/ui/logs/debug': ['POST'],
  '/tt/ui/auth/start': ['POST'],
  '/tt/ui/auth/submit': ['POST'],
  '/tt/ui/auth/cancel': ['POST'],
  '/tt/ui/auth/logout': ['POST'],
  '/tt/ui/auth/refresh-account': ['POST'],
  '/tt/ui/auth/reconnect': ['POST'],
  '/tt/ui/quota/refresh': ['POST'],
  '/tt/ui/update/check': ['POST'],
  '/tt/ui/update': ['POST'],
  '/tt/ui/agy/upgrade': ['POST'],
  '/tt/ui/clients/revoke': ['POST'],
  '/tt/ui/pairing/reset/prepare': ['POST'],
  '/tt/ui/pairing/reset/commit': ['POST'],
  '/tt/ui/pairing/export': ['POST'],
  '/tt/ui/host/lan-access': ['GET', 'POST'],
  '/tt/ui/restart': ['POST'],
  '/tt/ui/prompt-layers': ['GET', 'POST'],
  '/tt/ui/prompt-profile': ['GET', 'POST'],
  '/tt/ui/status': ['GET'],
  '/tt/ui/models': ['GET'],
  '/tt/ui/model': ['POST'],
  '/tt/ui/active-chat': ['POST'],
  '/tt/ui/human-intent': ['POST'],
  '/tt/ui/fresh-session': ['POST'],
  '/tt/v1/models': ['GET'],
  '/tt/v1/chat/completions': ['POST'],
});

export type TtRouteBucket = 'health' | 'pair' | 'ui' | 'v1';

export interface TtAuthContext {
  readonly pathname: string;
  readonly method: string;
  readonly bucket: TtRouteBucket;
  readonly isV1: boolean;
  /** 通过白名单校验后的原始 Origin 文本；无 Origin 或非信任时为 null。 */
  readonly origin: string | null;
  readonly ip: string;
}

export interface TtAuthOptions {
  /** 允许来源集合或动态解析器（规范化后的字符串集合）。 */
  origins?:
    | ReadonlySet<string>
    | (() => ReadonlySet<string>)
    | readonly string[];
  now?: () => number;
  env?: NodeJS.ProcessEnv;
  /** remote-node 主速率限制器：仅与 `/tt/pair` 联动。 */
  mainRateLimiter?: AuthRateLimiter;
  pairRateLimiter?: AuthRateLimiter;
  uiRateLimiter?: AuthRateLimiter;
  v1RateLimiter?: AuthRateLimiter;
}

export interface TtAuth {
  readonly origins: () => ReadonlySet<string>;
  /** 执行除 Bearer 验证之外的完整安全检查；返回 null 表示已写出拒绝响应。 */
  authorize(
    req: IncomingMessage,
    res: ServerResponse,
    pathname: string,
  ): TtAuthContext | null;
  /** 常量时间 Bearer 校验；返回 false 表示已写出 401/429 响应。 */
  verifyBearer(
    req: IncomingMessage,
    res: ServerResponse,
    context: TtAuthContext,
    expectedKey: string,
  ): boolean;
}

const CRITICAL_HEADERS = new Set([
  'host',
  'origin',
  'authorization',
  'x-agy-turn-ticket',
  'x-agy-client-id',
  'x-forwarded-proto',
]);

const MAX_ORIGIN_LENGTH = 512;
const MAX_HOST_LENGTH = 1024;
const CONTROL_OR_SPACE_RE = /[\u0000-\u0020\u007F]/;
const HOST_FORBIDDEN_RE = /[\u0000-\u001F\u007F\s@/?#\\,]/;
const REG_NAME_RE = /^[A-Za-z0-9](?:[A-Za-z0-9._~-]*[A-Za-z0-9])?\.?$/;
const SCHEME_RE = /^[A-Za-z][A-Za-z0-9+.-]*$/;

function isValidPortText(raw: string): boolean {
  if (!/^\d{1,5}$/.test(raw)) {
    return false;
  }
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 && value <= 65535;
}

/**
 * 校验应用层 Host 头（合法 HTTP authority 子集）。
 *
 * 兼容标准反向代理：不限制回环监听仅接受回环 Host，也不使用 X-Forwarded-Host。
 * 拒绝缺失/空白/控制字符/@/路径/查询/hash，以及 IPv6 zone ID（%）。
 */
export function isValidTtHostHeader(rawHost: unknown): boolean {
  if (typeof rawHost !== 'string') {
    return false;
  }
  const host = rawHost;
  if (!host || host.length > MAX_HOST_LENGTH) {
    return false;
  }
  if (HOST_FORBIDDEN_RE.test(host)) {
    return false;
  }

  if (host.startsWith('[')) {
    const close = host.indexOf(']');
    if (close <= 1) {
      return false;
    }
    const inner = host.slice(1, close);
    if (inner.includes('%') || !net.isIPv6(inner)) {
      return false;
    }
    const rest = host.slice(close + 1);
    if (!rest) {
      return true;
    }
    if (!rest.startsWith(':')) {
      return false;
    }
    return isValidPortText(rest.slice(1));
  }

  const firstColon = host.indexOf(':');
  if (firstColon !== -1 && host.indexOf(':', firstColon + 1) !== -1) {
    return false;
  }
  const hostname = firstColon === -1 ? host : host.slice(0, firstColon);
  const port = firstColon === -1 ? '' : host.slice(firstColon + 1);
  if (!hostname) {
    return false;
  }
  if (firstColon !== -1 && !isValidPortText(port)) {
    return false;
  }

  if (/^[0-9.]+$/.test(hostname)) {
    return net.isIPv4(hostname);
  }
  if (hostname.length > 253) {
    return false;
  }
  if (hostname.includes('..')) {
    return false;
  }
  return REG_NAME_RE.test(hostname);
}

function isValidOriginHostname(hostname: string): boolean {
  if (!hostname || hostname.length > 253) {
    return false;
  }
  if (/^[0-9.]+$/.test(hostname)) {
    return net.isIPv4(hostname);
  }
  if (hostname.includes('..')) {
    return false;
  }
  return REG_NAME_RE.test(hostname);
}

/**
 * 规范化并校验单个 Origin 字符串。
 *
 * - 禁止任何内部空白 / 控制字符 / `*` / `null` / userinfo / 路径 / query / hash；
 * - `http:` / `https:` 规范化 scheme + lowercase hostname + 非默认端口；
 * - 自定义 scheme（如 `tauri://localhost`）不调用 `new URL(...).origin`，避免得到
 *   `"null"`；按显式 scheme + lowercase hostname + 可选端口精确比较。
 */
export function normalizeTtOrigin(rawOrigin: unknown): string | null {
  if (typeof rawOrigin !== 'string') {
    return null;
  }
  const raw = rawOrigin;
  if (!raw || raw.length > MAX_ORIGIN_LENGTH) {
    return null;
  }
  if (CONTROL_OR_SPACE_RE.test(raw)) {
    return null;
  }
  if (raw === '*' || raw.toLowerCase() === 'null') {
    return null;
  }
  const match = /^([A-Za-z][A-Za-z0-9+.-]*):\/\/([^/?#@\\]+)$/.exec(raw);
  if (!match) {
    return null;
  }
  const schemeRaw = match[1] ?? '';
  const authority = match[2] ?? '';
  if (!SCHEME_RE.test(schemeRaw) || !authority) {
    return null;
  }
  if (authority.includes('@') || authority.includes('%')) {
    return null;
  }
  const scheme = schemeRaw.toLowerCase();

  let host = '';
  let port = '';
  if (authority.startsWith('[')) {
    const close = authority.indexOf(']');
    if (close <= 1) {
      return null;
    }
    const ipv6 = authority.slice(1, close);
    if (!net.isIPv6(ipv6)) {
      return null;
    }
    host = `[${ipv6.toLowerCase()}]`;
    const rest = authority.slice(close + 1);
    if (rest) {
      if (!rest.startsWith(':')) {
        return null;
      }
      port = rest.slice(1);
      if (!isValidPortText(port)) {
        return null;
      }
    }
  } else {
    const colon = authority.indexOf(':');
    if (colon !== -1) {
      if (authority.indexOf(':', colon + 1) !== -1) {
        return null;
      }
      host = authority.slice(0, colon);
      port = authority.slice(colon + 1);
      if (!isValidPortText(port)) {
        return null;
      }
    } else {
      host = authority;
    }
    if (!isValidOriginHostname(host)) {
      return null;
    }
    host = host.toLowerCase();
  }

  if (port) {
    const portNumber = Number(port);
    if (scheme === 'http' && portNumber === 80) {
      port = '';
    } else if (scheme === 'https' && portNumber === 443) {
      port = '';
    } else {
      port = String(portNumber);
    }
  }
  return `${scheme}://${host}${port ? ':' + port : ''}`;
}

/** 默认白名单 + 环境变量追加（仅接受合法项；非法项安静丢弃，保持 fail-closed）。 */
export function resolveTtOrigins(
  env: NodeJS.ProcessEnv = process.env,
): ReadonlySet<string> {
  const result = new Set<string>(TT_DEFAULT_ORIGINS);
  const rawEnv = env?.[TT_ORIGINS_ENV_NAME];
  if (typeof rawEnv !== 'string' || !rawEnv.trim()) {
    return result;
  }
  for (const part of rawEnv.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) {
      continue;
    }
    const canonical = normalizeTtOrigin(trimmed);
    if (canonical) {
      result.add(canonical);
    }
  }
  return result;
}

export function isTtPath(pathname: string): boolean {
  return pathname === '/tt' || pathname.startsWith('/tt/');
}

export function isTtV1Path(pathname: string): boolean {
  return (
    pathname === '/tt/v1/models' ||
    pathname === '/tt/v1/chat/completions' ||
    pathname.startsWith('/tt/v1/')
  );
}

/** 发送 JSON 响应并附带 no-store（禁止缓存敏感令牌与状态）。 */
export function sendTtJson(
  res: ServerResponse,
  statusCode: number,
  payload: unknown,
  extraHeaders?: Record<string, string>,
): void {
  if (res.writableEnded || res.destroyed) {
    return;
  }
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': String(Buffer.byteLength(body, 'utf8')),
    ...extraHeaders,
  });
  res.end(body);
}

export function rejectTt(
  res: ServerResponse,
  statusCode: number,
  error: string,
  extraHeaders?: Record<string, string>,
): false {
  sendTtJson(res, statusCode, { ok: false, error }, extraHeaders);
  return false;
}

function resolveOriginSet(
  input: TtAuthOptions['origins'],
): ReadonlySet<string> {
  if (typeof input === 'function') {
    return input();
  }
  if (input instanceof Set) {
    return input;
  }
  const result = new Set<string>();
  if (Array.isArray(input)) {
    for (const item of input) {
      const canonical = normalizeTtOrigin(item);
      if (canonical) {
        result.add(canonical);
      }
    }
  }
  return result;
}

function getSingleHeaderValue(
  req: IncomingMessage,
  name: string,
): string | undefined {
  const raw = req.headers[name];
  if (typeof raw === 'string') {
    return raw;
  }
  if (Array.isArray(raw)) {
    return raw[0];
  }
  return undefined;
}

// Opt in only behind a proxy that overwrites forwarding headers. Trust one hop.
function normalizePeerIp(address: string): string {
  const trimmed = address.trim();
  return trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
}

function trustsProxy(req: IncomingMessage, env: NodeJS.ProcessEnv = process.env): boolean {
  const rawSetting = String(env.AGY_REMOTE_NODE_TRUST_PROXY ?? '').trim();
  if (!rawSetting || rawSetting === '0' || rawSetting.toLowerCase() === 'false') {
    return false;
  }
  const peerRaw = req.socket?.remoteAddress ?? '';
  if (!peerRaw || !privateIp(peerRaw)) {
    return false;
  }
  if (rawSetting === '1' || rawSetting.toLowerCase() === 'true') {
    return true;
  }
  const peerNorm = normalizePeerIp(peerRaw).toLowerCase();
  return rawSetting
    .split(',')
    .map((entry) => normalizePeerIp(entry).toLowerCase())
    .some((allowed) => allowed.length > 0 && net.isIP(allowed) !== 0 && allowed === peerNorm);
}

export function getIp(req: IncomingMessage, env: NodeJS.ProcessEnv = process.env): string {
  let address = req.socket?.remoteAddress ?? 'unknown';
  if (trustsProxy(req, env)) {
    const forwardedRaw = req.headers['x-forwarded-for'];
    const forwardedJoined = Array.isArray(forwardedRaw)
      ? forwardedRaw.join(',')
      : typeof forwardedRaw === 'string'
        ? forwardedRaw
        : '';
    const xffCandidate = forwardedJoined
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
      .pop();
    const realIpRaw = req.headers['x-real-ip'];
    const realIpCandidate = Array.isArray(realIpRaw)
      ? realIpRaw[0]?.trim()
      : typeof realIpRaw === 'string'
        ? realIpRaw.trim()
        : undefined;
    const candidate = xffCandidate || realIpCandidate;
    if (typeof candidate === 'string' && net.isIP(candidate)) {
      address = candidate;
    }
  }
  return address.startsWith('::ffff:') ? address.slice(7) : address;
}

export function createTtAuth(options: TtAuthOptions = {}): TtAuth {
  const now = options.now ?? (() => Date.now());
  const mainRateLimiter = options.mainRateLimiter;
  const pairLimiter =
    options.pairRateLimiter ??
    new AuthRateLimiter({ now, failureThreshold: 5, backoffTiersMs: [300_000] });
  const uiLimiter = options.uiRateLimiter ?? new AuthRateLimiter({ now });
  const v1Limiter = options.v1RateLimiter ?? new AuthRateLimiter({ now });

  const origins = (): ReadonlySet<string> => {
    const resolved = resolveOriginSet(options.origins);
    if (resolved.size > 0) {
      return resolved;
    }
    return new Set(TT_DEFAULT_ORIGINS);
  };

  const rejectLimited = (
    res: ServerResponse,
    context: Pick<TtAuthContext, 'bucket' | 'isV1'> | { bucket: TtRouteBucket; isV1: boolean },
    retryAfterSec: number,
  ): false => {
    const retry = Math.max(1, Math.ceil(retryAfterSec));
    res.setHeader('Retry-After', String(retry));
    if (context.bucket === 'pair' || (context.bucket === 'ui' && !context.isV1)) {
      res.setHeader('Access-Control-Expose-Headers', 'Retry-After');
    }
    return rejectTt(res, 429, 'rate_limited');
  };

  const authorize = (
    req: IncomingMessage,
    res: ServerResponse,
    pathname: string,
  ): TtAuthContext | null => {
    const rawHeaders = Array.isArray(req.rawHeaders) ? req.rawHeaders : [];
    const seen = new Set<string>();
    let duplicateClient = false;
    let duplicateNonOrigin = false;
    let originCount = 0;
    let rawOriginValue: string | undefined;

    for (let index = 0; index + 1 < rawHeaders.length; index += 2) {
      const name = String(rawHeaders[index] ?? '').toLowerCase();
      if (name === 'origin') {
        originCount += 1;
        if (rawOriginValue === undefined) {
          rawOriginValue = String(rawHeaders[index + 1] ?? '');
        }
      }
      if (!CRITICAL_HEADERS.has(name)) {
        continue;
      }
      if (seen.has(name)) {
        if (name === 'origin') {
          // Duplicate Origin must NOT leak ACAO.
          rejectTt(res, 400, 'duplicate_header');
          return null;
        }
        if (name === 'x-agy-client-id') duplicateClient = true;
        duplicateNonOrigin = true;
      }
      seen.add(name);
    }

    if (originCount > 1) {
      rejectTt(res, 400, 'duplicate_header');
      return null;
    }

    const isV1 = isTtV1Path(pathname);
    const headerOrigin = getSingleHeaderValue(req, 'origin');
    const originPresent = originCount > 0 || headerOrigin !== undefined;
    const originRaw =
      originCount === 1 ? (rawOriginValue ?? '') : (headerOrigin ?? '');
    const canonicalOrigin = originPresent && originRaw !== ''
      ? normalizeTtOrigin(originRaw)
      : null;
    const trusted =
      !isV1 &&
      originCount <= 1 &&
      originPresent &&
      canonicalOrigin !== null &&
      origins().has(canonicalOrigin);

    // Non-V1 + unique trusted Origin: write CORS headers immediately so early
    // failures remain readable. NEVER set Access-Control-Allow-Credentials.
    if (trusted && originRaw) {
      res.setHeader('Access-Control-Allow-Origin', originRaw);
      res.setHeader('Vary', 'Origin');
    }

    const clientId = req.headers['x-agy-client-id'];
    if (duplicateClient || (clientId !== undefined && !isTtClientId(clientId))) {
      rejectTt(res, 400, 'invalid_client_id');
      return null;
    }
    if (duplicateNonOrigin) {
      rejectTt(res, 400, 'duplicate_header');
      return null;
    }

    const hostHeader = getSingleHeaderValue(req, 'host');
    if (!isValidTtHostHeader(hostHeader)) {
      rejectTt(res, 403, 'forbidden_host');
      return null;
    }

    const method = req.method ?? '';
    const preflight = method === 'OPTIONS';
    const routeMethod = TT_ROUTE_METHODS[pathname];
    if (!routeMethod || (!preflight && !routeMethod.includes(method))) {
      rejectTt(res, 404, 'not_found');
      return null;
    }

    if (isV1) {
      if (originPresent || preflight) {
        rejectTt(res, 403, 'forbidden_origin');
        return null;
      }
    } else if (originPresent) {
      if (!trusted) {
        rejectTt(res, 403, 'forbidden_origin');
        return null;
      }
    } else if (!(method === 'GET' && pathname === '/tt/health')) {
      rejectTt(res, 403, 'forbidden_origin');
      return null;
    }

    if (preflight) {
      const requestedMethodRaw = req.headers['access-control-request-method'];
      const requestedMethod = Array.isArray(requestedMethodRaw)
        ? requestedMethodRaw[0]
        : requestedMethodRaw;
      if (typeof requestedMethod !== 'string' || !routeMethod.includes(requestedMethod.trim())) {
        rejectTt(res, 403, 'forbidden_preflight');
        return null;
      }
      const requestedHeadersRaw = req.headers['access-control-request-headers'];
      if (requestedHeadersRaw !== undefined) {
        const rawValue = Array.isArray(requestedHeadersRaw)
          ? requestedHeadersRaw.join(',')
          : String(requestedHeadersRaw);
        const names = rawValue.split(',').map((value) => value.trim().toLowerCase());
        if (
          names.length === 0 ||
          !names.every((name) => name === 'authorization' || name === 'content-type' || name === 'x-agy-client-id')
        ) {
          rejectTt(res, 403, 'forbidden_preflight');
          return null;
        }
      }
      res.writeHead(204, {
        'Access-Control-Allow-Methods': routeMethod.join(', '),
        'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Agy-Client-Id',
        'Access-Control-Max-Age': '600',
      });
      res.end();
      return null;
    }

    let bucket: TtRouteBucket;
    if (pathname === '/tt/health') {
      bucket = 'health';
    } else if (pathname === '/tt/pair') {
      bucket = 'pair';
    } else if (pathname.startsWith('/tt/ui/')) {
      bucket = 'ui';
    } else {
      bucket = 'v1';
    }

    const ip = getIp(req, options.env);
    if (bucket !== 'health') {
      if (bucket === 'pair') {
        const pairStatus = pairLimiter.check(ip);
        const mainStatus = mainRateLimiter?.check(ip);
        if (!pairStatus.allowed || (mainStatus && !mainStatus.allowed)) {
          const retry = Math.max(
            pairStatus.allowed ? 0 : pairStatus.retryAfterSec,
            mainStatus && !mainStatus.allowed ? mainStatus.retryAfterSec : 0,
          );
          rejectLimited(res, { bucket, isV1: false }, retry);
          return null;
        }
      } else {
        const limiter = bucket === 'v1' ? v1Limiter : uiLimiter;
        const status = limiter.check(ip);
        if (!status.allowed) {
          rejectLimited(res, { bucket, isV1 }, status.retryAfterSec);
          return null;
        }
      }
    }

    return {
      pathname,
      method,
      bucket,
      isV1,
      origin: trusted && originRaw ? originRaw : null,
      ip,
    };
  };

  const verifyBearer = (
    req: IncomingMessage,
    res: ServerResponse,
    context: TtAuthContext,
    expectedKey: string,
  ): boolean => {
    const provided = extractBearerToken(req.headers.authorization);
    if (verifyBearerSecret(provided, expectedKey)) {
      if (context.bucket === 'pair') {
        pairLimiter.recordSuccess(context.ip);
        uiLimiter.recordSuccess(context.ip);
        mainRateLimiter?.recordSuccess(context.ip);
      } else if (context.bucket === 'ui') {
        uiLimiter.recordSuccess(context.ip);
      } else if (context.bucket === 'v1') {
        v1Limiter.recordSuccess(context.ip);
      }
      return true;
    }

    if (context.bucket === 'pair') {
      const pairStatus = pairLimiter.recordFailure(context.ip);
      const mainStatus = mainRateLimiter?.recordFailure(context.ip);
      const blocked = !pairStatus.allowed || Boolean(mainStatus && !mainStatus.allowed);
      if (blocked) {
        const retry = Math.max(
          pairStatus.allowed ? 0 : pairStatus.retryAfterSec,
          mainStatus && !mainStatus.allowed ? mainStatus.retryAfterSec : 0,
        );
        rejectLimited(res, context, retry);
        return false;
      }
      rejectTt(res, 401, 'unauthorized');
      return false;
    }

    const limiter = context.bucket === 'v1' ? v1Limiter : uiLimiter;
    const status = limiter.recordFailure(context.ip);
    if (!status.allowed) {
      rejectLimited(res, context, status.retryAfterSec);
      return false;
    }
    rejectTt(res, 401, 'unauthorized');
    return false;
  };

  return { origins, authorize, verifyBearer };
}

export function isTtClientId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
}

const privateNetworks = new net.BlockList();
for (const [ip, bits] of [
  ['127.0.0.0', 8], ['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16],
  ['100.64.0.0', 10], ['169.254.0.0', 16],
] as const) privateNetworks.addSubnet(ip, bits);
privateNetworks.addAddress('::1', 'ipv6');
privateNetworks.addSubnet('fc00::', 7, 'ipv6');
privateNetworks.addSubnet('fe80::', 10, 'ipv6');

function privateIp(address: string): boolean {
  return net.isIP(address) !== 0 &&
    privateNetworks.check(address, net.isIPv6(address) ? 'ipv6' : 'ipv4');
}

export function secureTtTransport(
  req: IncomingMessage,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (req.socket && 'encrypted' in req.socket && req.socket.encrypted === true) return true;
  if (!privateIp(req.socket?.remoteAddress ?? '')) return false;
  const host = req.headers.host;
  if (!host || !isValidTtHostHeader(host)) return false;
  const name = host.toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, '').replace(/\.$/, '');
  const protoRaw = req.headers['x-forwarded-proto'];
  const protoJoined = Array.isArray(protoRaw) ? protoRaw.join(',') : String(protoRaw ?? '');
  const forwardedProto = protoJoined.split(',').pop()?.trim().toLowerCase() ?? '';
  return privateIp(name)
    || /(?:^|\.)(localhost|local|lan|internal|home\.arpa)$/.test(name)
    || (trustsProxy(req, env) && forwardedProto === 'https');
}
