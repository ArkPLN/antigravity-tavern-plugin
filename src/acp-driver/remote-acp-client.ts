/**
 * 远端 ACP 运行节点（`agy-tavern-node`）HTTP / SSE 客户端。
 *
 * 依赖纯度红线：仅使用 `node:*` 内置模块与本地相对路径，零第三方依赖。
 * 安全红线：
 * 1. 每次请求前重新执行 `classifyEndpointSecurity` 校验，拒绝 SSRF / 元数据地址；
 * 2. 严格禁止跟随 3xx 重定向（防止经公网跳转内网 SSRF）；
 * 3. 支持可选自定义 CA 证书路径（`tlsCaPath`），恒保持 `rejectUnauthorized: true`；
 * 4. 绝不在任何日志或异常文本中输出 `secret`、提示词或回复正文。
 */
import crypto from 'node:crypto';
import type { AcpAuthStatusResponse } from '../shared/protocol.js';
import { lookup } from 'node:dns';
import { isIP, type LookupFunction } from 'node:net';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { URL } from 'node:url';

import {
  type AcpContextUsage,
  type AcpDriverStatus,
  type AcpEnsureSessionResult,
  type AcpEnsureSessionOptions,
  type AcpLogger,
  type AcpModelInfo,
  type AcpPromptResult,
  type AcpPromptStreamOptions,
  AcpProtocolError,
  type AcpSessionRecord,
  type AcpSessionStatus,
  type AcpUsageStats,
  createDefaultAcpLogger,
  normalizeAcpContextUsage,
  normalizeAcpModelId,
  normalizeAcpModelInfoList,
  normalizeAcpSessionId,
  normalizeAcpUsageStats,
} from './types.js';
import {
  ACP_SESSIONS_FILE_NAME,
  DEFAULT_ACP_MODEL_ID,
  normalizeAcpChatKey,
  readAcpSessionStoreSync,
  writeAcpSessionNodeBucketSync,
} from './session-manager.js';
import {
  buildLegacyNodePromptProfileSnapshot,
  doesSessionPromptBindingMatch,
  normalizeNodePromptProfileSnapshot,
  type NodePromptProfileSnapshot,
} from '../shared/prompt-profile.js';
import {
  ACP_AGENTS_DIR_NAME,
  ACP_MANAGED_SKILL_PREFIX,
  ACP_PROMPT_LIBRARY_DIR_NAME,
  ACP_SKILLS_DIR_NAME,
  getTailDispatchFilePath,
  resolvePromptLibraryScopeDirName,
  type NarrativeToolGuardrailMode,
} from './workspace-guard.js';
import {
  REMOTE_NODE_CLIENT_ID_HEADER,
  REMOTE_NODE_PROTOCOL_HEADER,
  REMOTE_NODE_PROTOCOL_VERSION,
  canonicalizeAgentsMdForRemoteSync,
  checkProtocolCompatibility,
  allowsRemoteWebLogin,
  classifyEndpointSecurity,
  isPublicHttpEndpoint,
  extractReferencedPromptLibraryScopes,
  normalizeClientInstanceId,
  validateManagedWorkspaceRelPath,
  type RemoteEnsureSessionRequest,
  type RemoteEnsureSessionResponse,
  type RemoteNodeHealthResponse,
  type RemoteNodePromptProfileResponse,
  type RemoteNodePromptProfileUpdateRequest,
  type RemoteNodeUpdateCheckResponse,
  type RemoteNodeUpdateResponse,
  type RemoteNodeAgyUpgradeResponse,
  type RemoteNodeRestartResponse,
  type RemoteNodeModelsResponse,
  type RemoteNodeQuotaRefreshResponse,
  type RemoteReconnectResponse,
  type RemoteTranscriptResponse,
  type RemoteTurnCancelResponse,
  type RemoteTurnPromptRequest,
  type RemoteTurnSseEvent,
  type RemoteWorkspaceManifestEntry,
  type RemoteWorkspaceSyncFile,
  type RemoteWorkspaceSyncRequest,
  type RemoteWorkspaceSyncResponse,
} from '../shared/remote-node-protocol.js';

export const MAX_REMOTE_JSON_BYTES = 32 * 1024 * 1024;
export const MAX_REMOTE_ERROR_BYTES = 256 * 1024;
export const MAX_REMOTE_SSE_FRAME_BYTES = 16 * 1024 * 1024;

function oversizedResponse(limit: number): RemoteNodeProtocolError {
  return new RemoteNodeProtocolError('Remote response exceeded ' + limit + ' bytes.',
    'REMOTE_NODE_RESPONSE_TOO_LARGE', { details: { limit } });
}

export const DEFAULT_REMOTE_QUOTA_TIMEOUT_MS = 35_000;
export const DEFAULT_REMOTE_MODELS_TIMEOUT_MS = 25_000;
export const DEFAULT_REMOTE_REQUEST_TIMEOUT_MS = 15_000;
export const DEFAULT_REMOTE_PROMPT_TIMEOUT_MS = 900_000;
export const DEFAULT_REMOTE_CANCEL_RETRY_DELAYS_MS = [200, 600, 1500] as const;

const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);

const TLS_ERROR_CODES = new Set([
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'CERT_HAS_EXPIRED',
  'CERT_NOT_YET_VALID',
  'UNABLE_TO_GET_ISSUER_CERT',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'HOSTNAME_MISMATCH',
  'EPROTO',
]);

const UNREACHABLE_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPIPE',
  'EAI_AGAIN',
  'ECONNABORTED',
]);

export type RemoteNodeErrorDetails = Record<string, string | number | boolean>;

export class RemoteNodeProtocolError extends AcpProtocolError {
  readonly statusCode?: number;
  readonly details?: RemoteNodeErrorDetails;

  constructor(
    message: string,
    code: string,
    options?: {
      rpcCode?: number;
      upstreamCode?: string;
      statusCode?: number;
      details?: RemoteNodeErrorDetails;
    },
  ) {
    const baseMeta: { rpcCode?: number; upstreamCode?: string } = {};
    if (typeof options?.rpcCode === 'number') {
      baseMeta.rpcCode = options.rpcCode;
    }
    if (typeof options?.upstreamCode === 'string') {
      baseMeta.upstreamCode = options.upstreamCode;
    }
    super(message, code, Object.keys(baseMeta).length > 0 ? baseMeta : undefined);
    this.name = 'RemoteNodeProtocolError';
    this.statusCode = options?.statusCode;
    if (options?.details) {
      this.details = options.details;
    }
  }
}

export type EmbeddedLocalTarget = () => Promise<{
  endpoint: string;
  secret: string;
  /** Standalone listeners can be replaced independently of the host. */
  revalidate?: boolean;
  replacement?: RemoteAcpNodeClient;
}>;

export interface RemoteAcpNodeClientOptions {
  lookup?: LookupFunction;
  allowInsecurePublicHttp?: boolean;
  maxJsonBytes?: number;
  maxErrorBytes?: number;
  maxSseFrameBytes?: number;
  /** 单轮正文与思考合计的 UTF-8 字节上限。 */
  maxTurnBytes?: number;
  nodeId: string;
  endpoint: string;
  secret: string;
  clientInstanceId: string;
  /** 可选数据目录；提供时按 `nodeId` 隔离持久化会话绑定到 `<dataDir>/acp-sessions.json`。 */
  dataDir?: string;
  tlsCaPath?: string;
  tlsCaPem?: string;
  workspaceDir?: string;
  defaultModelId?: string;
  customSystemPromptAppend?: string;
  toolGuardrailMode?: NarrativeToolGuardrailMode;
  requestTimeoutMs?: number;
  promptTimeoutMs?: number;
  abortGraceMs?: number;
  cancelRetryDelaysMs?: readonly number[];
  /** Fix 04: 解析指定对话生效的 `prompt-library/<scopeDir>` 目录名白名单，防止同步其它对话的私有工具提示词。 */
  resolvePromptLibraryScopes?: (chatKey?: string) => readonly string[];
  logger?: AcpLogger;
}

export interface RemoteNodeConnectionTestResult {
  ok: boolean;
  latencyMs: number;
  health?: RemoteNodeHealthResponse;
  errorCode?: string;
  message?: string;
  details?: RemoteNodeErrorDetails;
}

export interface RemoteAcpPromptStreamOptions extends AcpPromptStreamOptions {
  tailDispatchText?: string;
  toolReadScopeDir?: string | null;
  toolReadAllowManagedSkills?: boolean;
}

export interface RemoteWorkspaceSyncOutcome {
  synced: boolean;
  manifestHash: string;
  writtenCount: number;
  deletedCount: number;
}

export interface LocalManagedWorkspaceScan {
  manifest: RemoteWorkspaceManifestEntry[];
  fileContents: Map<string, string>;
  manifestHash: string;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
  });
}

function safeLstat(targetPath: string): fs.Stats | null {
  try {
    return fs.lstatSync(targetPath);
  } catch {
    return null;
  }
}

function sanitizeDetails(raw: unknown): RemoteNodeErrorDetails | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }
  const out: RemoteNodeErrorDetails = {};
  let hasAny = false;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      out[key] = value;
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

function mapNetworkError(err: unknown): RemoteNodeProtocolError {
  if (err instanceof RemoteNodeProtocolError) {
    return err;
  }
  if (err instanceof AcpProtocolError) {
    return new RemoteNodeProtocolError(err.message, err.code, {
      rpcCode: err.rpcCode,
      upstreamCode: err.upstreamCode,
    });
  }
  const errObj = err as NodeJS.ErrnoException | undefined;
  const code = typeof errObj?.code === 'string' ? errObj.code : '';
  const message = err instanceof Error ? err.message : String(err ?? 'Unknown network error');
  const lowerMsg = message.toLowerCase();

  if (
    code.startsWith('ERR_TLS_') ||
    code.startsWith('ERR_CERT_') ||
    TLS_ERROR_CODES.has(code) ||
    lowerMsg.includes('certificate') ||
    lowerMsg.includes('self signed') ||
    lowerMsg.includes('self-signed') ||
    lowerMsg.includes('tls') ||
    lowerMsg.includes('ssl')
  ) {
    return new RemoteNodeProtocolError(
      'Remote node TLS certificate verification failed.',
      'REMOTE_NODE_TLS_ERROR',
    );
  }

  if (code === 'ETIMEDOUT' || code === 'ESOCKETTIMEDOUT') {
    return new RemoteNodeProtocolError(
      'Remote node request timed out.',
      'REMOTE_NODE_TIMEOUT',
    );
  }

  if (UNREACHABLE_ERROR_CODES.has(code)) {
    return new RemoteNodeProtocolError(
      `Remote node is unreachable (${code}).`,
      'REMOTE_NODE_UNREACHABLE',
    );
  }

  return new RemoteNodeProtocolError(
    'Failed to communicate with remote node.',
    'REMOTE_NODE_UNREACHABLE',
  );
}

