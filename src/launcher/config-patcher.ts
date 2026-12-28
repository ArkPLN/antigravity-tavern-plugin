/**
 * SillyTavern 外部 `config.yaml` 幂等补丁器。
 *
 * 设计要点（Phase 0 定案 2）：
 * - 只改**必须**关闭/开启的安全面字段，绝不覆盖用户其它自定义字段；
 * - 首次运行若 `config.yaml` 缺失，从官方 `default/config.yaml` 复制；
 * - 使用 YAML Document API 原地修改，尽量保留模板注释；
 * - 原子临时文件 + rename，UTF-8 无 BOM。
 */
import os from 'node:os';
import { isIPv4 } from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';

/** 补丁参数。 */
export interface PatchStConfigOptions {
  /** SillyTavern 监听端口。 */
  port: number;
  /** 传给 `--dataRoot` 的数据目录（同时写入 config.yaml 以便自描述）。 */
  dataRoot: string;
  /** SillyTavern 源码目录（用于查找官方 default/config.yaml）。 */
  stDir: string;
}

/** 补丁结果。 */
export interface PatchStConfigResult {
  configPath: string;
  /** 是否新建（此前不存在）。 */
  created: boolean;
  /** 是否实际写入磁盘（幂等：内容未变则为 false）。 */
  changed: boolean;
}

/**
 * 首次初始化新建 `config.yaml` 时写入的安全默认值（点号路径 → 值）。
 *
 * 安全基线：
 * - 默认严格锁定本机回环（`listen: false`、`listenAddress.ipv4: 127.0.0.1`、
 *   `listenAddress.ipv6: ::1`、`whitelistMode: true`），绝不在公共网络下默认裸奔；
 * - 不默认关闭 `disableCsrfProtection` 或开启 `securityOverride`（`/v1/*` 已走独立
 *   回环监听器，无需为了接口连通性牺牲 SillyTavern 原生 CSRF 保护）；
 * - 仅在首次创建 `config.yaml` 时写入；后续重启绝不覆写用户自行修改的监听地址、
 *   白名单、密码（`basicAuthMode`）或安全开关。
 */
const INITIAL_SAFE_DEFAULTS: ReadonlyArray<[string, unknown]> = [
  ['listen', false],
  ['listenAddress.ipv4', '127.0.0.1'],
  ['listenAddress.ipv6', '::1'],
  ['whitelistMode', true],
  ['securityOverride', false],
  ['disableCsrfProtection', false],
  ['enableUserAccounts', false],
];

/**
 * 每次启动均需保底的插件运行最小字段（绝不触碰监听地址 / 白名单 / 密码 / CSRF）。
 */
const ENFORCED_FIELDS: ReadonlyArray<[string, unknown]> = [
  ['enableServerPlugins', true],
  ['browserLaunch.enabled', false],
];

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function findTemplateConfig(stDir: string): string | null {
  const candidates = [
    path.join(stDir, 'default', 'config.yaml'),
    path.join(stDir, 'config.yaml'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      // 继续尝试下一个候选。
    }
  }
  return null;
}

/** 采集本机可用的局域网 IPv4 访问地址（仅本地网卡枚举，零网络请求）。 */
export function collectLocalLanUrls(port: number): string[] {
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return [];
  const results: string[] = [];
  const seen = new Set<string>();
  try {
    const interfaces = os.networkInterfaces();
    for (const entries of Object.values(interfaces)) {
      if (!Array.isArray(entries)) continue;
      for (const entry of entries) {
        if (!entry || entry.internal) continue;
        const family = String(entry.family);
        if (family !== 'IPv4' && family !== '4') continue;
        const ip = String(entry.address ?? '').trim();
        if (!ip || ip.startsWith('127.') || ip.startsWith('169.254.')) continue;
        if (seen.has(ip)) continue;
        seen.add(ip);
        results.push(ip);
      }
    }
  } catch {
    return [];
  }
  const rank = (ip: string): number => {
    if (ip.startsWith('192.168.')) return 0;
    if (ip.startsWith('10.')) return 1;
    if (/^172\.(?:1[6-9]|2\d|3[01])\./.test(ip)) return 2;
    return 3;
  };
  results.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  return results.map((ip) => `http://${ip}:${port}/`);
}