function mapHttpError(statusCode: number, rawBody: string): RemoteNodeProtocolError {
  let parsed: Record<string, unknown> | null = null;
  if (rawBody.trim().length > 0) {
    try {
      const candidate = JSON.parse(rawBody) as unknown;
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        parsed = candidate as Record<string, unknown>;
      }
    } catch {
      parsed = null;
    }
  }

  const nestedErr =
    parsed?.error && typeof parsed.error === 'object' && !Array.isArray(parsed.error)
      ? (parsed.error as Record<string, unknown>)
      : null;

  const serverCode =
    typeof nestedErr?.code === 'string'
      ? nestedErr.code
      : typeof parsed?.code === 'string'
        ? parsed.code
        : typeof parsed?.errorCode === 'string'
          ? parsed.errorCode
          : typeof parsed?.error === 'string'
            ? parsed.error
            : '';

  const serverMessage =
    typeof nestedErr?.message === 'string' && nestedErr.message.trim().length > 0
      ? nestedErr.message.trim()
      : typeof parsed?.message === 'string' && parsed.message.trim().length > 0
        ? parsed.message.trim()
        : `Remote node returned HTTP ${statusCode}`;

  const rpcCode =
    typeof nestedErr?.rpcCode === 'number'
      ? nestedErr.rpcCode
      : typeof parsed?.rpcCode === 'number'
        ? parsed.rpcCode
        : undefined;

  const upstreamCode =
    typeof nestedErr?.upstreamCode === 'string'
      ? nestedErr.upstreamCode
      : typeof parsed?.upstreamCode === 'string'
        ? parsed.upstreamCode
        : undefined;

  const details = sanitizeDetails(nestedErr?.details ?? parsed?.details);
  const meta = { statusCode, rpcCode, upstreamCode, details };

  if (statusCode === 401) {
    return new RemoteNodeProtocolError(serverMessage, 'REMOTE_NODE_AUTH_FAILED', meta);
  }

  if (
    statusCode === 429 &&
    (serverCode === 'REMOTE_NODE_RATE_LIMITED' || serverCode === 'REMOTE_NODE_AUTH_FAILED')
  ) {
    return new RemoteNodeProtocolError(serverMessage, 'REMOTE_NODE_AUTH_FAILED', meta);
  }

  if (statusCode === 426 || serverCode === 'REMOTE_NODE_VERSION_MISMATCH') {
    return new RemoteNodeProtocolError(serverMessage, 'REMOTE_NODE_VERSION_MISMATCH', meta);
  }

  if (statusCode === 409 && (serverCode === 'REMOTE_NODE_SESSION_BUSY' || !serverCode)) {
    return new RemoteNodeProtocolError(serverMessage, 'REMOTE_NODE_SESSION_BUSY', meta);
  }

  if (statusCode === 408 || statusCode === 504) {
    return new RemoteNodeProtocolError(serverMessage, 'REMOTE_NODE_TIMEOUT', meta);
  }

  return new RemoteNodeProtocolError(
    serverMessage,
    serverCode || 'REMOTE_NODE_UNREACHABLE',
    meta,
  );
}

export interface ScanLocalManagedWorkspaceOptions {
  /**
   * Fix 04: 限定允许同步的 `prompt-library/<scopeDir>` 子目录名白名单（例如 `['global']` 或 `['chat-<hex16>']`）。
   * 传入空数组 `[]` 表示不同步任何 `prompt-library/` 文件。
   */
  allowedPromptLibraryScopes?: readonly string[];
  /** 当前对话的 `chatKey`（在未显式传入 `allowedPromptLibraryScopes` 时用于作用域推断）。 */
  chatKey?: string;
}

const SAFE_PROMPT_LIB_SCOPE_DIR_RE = /^(?:global|chat-[0-9a-f]{16})$/;

/**
 * 扫描本地受管工作区文件（`AGENTS.md`、当前生效作用域的 `prompt-library/<scope>/**`、`.agents/skills/agy-tp-<slug>/SKILL.md`），
 * 对 `AGENTS.md` 执行跨 OS 路径占位符规范化（Fix 06），计算逐文件 SHA-256 与整体清单哈希（与 M1 `workspace-sync.ts` 口径逐字节一致）。
 */
export function scanLocalManagedWorkspace(
  workspaceDir: string,
  options?: ScanLocalManagedWorkspaceOptions,
): LocalManagedWorkspaceScan {
  const manifest: RemoteWorkspaceManifestEntry[] = [];
  const fileContents = new Map<string, string>();
  const seenPaths = new Set<string>();

  const rootStat = safeLstat(workspaceDir);
  if (!rootStat || !rootStat.isDirectory()) {
    const emptyHash = crypto.createHash('sha256').update('', 'utf8').digest('hex');
    return { manifest, fileContents, manifestHash: emptyHash };
  }

  let realWorkspaceDir = workspaceDir;
  try {
    realWorkspaceDir = fs.realpathSync(workspaceDir);
  } catch {
    realWorkspaceDir = workspaceDir;
  }

  const addManagedFile = (relPathRaw: string, absPath: string): string | null => {
    const posixRel = relPathRaw.split(path.sep).join('/');
    const validatedRel = validateManagedWorkspaceRelPath(posixRel);
    if (!validatedRel || seenPaths.has(validatedRel)) {
      return null;
    }

    const stat = safeLstat(absPath);
    if (!stat || stat.isSymbolicLink() || !stat.isFile()) {
      return null;
    }

    let content: string;
    try {
      content = fs.readFileSync(absPath, 'utf8');
    } catch {
      return null;
    }

    // Fix 06: Canonicalize local workspace root paths in AGENTS.md before hashing & syncing.
    if (validatedRel === 'AGENTS.md') {
      let canonical = canonicalizeAgentsMdForRemoteSync(content, workspaceDir);
      if (realWorkspaceDir !== workspaceDir) {
        canonical = canonicalizeAgentsMdForRemoteSync(canonical, realWorkspaceDir);
      }
      content = canonical;
    }

    const buf = Buffer.from(content, 'utf8');
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

    seenPaths.add(validatedRel);
    fileContents.set(validatedRel, content);
    manifest.push({
      path: validatedRel,
      sha256,
      bytes: buf.byteLength,
    });
    return content;
  };

  // 1. AGENTS.md
  const canonicalAgentsMd = addManagedFile('AGENTS.md', path.join(workspaceDir, 'AGENTS.md')) ?? '';

  // 2. prompt-library/<effectiveScope>/** (Fix 04: NEVER upload other chats' chat-* dirs)
  const promptLibraryRoot = path.join(workspaceDir, ACP_PROMPT_LIBRARY_DIR_NAME);
  const promptLibraryStat = safeLstat(promptLibraryRoot);
  if (promptLibraryStat && !promptLibraryStat.isSymbolicLink() && promptLibraryStat.isDirectory()) {
    let allowedScopes: string[];
    if (options?.allowedPromptLibraryScopes !== undefined) {
      allowedScopes = Array.from(
        new Set(
          options.allowedPromptLibraryScopes
            .map((s) => (typeof s === 'string' ? s.trim() : ''))
            .filter((s) => SAFE_PROMPT_LIB_SCOPE_DIR_RE.test(s)),
        ),
      );
    } else {
      const referenced = extractReferencedPromptLibraryScopes(canonicalAgentsMd);
      if (referenced.length > 0) {
        allowedScopes = referenced;
      } else {
        const chatKey = typeof options?.chatKey === 'string' ? options.chatKey.trim() : '';
        if (chatKey) {
          const chatScopeName = resolvePromptLibraryScopeDirName('chat', chatKey);
          const chatScopeStat = safeLstat(path.join(promptLibraryRoot, chatScopeName));
          if (chatScopeStat && !chatScopeStat.isSymbolicLink() && chatScopeStat.isDirectory()) {
            allowedScopes = [chatScopeName];
          } else {
            allowedScopes = ['global'];
          }
        } else {
          allowedScopes = ['global'];
        }
      }
    }

    const walkDir = (currentAbsDir: string, currentRelDir: string): void => {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(currentAbsDir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const nextAbs = path.join(currentAbsDir, entry.name);
        const nextRel = `${currentRelDir}/${entry.name}`;
        const entryStat = safeLstat(nextAbs);
        if (!entryStat || entryStat.isSymbolicLink()) {
          continue;
        }
        if (entryStat.isDirectory()) {
          walkDir(nextAbs, nextRel);
        } else if (entryStat.isFile()) {
          addManagedFile(nextRel, nextAbs);
        }
      }
    };

    for (const scopeName of allowedScopes) {
      const scopeAbs = path.join(promptLibraryRoot, scopeName);
      const scopeStat = safeLstat(scopeAbs);
      if (!scopeStat || scopeStat.isSymbolicLink() || !scopeStat.isDirectory()) {
        continue;
      }
      walkDir(scopeAbs, `${ACP_PROMPT_LIBRARY_DIR_NAME}/${scopeName}`);
    }
  }

  // 3. .agents/skills/agy-tp-*/SKILL.md
  const skillsDir = path.join(workspaceDir, ACP_AGENTS_DIR_NAME, ACP_SKILLS_DIR_NAME);
  const skillsStat = safeLstat(skillsDir);
  if (skillsStat && !skillsStat.isSymbolicLink() && skillsStat.isDirectory()) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(skillsDir, { withFileTypes: true });
    } catch {
      entries = [];
    }
    for (const entry of entries) {
      if (!entry.name.startsWith(ACP_MANAGED_SKILL_PREFIX)) {
        continue;
      }
      const skillAbsDir = path.join(skillsDir, entry.name);
      const skillStat = safeLstat(skillAbsDir);
      if (!skillStat || skillStat.isSymbolicLink() || !skillStat.isDirectory()) {
        continue;
      }
      addManagedFile(
        `${ACP_AGENTS_DIR_NAME}/${ACP_SKILLS_DIR_NAME}/${entry.name}/SKILL.md`,
        path.join(skillAbsDir, 'SKILL.md'),
      );
    }
  }

  manifest.sort((a, b) => a.path.localeCompare(b.path));
  const manifestHash = crypto
    .createHash('sha256')
    .update(manifest.map((entry) => `${entry.path}:${entry.sha256}`).join('\n'), 'utf8')
    .digest('hex');

  return { manifest, fileContents, manifestHash };
}

export class RemoteAcpNodeClient {
  readonly nodeId: string;

  private endpoint: string;
  private secret: string;
  private readonly getEmbeddedLocalTarget?: EmbeddedLocalTarget;
  private revalidateTarget = false;
  private readonly clientInstanceId: string;
  private readonly tlsCaPath?: string;
  private readonly tlsCaPem?: string;
  private cachedTlsCa?: string;
  private readonly workspaceDir?: string;
  private readonly sessionsFile: string;
  private selectedModel: string;
  private modelRequestSequence = 0;
  private modelsInFlight: Promise<AcpModelInfo[]> | null = null;
  private modelsInFlightSequence = 0;
  private customSystemPromptAppend: string;
  private toolGuardrailMode: NarrativeToolGuardrailMode;
  private readonly requestTimeoutMs: number;
  private readonly abortGraceMs: number;
  private readonly promptTimeoutMs: number;
  private readonly maxJsonBytes: number;
  private readonly maxErrorBytes: number;
  private readonly maxSseFrameBytes: number;
  private readonly maxTurnBytes: number;
  private readonly cancelRetryDelaysMs: readonly number[];
  private readonly resolvePromptLibraryScopes?: (chatKey?: string) => readonly string[];
  private readonly logger: AcpLogger;

  private connected = false;
  private disposed = false;
  private handshakeVerified = false;
  private lastHealth: RemoteNodeHealthResponse | null = null;
  private lastPromptProfile: NodePromptProfileSnapshot | null = null;
  private lastConfirmedManifestHash: string | null = null;
  private lastSyncedFileHashes = new Map<string, string>();
  private readonly sessions = new Map<string, AcpSessionRecord>();
  private readonly loadedSessions = new Set<string>();
  private readonly busyChats = new Set<string>();
  private cachedModels: AcpModelInfo[] = [];
  private readonly activeRequests = new Set<http.ClientRequest>();
  private readonly queues = new Map<string, Promise<void>>();
  private readonly checkedLookup: LookupFunction;

  constructor(options: RemoteAcpNodeClientOptions | (
    Omit<RemoteAcpNodeClientOptions, 'endpoint' | 'secret' | 'workspaceDir'> & {
      getEmbeddedLocalTarget: EmbeddedLocalTarget;
    }
  )) {
    this.nodeId = String(options.nodeId ?? '').trim() || 'remote';
    // Host status and persisted sessions are synchronous. Bind only on the first HTTP request.
    this.getEmbeddedLocalTarget = 'getEmbeddedLocalTarget' in options ? options.getEmbeddedLocalTarget : undefined;
    this.endpoint = 'endpoint' in options ? String(options.endpoint ?? '').trim() : 'http://127.0.0.1';
    // Public HTTP names already pass registry confirmation. A private alias
    // must not silently acquire that privilege through DNS.
    const confirmedPublicName = isPublicHttpEndpoint(this.endpoint) &&
      !/\.local\.?$/i.test(new URL(this.endpoint).hostname);
    const restrictHttp = /^http:/i.test(this.endpoint) &&
      !(options.allowInsecurePublicHttp ?? confirmedPublicName);
    const resolve: LookupFunction = options.lookup ?? lookup;
    this.checkedLookup = (host, opts, callback) => {
      resolve(host, { ...opts, all: true }, (error, addresses, family) => {
        if (error) return callback(error, '');
        const results =
          typeof addresses === 'string'
            ? [{ address: addresses, family: family || isIP(addresses) }]
            : Array.isArray(addresses)
              ? addresses
              : [];
        if (results.length === 0) {
          return callback(
            new RemoteNodeProtocolError(
              'DNS lookup returned no valid IP address.',
              'REMOTE_NODE_UNREACHABLE',
            ),
            '',
          );
        }
        for (const entry of results) {
          const address = typeof entry?.address === 'string' ? entry.address : '';
          const ip = isIP(address);
          const sec = classifyEndpointSecurity('http://' + (ip === 6 ? '[' + address + ']' : address));
          if (!ip || !sec.ok || (restrictHttp && sec.category === 'public_http')) {
            return callback(new RemoteNodeProtocolError(
              !ip || !sec.ok ? 'DNS address blocked for SSRF protection.' :
                'DNS resolved to an unapproved public HTTP address.',
              'REMOTE_NODE_UNREACHABLE',
            ), '');
          }
        }
        const wantsAll = typeof opts === 'object' && opts !== null && opts.all === true;
        if (wantsAll) {
          const normalized = results.map((entry) => ({
            address: entry.address,
            family: entry.family || isIP(entry.address),
          }));
          (callback as unknown as (err: NodeJS.ErrnoException | null, addresses: typeof normalized) => void)(
            null,
            normalized,
          );
          return;
        }
        const first = results[0]!;
        callback(null, first.address, first.family || isIP(first.address));
      });
    };
    this.secret = 'secret' in options ? String(options.secret ?? '') : '';
    this.clientInstanceId =
      normalizeClientInstanceId(options.clientInstanceId) || 'client-00000000';
    if (typeof options.tlsCaPath === 'string' && options.tlsCaPath.trim().length > 0) {
      this.tlsCaPath = options.tlsCaPath.trim();
    }
    if (typeof options.tlsCaPem === 'string' && options.tlsCaPem.trim().length > 0) {
      this.tlsCaPem = options.tlsCaPem.trim();
    }
    if (!this.getEmbeddedLocalTarget && 'workspaceDir' in options && typeof options.workspaceDir === 'string' && options.workspaceDir.trim().length > 0) {
      this.workspaceDir = options.workspaceDir.trim();
    }
    this.sessionsFile =
      typeof options.dataDir === 'string' && options.dataDir.trim().length > 0
        ? path.join(path.resolve(options.dataDir.trim()), ACP_SESSIONS_FILE_NAME)
        : '';
    this.selectedModel = normalizeAcpModelId(options.defaultModelId) || DEFAULT_ACP_MODEL_ID;
    this.customSystemPromptAppend =
      typeof options.customSystemPromptAppend === 'string'
        ? options.customSystemPromptAppend
        : '';
    this.toolGuardrailMode = options.toolGuardrailMode ?? 'none';
    this.requestTimeoutMs =
      typeof options.requestTimeoutMs === 'number' &&
      Number.isFinite(options.requestTimeoutMs) &&
      options.requestTimeoutMs > 0
        ? Math.trunc(options.requestTimeoutMs)
        : DEFAULT_REMOTE_REQUEST_TIMEOUT_MS;
    this.abortGraceMs = typeof options.abortGraceMs === 'number' && Number.isFinite(options.abortGraceMs)
      ? Math.max(0, Math.trunc(options.abortGraceMs)) : 2500;
    this.promptTimeoutMs =
      typeof options.promptTimeoutMs === 'number' &&
      Number.isFinite(options.promptTimeoutMs) &&
      options.promptTimeoutMs > 0
        ? Math.trunc(options.promptTimeoutMs)
        : DEFAULT_REMOTE_PROMPT_TIMEOUT_MS;
    this.maxJsonBytes =
      typeof options.maxJsonBytes === 'number' &&
      Number.isFinite(options.maxJsonBytes) &&
      options.maxJsonBytes > 0
        ? Math.trunc(options.maxJsonBytes)
        : MAX_REMOTE_JSON_BYTES;
    this.maxErrorBytes =
      typeof options.maxErrorBytes === 'number' &&
      Number.isFinite(options.maxErrorBytes) &&
      options.maxErrorBytes > 0
        ? Math.trunc(options.maxErrorBytes)
        : MAX_REMOTE_ERROR_BYTES;
    this.maxSseFrameBytes =
      typeof options.maxSseFrameBytes === 'number' &&
      Number.isFinite(options.maxSseFrameBytes) &&
      options.maxSseFrameBytes > 0
        ? Math.trunc(options.maxSseFrameBytes)
        : MAX_REMOTE_SSE_FRAME_BYTES;
    this.maxTurnBytes = typeof options.maxTurnBytes === 'number' &&
      Number.isFinite(options.maxTurnBytes) && options.maxTurnBytes >= 1
      ? Math.trunc(options.maxTurnBytes)
      : 64 * 1024 * 1024;
    this.cancelRetryDelaysMs =
      Array.isArray(options.cancelRetryDelaysMs) && options.cancelRetryDelaysMs.length > 0
        ? options.cancelRetryDelaysMs.map((ms) => Math.max(0, Math.trunc(ms)))
        : DEFAULT_REMOTE_CANCEL_RETRY_DELAYS_MS;
    this.resolvePromptLibraryScopes = options.resolvePromptLibraryScopes;
    this.logger = options.logger ?? createDefaultAcpLogger();
    this.loadPersistedSessions();
  }

  private loadPersistedSessions(): void {
    if (!this.sessionsFile) return;
    const store = readAcpSessionStoreSync(this.sessionsFile);
    if (store.corrupted) return;
    this.selectedModel = store.selectedModelsByNode[this.nodeId] || this.selectedModel;
    const bucket = store.sessionsByNode[this.nodeId];
    if (!bucket) return;
    for (const [key, record] of Object.entries(bucket)) {
      this.sessions.set(key, record);
    }
  }

  private persistSessions(): void {
    if (!this.sessionsFile) return;
    writeAcpSessionNodeBucketSync(this.sessionsFile, {
      nodeId: this.nodeId,
      sessions: this.sessions,
      selectedModel: this.selectedModel,
      logger: this.logger,
    });
  }