/** 仅用同目录 rename 提交，替换失败时保留原文件。 */
function writeFileAtomic(target: string, content: string): void {
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true });
  const temp = path.join(
    dir,
    `.${path.basename(target)}.${process.pid}.${Date.now()}.${Math.random()
      .toString(36)
      .slice(2, 10)}.tmp`,
  );
  const fd = fs.openSync(temp, 'wx', 0o600);
  try {
    try {
      fs.writeFileSync(fd, content, 'utf8');
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temp, target);
  } finally {
    try {
      fs.rmSync(temp, { force: true });
    } catch {
      // 临时文件清理失败不影响主流程。
    }
  }
}

/**
 * 幂等写入外部 `config.yaml`。
 *
 * @param configPath 外部 config.yaml 的绝对路径（位于 PLUGIN_DATA）。
 * @param options 端口 / dataRoot / ST 源码目录。
 */
export function patchStConfig(
  configPath: string,
  options: PatchStConfigOptions,
): PatchStConfigResult {
  const exists = fs.existsSync(configPath);
  let sourceText: string;

  if (exists) {
    sourceText = stripBom(fs.readFileSync(configPath, 'utf8'));
  } else {
    const template = findTemplateConfig(options.stDir);
    if (!template) {
      throw new Error(
        `未找到官方 default/config.yaml（已尝试 ${options.stDir}），无法初始化外部配置。`,
      );
    }
    sourceText = stripBom(fs.readFileSync(template, 'utf8'));
  }

  const doc = YAML.parseDocument(sourceText, { keepSourceTokens: true });
  if (doc.errors.length > 0) {
    // 用户配置损坏时拒绝改动，交由人工处理，避免半写坏。
    throw new Error(
      `config.yaml 解析失败，已中止补丁以避免损坏用户配置`,
    );
  }

  doc.set('dataRoot', options.dataRoot);
  doc.set('port', options.port);
  if (!exists) {
    for (const [keyPath, value] of INITIAL_SAFE_DEFAULTS) {
      doc.setIn(keyPath.split('.'), value);
    }
  }
  for (const [keyPath, value] of ENFORCED_FIELDS) {
    doc.setIn(keyPath.split('.'), value);
  }

  const nextText = doc.toString({ lineWidth: 0 });
  const changed = !exists || nextText !== sourceText;

  if (changed) {
    writeFileAtomic(configPath, nextText);
  }

  return { configPath, created: !exists, changed };
}