  private assertUsable(): void {
    if (this.disposed) {
      throw new RemoteNodeProtocolError(
        'Remote ACP node client has been disposed.',
        'ACP_DISPOSED',
      );
    }
  }

  private resolveValidatedTargetUrl(routePath: string): URL {
    const sec = classifyEndpointSecurity(this.endpoint);
    if (!sec.ok) {
      throw new RemoteNodeProtocolError(sec.message, 'REMOTE_NODE_UNREACHABLE');
    }
    const cleanPath = routePath.startsWith('/') ? routePath : `/${routePath}`;
    return new URL(`${sec.normalizedUrl}${cleanPath}`);
  }

  private loadCustomCaIfNeeded(targetUrl: URL): string | undefined {
    if (targetUrl.protocol !== 'https:') {
      return undefined;
    }
    if (this.tlsCaPem) {
      return this.tlsCaPem;
    }
    if (!this.tlsCaPath) {
      return undefined;
    }
    if (this.cachedTlsCa !== undefined) {
      return this.cachedTlsCa;
    }
    try {
      const pem = fs.readFileSync(this.tlsCaPath, 'utf8');
      if (!pem || !pem.trim()) {
        throw new Error('empty CA file');
      }
      this.cachedTlsCa = pem;
      return pem;
    } catch {
      throw new RemoteNodeProtocolError(
        'Failed to read custom TLS CA certificate.',
        'REMOTE_NODE_TLS_ERROR',
      );
    }
  }

  private buildHeaders(extra?: Record<string, string>): Record<string, string> {
    return {
      Authorization: `Bearer ${this.secret}`,
      [REMOTE_NODE_PROTOCOL_HEADER]: String(REMOTE_NODE_PROTOCOL_VERSION),
      [REMOTE_NODE_CLIENT_ID_HEADER]: this.clientInstanceId,
      ...(extra ?? {}),
    };
  }

  private async requestJson<T>(
    method: 'GET' | 'POST',
    routePath: string,
    body?: unknown,
    timeoutMs = this.requestTimeoutMs,
  ): Promise<T> {
    this.assertUsable();
    if (this.getEmbeddedLocalTarget && (!this.secret || this.revalidateTarget)) {
      const { endpoint, secret, replacement, revalidate } = await this.getEmbeddedLocalTarget();
      // Discovery may have retired this client before any bytes were sent.
      if (replacement) return replacement.requestJson<T>(method, routePath, body, timeoutMs);
      this.assertUsable();
      const url = new URL(endpoint);
      if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || !secret) {
        throw new Error('Invalid internal listener');
      }
      this.revalidateTarget = revalidate === true;
      this.endpoint = url.origin;
      this.secret = secret;
    }
    const targetUrl = this.resolveValidatedTargetUrl(routePath);
    const ca = this.loadCustomCaIfNeeded(targetUrl);
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const headers = this.buildHeaders(
      payload !== undefined
        ? {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Length': String(Buffer.byteLength(payload, 'utf8')),
          }
        : undefined,
    );

    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const done = (err: unknown, value?: T): void => {
        if (settled) return;
        settled = true;
        if (err) {
          reject(err);
        } else {
          resolve(value as T);
        }
      };

      const isHttps = targetUrl.protocol === 'https:';
      const req = isHttps
        ? https.request(
            targetUrl,
            {
              method,
              headers,
              lookup: this.checkedLookup, agent: false,
              rejectUnauthorized: true,
              ...(ca ? { ca } : {}),
            },
            onResponse,
          )
        : http.request(
            targetUrl,
            {
              method,
              headers,
              lookup: this.checkedLookup, agent: false,
            },
            onResponse,
          );

      const cleanupReq = (): void => {
        this.activeRequests.delete(req);
      };
      req.on('error', (err) => {
        cleanupReq();
        const mapped = mapNetworkError(err);
        if (mapped.code === 'REMOTE_NODE_VERSION_MISMATCH') {
          this.handshakeVerified = false;
        }
        done(mapped);
      });
      this.activeRequests.add(req);

      // Socket idle timeouts alone do not bound DNS, TCP connect or trickle responses.
      const deadline = setTimeout(() => {
        done(new RemoteNodeProtocolError(
          '连接远端节点超时，请检查节点地址、监听端口或防火墙规则',
          'REMOTE_NODE_TIMEOUT',
        ));
        req.destroy();
      }, timeoutMs);
      req.once('close', () => clearTimeout(deadline));

      const maxJsonBytes = this.maxJsonBytes;
      const maxErrorBytes = this.maxErrorBytes;
      function onResponse(res: http.IncomingMessage): void {
        const statusCode = res.statusCode ?? 0;
        if (REDIRECT_STATUS_CODES.has(statusCode)) {
          res.resume();
          res.destroy();
          cleanupReq();
          done(
            new RemoteNodeProtocolError(
              'Remote node redirect is blocked for SSRF protection.',
              'REMOTE_NODE_UNREACHABLE',
            ),
          );
          return;
        }

        const chunks: Buffer[] = [];
        let bytes = 0;
        const maxBytes = statusCode >= 200 && statusCode < 300 ? maxJsonBytes : maxErrorBytes;
        res.on('data', (chunk: Buffer | string) => {
          if (settled) return;
          bytes += Buffer.byteLength(chunk);
          if (bytes > maxBytes) {
            cleanupReq();
            done(oversizedResponse(maxBytes));
            res.destroy();
            req.destroy();
            return;
          }
          chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk);
        });
        res.on('error', (err) => {
          cleanupReq();
          done(mapNetworkError(err));
        });
        res.on('end', () => {
          cleanupReq();
          const raw = Buffer.concat(chunks).toString('utf8');
          if (statusCode < 200 || statusCode >= 300) {
            const err = mapHttpError(statusCode, raw);
            done(err);
            return;
          }
          try {
            const parsed = raw.trim().length > 0 ? (JSON.parse(raw) as T) : ({} as T);
            done(null, parsed);
          } catch {
            done(
              new RemoteNodeProtocolError(
                'Remote node returned invalid JSON response.',
                'REMOTE_NODE_UNREACHABLE',
              ),
            );
          }
        });
      }

      if (payload !== undefined) {
        req.write(payload);
      }
      req.end();
    });
  }

  /**
   * 调用 `GET /node/v1/health` 探测健康态、延迟与协议版本兼容性。
   */
  async checkHealth(timeoutMs = this.requestTimeoutMs): Promise<{ health: RemoteNodeHealthResponse; latencyMs: number }> {
    const startedAt = Date.now();
    const health = await this.requestJson<RemoteNodeHealthResponse>('GET', '/node/v1/health', undefined, timeoutMs);
    const latencyMs = Math.max(0, Date.now() - startedAt);

    const compat = checkProtocolCompatibility(REMOTE_NODE_PROTOCOL_VERSION, {
      protocolVersion: Number(health?.protocolVersion),
      minClientProtocol: Number(health?.minClientProtocol),
      ...(typeof health?.nodeVersion === 'string' ? { nodeVersion: health.nodeVersion } : {}),
    });

    if (!compat.compatible) {
      this.handshakeVerified = false;
      this.connected = false;
      const details: RemoteNodeErrorDetails = {
        localProtocol: compat.localProtocol,
        remoteProtocol: compat.remoteProtocol,
        minClientProtocol: compat.minClientProtocol,
        ...(compat.remoteNodeVersion ? { remoteNodeVersion: compat.remoteNodeVersion } : {}),
      };
      throw new RemoteNodeProtocolError(
        `Protocol version mismatch: local=${compat.localProtocol}, remote=${compat.remoteProtocol}, minClient=${compat.minClientProtocol}`,
        'REMOTE_NODE_VERSION_MISMATCH',
        { details },
      );
    }

    this.handshakeVerified = true;
    this.connected = true;
    this.lastHealth = health;
    this.capturePromptProfileFromHealth(health);
    // Fix 07: If remote disk manifest hash drifted (e.g. remote workspace was wiped), invalidate local cache immediately.
    if (
      typeof health?.workspaceManifestHash === 'string' &&
      this.lastConfirmedManifestHash !== null &&
      health.workspaceManifestHash !== this.lastConfirmedManifestHash
    ) {
      this.lastConfirmedManifestHash = null;
      this.lastSyncedFileHashes.clear();
    }
    return { health, latencyMs };
  }

  /**
   * 非抛错连通性测试（供控制台「测试连接」按钮使用）。
   */
  preparePairingReset() {
    return this.requestJson<{ ok: boolean; operationId: string; nextSecret: string }>(
      'POST', '/node/v1/pairing/reset/prepare', {}, 8000);
  }

  commitPairingReset(operationId: string) {
    return this.requestJson<{ ok: boolean }>('POST', '/node/v1/pairing/reset/commit', { operationId }, 8000);
  }

  async testConnection(): Promise<RemoteNodeConnectionTestResult> {
    const startedAt = Date.now();
    try {
      const { health, latencyMs } = await this.checkHealth(8_000);
      return {
        ok: true,
        latencyMs,
        health,
      };
    } catch (err) {
      const latencyMs = Math.max(0, Date.now() - startedAt);
      const mapped = mapNetworkError(err);
      return {
        ok: false,
        latencyMs,
        errorCode: mapped.code,
        message: mapped.code === 'REMOTE_NODE_TIMEOUT'
          ? '连接远端节点超时，请检查节点地址、监听端口或防火墙规则'
          : mapped.message,
        ...(mapped.details ? { details: mapped.details } : {}),
      };
    }
  }

  private async requestUpdateJson<T>(routePath: string, timeoutMs: number): Promise<T> {
    this.assertUpdateAllowed();
    try {
      return await this.requestJson<T>('POST', routePath, {}, timeoutMs);
    } catch (err) {
      if (err instanceof RemoteNodeProtocolError) {
        if (err.statusCode === 404) {
          const isRestart = routePath === '/node/v1/restart';
          throw new RemoteNodeProtocolError(
            isRestart
              ? '该远端节点版本较旧，尚未支持网页远程重启，请先更新该节点。'
              : '该远端节点版本较旧，尚未支持网页在线更新，请先在节点机执行一次脚本更新。',
            isRestart ? 'REMOTE_NODE_RESTART_UNSUPPORTED_LEGACY' : 'REMOTE_NODE_UPDATE_UNSUPPORTED_LEGACY',
            {
              statusCode: 404,
              details: {
                ...(err.details ?? {}),
                ...(isRestart ? {} : { manualCommand: 'bash ~/.agy-tavern-node-docker/docker-setup.sh node-update' }),
              },
            },
          );
        }
        if (!err.statusCode && (err.code === 'REMOTE_NODE_UNREACHABLE' || err.code === 'REMOTE_NODE_TIMEOUT')) {
          throw new RemoteNodeProtocolError(
            '无法连接该远端节点，请检查节点是否已启动以及 IP/端口配置。',
            err.code,
            { statusCode: 502, details: err.details },
          );
        }
      }
      throw err;
    }
  }

  async checkUpdate(options?: { timeoutMs?: number }): Promise<RemoteNodeUpdateCheckResponse> {
    return this.requestUpdateJson('' + '/node/v1/update/check', options?.timeoutMs ?? 30_000);
  }

  private assertUpdateAllowed(): void {
    if (isPublicHttpEndpoint(this.endpoint)) {
      throw new RemoteNodeProtocolError(
        '公网明文 HTTP 节点禁止远程更新或升级 agy，请使用 HTTPS。',
        'REMOTE_NODE_PUBLIC_HTTP_UPDATE_BLOCKED',
        { statusCode: 403 },
      );
    }
  }

  async triggerUpdate(options?: { timeoutMs?: number }): Promise<RemoteNodeUpdateResponse> {
    return this.requestUpdateJson('/node/v1/update', options?.timeoutMs ?? 300_000);
  }

  async upgradeAgy(options?: { timeoutMs?: number }): Promise<RemoteNodeAgyUpgradeResponse> {
    return this.requestUpdateJson('/node/v1/agy/upgrade', options?.timeoutMs ?? 180_000);
  }

  async restartNode(options?: { timeoutMs?: number }): Promise<RemoteNodeRestartResponse> {
    return this.requestUpdateJson('/node/v1/restart', options?.timeoutMs ?? 15_000);
  }

  reconnectAuth(): Promise<AcpAuthStatusResponse> {
    return this.requestJson('POST', '/node/v1/auth/reconnect', {}, 45_000);
  }

  getAuthStatus(): Promise<AcpAuthStatusResponse> {
    return this.requestJson('GET', '/node/v1/auth/status', undefined, 8_000);
  }

  private assertWebLoginAllowed(): void {
    if (!allowsRemoteWebLogin(this.endpoint)) {
      throw new RemoteNodeProtocolError(
        '公网明文 HTTP 不允许网页登录，请改用内置 HTTPS 自签证书、VPN 或 SSH 隧道。',
        'REMOTE_NODE_AUTH_LOCAL_ONLY',
      );
    }
  }

  async startAuth(): Promise<AcpAuthStatusResponse> {
    this.assertWebLoginAllowed();
    return this.requestJson('POST', '/node/v1/auth/start', {}, 20_000);
  }

  async submitAuthCode(code: string): Promise<AcpAuthStatusResponse> {
    this.assertWebLoginAllowed();
    return this.requestJson('POST', '/node/v1/auth/submit', { code }, 55_000);
  }

  cancelAuth(): Promise<AcpAuthStatusResponse> {
    return this.requestJson('POST', '/node/v1/auth/cancel', {});
  }

  async logoutAuth(): Promise<AcpAuthStatusResponse> {
    this.assertWebLoginAllowed();
    return this.requestJson('POST', '/node/v1/auth/logout', {}, 45_000);
  }

  refreshAccount(): Promise<AcpAuthStatusResponse> {
    return this.requestJson('POST', '/node/v1/auth/refresh-account', {});
  }

  private setCachedPromptProfileMonotonic(
    next: NodePromptProfileSnapshot,
    allowReset = false,
  ): void {
    const stamped: NodePromptProfileSnapshot = { ...next, nodeId: this.nodeId };
    if (
      !allowReset &&
      this.lastPromptProfile &&
      this.lastPromptProfile.supported &&
      stamped.supported &&
      this.lastPromptProfile.nodeId === stamped.nodeId &&
      stamped.revision < this.lastPromptProfile.revision
    ) {
      return;
    }
    this.lastPromptProfile = stamped;
  }

  private capturePromptProfileFromHealth(health: RemoteNodeHealthResponse | null): void {
    if (!health) return;
    const version = Number(health.capabilities?.promptProfileVersion ?? 0);
    if (version >= 1) {
      const normalized = normalizeNodePromptProfileSnapshot(health.promptProfile);
      if (normalized) {
        this.setCachedPromptProfileMonotonic(normalized);
        return;
      }
    }
    this.lastPromptProfile = buildLegacyNodePromptProfileSnapshot(this.nodeId);
  }

  getCachedPromptProfile(): NodePromptProfileSnapshot | null {
    return this.lastPromptProfile ? { ...this.lastPromptProfile } : null;
  }

  async getPromptProfile(): Promise<NodePromptProfileSnapshot> {
    this.assertUsable();
    try {
      const resp = await this.requestJson<RemoteNodePromptProfileResponse>(
        'GET',
        '/node/v1/prompt-profile',
        undefined,
        this.requestTimeoutMs,
      );
      const normalized = normalizeNodePromptProfileSnapshot(resp?.promptProfile);
      if (normalized) {
        this.setCachedPromptProfileMonotonic(normalized);
        return this.getCachedPromptProfile()!;
      }
    } catch (error) {
      if (
        error instanceof RemoteNodeProtocolError &&
        (error.statusCode === 404 || error.code === 'REMOTE_NODE_NOT_FOUND')
      ) {
        this.lastPromptProfile = buildLegacyNodePromptProfileSnapshot(this.nodeId);
        return this.getCachedPromptProfile()!;
      }
      throw error;
    }
    this.lastPromptProfile = buildLegacyNodePromptProfileSnapshot(this.nodeId);
    return this.getCachedPromptProfile()!;
  }

  async updatePromptProfile(
    patch: RemoteNodePromptProfileUpdateRequest,
  ): Promise<RemoteNodePromptProfileResponse> {
    this.assertUsable();
    const resp = await this.requestJson<RemoteNodePromptProfileResponse>(
      'POST',
      '/node/v1/prompt-profile',
      patch,
      Math.max(this.requestTimeoutMs, 20_000),
    );
    const normalized = normalizeNodePromptProfileSnapshot(resp?.promptProfile);
    if (normalized) {
      this.setCachedPromptProfileMonotonic(normalized);
    }
    if (resp?.processRestarted || resp?.sessionResetRequired) {
      this.loadedSessions.clear();
    }
    return {
      ...resp,
      promptProfile: this.getCachedPromptProfile() ?? resp.promptProfile,
    };
  }

  /** 清空客户端侧账号关联缓存（登出 / 换号时调用），使在途模型请求失效。 */
  invalidateAccountCaches(): void {
    this.modelRequestSequence += 1;
    this.cachedModels = [];
    this.modelsInFlight = null;
    this.loadedSessions.clear();
  }

  private async ensureHandshake(): Promise<void> {
    if (this.handshakeVerified) return;
    await this.checkHealth();
  }

  /**
   * 基于 SHA-256 清单哈希的增量工作区同步（含 Fix 04 按对话裁剪 + Fix 06 路径规范化 + Fix 07 远端缺件自愈）：
   * 仅当受管文件集合发生变化或强制同步时调用 `POST /node/v1/workspace/sync` 上传变更文件；
   * 若远端磁盘校验报告 `incomplete` / `missingPaths` 或最终哈希不一致，自动执行 1 次精准补传。
   */
  async syncWorkspace(
    force = false,
    options?: { chatKey?: string },
  ): Promise<RemoteWorkspaceSyncOutcome> {
    this.assertUsable();
    if (!this.workspaceDir) {
      return { synced: false, manifestHash: '', writtenCount: 0, deletedCount: 0 };
    }
    const chatKey = typeof options?.chatKey === 'string' ? options.chatKey.trim() : '';
    const allowedPromptLibraryScopes = this.resolvePromptLibraryScopes
      ? this.resolvePromptLibraryScopes(chatKey || undefined)
      : undefined;
    const scan = scanLocalManagedWorkspace(this.workspaceDir, {
      ...(allowedPromptLibraryScopes !== undefined ? { allowedPromptLibraryScopes } : {}),
      ...(chatKey ? { chatKey } : {}),
    });
    if (!force && this.lastConfirmedManifestHash === scan.manifestHash) {
      return {
        synced: false,
        manifestHash: scan.manifestHash,
        writtenCount: 0,
        deletedCount: 0,
      };
    }

    const files: RemoteWorkspaceSyncFile[] = [];
    for (const entry of scan.manifest) {
      if (force || this.lastSyncedFileHashes.get(entry.path) !== entry.sha256) {
        const content = scan.fileContents.get(entry.path);
        if (typeof content === 'string') {
          files.push({ path: entry.path, content });
        }
      }
    }

    const reqBody: RemoteWorkspaceSyncRequest = {
      manifest: scan.manifest,
      files,
    };

    let resp = await this.requestJson<RemoteWorkspaceSyncResponse>(
      'POST',
      '/node/v1/workspace/sync',
      reqBody,
    );
    let totalWritten = Number(resp.writtenCount) || 0;
    let totalDeleted = Number(resp.deletedCount) || 0;

    // Fix 07: Self-healing repair pass when remote disk is missing or has mismatched files.
    const needsRepair =
      resp.incomplete === true ||
      (Array.isArray(resp.missingPaths) && resp.missingPaths.length > 0) ||
      (typeof resp.workspaceManifestHash === 'string' &&
        resp.workspaceManifestHash.length > 0 &&
        resp.workspaceManifestHash !== scan.manifestHash);

    if (needsRepair) {
      const missingList =
        Array.isArray(resp.missingPaths) && resp.missingPaths.length > 0
          ? resp.missingPaths
          : scan.manifest.map((entry) => entry.path);
      const repairFiles: RemoteWorkspaceSyncFile[] = [];
      for (const relPath of missingList) {
        const content = scan.fileContents.get(relPath);
        if (typeof content === 'string') {
          repairFiles.push({ path: relPath, content });
        }
      }
      const repairResp = await this.requestJson<RemoteWorkspaceSyncResponse>(
        'POST',
        '/node/v1/workspace/sync',
        {
          manifest: scan.manifest,
          files: repairFiles,
        } satisfies RemoteWorkspaceSyncRequest,
      );
      totalWritten += Number(repairResp.writtenCount) || 0;
      totalDeleted += Number(repairResp.deletedCount) || 0;
      resp = repairResp;

      const stillIncomplete =
        resp.incomplete === true ||
        (Array.isArray(resp.missingPaths) && resp.missingPaths.length > 0) ||
        (typeof resp.workspaceManifestHash === 'string' &&
          resp.workspaceManifestHash.length > 0 &&
          resp.workspaceManifestHash !== scan.manifestHash);
      if (stillIncomplete) {
        this.lastConfirmedManifestHash = null;
        this.lastSyncedFileHashes.clear();
        throw new RemoteNodeProtocolError(
          'Remote workspace sync remained incomplete after repair pass.',
          'WORKSPACE_SYNC_INCOMPLETE',
        );
      }
    }

    this.lastConfirmedManifestHash = scan.manifestHash;
    const nextHashes = new Map<string, string>();
    for (const entry of scan.manifest) {
      nextHashes.set(entry.path, entry.sha256);
    }
    this.lastSyncedFileHashes = nextHashes;

    return {
      synced: true,
      manifestHash: resp.workspaceManifestHash || scan.manifestHash,
      writtenCount: totalWritten,
      deletedCount: totalDeleted,
    };
  }

  private async runExclusive<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(key);
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    this.queues.set(key, pending);
    try {
      if (previous) await previous;
      this.assertUsable();
      return await fn();
    } finally {
      release();
      if (this.queues.get(key) === pending) this.queues.delete(key);
    }
  }

  async ensureSession(
    chatKey: string,
    requestedModel?: string,
    options?: AcpEnsureSessionOptions & {
      forceNew?: boolean;
      toolReadScopeDir?: string | null;
      toolReadAllowManagedSkills?: boolean;
    },
  ): Promise<AcpEnsureSessionResult> {
    this.assertUsable();
    const key = normalizeAcpChatKey(chatKey);
    if (!key) {
      throw new RemoteNodeProtocolError('ensureSession requires valid chatKey', 'ACP_BAD_ARGUMENT');
    }
    return this.runExclusive(key, () =>
      this.ensureSessionLocked(key, requestedModel, options));
  }

  private async ensureSessionLocked(
    chatKey: string,
    requestedModel?: string,
    options?: AcpEnsureSessionOptions & {
      forceNew?: boolean;
      toolReadScopeDir?: string | null;
      toolReadAllowManagedSkills?: boolean;
    },
  ): Promise<AcpEnsureSessionResult> {
    this.assertUsable();
    const key = normalizeAcpChatKey(chatKey);
    if (!key) {
      throw new RemoteNodeProtocolError('ensureSession requires valid chatKey', 'ACP_BAD_ARGUMENT');
    }

    const systemPromptAppend = options?.systemPromptAppend ?? this.customSystemPromptAppend;
    const toolGuardrailMode = options?.toolGuardrailMode ?? this.toolGuardrailMode;
    await this.ensureHandshake();
    const syncOutcome = await this.syncWorkspace(false, { chatKey: key });

    const existing = this.sessions.get(key);
    const cachedEffectiveTier =
      this.lastPromptProfile?.supported === true ? this.lastPromptProfile.effectiveTier : null;
    const bindingMismatch = Boolean(
      existing &&
      cachedEffectiveTier &&
      !doesSessionPromptBindingMatch(existing.promptBinding, cachedEffectiveTier, toolGuardrailMode),
    );
    if (options?.expectedSessionId && bindingMismatch) {
      throw new RemoteNodeProtocolError(
        '节点提示词档位或工具模式已变更，当前会话已失效，请重新发送以新建会话。',
        'REMOTE_NODE_PROFILE_CHANGED',
      );
    }
    let forceNewNow = options?.forceNew === true || (!options?.expectedSessionId && bindingMismatch);
    const deriveExpected = (forceNewFlag: boolean): string | undefined =>
      options?.expectedSessionId ||
      (this.nodeId === 'local' && !forceNewFlag ? existing?.sessionId : undefined);
    let expectedSessionId = deriveExpected(forceNewNow);
    const normalizedReqModel = normalizeAcpModelId(requestedModel);
    const desiredModel =
      options?.switchModel === false
        ? existing?.modelId || normalizedReqModel || this.selectedModel
        : normalizedReqModel || existing?.modelId || this.selectedModel;

    const sendEnsure = async (
      forceNewFlag: boolean,
      expId: string | undefined,
    ): Promise<RemoteEnsureSessionResponse> => {
      const reqBody: RemoteEnsureSessionRequest = {
        chatKey: key,
        ...(expId ? { expectedSessionId: expId } : {}),
        ...(existing?.sessionId && !forceNewFlag ? { sessionId: existing.sessionId } : {}),
        ...(desiredModel ? { modelId: desiredModel } : {}),
        ...(systemPromptAppend || options?.systemPromptAppend !== undefined ? { systemPromptAppend } : {}),
        toolGuardrailMode,
        ...(options?.toolReadScopeDir !== undefined ? { toolReadScopeDir: options.toolReadScopeDir } : {}),
        ...(options?.toolReadAllowManagedSkills !== undefined
          ? { toolReadAllowManagedSkills: options.toolReadAllowManagedSkills }
          : {}),
        ...(forceNewFlag ? { forceNew: true } : {}),
      };
      return this.requestJson<RemoteEnsureSessionResponse>(
        'POST',
        '/node/v1/sessions/ensure',
        reqBody,
      );
    };

    let resp: RemoteEnsureSessionResponse;
    try {
      resp = await sendEnsure(forceNewNow, expectedSessionId);
    } catch (error) {
      // 若另一客户端刚刚切换了节点档位导致本地缓存滞后且本次未显式锁 expectedSessionId，则刷新并自动重建一次。
      if (
        !options?.expectedSessionId &&
        !forceNewNow &&
        error instanceof RemoteNodeProtocolError &&
        error.code === 'REMOTE_NODE_PROFILE_CHANGED'
      ) {
        forceNewNow = true;
        expectedSessionId = undefined;
        resp = await sendEnsure(true, undefined);
      } else {
        throw error;
      }
    }

    // Fix 07: Detect remote workspace wipe/drift even when local files had 0 changes!
    if (
      this.workspaceDir &&
      typeof resp.workspaceManifestHash === 'string' &&
      syncOutcome.manifestHash &&
      resp.workspaceManifestHash !== syncOutcome.manifestHash
    ) {
      this.lastConfirmedManifestHash = null;
      this.lastSyncedFileHashes.clear();
      await this.syncWorkspace(true, { chatKey: key });
      if (resp.recreated && !expectedSessionId) {
        resp = await sendEnsure(true, undefined);
      }
    }

    if (resp.promptProfile) {
      const normalizedProfile = normalizeNodePromptProfileSnapshot(resp.promptProfile);
      if (normalizedProfile) {
        this.setCachedPromptProfileMonotonic(normalizedProfile);
      }
    }

    const sessionId = normalizeAcpSessionId(resp.sessionId);
    // Older nodes may ignore expectedSessionId. Reject before replacing the bucket.
    if (expectedSessionId && (resp.recreated || sessionId !== expectedSessionId)) {
      throw new RemoteNodeProtocolError('远端会话恢复失败，请重新发送。', 'REMOTE_NODE_SESSION_LOST');
    }
    if (!sessionId) {
      throw new RemoteNodeProtocolError(
        'Remote node returned invalid sessionId.',
        'REMOTE_NODE_UNREACHABLE',
      );
    }
    const effectiveModel = normalizeAcpModelId(resp.modelId) || desiredModel || this.selectedModel;
    const now = Date.now();
    const record: AcpSessionRecord = existing
      ? {
          ...existing,
          sessionId,
          modelId: effectiveModel,
          title: options?.title?.trim() || existing.title || key,
          updatedAt: now,
          ...(resp.promptBinding ? { promptBinding: resp.promptBinding } : {}),
        }
      : {
          sessionId,
          modelId: effectiveModel,
          title: options?.title?.trim() || key,
          createdAt: now,
          updatedAt: now,
          lastUsage: null,
          lastContextUsage: null,
          ...(resp.promptBinding ? { promptBinding: resp.promptBinding } : {}),
        };
    this.sessions.set(key, record);
    this.loadedSessions.add(key);
    this.connected = true;
    this.persistSessions();

    return {
      sessionId,
      modelId: effectiveModel,
      resumed: resp.resumed === true,
      recreated: resp.recreated === true,
      ...(resp.effectivePromptProfile ? { effectivePromptProfile: resp.effectivePromptProfile } : {}),
      ...(resp.promptProfile ? { promptProfileRevision: resp.promptProfile.revision } : {}),
      ...(resp.promptBinding ? { promptBinding: resp.promptBinding } : {}),
    };
  }

  private readLocalTailDispatchFallback(sessionId: string): string | undefined {
    if (!this.workspaceDir) return undefined;
    try {
      const filePath = getTailDispatchFilePath(this.workspaceDir, sessionId);
      if (!fs.existsSync(filePath)) return undefined;
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const text = typeof parsed?.text === 'string' ? parsed.text : '';
      return text.trim().length > 0 ? text : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * 可靠取消重试：首次立即调用，失败时按指数退避（默认 `200ms / 600ms / 1500ms`）最多重试 3 次。
   */
  async cancelTurnWithRetry(turnId: string): Promise<boolean> {
    const encodedTurnId = encodeURIComponent(turnId);
    const maxAttempts = 1 + this.cancelRetryDelaysMs.length;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (attempt > 0) {
        const delayMs = this.cancelRetryDelaysMs[attempt - 1] ?? 200;
        await sleep(delayMs);
      }
      if (this.disposed) {
        return false;
      }
      try {
        await this.requestJson<RemoteTurnCancelResponse>(
          'POST',
          `/node/v1/turns/${encodedTurnId}/cancel`,
          {},
          Math.min(this.requestTimeoutMs, 5_000),
        );
        return true;
      } catch {
        this.logger(
          'warn',
          `remote cancel attempt=${attempt + 1}/${maxAttempts} node=${this.nodeId} failed`,
        );
      }
    }
    return false;
  }

  async promptStream(options: RemoteAcpPromptStreamOptions): Promise<AcpPromptResult> {
    this.assertUsable();
    const key = normalizeAcpChatKey(options?.chatKey);
    if (!key) {
      throw new RemoteNodeProtocolError('promptStream requires valid chatKey', 'ACP_BAD_ARGUMENT');
    }
    const promptText = typeof options?.text === 'string' ? options.text : '';
    if (!promptText) {
      throw new RemoteNodeProtocolError('promptStream requires non-empty text', 'ACP_BAD_ARGUMENT');
    }

    if (options.abortSignal?.aborted) return this.cancelledPrompt(key);
    return this.runExclusive(key, () => this.promptLocked(key, promptText, options));
  }

  private cancelledPrompt(key: string, ensured?: AcpEnsureSessionResult): AcpPromptResult {
    return {
      text: '', thought: '', cancelled: true, stopReason: 'cancelled', notSent: true,
      sessionId: ensured?.sessionId ?? this.sessions.get(key)?.sessionId ?? '',
      modelId: ensured?.modelId ?? this.sessions.get(key)?.modelId ?? this.selectedModel,
      recreated: ensured?.recreated ?? false,
    };
  }

  private async promptLocked(key: string, promptText: string, options: RemoteAcpPromptStreamOptions): Promise<AcpPromptResult> {
    if (options.abortSignal?.aborted) return this.cancelledPrompt(key);
    const ensured = await this.ensureSessionLocked(key, options.modelId, {
      toolGuardrailMode: options.toolGuardrailMode,
      systemPromptAppend: options.systemPromptAppend,
      expectedSessionId: options.expectedSessionId,
      switchModel: options.switchModel,
      title: options.title,
      forceNew: options.forceNew,
      toolReadScopeDir: options.toolReadScopeDir,
      toolReadAllowManagedSkills: options.toolReadAllowManagedSkills,
    });

    if (options.abortSignal?.aborted) return this.cancelledPrompt(key, ensured);

    const tailDispatchText =
      typeof options.tailDispatchText === 'string' && options.tailDispatchText.trim().length > 0
        ? options.tailDispatchText
        : this.readLocalTailDispatchFallback(ensured.sessionId);

    const turnId = crypto.randomUUID();
    const reqBody: RemoteTurnPromptRequest = {
      turnId,
      sessionId: ensured.sessionId,
      expectedSessionId: ensured.sessionId,
      text: promptText,
      modelId: ensured.modelId,
      ...(tailDispatchText ? { tailDispatchText } : {}),
      ...(options.toolGuardrailMode !== undefined ? { toolGuardrailMode: options.toolGuardrailMode } : {}),
      ...(options.toolReadScopeDir !== undefined ? { toolReadScopeDir: options.toolReadScopeDir } : {}),
      ...(options.toolReadAllowManagedSkills !== undefined
        ? { toolReadAllowManagedSkills: options.toolReadAllowManagedSkills }
        : {}),
    };

    this.busyChats.add(key);
    try {
      const targetUrl = this.resolveValidatedTargetUrl('/node/v1/turns/prompt');
      const ca = this.loadCustomCaIfNeeded(targetUrl);
      const payload = JSON.stringify(reqBody);
      const headers = this.buildHeaders({
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': String(Buffer.byteLength(payload, 'utf8')),
        Accept: 'text/event-stream',
      });

      const result = await new Promise<AcpPromptResult>((resolve, reject) => {
        let settled = false;
        let accumulatedText = '';
        let accumulatedThought = '';
        let streamedContextUsage: AcpContextUsage | null = null;
        let abortTriggered = false;
        let abortTimer: NodeJS.Timeout | undefined;
        let streamedTurnUsage: AcpUsageStats | undefined;
        let sseBuffer = '';
        let frameBytes = 0;
        let turnBytes = 0;
        let response: http.IncomingMessage | undefined;

        const finishResolve = (resVal: AcpPromptResult): void => {
          if (settled) return;
          settled = true;
          cleanupListeners();
          resolve(resVal);
        };

        const finishReject = (err: unknown): void => {
          if (settled) return;
          if (abortTriggered) return finishCancelled();
          settled = true;
          cleanupListeners();
          reject(err);
        };

        const isHttps = targetUrl.protocol === 'https:';
        const req = isHttps
          ? https.request(
              targetUrl,
              {
                method: 'POST',
                headers,
                lookup: this.checkedLookup, agent: false,
                rejectUnauthorized: true,
                ...(ca ? { ca } : {}),
              },
              onResponse,
            )
          : http.request(
              targetUrl,
              {
                method: 'POST',
                headers,
                lookup: this.checkedLookup, agent: false,
              },
              onResponse,
            );

        req.on('error', (err) => {
          finishReject(mapNetworkError(err));
        });
        this.activeRequests.add(req);

        const finishCancelled = (): void => finishResolve({
          text: accumulatedText,
          thought: accumulatedThought,
          stopReason: 'cancelled',
          sessionId: ensured.sessionId,
          modelId: ensured.modelId,
          recreated: ensured.recreated,
          cancelled: true,
          ...(streamedTurnUsage ? { usage: streamedTurnUsage } : {}),
          ...(streamedContextUsage ? { contextUsage: streamedContextUsage } : {}),
        });

        const onAbort = (): void => {
          if (abortTriggered || settled) return;
          abortTriggered = true;
          // 停止输出，保留 SSE 接收上游结算，取消请求独立重试。
          abortTimer = setTimeout(finishCancelled, this.abortGraceMs);
          void this.cancelTurnWithRetry(turnId).catch(() => false);
        };

        const cleanupListeners = (): void => {
          clearTimeout(abortTimer);
          this.activeRequests.delete(req);
          if (response && !response.destroyed) response.destroy();
          if (!req.destroyed) req.destroy();
          if (options.abortSignal) {
            try {
              options.abortSignal.removeEventListener('abort', onAbort);
            } catch {
              // Ignore listener cleanup errors
            }
          }
        };

        if (options.abortSignal) {
          if (options.abortSignal.aborted) {
            abortTriggered = true;
            req.destroy();
            finishResolve(this.cancelledPrompt(key, ensured));
            return;
          }
          options.abortSignal.addEventListener('abort', onAbort, { once: true });
        }

        req.setTimeout(this.promptTimeoutMs, () => {
          req.destroy(
            new RemoteNodeProtocolError(
              'Remote node turn stream timed out.',
              'REMOTE_NODE_TIMEOUT',
            ),
          );
        });

        const handleSseEvent = (ev: RemoteTurnSseEvent): void => {
          if (abortTriggered && (ev.type === 'thought' || ev.type === 'content')) return;
          if ((ev.type === 'thought' || ev.type === 'content') && typeof ev.text === 'string') {
            turnBytes += Buffer.byteLength(ev.text);
            if (turnBytes > this.maxTurnBytes) {
              finishReject(oversizedResponse(this.maxTurnBytes));
              return;
            }
          }
          if (ev.type === 'thought') {
            if (typeof ev.text === 'string' && ev.text.length > 0) {
              accumulatedThought += ev.text;
              try {
                options.onThoughtDelta?.(ev.text);
              } catch {
                // Callback errors must never break streaming
              }
            }
            return;
          }

          if (ev.type === 'content') {
            if (typeof ev.text === 'string' && ev.text.length > 0) {
              accumulatedText += ev.text;
              try {
                options.onContentDelta?.(ev.text);
              } catch {
                // Callback errors must never break streaming
              }
            }
            return;
          }

          if (ev.type === 'usage') {
            streamedTurnUsage = normalizeAcpUsageStats(ev.turnUsage) ?? streamedTurnUsage;
            const normalized = normalizeAcpContextUsage(ev.contextUsage);
            if (normalized) {
              streamedContextUsage = normalized;
              const live = this.sessions.get(key);
              if (live) live.lastContextUsage = normalized;
              try {
                options.onUsageUpdate?.(normalized);
              } catch {
                // Callback errors must never break streaming
              }
            }
            return;
          }

          if (ev.type === 'error') {
            finishReject(
              new RemoteNodeProtocolError(
                ev.message || 'Remote node turn failed',
                ev.code || 'REMOTE_NODE_UNREACHABLE',
                {
                  rpcCode: ev.rpcCode,
                  upstreamCode: ev.upstreamCode,
                },
              ),
            );
            return;
          }

          if (ev.type === 'done') {
            const usage = normalizeAcpUsageStats(ev.usage) ?? streamedTurnUsage;
            const finalContextUsage =
              normalizeAcpContextUsage(ev.contextUsage) ?? streamedContextUsage ?? undefined;
            const cancelled = abortTriggered || ev.cancelled === true || ev.stopReason === 'cancelled';

            const record = this.sessions.get(key);
            if (record) {
              record.updatedAt = Date.now();
              if (usage && !cancelled && !options.intermediateChunk) record.lastUsage = usage;
              if (finalContextUsage) record.lastContextUsage = finalContextUsage;
              this.persistSessions();
            }

            finishResolve({
              text: accumulatedText,
              thought: accumulatedThought,
              stopReason: cancelled ? 'cancelled' : ev.stopReason || 'end_turn',
              sessionId: normalizeAcpSessionId(ev.sessionId) || ensured.sessionId,
              modelId: normalizeAcpModelId(ev.modelId) || ensured.modelId,
              recreated: ensured.recreated,
              ...(usage ? { usage } : {}),
              ...(finalContextUsage ? { contextUsage: finalContextUsage } : {}),
              ...(cancelled ? { cancelled: true } : {}),
              ...(typeof ev.ttftMs === 'number' ? { ttftMs: ev.ttftMs } : {}),
              ...(typeof ev.generationMs === 'number' ? { generationMs: ev.generationMs } : {}),
              ...(typeof ev.elapsedMs === 'number' ? { elapsedMs: ev.elapsedMs } : {}),
            });
          }
        };

        const processSseFrame = (frame: string): void => {
          const lines = frame.split(/\r?\n/);
          const dataLines: string[] = [];
          for (const rawLine of lines) {
            if (!rawLine || rawLine.startsWith(':')) {
              continue;
            }
            if (rawLine.startsWith('data:')) {
              dataLines.push(rawLine.slice(5).trimStart());
            }
          }
          if (dataLines.length === 0) return;
          const jsonText = dataLines.join('\n').trim();
          if (!jsonText) return;
          let parsed: unknown;
          try {
            parsed = JSON.parse(jsonText);
          } catch {
            return;
          }
          if (parsed && typeof parsed === 'object' && 'type' in parsed) {
            handleSseEvent(parsed as RemoteTurnSseEvent);
          }
        };

        const maxErrorBytes = this.maxErrorBytes;
        const maxSseFrameBytes = this.maxSseFrameBytes;
        function onResponse(res: http.IncomingMessage): void {
          if (settled) { res.destroy(); return; }
          response = res;
          const statusCode = res.statusCode ?? 0;
          if (REDIRECT_STATUS_CODES.has(statusCode)) {
            res.resume();
            res.destroy();
            finishReject(
              new RemoteNodeProtocolError(
                'Remote node redirect is blocked for SSRF protection.',
                'REMOTE_NODE_UNREACHABLE',
              ),
            );
            return;
          }

          if (statusCode < 200 || statusCode >= 300) {
            const errChunks: Buffer[] = [];
            let bytes = 0;
            res.on('data', (chunk: Buffer | string) => {
              if (settled) return;
              bytes += Buffer.byteLength(chunk);
              if (bytes > maxErrorBytes) {
                finishReject(oversizedResponse(maxErrorBytes));
                return;
              }
              errChunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk);
            });
            res.on('end', () => {
              const raw = Buffer.concat(errChunks).toString('utf8');
              finishReject(mapHttpError(statusCode, raw));
            });
            res.on('error', (err) => {
              finishReject(mapNetworkError(err));
            });
            return;
          }

          res.setEncoding('utf8');
          res.on('data', (chunk: string) => {
            if (settled) return;
            // Scan only new data plus a potentially split CRLF separator.
            const separator = /\r?\n\r?\n/g;
            separator.lastIndex = Math.max(0, sseBuffer.length - 3);
            sseBuffer += chunk;
            frameBytes += Buffer.byteLength(chunk);
            let match: RegExpExecArray | null;
            while (!settled && (match = separator.exec(sseBuffer))) {
              const frame = sseBuffer.slice(0, match.index);
              if (Buffer.byteLength(frame) > maxSseFrameBytes) {
                sseBuffer = '';
                finishReject(oversizedResponse(maxSseFrameBytes));
                return;
              }
              sseBuffer = sseBuffer.slice(separator.lastIndex);
              separator.lastIndex = 0;
              frameBytes = Buffer.byteLength(sseBuffer);
              processSseFrame(frame);
            }
            if (!settled && frameBytes > maxSseFrameBytes) {
              const tail = /\r?\n\r?$|\r$/.exec(sseBuffer.slice(-3))?.[0] ?? '';
              if (frameBytes - tail.length > maxSseFrameBytes) {
                sseBuffer = '';
                finishReject(oversizedResponse(maxSseFrameBytes));
              }
            }
          });

          res.on('error', (err) => {
            if (settled) return;
            finishReject(
              new RemoteNodeProtocolError(
                'Remote node SSE stream interrupted.',
                'REMOTE_NODE_STREAM_DROPPED',
              ),
            );
            void err;
          });

          res.on('end', () => {
            if (settled) return;
            if (sseBuffer.trim().length > 0) {
              if (frameBytes > maxSseFrameBytes) {
                finishReject(oversizedResponse(maxSseFrameBytes));
                return;
              }
              processSseFrame(sseBuffer);
              sseBuffer = '';
            }
            if (settled) return;
            if (abortTriggered) return finishCancelled();
            finishReject(
              new RemoteNodeProtocolError(
                'Remote node SSE stream ended unexpectedly before done event.',
                'REMOTE_NODE_STREAM_DROPPED',
              ),
            );
          });

          res.on('close', () => {
            if (settled) return;
            if (abortTriggered) return finishCancelled();
            if (!res.complete) {
              finishReject(
                new RemoteNodeProtocolError(
                  'Remote node SSE connection closed unexpectedly.',
                  'REMOTE_NODE_STREAM_DROPPED',
                ),
              );
            }
          });
        }

        req.write(payload);
        req.end();
      });

      if (result.sessionId !== ensured.sessionId) {
        throw new RemoteNodeProtocolError('远端会话已更换，请重新发送。', 'REMOTE_NODE_SESSION_LOST');
      }
      return result;
    } finally {
      this.busyChats.delete(key);
    }
  }

  async getAvailableModels(forceRefresh = false): Promise<AcpModelInfo[]> {
    this.assertUsable();
    if (!forceRefresh && this.cachedModels.length > 0) {
      return [...this.cachedModels];
    }
    if (!forceRefresh && this.modelsInFlight && this.modelsInFlightSequence === this.modelRequestSequence) {
      return this.modelsInFlight.then((list) => [...list]);
    }
    const sequence = ++this.modelRequestSequence;
    const task = (async () => {
      await this.ensureHandshake();
      if (sequence !== this.modelRequestSequence) return [];
      const resp = await this.requestJson<RemoteNodeModelsResponse>(
        'GET', '/node/v1/models', undefined, DEFAULT_REMOTE_MODELS_TIMEOUT_MS,
      );
      const normalized = normalizeAcpModelInfoList(resp.models);
      if (sequence !== this.modelRequestSequence) return [];
      this.cachedModels = normalized;
      this.connected = true;
      return [...normalized];
    })();
    this.modelsInFlightSequence = sequence;
    this.modelsInFlight = task;
    try {
      return await task;
    } finally {
      if (this.modelsInFlight === task) this.modelsInFlight = null;
    }
  }

  async refreshOfficialQuota(options?: { bypassCooldown?: boolean; minIntervalMs?: number }): Promise<RemoteNodeQuotaRefreshResponse> {
    this.assertUsable();
    await this.ensureHandshake();
    return this.requestJson<RemoteNodeQuotaRefreshResponse>('POST', '/node/v1/quota/refresh', options ?? {}, DEFAULT_REMOTE_QUOTA_TIMEOUT_MS);
  }

  async reconnect(): Promise<boolean> {
    const result = await this.reconnectWithStatus();
    return result.ok && result.reconnected;
  }

  async reconnectWithStatus(): Promise<RemoteReconnectResponse> {
    this.assertUsable();
    const result = await this.requestJson<RemoteReconnectResponse>('POST', '/node/v1/reconnect', {});
    this.handshakeVerified = false;
    this.lastConfirmedManifestHash = null;
    this.lastSyncedFileHashes.clear();
    this.invalidateAccountCaches();
    this.connected = result.ok && result.reconnected;
    return result;
  }

  async fetchTranscript(sessionId: string): Promise<RemoteTranscriptResponse> {
    this.assertUsable();
    await this.ensureHandshake();
    const safeId = encodeURIComponent(sessionId);
    return this.requestJson<RemoteTranscriptResponse>('GET', `/node/v1/transcript/${safeId}`);
  }

  async resetSession(chatKey: string, requestedModel?: string): Promise<void> {
    this.assertUsable();
    const key = normalizeAcpChatKey(chatKey);
    if (!key) return;
    await this.runExclusive(key, async () => {
      const sessionId = this.sessions.get(key)?.sessionId;
      this.sessions.delete(key);
      this.loadedSessions.delete(key);
      const normalized = normalizeAcpModelId(requestedModel);
      if (normalized) this.selectedModel = normalized;
      this.persistSessions();
      if (sessionId) {
        try {
          await this.requestJson('POST', '/node/v1/sessions/close', { sessionId, chatKey: key },
            Math.min(this.requestTimeoutMs, 3000));
        } catch {
          // Older or offline nodes cannot close. Never restore the discarded mapping.
        }
      }
    });
  }

  setGlobalModel(modelId: string): string {
    const normalized = normalizeAcpModelId(modelId);
    if (normalized) {
      this.selectedModel = normalized;
      this.persistSessions();
    }
    return this.selectedModel;
  }

  getSelectedModel(): string {
    return this.selectedModel;
  }

  setCustomSystemPromptAppend(customAppend: string): void {
    this.customSystemPromptAppend = typeof customAppend === 'string' ? customAppend : '';
  }

  setToolGuardrailMode(mode: NarrativeToolGuardrailMode): void {
    this.toolGuardrailMode = mode;
  }

  getLastHealth(): RemoteNodeHealthResponse | null {
    return this.lastHealth ? { ...this.lastHealth } : null;
  }

  getSessionStatus(chatKey: string): AcpSessionStatus | null {
    const key = normalizeAcpChatKey(chatKey);
    if (!key) return null;
    const rec = this.sessions.get(key);
    if (!rec) return null;
    return {
      chatKey: key,
      sessionId: rec.sessionId,
      modelId: rec.modelId,
      title: rec.title,
      createdAt: rec.createdAt,
      updatedAt: rec.updatedAt,
      lastUsage: rec.lastUsage,
      lastContextUsage: rec.lastContextUsage ?? null,
      loaded: this.loadedSessions.has(key),
      busy: this.busyChats.has(key),
    };
  }

  listSessionRecords(): AcpSessionRecord[] {
    return Array.from(this.sessions.values()).map((rec) => ({ ...rec }));
  }

  getStatus(chatKey?: string): AcpDriverStatus {
    const key = normalizeAcpChatKey(chatKey);
    return {
      connected: this.connected && !this.disposed,
      totalSessions: this.sessions.size,
      loadedSessions: this.loadedSessions.size,
      busyChats: this.busyChats.size,
      selectedModel: this.selectedModel,
      availableModels: [...this.cachedModels],
      session: key ? this.getSessionStatus(key) : null,
    };
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.invalidateAccountCaches();
    this.connected = false;
    for (const req of [...this.activeRequests]) {
      try {
        req.destroy();
      } catch {
        // Ignore cleanup errors
      }
    }
    this.activeRequests.clear();
    this.busyChats.clear();
  }
}