/** 读取当前 config.yaml 中的强制字段（自测/排障用，只读）。 */
export function readPatchedConfig(
  configPath: string,
): Record<string, unknown> | null {
  try {
    const text = stripBom(fs.readFileSync(configPath, 'utf8'));
    // YAML.parse emits warnings with source excerpts, potentially including credentials.
    const doc = YAML.parseDocument(text, { prettyErrors: false });
    if (doc.errors.length || !YAML.isMap(doc.contents)) return null;
    const parsed = doc.toJS();
    return parsed && !Array.isArray(parsed) && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** 控制台一键切换局域网访问的认证模式。 */
export type LanAccessAuthMode = 'password' | 'keep_password' | 'no_password';

/** 局域网访问状态只读快照（绝不包含密码明文）。 */
export interface StLanAccessStatus {
  enabled: boolean;
  hasPassword: boolean;
  username: string;
  host?: string;
  readable?: boolean;
}

/** 读取 `config.yaml` 当前局域网监听与密码保护状态（绝不返回密码原文）。 */
export function readLanAccessStatusFromStConfig(
  configPath: string,
): StLanAccessStatus {
  const parsed = readPatchedConfig(configPath);
  if (!parsed) {
    return { enabled: false, hasPassword: false, username: 'user', readable: false };
  }
  return lanStatus(parsed);
}

export function lanStatus(parsed: Record<string, unknown>) {
  const listen = parsed.listen === true;
  const listenAddr =
    parsed.listenAddress && typeof parsed.listenAddress === 'object'
      ? (parsed.listenAddress as Record<string, unknown>)
      : {};
  const ipv4 = typeof listenAddr.ipv4 === 'string' ? listenAddr.ipv4.trim() : '';
  const ipv6 = typeof listenAddr.ipv6 === 'string' ? listenAddr.ipv6.trim() : '';
  const externalV4 = isIPv4(ipv4) && !ipv4.startsWith('127.');
  const enabled = listen && (externalV4 || ipv6 === '::');
  const authUser =
    parsed.basicAuthUser && typeof parsed.basicAuthUser === 'object'
      ? (parsed.basicAuthUser as Record<string, unknown>)
      : {};
  const rawUser = typeof authUser.username === 'string' ? authUser.username.trim() : '';
  return {
    enabled,
    host: enabled ? (externalV4 ? ipv4 : '::') : '127.0.0.1',
    hasPassword: parsed.basicAuthMode === true && !!rawUser &&
      typeof authUser.password === 'string' && !!authUser.password.trim(),
    username: rawUser || 'user',
  };
}

export interface ApplyLanAccessInput {
  enabled: boolean;
  authMode?: LanAccessAuthMode;
  username?: string;
  password?: string;
}

export interface ApplyLanAccessResult extends StLanAccessStatus {
  ok: boolean;
  error?: string;
}

/**
 * 显式切换托管 `config.yaml` 的局域网访问状态与访问密码（原地保留注释与其它配置，0o600 原子落盘）。
 *
 * - `enabled: true` + `authMode: 'password'`：开启 `0.0.0.0` + 写入 `basicAuthMode: true` 与 `basicAuthUser`，`securityOverride: false`；
 * - `enabled: true` + `authMode: 'keep_password'`：要求已有 `basicAuthMode: true`，保留现有密码并开启 `0.0.0.0`；
 * - `enabled: true` + `authMode: 'no_password'`：经用户明确确认后关闭白名单并置 `securityOverride: true`（防 ST 拒启）；
 * - `enabled: false`：收回 `127.0.0.1` + `whitelistMode: true` + `securityOverride: false`（保留原有密码配置）。
 */
export function applyLanAccessToStConfig(
  configPath: string,
  input: ApplyLanAccessInput,
): ApplyLanAccessResult {
  try {
    return applyLanConfig(configPath, input);
  } catch {
    return { ok: false, enabled: false, hasPassword: false, username: 'user', error: 'config_write_failed' };
  }
}

export function writableConfig(file: string): boolean {
  try {
    const stat = fs.lstatSync(file);
    fs.accessSync(file, fs.constants.W_OK);
    fs.accessSync(path.dirname(file), fs.constants.W_OK);
    return stat.isFile() && !!(stat.mode & 0o222);
  } catch {
    return false;
  }
}

function applyLanConfig(configPath: string, input: ApplyLanAccessInput): ApplyLanAccessResult {
  if (!fs.existsSync(configPath)) {
    return {
      ok: false,
      enabled: false,
      hasPassword: false,
      username: 'user',
      error: 'config_not_found',
    };
  }
  const sourceText = stripBom(fs.readFileSync(configPath, 'utf8'));
  const doc = YAML.parseDocument(sourceText, { keepSourceTokens: true });
  if (doc.errors.length > 0) {
    return {
      ok: false,
      enabled: false,
      hasPassword: false,
      username: 'user',
      error: 'config_parse_error',
    };
  }

  if (!YAML.isMap(doc.contents) || !writableConfig(configPath)) {
    return { ok: false, enabled: false, hasPassword: false, username: 'user', error: 'config_not_writable' };
  }
  const current = lanStatus(doc.toJS());
  if (input.enabled) {
    const mode: LanAccessAuthMode = input.authMode ?? 'no_password';
    if (mode === 'keep_password' && !current.hasPassword) {
      return {
        ok: false,
        ...current,
        error: 'password_not_configured',
      };
    }
    doc.setIn(['listen'], true);
    doc.setIn(['listenAddress', 'ipv4'], '0.0.0.0');
    doc.setIn(['whitelistMode'], false);
    if (mode === 'password') {
      const username = String(input.username ?? '').trim() || 'user';
      const password = String(input.password ?? '');
      if (!password.trim()) {
        return {
          ok: false,
          ...current,
          error: 'password_required',
        };
      }
      doc.setIn(['basicAuthMode'], true);
      doc.setIn(['basicAuthUser', 'username'], username);
      doc.setIn(['basicAuthUser', 'password'], password);
      doc.setIn(['securityOverride'], false);
    } else if (mode === 'keep_password') {
      doc.setIn(['securityOverride'], false);
    } else {
      doc.setIn(['basicAuthMode'], false);
      doc.setIn(['securityOverride'], true);
    }
  } else {
    doc.setIn(['listen'], false);
    doc.setIn(['listenAddress', 'ipv4'], '127.0.0.1');
    doc.setIn(['whitelistMode'], true);
    doc.setIn(['securityOverride'], false);
  }

  const nextText = doc.toString({ lineWidth: 0 });
  if (nextText !== sourceText) {
    writeFileAtomic(configPath, nextText);
  }
  const updated = readLanAccessStatusFromStConfig(configPath);
  return { ok: true, ...updated };
}
