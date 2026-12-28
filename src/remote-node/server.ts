import { estimatePromptTextTokens } from '../shared/token-estimator.js';
import { isTransientResumeError } from '../acp-driver/session-manager.js';
import {
  ACP_AUTH_MESSAGES,
  AcpAuthManager,
  checkOfficialAuthStatus,
  type OfficialAuthCliStatus,
  type AcpAuthManagerOptions,
} from '../st-server-plugin/acp-auth-manager.js';
import type { AcpAuthStatusResponse } from '../shared/protocol.js';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import {
  ACP_NARRATIVE_AGENT_NAME,
  HEADLESS_CLI_APP_DATA_DIR,
  LEGACY_ACP_GEMINI_DIR,
  hasAgyAuthFile,
  isSameFilesystemPath,
  AcpClient,
  AcpProtocolError,
  DEFAULT_ACP_MODEL_ID,
  composeNarrativeSystemPromptAppend,
  createDefaultAcpLogger,
  buildNarrativeAgentMarkdown,
  getWorkspaceNarrativeAgentPath,
  removeWorkspaceNarrativeAgent,
  syncWorkspaceNarrativeAgent,
  withNarrativeAgentLock,
  writeToolReadGrant,
  cleanupStaleToolReadGrants,
  resolvePromptLibraryScopeDirName,
  normalizeAcpChatKey,
  normalizeAcpModelId,
  normalizeAcpSessionId,
  resolveAcpCliDirConfig,
  resolveAcpGeminiRootDir,
  resolveDefaultAcpAppDataDirName,
} from '../acp-driver/index.js';
import {
  NODE_PROMPT_PROFILE_CAPABILITY_VERSION,
  NODE_PROMPT_PROFILE_FILE_NAME,
  buildNodePromptProfileSnapshot,
  createSessionPromptBinding,
  defaultNodePromptProfileRecord,
  doesSessionPromptBindingMatch,
  doesSessionReadPolicyMatch,
  normalizeNodePromptProfileRecord,
  normalizeSessionPromptBinding,
  shouldOmitBuiltinSystemPromptGuardrail,
  usesCustomNarrativeAgent,
  validateAndApplyNodePromptProfileUpdate,
  type AcpPromptProfileDegradedReason,
  type NodePromptProfileRecord,
  type NodePromptProfileSnapshot,
  type SessionPromptBinding,
} from '../shared/prompt-profile.js';
import type {
  AcpLogger,
  AcpModelInfo,
  AcpTransport,
  NarrativeToolGuardrailMode,
} from '../acp-driver/index.js';
import type { OfficialQuotaSnapshot } from '../shared/protocol.js';
import {
  REMOTE_NODE_CLIENT_ID_HEADER,
  REMOTE_NODE_DEFAULT_HOST,
  REMOTE_NODE_DEFAULT_PORT,
  REMOTE_NODE_DISCONNECT_GRACE_MS,
  REMOTE_NODE_MIN_CLIENT_PROTOCOL,
  REMOTE_NODE_PROTOCOL_HEADER,
  REMOTE_NODE_PROTOCOL_VERSION,
  REMOTE_NODE_SESSION_LOCK_WAIT_MS,
  REMOTE_NODE_SSE_KEEPALIVE_MS,
  checkProtocolCompatibility,
  normalizeClientInstanceId,
} from '../shared/remote-node-protocol.js';
import { buildRemoteNodePairingExport, normalizePairingEndpoint } from './pair-meta.js';
import type {
  RemoteEnsureSessionRequest,
  RemoteEnsureSessionResponse,
  RemoteNodeAuthState,
  RemoteNodeCapabilities,
  RemoteNodeHealthResponse,
  RemoteNodeModelsResponse,
  RemoteNodeQuotaRefreshResponse,
  RemoteNodeRestartResponse,
  RemoteReconnectResponse,
  RemoteTranscriptResponse,
  RemoteTurnCancelResponse,
  RemoteTurnPromptRequest,
  RemoteTurnSseEvent,
  RemoteWorkspaceSyncRequest,
  RemoteWorkspaceSyncResponse,
} from '../shared/remote-node-protocol.js';
import {
  MIN_RECOMMENDED_AGY_VERSION, PLUGIN_COMMIT, PLUGIN_VERSION, isAgyVersionOutdated,
} from '../shared/version.js';
import {
  UpdateError, checkRemoteRepoLatest, detectUpdateMode, getUpdateState,
  normalizeRuntimePlatform, probeAgyVersion, readBuildMeta, runAgyCliUpgrade,
  runRemoteNodeUpdate, scheduleSelfRestart, type RestartOptions, type UpdateDeps,
} from '../shared/update-core.js';
import {
  isValidAcpSessionId,
  readAcpTranscriptTurns,
  resolveAcpSessionIdPrefix,
  resolveAcpAppDataDir,
  resolveAcpTranscriptPath,
} from '../st-server-plugin/acp-prompt-inspector.js';
import {
  OFFICIAL_QUOTA_COOLDOWN_MS,
  describeQuotaError,
  execOfficialQuotaCli,
  parseAgyUsageTsv,
} from '../st-server-plugin/acp-usage-ledger.js';
import {
  AuthRateLimiter,
  extractBearerToken,
  verifyBearerSecret,
} from './auth-rate-limit.js';
import type { AuthRateLimiterOptions } from './auth-rate-limit.js';
import { TT_BRIDGE_DIR_NAME, createTtBridge, embeddedHostOnlyRoutes } from './tt-bridge.js';
import { secureTtTransport, getIp as extractClientIp } from './tt-auth.js';
import { writeJsonAtomicSync } from '../shared/atomic-fs.js';
import { TtOwnershipIndex, type SessionOwner } from './tt-owners.js';
import type { TtBridge } from './tt-bridge.js';
import type { AcpFallbackModels } from '../st-server-plugin/acp-handler.js';
import {
  WorkspaceSyncError,
  computeClientWorkspaceManifestHash,
  ensureClientWorkspace,
  syncClientWorkspace,
  withClientTailDispatch,
} from './workspace-sync.js';

const REMOTE_LOGIN_GRACE_MS = 30_000;
const DEFAULT_MODELS_CACHE_TTL_MS = 5 * 60_000;
const DEFAULT_MAX_BODY_BYTES = 10 * 1024 * 1024;
const MAX_TURN_ID_LENGTH = 128;
export const MAX_SESSION_OWNERS = 2048;

const TURN_CANCEL_PATH_RE = /^\/node\/v1\/turns\/([^/]+)\/cancel$/;
const TRANSCRIPT_PATH_RE = /^\/node\/v1\/transcript\/([^/]+)$/;

export interface ResolveRemoteCliAppDataDirOptions {
  appDataDir?: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  homeDir?: string;
  geminiDir?: string;
}

/**
 * Resolve the `--app-data-dir` CLI flag value forwarded to `agy acp` / `agy -p "/usage"`.
 *
 * Delegates to the shared driver resolver {@link resolveAcpCliDirConfig} so active-root
 * subdirectories, legacy `.gemini` paths, multi-level subpaths, and symlinked homes all collapse
 * consistently without creating nested directories.
 */
export function resolveRemoteCliAppDataDir(
  options: ResolveRemoteCliAppDataDirOptions = {},
): string | undefined {
  return resolveAcpCliDirConfig(options).appDataDir;
}

export interface RemoteNodeListenerOptions {
  role: 'internal' | 'sharing';
  /** A staged listener accepts no requests until its configuration is committed. */
  isEnabled?: () => boolean;
  pairingDefaults?: () => { name: string; endpoint: string };
  host?: string;
  port?: number;
  secret: string;
  tlsCertPath?: string;
  tlsKeyPath?: string;
  tlsCert?: string;
  tlsKey?: string;
}

export interface RemoteNodeServerOptions extends Omit<RemoteNodeListenerOptions, 'role' | 'isEnabled' | 'pairingDefaults'> {
  dataDir: string;
  appDataDir?: string;
  hostMode?: 'standalone' | 'embedded-st';
  hostWorkspaceDir?: string;
  acpCommand?: string;
  acpArgs?: string[];
  hostAuth?: AcpAuthManager;
  nextSharingSecret?: () => string;
  persistSharingSecret?: (secret: string) => void;
  refreshHostQuota?: (options: { bypassCooldown?: boolean; minIntervalMs?: number }) => Promise<RemoteNodeQuotaRefreshResponse>;
  hostAuthMutating?: () => boolean;
  nodeVersion?: string;
  repoRoot?: string;
  runtimeDistDir?: string;
  env?: NodeJS.ProcessEnv;
  updateDeps?: UpdateDeps;
  checkUpdateFn?: typeof checkRemoteRepoLatest;
  runUpdateFn?: typeof runRemoteNodeUpdate;
  runAgyUpgradeFn?: typeof runAgyCliUpgrade;
  scheduleRestartFn?: (options: RestartOptions) => void;
  probeAgyVersionFn?: typeof probeAgyVersion;
  logger?: AcpLogger;
  transport?: AcpTransport;
  transportFactory?: () => AcpTransport;
  rateLimiter?: AuthRateLimiter;
  rateLimiterOptions?: AuthRateLimiterOptions;
  quotaCooldownMs?: number;
  modelsCacheTtlMs?: number;
  sseKeepAliveMs?: number;
  disconnectGraceMs?: number;
  sessionLockWaitMs?: number;
  maxBodyBytes?: number;
  probeAgyAvailable?: () => boolean | Promise<boolean>;
  authOptions?: Pick<AcpAuthManagerOptions, 'spawnLogin' | 'probeAccountEmailDetailed'>;
  officialAuthCacheTtlMs?: number;
  probeOfficialAuthStatus?: () => Promise<OfficialAuthCliStatus>;
  probeAuthState?: () => RemoteNodeAuthState | Promise<RemoteNodeAuthState>;
  fetchModels?: () => Promise<{ models: AcpModelInfo[]; defaultModelId: string }>;
  execUsageCli?: (options?: { appDataDir: string; geminiDir?: string }) => Promise<string>;
  ttFallbackModels?: () => Promise<AcpFallbackModels>;
  ttProbeCacheTtlMs?: number;
  ttMaxRuntimes?: number;
  onPromptProfileChanged?: (snapshot: NodePromptProfileSnapshot) => void;
  now?: () => number;
}

export interface RemoteNodeServerAddress {
  host: string;
  port: number;
  url: string;
}

export interface RemoteNodeServerHandle {
  server: http.Server | https.Server;
  start(): Promise<RemoteNodeServerAddress>;
  close(): Promise<void>;
  getAddress(): RemoteNodeServerAddress | null;
  getActiveTurnCount(): number;
}

export type RemoteNodeRuntimeOptions = Omit<RemoteNodeServerOptions, keyof RemoteNodeListenerOptions> & {
  hostLanAccess?: import('./tt-bridge.js').TtBridgeHost['hostLanAccess'];
  secret?: string;
};

export interface RemoteNodeRuntimeHandle {
  createListener(options: RemoteNodeListenerOptions): RemoteNodeServerHandle;
  registerHostSessions(ids: readonly string[]): void;
  resetAccount(): Promise<void>;
  refreshOfficialQuota(options?: { bypassCooldown?: boolean; minIntervalMs?: number }): Promise<RemoteNodeQuotaRefreshResponse>;
  getQuotaSnapshot(): OfficialQuotaSnapshot | null;
  releaseTransport(): Promise<void>;
  rotateTtCredentials(secret: string): Promise<void>;
  isBusy(): boolean;
  getActivity(): {
    activeTurns: number;
    activeTtTurns: number;
    activeOperations: number;
    maintenance: boolean;
    busy: boolean;
  };
  close(): Promise<void>;
}

interface ListenerContext extends RemoteNodeListenerOptions {
  address: RemoteNodeServerAddress | null;
  tls: ReturnType<typeof resolveTlsCredentials>;
  limiter: AuthRateLimiter;
}

const HOST_OWNER = 'embedded-st-host';

interface ActiveTurnEntry {
  clientId: string;
  sessionId: string;
  abortController: AbortController;
  cancel: () => void;
}

interface ModelsCacheEntry {
  models: AcpModelInfo[];
  defaultModelId: string;
  fetchedAtMs: number;
}

interface SessionLockWaiter {
  cancelled: boolean;
  timer: ReturnType<typeof setTimeout>;
  resolve: (release: (() => void) | null) => void;
}

interface SessionLockState {
  locked: boolean;
  waiters: SessionLockWaiter[];
}

class SessionMutex {
  private readonly locks = new Map<string, SessionLockState>();

  public acquire(sessionId: string, timeoutMs: number): Promise<(() => void) | null> {
    let state = this.locks.get(sessionId);
    if (!state) {
      state = { locked: false, waiters: [] };
      this.locks.set(sessionId, state);
    }

    if (!state.locked) {
      state.locked = true;
      return Promise.resolve(this.createRelease(sessionId, state));
    }

    if (timeoutMs <= 0) {
      return Promise.resolve(null);
    }

    return new Promise<(() => void) | null>((resolve) => {
      const waiter: SessionLockWaiter = {
        cancelled: false,
        timer: setTimeout(() => {
          waiter.cancelled = true;
          const idx = state.waiters.indexOf(waiter);
          if (idx >= 0) {
            state.waiters.splice(idx, 1);
          }
          resolve(null);
        }, timeoutMs),
        resolve,
      };
      waiter.timer.unref?.();
      state.waiters.push(waiter);
    });
  }

  public clearAll(): void {
    for (const state of this.locks.values()) {
      for (const waiter of state.waiters) {
        waiter.cancelled = true;
        clearTimeout(waiter.timer);
        waiter.resolve(null);
      }
      state.waiters.length = 0;
      state.locked = false;
    }
    this.locks.clear();
  }

  private createRelease(sessionId: string, state: SessionLockState): () => void {
    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;

      while (state.waiters.length > 0) {
        const next = state.waiters.shift();
        if (!next || next.cancelled) {
          continue;
        }
        clearTimeout(next.timer);
        next.resolve(this.createRelease(sessionId, state));
        return;
      }

      state.locked = false;
      if (this.locks.get(sessionId) === state) {
        this.locks.delete(sessionId);
      }
    };
  }
}

class HttpBodyError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  public constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'HttpBodyError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function getHeaderString(req: http.IncomingMessage, headerName: string): string {
  const raw = req.headers[headerName.toLowerCase()];
  if (typeof raw === 'string') {
    return raw;
  }
  if (Array.isArray(raw) && raw.length > 0) {
    return raw[0] ?? '';
  }
  return '';
}

function parseStrictPositiveInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

function sendJson(
  res: http.ServerResponse,
  statusCode: number,
  payload: unknown,
  extraHeaders?: Record<string, string>,
): void {
  if (res.writableEnded) {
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

function writeSseEvent(res: http.ServerResponse, event: RemoteTurnSseEvent): void {
  if (res.writableEnded || res.destroyed) {
    return;
  }
  try {
    res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  } catch {
    // Ignore write errors on closed sockets
  }
}

function readJsonBody(req: http.IncomingMessage, maxBodyBytes: number): Promise<unknown> {
  return new Promise<unknown>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const fail = (err: Error): void => {
      if (settled) {
        return;
      }
      settled = true;
      reject(err);
    };

    req.on('data', (chunk: Buffer | string) => {
      if (settled) {
        return;
      }
      const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
      totalBytes += buf.length;
      if (totalBytes > maxBodyBytes) {
        req.destroy();
        fail(new HttpBodyError(413, 'REMOTE_NODE_PAYLOAD_TOO_LARGE', 'Request body too large'));
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) {
        return;
      }
      settled = true;
      if (totalBytes === 0) {
        resolve({});
        return;
      }
      const raw = Buffer.concat(chunks, totalBytes).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw) as unknown);
      } catch {
        reject(new HttpBodyError(400, 'REMOTE_NODE_INVALID_JSON', 'Invalid JSON request body'));
      }
    });

    req.on('error', () => {
      fail(new HttpBodyError(400, 'REMOTE_NODE_READ_ERROR', 'Failed to read request body'));
    });
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBinaryResolvableInPath(binaryName: string): boolean {
  const pathEnv = process.env['PATH'] ?? '';
  if (!pathEnv) {
    return false;
  }
  const candidates =
    process.platform === 'win32'
      ? [binaryName, `${binaryName}.cmd`, `${binaryName}.exe`, `${binaryName}.bat`]
      : [binaryName];
  const dirs = pathEnv.split(path.delimiter);
  for (const dir of dirs) {
    const trimmed = dir.trim();
    if (!trimmed) {
      continue;
    }
    for (const candidate of candidates) {
      const fullPath = path.join(trimmed, candidate);
      try {
        if (fs.existsSync(fullPath)) {
          return true;
        }
      } catch {
        // Ignore inaccessible PATH entries
      }
    }
  }
  return false;
}

function normalizeGuardrailMode(raw: unknown): NarrativeToolGuardrailMode {
  if (raw === 'none' || raw === 'always' || raw === 'on_demand') {
    return raw;
  }
  return 'none';
}

function transientResumeHttpError(error: unknown): HttpBodyError {
  const info = isRecord(error) ? error : {};
  const code = typeof info.code === 'string' && /^[A-Z0-9_-]{1,64}$/.test(info.code)
    ? info.code : 'REMOTE_NODE_UNREACHABLE';
  const detail = [code, info.upstreamCode, info.message].filter(v => typeof v === 'string').join(' ');
  let status = 502;
  if (/\b429\b|RATE_LIMIT|RESOURCE_EXHAUSTED|QUOTA_EXHAUSTED|TOO_MANY_REQUESTS/i.test(detail)) status = 429;
  else if (/\b401\b|UNAUTHENTICATED|AUTH_REQUIRED|AUTH_FAILED|UNAUTHORIZED|TOKEN_EXPIRED|LOGIN_REQUIRED/i.test(detail)) status = 401;
  else if (/\b(?:408|504)\b|TIMEOUT|TIMED ?OUT|DEADLINE_EXCEEDED/i.test(detail)) status = 504;
  else if (/\b503\b|UNAVAILABLE|OVERLOADED/i.test(detail)) status = 503;
  return new HttpBodyError(status, code, '远端会话暂时无法恢复，请稍后重试。');
}

function sanitizeTurnError(
  err: unknown,
  aborted: boolean,
): { code: string; message: string; rpcCode?: number; upstreamCode?: string } {
  if (aborted) {
    return {
      code: 'REMOTE_NODE_TURN_CANCELLED',
      message: 'Turn cancelled',
    };
  }
  if (err instanceof AcpProtocolError) {
    return {
      code: err.code || 'REMOTE_NODE_ACP_ERROR',
      message: 'ACP protocol error during turn execution',
      ...(err.rpcCode !== undefined ? { rpcCode: err.rpcCode } : {}),
      ...(err.upstreamCode !== undefined ? { upstreamCode: err.upstreamCode } : {}),
    };
  }
  return {
    code: 'REMOTE_NODE_TURN_FAILED',
    message: 'Turn execution failed',
  };
}

function safeDecodePathSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

function resolveTlsCredentials(
  options: RemoteNodeListenerOptions,
): { cert: string; key: string } | null {
  const certInline = typeof options.tlsCert === 'string' ? options.tlsCert.trim() : '';
  const keyInline = typeof options.tlsKey === 'string' ? options.tlsKey.trim() : '';
  const certPath = typeof options.tlsCertPath === 'string' ? options.tlsCertPath.trim() : '';
  const keyPath = typeof options.tlsKeyPath === 'string' ? options.tlsKeyPath.trim() : '';

  const hasCert = Boolean(certInline || certPath);
  const hasKey = Boolean(keyInline || keyPath);

  if (hasCert !== hasKey) {
    throw new Error(
      'Incomplete TLS configuration: both --tls-cert and --tls-key must be provided together.',
    );
  }
  if (!hasCert) {
    return null;
  }

  const cert = certInline || fs.readFileSync(certPath, 'utf8');
  const key = keyInline || fs.readFileSync(keyPath, 'utf8');
  if (!cert.trim() || !key.trim()) {
    throw new Error('TLS certificate and private key must both be non-empty PEM contents.');
  }
  return { cert, key };
}

export function createRemoteNodeServer(options: RemoteNodeServerOptions): RemoteNodeServerHandle {
  if (!options.secret.trim()) throw new Error('RemoteNodeServer requires a non-empty secret');
  const runtime = createRemoteNodeRuntime(options);
  const listener = runtime.createListener({ ...options, role: 'sharing' });
  return { ...listener, close: runtime.close };
}

export function createRemoteNodeRuntime(options: RemoteNodeRuntimeOptions): RemoteNodeRuntimeHandle {
  const embedded = options.hostMode === 'embedded-st';
  // Only requestClientId can assign HOST_OWNER on an embedded listener.
  const hostWorkspace = embedded && options.hostWorkspaceDir ? path.resolve(options.hostWorkspaceDir) : undefined;
  const isHostWorkspace = (id: string) => !!hostWorkspace && id === HOST_OWNER;
  const workspaceFor = (id: string) => {
    if (hostWorkspace && id === HOST_OWNER) {
      fs.mkdirSync(hostWorkspace, { recursive: true });
      return hostWorkspace;
    }
    return ensureClientWorkspace(dataDir, id).workspaceDir;
  };
  const listeners = new Map<RemoteNodeServerHandle, ListenerContext>();
  const requestListeners = new WeakMap<http.ServerResponse, ListenerContext>();
  // A slow upload can finish after another request has replaced its bearer.
  const readAuthorizedBody = async (req: http.IncomingMessage, res: http.ServerResponse, limit: number) => {
    const listener = requestListeners.get(res)!;
    const before = listener.secret;
    const body = await readJsonBody(req, limit);
    if (listener.secret !== before || listener.isEnabled?.() === false) {
      throw new HttpBodyError(401, 'REMOTE_NODE_AUTH_FAILED', 'Unauthorized');
    }
    return body;
  };
  let pendingRequests = 0;
  const dataDir = path.resolve(options.dataDir);
  const nodeVersion = options.nodeVersion ?? PLUGIN_VERSION;
  const deps = options.updateDeps ?? {};
  const env = options.env ?? deps.env ?? process.env;
  const runtimeDistDir = options.runtimeDistDir || env.AGY_REMOTE_NODE_RUNTIME_DIST_DIR ||
    (env.AGY_REMOTE_NODE_DOCKER === '1' ? '/data/runtime-dist' : undefined);
  const updateConfig = {
    ...deps, target: 'remote-node' as const, repoRoot: options.repoRoot, runtimeDistDir,
  };
  // Keep reporting the running build until restart, even after publishing new files.
  const meta = runtimeDistDir && detectUpdateMode(updateConfig).mode === 'docker-hot'
    ? readBuildMeta(runtimeDistDir, deps) : null;
  const currentVersion = meta?.version ?? PLUGIN_VERSION;
  const currentCommit = meta?.commit ?? PLUGIN_COMMIT;
  const bootId = randomUUID();
  const logger = options.logger ?? createDefaultAcpLogger();
  const now = options.now ?? (() => Date.now());
  const rateLimiter =
    options.rateLimiter ??
    new AuthRateLimiter({
      now,
      ...options.rateLimiterOptions,
    });
  const quotaCooldownMs = options.quotaCooldownMs ?? OFFICIAL_QUOTA_COOLDOWN_MS;
  const modelsCacheTtlMs = options.modelsCacheTtlMs ?? DEFAULT_MODELS_CACHE_TTL_MS;
  const sseKeepAliveMs = options.sseKeepAliveMs ?? REMOTE_NODE_SSE_KEEPALIVE_MS;
  const disconnectGraceMs = options.disconnectGraceMs ?? REMOTE_NODE_DISCONNECT_GRACE_MS;
  const sessionLockWaitMs = options.sessionLockWaitMs ?? REMOTE_NODE_SESSION_LOCK_WAIT_MS;
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  const configuredAppDataDir =
    typeof options.appDataDir === 'string' && options.appDataDir.trim().length > 0
      ? options.appDataDir.trim()
      : undefined;
  const resolveRemoteAppDataDir = () => path.resolve(resolveAcpAppDataDir({
    acpAppDataDir: configuredAppDataDir,
  }));
  const resolveRemoteCliConfig = () => resolveAcpCliDirConfig({
    appDataDir: configuredAppDataDir,
  });
  const isOfficialDir = (dir: string) => isSameFilesystemPath(
    dir,
    path.join(
      resolveAcpGeminiRootDir({ geminiDir: LEGACY_ACP_GEMINI_DIR }).rootPath,
      HEADLESS_CLI_APP_DATA_DIR,
    ),
  );
  // Windows / macOS default `.gemini-tavern/antigravity-tavern-acp` shares the OS credential store
  // with `agy login --status` / `agy usage`; an explicit appDataDir (option or env var), Linux
  // isolated dir, or an on-disk token file in a non-official dir represents an isolated account.
  const hasExplicitAppDataDir = () => Boolean(
    configuredAppDataDir || process.env.AGY_TAVERN_ACP_APP_DATA_DIR?.trim(),
  );
  const usesIsolatedAccount = () => {
    const appDataDir = resolveRemoteAppDataDir();
    if (isOfficialDir(appDataDir)) return false;
    return hasExplicitAppDataDir() || process.platform === 'linux' || hasAgyAuthFile(appDataDir);
  };
  const usesOfficialDir = () => !usesIsolatedAccount();
  const execUsageCli = () => {
    const run = options.execUsageCli ?? execOfficialQuotaCli;
    if (!usesIsolatedAccount()) return run(undefined);
    const cliDir = resolveRemoteCliConfig();
    const resolvedRoot = resolveAcpGeminiRootDir({ geminiDir: cliDir.geminiDir });
    const appDataDir = cliDir.appDataDir ??
      resolveDefaultAcpAppDataDirName(undefined, process.platform, resolvedRoot.rootPath);
    const geminiDir = !resolvedRoot.isLegacy && resolvedRoot.rootPath ? resolvedRoot.rootPath : undefined;
    return run({ appDataDir, ...(geminiDir ? { geminiDir } : {}) });
  };

  const agentHostDir = path.join(dataDir, 'acp-agent-host');
  fs.mkdirSync(agentHostDir, { recursive: true });

  /* ---- 节点级官方提示词档位持久化（唯一真相源，默认 official_default） ---- */
  const promptProfileFile = path.join(dataDir, NODE_PROMPT_PROFILE_FILE_NAME);
  const readPersistedPromptProfile = (): NodePromptProfileRecord => {
    try {
      if (!fs.existsSync(promptProfileFile)) return defaultNodePromptProfileRecord();
      const parsed: unknown = JSON.parse(fs.readFileSync(promptProfileFile, 'utf8'));
      return normalizeNodePromptProfileRecord(parsed);
    } catch {
      return defaultNodePromptProfileRecord();
    }
  };
  let promptProfile: NodePromptProfileRecord = readPersistedPromptProfile();
  let profileChanging = false;

  const syncAgentHostNarrativeFile = (tier: NodePromptProfileRecord['tier']): void => {
    if (usesCustomNarrativeAgent(tier)) {
      syncWorkspaceNarrativeAgent(agentHostDir, {
        allowReadFile: false,
        excludeDefaultComponents: tier === 'exclude_default',
      });
    } else {
      removeWorkspaceNarrativeAgent(agentHostDir);
    }
  };
  syncAgentHostNarrativeFile(promptProfile.tier);

  const persistPromptProfile = (next: NodePromptProfileRecord): void => {
    writeJsonAtomicSync(promptProfileFile, next, { mode: 0o600 });
  };

  /* ---- 节点级会话绑定持久化（确保切档与老版本升级后旧会话无法绕过校验） ---- */
  const NODE_SESSION_BINDINGS_FILE = path.join(dataDir, 'node-session-bindings.json');
  const MAX_PERSISTED_SESSION_BINDINGS = 4096;
  const sessionBindings = new Map<string, SessionPromptBinding>();
  try {
    if (fs.existsSync(NODE_SESSION_BINDINGS_FILE)) {
      const parsed: unknown = JSON.parse(fs.readFileSync(NODE_SESSION_BINDINGS_FILE, 'utf8'));
      if (isRecord(parsed) && isRecord(parsed.bindings)) {
        for (const [k, v] of Object.entries(parsed.bindings)) {
          const key = k.trim().toLowerCase();
          if (key) sessionBindings.set(key, normalizeSessionPromptBinding(v));
        }
      }
    }
  } catch {
    // 损坏或缺失时按空表处理，老会话一律按 unknown 触发安全重建。
  }
  const persistSessionBindings = (): void => {
    try {
      while (sessionBindings.size > MAX_PERSISTED_SESSION_BINDINGS) {
        const oldest = sessionBindings.keys().next().value;
        if (!oldest) break;
        sessionBindings.delete(oldest);
      }
      const out: Record<string, SessionPromptBinding> = {};
      for (const [k, v] of sessionBindings.entries()) out[k] = v;
      writeJsonAtomicSync(NODE_SESSION_BINDINGS_FILE, { version: 1, bindings: out }, { mode: 0o600 });
    } catch {
      // 持久化失败不阻断当前请求，内存绑定依然有效。
    }
  };
  const recordSessionBinding = (sessionId: string, binding: SessionPromptBinding): void => {
    const key = normalizeSessionOwnerKey(sessionId);
    if (!key) return;
    sessionBindings.delete(key);
    sessionBindings.set(key, binding);
    persistSessionBindings();
  };
  const getSessionBinding = (sessionId: string): SessionPromptBinding | undefined => {
    const key = normalizeSessionOwnerKey(sessionId);
    return key ? sessionBindings.get(key) : undefined;
  };

  const getPromptProfileSnapshot = (): NodePromptProfileSnapshot => {
    const hasCustomArgs = Boolean(options.acpArgs?.length);
    let degradedReason: AcpPromptProfileDegradedReason | null = null;
    if (hasCustomArgs) {
      degradedReason = 'custom_args';
    } else if (usesCustomNarrativeAgent(promptProfile.tier) && transport?.wasAgentFlagFallback?.() === true) {
      degradedReason = 'agent_flag_unsupported';
    }
    return buildNodePromptProfileSnapshot(promptProfile, {
      supported: true,
      writable: !hasCustomArgs,
      degradedReason,
    });
  };

  const transportFactory =
    options.transportFactory ??
    (() => {
      const cliDir = resolveRemoteCliConfig();
      const useCustomAgent = !options.acpArgs?.length && usesCustomNarrativeAgent(promptProfile.tier);
      return new AcpClient({
        ...(options.acpArgs?.length ? { args: options.acpArgs } : { cwd: agentHostDir }),
        ...(useCustomAgent ? { agentName: ACP_NARRATIVE_AGENT_NAME } : { agentName: null }),
        ...(options.acpCommand ? { command: options.acpCommand } : {}),
        logger,
        ...(cliDir.appDataDir ? { appDataDir: cliDir.appDataDir } : {}),
        ...(cliDir.geminiDir ? { geminiDir: cliDir.geminiDir } : {}),
      });
    });

  let transport: AcpTransport | null = options.transport ?? null;
  const hasInjectedTransportOnly = Boolean(options.transport && !options.transportFactory);
  let pendingExitingTransport: AcpTransport | null = null;
  let pendingTransportExit: Promise<boolean> | null = null;
  let lingeringExitTimer: ReturnType<typeof setTimeout> | null = null;
  let lastConnectionEpoch = -1;
  let transportGeneration = 0;
  const sessionOwners = new Map<string, SessionOwner>();
  // A change in live node ownership can hide or reveal persisted TT sessions.
  const ownedIds = new Map<string, string[]>();
  let indexedOwners: ReturnType<TtOwnershipIndex['refresh']> | undefined;
  const activeTtSessionRefs = new Map<string, number>();
  const loadedSessions = new Set<string>();
  const sessionModels = new Map<string, string>();
  const activeTurns = new Map<string, ActiveTurnEntry>();
  let activeTtTurns = 0;
  let activeTtOperations = 0;
  let activeNodeOperations = 0;
  const isBusy = () =>
    activeTurns.size + activeNodeOperations + activeTtTurns + activeTtOperations > 0;
  let maintenance = false;
  let authMutating = false;
  let reconnecting = false;
  let closing = false;
  let ttBridge: TtBridge | null = null;
  const sessionMutex = new SessionMutex();

  const normalizeSessionOwnerKey = (sessionId: string): string =>
    sessionId.trim().toLowerCase();

  const pinTtSession = (sessionId: string): (() => void) => {
    const key = normalizeSessionOwnerKey(sessionId);
    if (!key) {
      return () => {};
    }
    activeTtSessionRefs.set(key, (activeTtSessionRefs.get(key) ?? 0) + 1);
    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;
      const next = (activeTtSessionRefs.get(key) ?? 0) - 1;
      if (next <= 0) {
        activeTtSessionRefs.delete(key);
      } else {
        activeTtSessionRefs.set(key, next);
      }
    };
  };

  const ownership = new TtOwnershipIndex(path.join(dataDir, TT_BRIDGE_DIR_NAME));
  // Keep historical ownership independent of the bounded transport cache.
  const bindingsFile = path.join(dataDir, 'node-session-owners.json');
  const bindings = new Map<string, string>();
  let nodeOwnersCorrupted = false;
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(bindingsFile, 'utf8'));
    if (!isRecord(parsed)) throw new Error('Invalid node ownership map');
    for (const [id, client] of Object.entries(parsed)) {
      const key = normalizeSessionOwnerKey(id);
      if (!key || typeof client !== 'string' || !client.trim() || bindings.has(key)) {
        throw new Error('Invalid node ownership entry');
      }
      bindings.set(key, client);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      bindings.clear();
      nodeOwnersCorrupted = true;
      logger('warn', 'Cannot read node-session-owners.json; blocking unknown sessions and preserving the file');
    }
  }
  const nodeOwner = (clientId: string): SessionOwner => ({ kind: 'node', clientId });

  const ownershipConflictError = (): AcpProtocolError =>
    new AcpProtocolError(
      '会话归属于另一个桥接入口。',
      'REMOTE_NODE_SESSION_OWNERSHIP_CONFLICT',
    );

  const isSessionInActiveTurn = (normalizedKey: string): boolean => {
    if ((activeTtSessionRefs.get(normalizedKey) ?? 0) > 0) {
      return true;
    }
    for (const entry of activeTurns.values()) {
      if (normalizeSessionOwnerKey(entry.sessionId) === normalizedKey) {
        return true;
      }
    }
    return false;
  };

  const isTtOwnedSession = (sessionId: string): boolean => {
    const key = normalizeSessionOwnerKey(sessionId);
    if (!key) {
      return false;
    }
    try {
      return ownership.refresh().has(key) || sessionOwners.get(key)?.kind === 'tt';
    } catch { return true; }
  };

  // Call after refreshing TT ownership. An incomplete index cannot authorize historical sessions.
  const blockedByIncompleteIndex = (clientId: string, sessionId: string): boolean => {
    if (!nodeOwnersCorrupted && !ownership.corruptedClients.size) return false;
    const live = sessionOwners.get(normalizeSessionOwnerKey(sessionId));
    return live?.kind !== 'node' || live.clientId !== clientId;
  };

  const foreignTranscript = (clientId: string, sessionId: string): boolean => {
    const key = normalizeSessionOwnerKey(sessionId);
    if (!key) return false;
    try {
      for (const [id, client] of bindings) if (client !== clientId && id.startsWith(key)) return true;
      for (const id of ownership.refresh().keys()) if (id.startsWith(key)) return true;
      for (const [id, owner] of sessionOwners) {
        if ((owner.kind === 'tt' || owner.clientId !== clientId) && id.startsWith(key)) return true;
      }
      return false;
    } catch { return true; }
  };

  const pruneSessionOwners = (): void => {
    if (sessionOwners.size <= MAX_SESSION_OWNERS) {
      return;
    }
    for (const [key, owner] of sessionOwners) {
      if (sessionOwners.size <= MAX_SESSION_OWNERS) {
        break;
      }
      if (isSessionInActiveTurn(key)) {
        continue;
      }
      sessionOwners.delete(key);
      if (owner.kind === 'node') {
        ownedIds.clear();
        for (const loaded of loadedSessions) {
          if (normalizeSessionOwnerKey(loaded) === key) {
            loadedSessions.delete(loaded);
          }
        }
        for (const modelKey of sessionModels.keys()) {
          if (normalizeSessionOwnerKey(modelKey) === key) {
            sessionModels.delete(modelKey);
          }
        }
      }
    }
  };

  const assertSessionOwner = (sessionId: string, owner: SessionOwner, creating = false): void => {
    const key = normalizeSessionOwnerKey(sessionId);
    if (!key) throw ownershipConflictError();
    const live = sessionOwners.get(key);
    const bound = bindings.get(key);
    // External clients must present a complete ID previously allocated to them.
    // Never ask ACP to resolve an unknown ID or a prefix into a host session.
    if (embedded && owner.kind === 'node' && owner.clientId !== HOST_OWNER && !creating && !bound) {
      throw ownershipConflictError();
    }
    if (live && (live.kind !== owner.kind || live.clientId !== owner.clientId)) throw ownershipConflictError();
    if (bound && (owner.kind !== 'node' || bound !== owner.clientId)) throw ownershipConflictError();
    if (owner.kind === 'node') {
      if (isTtOwnedSession(key)) throw ownershipConflictError();
      if (!creating && blockedByIncompleteIndex(owner.clientId, key)) throw ownershipConflictError();
      return;
    }
    try {
      const stored = ownership.refresh().get(key);
      if (ownership.corruptedClients.has(owner.clientId)) throw ownershipConflictError();
      if (stored ? stored.clientId !== owner.clientId : !live && !creating) throw ownershipConflictError();
    } catch { throw ownershipConflictError(); }
  };

  const claimSessionOwner = (sessionId: string, owner: SessionOwner, temporary = false): void => {
    assertSessionOwner(sessionId, owner, true);
    const key = normalizeSessionOwnerKey(sessionId);
    if (owner.kind === 'tt') ownership.remember(owner.clientId, [sessionId]);
    if (owner.kind === 'node' && !temporary && !bindings.has(key)) {
      if (!nodeOwnersCorrupted) {
        writeJsonAtomicSync(bindingsFile, { ...Object.fromEntries(bindings), [key]: owner.clientId }, { mode: 0o600 });
      }
      bindings.set(key, owner.clientId);
    }
    sessionOwners.delete(key);
    sessionOwners.set(key, owner);
    if (owner.kind === 'node') ownedIds.clear();
    pruneSessionOwners();
  };

  const releaseSessionOwner = (sessionId: string, owner: SessionOwner): void => {
    const key = normalizeSessionOwnerKey(sessionId);
    const current = sessionOwners.get(key);
    if (current?.kind === owner.kind && current.clientId === owner.clientId) {
      sessionOwners.delete(key);
      if (owner.kind === 'node') ownedIds.clear();
    }
  };

  let modelsCache: ModelsCacheEntry | null = null;
  let modelsInFlight: Promise<{ models: AcpModelInfo[]; defaultModelId: string }> | null = null;

  let lastQuotaSnapshot: OfficialQuotaSnapshot | null = null;
  let lastQuotaAttemptAtMs = 0;
  let lastQuotaFetchedAtMs = 0;
  let quotaInFlight: Promise<OfficialQuotaSnapshot> | null = null;

  const capabilities: RemoteNodeCapabilities = {
    streaming: true,
    cancel: true,
    workspaceSync: true,
    quotaRefresh: true,
    pairingReset: embedded ? !!options.persistSharingSecret : !env.AGY_REMOTE_NODE_SECRET?.trim(),
    transcript: true,
    tailDispatch: true,
    promptProfileVersion: NODE_PROMPT_PROFILE_CAPABILITY_VERSION,
  };

  const clearLingeringExitTimer = (): void => {
    if (lingeringExitTimer !== null) {
      clearTimeout(lingeringExitTimer);
      lingeringExitTimer = null;
    }
  };

  /**
   * P1-A：旧进程退出超时后启动后台自愈复查，确保仅由 TT 使用的节点在旧进程
   * 后续真实退出后也能自动解除阻塞，不再永久停在忙碌态。
   */
  const scheduleLingeringExitRecheck = (lingering: AcpTransport): void => {
    if (closing || pendingExitingTransport !== lingering || lingeringExitTimer !== null) return;
    lingeringExitTimer = setTimeout(() => {
      lingeringExitTimer = null;
      if (closing || pendingExitingTransport !== lingering) return;
      if (typeof lingering.disposeAndWait !== 'function') {
        pendingExitingTransport = null;
        return;
      }
      void Promise.resolve(lingering.disposeAndWait(1000))
        .catch(() => false)
        .then((ok) => {
          if (ok && pendingExitingTransport === lingering) {
            pendingExitingTransport = null;
            clearLingeringExitTimer();
          } else if (!closing && pendingExitingTransport === lingering) {
            scheduleLingeringExitRecheck(lingering);
          }
        });
    }, 1000);
    lingeringExitTimer.unref?.();
  };

  const awaitPreviousTransportExit = async (timeoutMs = 1500): Promise<void> => {
    if (pendingTransportExit) {
      const exited = await pendingTransportExit;
      if (!exited) {
        throw new HttpBodyError(
          503,
          'ACP_PROCESS_EXIT_TIMEOUT',
          '旧 ACP 子进程尚未退出，已阻止拉起重复进程，请稍后重试。',
        );
      }
    }
    if (pendingExitingTransport) {
      const lingering = pendingExitingTransport;
      const recheck =
        typeof lingering.disposeAndWait === 'function'
          ? await Promise.resolve(lingering.disposeAndWait(timeoutMs)).catch(() => false)
          : true;
      if (!recheck) {
        scheduleLingeringExitRecheck(lingering);
        throw new HttpBodyError(
          503,
          'ACP_PROCESS_EXIT_TIMEOUT',
          '旧 ACP 子进程尚未退出，已阻止拉起重复进程，请稍后重试。',
        );
      }
      if (pendingExitingTransport === lingering) {
        pendingExitingTransport = null;
        clearLingeringExitTimer();
      }
    }
  };

  const getOrCreateTransport = (): AcpTransport => {
    if (closing) throw new Error('Runtime closed');
    if (profileChanging) {
      throw new AcpProtocolError('节点正在切换提示词档位，请稍后重试。', 'REMOTE_NODE_BUSY');
    }
    if (pendingTransportExit || pendingExitingTransport) {
      throw new HttpBodyError(
        503,
        'ACP_PROCESS_EXIT_TIMEOUT',
        '旧 ACP 子进程尚未退出，已阻止拉起重复进程，请稍后重试。',
      );
    }
    if (!transport) {
      transport = transportFactory();
    }
    return transport;
  };

  const syncConnectionEpoch = (activeTransport: AcpTransport): number => {
    const epoch = activeTransport.getConnectionEpoch();
    if (epoch !== lastConnectionEpoch) {
      loadedSessions.clear();
      sessionModels.clear();
      lastConnectionEpoch = epoch;
      transportGeneration += 1;
    }
    return epoch;
  };

  const ensureTransportConnected = async (): Promise<AcpTransport> => {
    await awaitPreviousTransportExit();
    const activeTransport = getOrCreateTransport();
    await activeTransport.ensureConnected();
    if (transport !== activeTransport) {
      throw new AcpProtocolError(
        'ACP 传输层在连接期间被重置，请重试。',
        'REMOTE_NODE_TRANSPORT_REPLACED',
      );
    }
    syncConnectionEpoch(activeTransport);
    return activeTransport;
  };

  const disposeTransport = async (resetTt = true, waitForExit = false): Promise<void> => {
    const current = transport;
    transport = null;
    loadedSessions.clear();
    sessionModels.clear();
    lastConnectionEpoch = -1;
    if (current) {
      transportGeneration += 1;
    }
    if (resetTt) ttBridge?.notifyAccountReset();
    if (current) {
      if (typeof current.disposeAndWait === 'function') {
        const exitPromise = Promise.resolve(current.disposeAndWait(8000)).catch(() => false);
        pendingExitingTransport = current;
        pendingTransportExit = exitPromise;
        void exitPromise.then((ok) => {
          if (pendingTransportExit === exitPromise) {
            pendingTransportExit = null;
          }
          if (ok && pendingExitingTransport === current) {
            pendingExitingTransport = null;
            clearLingeringExitTimer();
          } else if (!ok && pendingExitingTransport === current) {
            scheduleLingeringExitRecheck(current);
          }
        });
        if (waitForExit) {
          const exited = await exitPromise;
          if (!exited) {
            throw new HttpBodyError(
              503,
              'ACP_PROCESS_EXIT_TIMEOUT',
              '旧 ACP 子进程尚未退出，已阻止拉起重复进程，请稍后重试。',
            );
          }
        }
        return;
      }
      try {
        await Promise.resolve(current.dispose());
      } catch {
        // Best-effort transport disposal
      }
    }
  };

  const updateModelsCache = (models: AcpModelInfo[] | undefined, defaultModelId?: string): void => {
    if (!models || models.length === 0) {
      return;
    }
    const resolvedDefault =
      (defaultModelId ? normalizeAcpModelId(defaultModelId) : '') ||
      modelsCache?.defaultModelId ||
      DEFAULT_ACP_MODEL_ID;
    modelsCache = {
      models,
      defaultModelId: resolvedDefault,
      fetchedAtMs: now(),
    };
  };

  const defaultProbeAgyAvailable = (): boolean => {
    if (transport && transport.isConnected()) {
      return true;
    }
    return isBinaryResolvableInPath('agy');
  };

  let accountEpoch = 0;
  let officialAuthInFlight: Promise<OfficialAuthCliStatus> | null = null;
  let officialAuthCache: { status: OfficialAuthCliStatus; at: number } | null = null;
  const cachedOfficialStatus = () =>
    officialAuthCache && usesOfficialDir() && now() - officialAuthCache.at < (options.officialAuthCacheTtlMs ?? 30_000)
      ? officialAuthCache.status : undefined;
  const probeOfficialAuthStatusCached = (): Promise<OfficialAuthCliStatus> => {
    // login --status only describes the global CLI account.
    if (!usesOfficialDir()) return Promise.resolve('unknown');
    const cached = cachedOfficialStatus();
    if (cached) return Promise.resolve(cached);
    if (officialAuthInFlight) return officialAuthInFlight;
    const epoch = accountEpoch;
    officialAuthInFlight = Promise.resolve().then((): OfficialAuthCliStatus | Promise<OfficialAuthCliStatus> => {
      if (options.probeOfficialAuthStatus) return options.probeOfficialAuthStatus();
      if (options.probeAuthState) return 'unknown';
      return checkOfficialAuthStatus({ timeoutMs: 3_500 });
    }).catch((): OfficialAuthCliStatus => 'unknown').then(status => {
      if (epoch !== accountEpoch || !usesOfficialDir()) return 'unknown';
      officialAuthCache = status === 'unknown' ? null : { status, at: now() };
      return status;
    }).finally(() => {
      if (epoch === accountEpoch) officialAuthInFlight = null;
    });
    return officialAuthInFlight;
  };

  let transportResetPending = false;
  let transportReset: Promise<void> | null = null;
  const flushTransportReset = async (resetTt = false): Promise<void> => {
    if (isBusy()) return;
    transportResetPending = false;
    transportReset ??= disposeTransport(resetTt).finally(() => { transportReset = null; });
    await transportReset;
  };
  const authTransition = () => authMutating || !!options.hostAuthMutating?.() || transportResetPending || transportReset !== null;

  const beginNodeOperation = (): (() => Promise<void>) => {
    activeNodeOperations += 1;
    let released = false;
    return async () => {
      if (released) {
        return;
      }
      released = true;
      activeNodeOperations = Math.max(0, activeNodeOperations - 1);
      if (!isBusy() && transportResetPending) {
        await flushTransportReset();
      }
    };
  };

  const clearAccountCaches = (): void => {
    accountEpoch++;
    officialAuthInFlight = null;
    officialAuthCache = null;
    modelsCache = null;
    modelsInFlight = null;
    lastQuotaSnapshot = null;
    quotaInFlight = null;
    lastQuotaAttemptAtMs = 0;
    lastQuotaFetchedAtMs = 0;
  };

  const resetAccountRuntimeState = async (): Promise<void> => {
    clearAccountCaches();
    ttBridge?.notifyAccountReset();
    transportResetPending = true;
    await flushTransportReset();
  };
  let ttAuthInvalidated = false;
  const auth = options.hostAuth ?? new AcpAuthManager({
    ...options.authOptions,
    canProbeGlobalAccount: usesOfficialDir,
    pluginDataDir: dataDir,
    workspaceDir: path.join(dataDir, 'auth-probe-workspace'),
    now,
    onAuthChanged: async () => {
      ttAuthInvalidated = false;
      await resetAccountRuntimeState();
    },
    onLoggedOut: async () => {
      ttAuthInvalidated = true;
      await resetAccountRuntimeState();
    },
  });

  const invalidateTtAuthStateOnce = (): void => {
    if (ttAuthInvalidated) {
      return;
    }
    ttAuthInvalidated = true;
    try {
      auth.invalidateAuthCache();
    } catch {
      // Best-effort auth cache invalidation.
    }
    void resetAccountRuntimeState().catch(() => {
      // Best-effort runtime reset; deferred transport disposal is handled by the busy ledger.
    });
  };

  const defaultProbeAuthState = (): RemoteNodeAuthState => {
    try {
      const resolvedAppDataDir = resolveRemoteAppDataDir();
      if (hasAgyAuthFile(resolvedAppDataDir)) {
        return 'authenticated';
      }
      // Do not hard-return 'unauthenticated' when no known file name matched:
      // newer agy releases may change token storage format/filenames, so let the
      // official CLI probe & live positive evidence decide authoritatively.
      return 'unknown';
    } catch {
      return 'unknown';
    }
  };

  const hasFreshLogin = (): boolean => {
    const status = auth.getStatus();
    if (status.state !== 'success' || status.lastLoginAt == null) return false;
    const age = now() - status.lastLoginAt;
    return age >= 0 && age < REMOTE_LOGIN_GRACE_MS;
  };
  const immediateAuthState = (): RemoteNodeAuthState | undefined =>
    auth.isExplicitlySignedOut() ? 'unauthenticated' : hasFreshLogin() ? 'authenticated' : undefined;
  const freshQuota = () => lastQuotaSnapshot?.available && !lastQuotaSnapshot.error &&
    now() - lastQuotaFetchedAtMs < 30 * 60_000;
  const freshModels = () => modelsCache?.models.length && now() - modelsCache.fetchedAtMs < modelsCacheTtlMs;
  const positiveEvidence = () => auth.isAuthenticated() || freshQuota() || freshModels();
  const quickAuthState = (): RemoteNodeAuthState => {
    const immediate = immediateAuthState();
    if (immediate) return immediate;
    const official = cachedOfficialStatus();
    if (official && official !== 'unknown') return official;
    return positiveEvidence() ? 'authenticated' : 'unknown';
  };

  const readAuthState = async (withAccount = false): Promise<RemoteNodeAuthState> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const immediate = immediateAuthState();
      if (immediate) return immediate;
      const epoch = accountEpoch;
      const [official] = await Promise.all([
        probeOfficialAuthStatusCached(),
        withAccount ? ensureAccount() : undefined,
      ]);
      if (epoch !== accountEpoch) continue;
      const afterOfficial = immediateAuthState();
      if (afterOfficial) return afterOfficial;
      if (official === 'authenticated') return official;
      if (official === 'unauthenticated') {
        if (auth.isAuthenticated() || auth.getAccountEvidence().source !== 'none' || modelsCache || lastQuotaSnapshot ||
            modelsInFlight || quotaInFlight) {
          auth.invalidateAuthCache();
          ttAuthInvalidated = true;
          await resetAccountRuntimeState();
        }
        return official;
      }
      if (positiveEvidence()) return 'authenticated';
      let token: RemoteNodeAuthState = 'unknown';
      try {
        token = await (options.probeAuthState ?? defaultProbeAuthState)();
      } catch {
        // Token evidence unavailable.
      }
      if (epoch !== accountEpoch) continue;
      const afterToken = immediateAuthState();
      if (afterToken) return afterToken;
      if (positiveEvidence()) return 'authenticated';
      // Weak negative evidence can only drop stale snapshots, never a live session.
      if (token === 'unauthenticated') {
        if (!freshQuota()) {
          lastQuotaSnapshot = null;
          lastQuotaAttemptAtMs = 0;
          lastQuotaFetchedAtMs = 0;
        }
        if (!freshModels()) modelsCache = null;
      }
      return token === 'unknown' && auth.getAccountEvidence().probe === 'empty'
        ? 'unauthenticated' : token;
    }
    return immediateAuthState() ?? 'unknown';
  };

  const ensureAccount = async (): Promise<void> => {
    if (!auth.isBusy() && (!options.probeAuthState || options.authOptions?.probeAccountEmailDetailed)) {
      await auth.ensureAccountEmailCached();
    }
  };

  type AuthWrite = 'start' | 'submit' | 'logout' | 'cancel';
  const sendAuth = async (
    res: http.ServerResponse,
    action: AuthWrite | 'status' | 'refresh-account',
    actionStatus?: AcpAuthStatusResponse,
  ) => {
    const remoteAuthState = action === 'status' || action === 'refresh-account'
      ? await readAuthState(action === 'status')
      : action === 'logout' && actionStatus?.ok ? 'unauthenticated' : quickAuthState();
    const status = actionStatus ?? auth.getStatus();
    const accountLabel = remoteAuthState === 'unauthenticated' ? '' : status.accountLabel;
    sendJson(res, 200, {
      ...status,
      ...(embedded && requestListeners.get(res)?.role === 'sharing' ? { authUrl: null } : {}),
      accountLabelSource: auth.getAccountEvidence().source,
      accountLabel,
      ...(accountLabel ? { accountEmail: accountLabel } : {}),
      authenticated: remoteAuthState === 'authenticated',
      remoteAuthState,
    });
  };

  const mutateAuth = async (res: http.ServerResponse, action: AuthWrite, code?: unknown) => {
    if ((action === 'start' || action === 'logout') && usesIsolatedAccount() && !options.authOptions && !options.hostAuth) {
      throw new HttpBodyError(
        409,
        'REMOTE_NODE_ISOLATED_ACCOUNT_AUTH_UNSUPPORTED',
        '当前节点使用独立隔离账号目录，不支持通过网页登录或退出修改全局 agy 账号，请在终端手动管理隔离目录登录态。',
      );
    }
    if (
      action !== 'cancel' &&
      activeTurns.size + activeTtTurns + activeTtOperations > 0
    ) {
      throw new HttpBodyError(409, 'REMOTE_NODE_BUSY',
        action === 'logout' ? ACP_AUTH_MESSAGES.logoutBusy : ACP_AUTH_MESSAGES.loginBusy);
    }
    if (authMutating || maintenance || reconnecting || profileChanging) {
      throw new HttpBodyError(409, 'REMOTE_NODE_AUTH_BUSY', ACP_AUTH_MESSAGES.authBusy);
    }
    authMutating = true;
    try {
      const status = action === 'submit' ? await auth.submit(code) : await auth[action]();
      await sendAuth(res, action, status);
    } finally {
      authMutating = false;
    }
  };

  const requestClientId = (req: http.IncomingMessage, listener: ListenerContext) => {
    if (embedded && listener.role === 'internal') return HOST_OWNER;
    const id = req.headers[REMOTE_NODE_CLIENT_ID_HEADER] === undefined ? 'default'
      : normalizeClientInstanceId(getHeaderString(req, REMOTE_NODE_CLIENT_ID_HEADER));
    return embedded && id.toLowerCase() === HOST_OWNER ? '' : id;
  };

  const handleHealth = async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
    let agyAvailable = false;
    try {
      agyAvailable = Boolean(
        await (options.probeAgyAvailable ? options.probeAgyAvailable() : defaultProbeAgyAvailable()),
      );
    } catch {
      agyAvailable = false;
    }

    const [agyVersion, authState] = await Promise.all([
      (options.probeAgyVersionFn ?? probeAgyVersion)(deps).catch(() => ''),
      readAuthState(true),
    ]);
    const accountEmail = authState === 'unauthenticated' ? '' : auth.getAccountLabel();
    const clientId = requestClientId(req, requestListeners.get(res)!);
    let workspaceManifestHash: string | undefined;
    if (clientId) {
      try {
        if (!isHostWorkspace(clientId)) workspaceManifestHash = computeClientWorkspaceManifestHash(dataDir, clientId);
      } catch {
        workspaceManifestHash = undefined;
      }
    }

    const payload: RemoteNodeHealthResponse = {
      ok: true,
      protocolVersion: REMOTE_NODE_PROTOCOL_VERSION,
      minClientProtocol: REMOTE_NODE_MIN_CLIENT_PROTOCOL,
      nodeVersion,
      pluginVersion: currentVersion,
      commit: currentCommit,
      agyVersion,
      agyOutdated: isAgyVersionOutdated(agyVersion),
      minRecommendedAgyVersion: MIN_RECOMMENDED_AGY_VERSION,
      updateMode: detectUpdateMode(updateConfig).mode,
      platform: normalizeRuntimePlatform(deps.platform),
      bootId,
      authState,
      ...(accountEmail ? { accountEmail } : {}),
      capabilities,
      agyAvailable,
      ...(workspaceManifestHash !== undefined ? { workspaceManifestHash } : {}),
      promptProfile: getPromptProfileSnapshot(),
    };
    sendJson(res, 200, payload);
  };

  const handleUpdatePromptProfile = async (
    body: unknown,
    res: http.ServerResponse,
  ): Promise<void> => {
    if (options.acpArgs?.length) {
      sendJson(res, 409, {
        ok: false,
        error: {
          code: 'CUSTOM_ARGS_ACTIVE',
          message: '当前节点配置了自定义 acpArgs，无法通过控制台切换提示词档位。',
        },
        promptProfile: getPromptProfileSnapshot(),
      });
      return;
    }
    const updateState = getUpdateState();
    // P0-2：完成读体与鉴权后，无 await 同步校验全部忙碌状态并独占 profileChanging。
    if (
      closing ||
      maintenance ||
      reconnecting ||
      authTransition() ||
      profileChanging ||
      isBusy() ||
      updateState.updateInProgress ||
      updateState.agyUpgradeInProgress
    ) {
      sendJson(res, 409, {
        ok: false,
        error: {
          code: 'REMOTE_NODE_BUSY',
          message: '节点当前正在生成回复或执行维护任务，请稍后重试。',
        },
        promptProfile: getPromptProfileSnapshot(),
      });
      return;
    }
    const validated = validateAndApplyNodePromptProfileUpdate(promptProfile, body, now());
    if (!validated.ok) {
      sendJson(res, validated.status, {
        ok: false,
        error: { code: validated.code, message: validated.message },
        promptProfile: getPromptProfileSnapshot(),
      });
      return;
    }
    profileChanging = true;
    try {
      if (validated.changed) {
        persistPromptProfile(validated.next);
        promptProfile = validated.next;
      }
      let processRestarted = false;
      if (validated.processRestartRequired) {
        if (hasInjectedTransportOnly) {
          // 仅注入单测桩 transport（无 transportFactory）：仅清会话缓存，绝不销毁桩并误拉真实 agy 进程。
          loadedSessions.clear();
          sessionModels.clear();
          lastConnectionEpoch = -1;
          transportGeneration += 1;
        } else {
          // P0-1 & P1-8：仅释放单 ACP 进程并等待其真正退出；绝不误触发账号重置 / 清空 TT 状态。
          await disposeTransport(false, true);
          processRestarted = true;
        }
      } else if (validated.sessionResetRequired) {
        // 第二档 ↔ 第三档不杀进程，但立即清空已加载会话缓存，避免绕过绑定重建。
        loadedSessions.clear();
      }
      syncAgentHostNarrativeFile(promptProfile.tier);
      const snapshot = getPromptProfileSnapshot();
      try {
        options.onPromptProfileChanged?.(snapshot);
      } catch {
        // 忽略外部监听器异常，不影响本次响应。
      }
      logger(
        'info',
        `prompt profile updated tier=${snapshot.tier} effective=${snapshot.effectiveTier} rev=${snapshot.revision} restarted=${processRestarted}`,
      );
      sendJson(res, 200, {
        ok: true,
        promptProfile: snapshot,
        processRestarted,
        sessionResetRequired: validated.sessionResetRequired,
      });
    } finally {
      profileChanging = false;
    }
  };

  const checkUpdate = async (res: http.ServerResponse) => {
    const result = await (options.checkUpdateFn ?? checkRemoteRepoLatest)({
      ...updateConfig, currentVersion, currentCommit,
    });
    sendJson(res, 200, result);
  };

  const runUpdate = async (
    body: unknown, res: http.ServerResponse, action: 'update' | 'upgrade' = 'update',
  ): Promise<void> => {
    const config = { ...updateConfig, currentVersion, currentCommit };
    const operation = action === 'update' ? 'REMOTE_NODE_UPDATE' : 'AGY_UPGRADE';
    if (!isRecord(body) || Object.keys(body).length) {
      throw new UpdateError(400, operation + '_PARAMS_FORBIDDEN', '更新或升级请求不接受自定义参数。');
    }
    const state = getUpdateState();
    if (maintenance || authTransition() || reconnecting || profileChanging || state.updateInProgress || state.agyUpgradeInProgress) {
      throw new UpdateError(409, operation + '_IN_PROGRESS', '已有更新或升级正在进行。');
    }
    if (isBusy()) {
      throw new UpdateError(409, operation + '_BUSY', '正在生成回复，请稍后再试。');
    }
    maintenance = true;
    let restarting = false;
    try {
      if (action === 'upgrade') {
        const result = await (options.runAgyUpgradeFn ?? runAgyCliUpgrade)({
          ...config, isBusy, onBeforeReplaceAcp: () => disposeTransport(false), onReloadAcp: disposeTransport,
        });
        return sendJson(res, 200, result);
      }
      const result = await (options.runUpdateFn ?? runRemoteNodeUpdate)({ ...config, isBusy });
      if (result.ok && result.updated && result.restarting && !res.destroyed) {
        restarting = true;
        res.once('close', () => {
          if (!res.writableFinished) maintenance = false;
        });
        res.once('finish', () => {
          (options.scheduleRestartFn ?? scheduleSelfRestart)({
            ...deps, closeServer: close, delayMs: 300,
            onError: () => {
              maintenance = false;
              logger('error', '自动重启失败，请手动重启服务。');
            },
          });
        });
      }
      sendJson(res, 200, result);
    } finally {
      if (!restarting) maintenance = false;
    }
  };

  const runAgyUpgrade = (body: unknown, res: http.ServerResponse) => runUpdate(body, res, 'upgrade');

  const restartNode = async (body: unknown, res: http.ServerResponse): Promise<void> => {
    if (!isRecord(body) || Object.keys(body).length) {
      throw new UpdateError(400, 'REMOTE_NODE_RESTART_PARAMS_FORBIDDEN', '重启请求不接受自定义参数。');
    }
    const state = getUpdateState();
    if (maintenance || authTransition() || reconnecting || profileChanging || state.updateInProgress || state.agyUpgradeInProgress) {
      throw new UpdateError(409, 'REMOTE_NODE_RESTART_IN_PROGRESS', '已有更新、升级或重启正在进行。');
    }
    if (isBusy()) {
      throw new UpdateError(409, 'REMOTE_NODE_RESTART_BUSY', '正在生成回复，请稍后再试。');
    }
    maintenance = true;
    let restarting = false;
    try {
      const payload: RemoteNodeRestartResponse = {
        ok: true,
        restarting: true,
        previousBootId: bootId,
        message: '节点正在重启，请稍候…',
      };
      if (!res.destroyed) {
        restarting = true;
        res.once('close', () => {
          if (!res.writableFinished) maintenance = false;
        });
        res.once('finish', () => {
          (options.scheduleRestartFn ?? scheduleSelfRestart)({
            ...deps, closeServer: close, delayMs: 300,
            onError: () => {
              maintenance = false;
              logger('error', '自动重启失败，请手动重启服务。');
            },
          });
        });
      }
      sendJson(res, 200, payload);
    } finally {
      if (!restarting) maintenance = false;
    }
  };

  const fetchModelsFromTransport = async (
    clientId: string,
  ): Promise<{ models: AcpModelInfo[]; defaultModelId: string }> => {
    // A deferred reset leaves the previous account's transport alive only for active turns.
    if (transportResetPending || transportReset || profileChanging || pendingTransportExit || pendingExitingTransport) {
      return { models: [], defaultModelId: DEFAULT_ACP_MODEL_ID };
    }
    if (options.fetchModels) {
      return options.fetchModels();
    }
    const endOperation = beginNodeOperation();
    try {
      const activeTransport = await ensureTransportConnected();
      const workspaceDir = workspaceFor(clientId);
      const effectiveTier = getPromptProfileSnapshot().effectiveTier;
      const useCustomAgent = !options.acpArgs?.length && usesCustomNarrativeAgent(effectiveTier);
      // 模型探活会话一律不附带 systemPrompt.append（避免对官方协议帧产生无意义系统提示注入）。
      const createProbe = () =>
        activeTransport.createSession({
          cwd: workspaceDir,
          systemPromptAppend: '',
        });
      const created = useCustomAgent
        ? await withNarrativeAgentLock(agentHostDir, async () => {
            syncWorkspaceNarrativeAgent(agentHostDir, {
              allowReadFile: false,
              excludeDefaultComponents: effectiveTier === 'exclude_default',
            });
            return createProbe();
          })
        : await (async () => {
            removeWorkspaceNarrativeAgent(workspaceDir);
            removeWorkspaceNarrativeAgent(agentHostDir);
            return createProbe();
          })();
      claimSessionOwner(created.sessionId, nodeOwner(clientId), true);
      try {
        await activeTransport.closeSession(created.sessionId);
      } catch {
        // Best-effort cleanup of probe session
      } finally {
        releaseSessionOwner(created.sessionId, nodeOwner(clientId));
      }
      const models = created.models?.availableModels ?? [];
      const defaultModelId =
        normalizeAcpModelId(created.models?.currentModelId) ||
        models[0]?.modelId ||
        DEFAULT_ACP_MODEL_ID;
      return { models, defaultModelId };
    } finally {
      await endOperation();
    }
  };

  const handleModels = async (clientId: string, res: http.ServerResponse): Promise<void> => {
    if (profileChanging) {
      sendJson(res, 409, {
        ok: false,
        error: { code: 'REMOTE_NODE_BUSY', message: '节点正在切换提示词档位，请稍后重试。' },
      });
      return;
    }
    if (pendingTransportExit || pendingExitingTransport) {
      await awaitPreviousTransportExit();
    }
    const nowMs = now();
    if (modelsCache && nowMs - modelsCache.fetchedAtMs < modelsCacheTtlMs) {
      const payload: RemoteNodeModelsResponse = {
        ok: true,
        models: modelsCache.models,
        defaultModelId: modelsCache.defaultModelId,
      };
      sendJson(res, 200, payload);
      return;
    }

    // SWR: if stale cache exists, return stale immediately and refresh in background if desired;
    // when cache is empty, await single in-flight fetch.
    if (!modelsInFlight) {
      const epoch = accountEpoch;
      modelsInFlight = fetchModelsFromTransport(clientId)
        .then((result) => {
          if (accountEpoch !== epoch || result.models.length === 0) return result;
          modelsCache = {
            models: result.models,
            defaultModelId: result.defaultModelId || DEFAULT_ACP_MODEL_ID,
            fetchedAtMs: now(),
          };
          return result;
        })
        .finally(() => {
          if (accountEpoch === epoch) modelsInFlight = null;
        });
    }

    const requestEpoch = accountEpoch;
    try {
      const result = await modelsInFlight;
      if (accountEpoch !== requestEpoch) {
        sendJson(res, 200, {
          ok: true,
          models: [],
          defaultModelId: DEFAULT_ACP_MODEL_ID,
        } satisfies RemoteNodeModelsResponse);
        return;
      }
      const payload: RemoteNodeModelsResponse = {
        ok: true,
        models: result.models,
        defaultModelId: result.defaultModelId || DEFAULT_ACP_MODEL_ID,
      };
      sendJson(res, 200, payload);
    } catch (err) {
      logger('warn', `models fetch failed: ${err instanceof AcpProtocolError ? err.code : 'ERROR'}`);
      sendJson(res, 502, {
        ok: false,
        error: {
          code: 'REMOTE_NODE_MODELS_FAILED',
          message: 'Failed to fetch available models',
        },
      });
    }
  };

  const getCurrentQuotaSnapshot = (): OfficialQuotaSnapshot | null => {
    if (!lastQuotaSnapshot) return null;
    const elapsed = now() - lastQuotaAttemptAtMs;
    const remainingSec = Number.isFinite(elapsed) && elapsed >= 0 && elapsed < quotaCooldownMs
      ? Math.ceil((quotaCooldownMs - elapsed) / 1000)
      : 0;
    return { ...lastQuotaSnapshot, cooldownRemainingSec: remainingSec };
  };

  const accountSnapshot = () => {
    const remoteAuthState = quickAuthState();
    return {
      remoteAuthState,
      accountLabel: remoteAuthState === 'unauthenticated' ? '' : auth.getAccountLabel(),
      authenticated: remoteAuthState === 'authenticated',
      quota: remoteAuthState === 'unauthenticated' ? null : getCurrentQuotaSnapshot(),
    };
  };

  const refreshOfficialQuota: RemoteNodeRuntimeHandle['refreshOfficialQuota'] = async (opts = {}) => {
    const cached = getCurrentQuotaSnapshot();
    if (cached && !quotaInFlight && opts.bypassCooldown !== true) {
      const ok = cached.available && !cached.error;
      const interval = opts.minIntervalMs ?? 0;
      if (cached.cooldownRemainingSec > 0 ||
          (interval > 0 && ok && cached.fetchedAt !== null && now() - cached.fetchedAt < interval)) {
        return { ok, refreshed: false, cooldown: true, quota: cached };
      }
    }

    if (!quotaInFlight) {
      const epoch = accountEpoch;
      lastQuotaAttemptAtMs = now();
      quotaInFlight = (async (): Promise<OfficialQuotaSnapshot> => {
        let error = 'OFFICIAL_QUOTA_UNPARSEABLE';
        try {
          const pools = parseAgyUsageTsv(await execUsageCli());
          if (pools.length > 0) {
            const fetchedAt = now();
            const snapshot = {
              available: true, pools, fetchedAt,
              cooldownRemainingSec: Math.max(0, Math.ceil(quotaCooldownMs / 1000)),
            };
            if (accountEpoch === epoch) {
              lastQuotaSnapshot = snapshot;
              lastQuotaFetchedAtMs = fetchedAt;
            }
            return snapshot;
          }
        } catch (err) {
          error = describeQuotaError(err);
        }
        const previous = getCurrentQuotaSnapshot();
        const elapsedMs = Math.max(0, now() - lastQuotaAttemptAtMs);
        const failureCooldownSec = elapsedMs < quotaCooldownMs
          ? Math.max(0, Math.ceil((quotaCooldownMs - elapsedMs) / 1000))
          : 0;
        const failure: OfficialQuotaSnapshot = {
          available: previous?.available ?? false,
          pools: previous?.pools ?? [],
          fetchedAt: previous?.fetchedAt ?? null,
          cooldownRemainingSec: failureCooldownSec,
          error,
        };
        if (accountEpoch === epoch) lastQuotaSnapshot = failure;
        return failure;
      })().finally(() => {
        if (accountEpoch === epoch) quotaInFlight = null;
      });
    }

    const requestEpoch = accountEpoch;
    const quota = await quotaInFlight;
    if (accountEpoch !== requestEpoch) {
      const emptyQuota: OfficialQuotaSnapshot = {
        available: false,
        pools: [],
        fetchedAt: null,
        cooldownRemainingSec: 0,
      };
      return {
        ok: false,
        refreshed: false,
        cooldown: false,
        quota: emptyQuota,
      };
    }
    return {
      ok: quota.available && !quota.error,
      refreshed: quota.available && !quota.error,
      cooldown: false,
      quota,
    };
  };

  const handleWorkspaceSync = async (
    clientId: string,
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> => {
    const body = await readAuthorizedBody(req, res, maxBodyBytes);
    if (!isRecord(body)) {
      sendJson(res, 400, {
        ok: false,
        error: { code: 'WORKSPACE_SYNC_INVALID_PAYLOAD', message: 'Request body must be an object' },
      });
      return;
    }

    if ([...activeTurns.values()].some(turn => turn.clientId === clientId)) {
      throw new HttpBodyError(409, 'REMOTE_NODE_BUSY', 'Workspace in use');
    }
    const syncReq = body as unknown as RemoteWorkspaceSyncRequest;
    try {
      const result: RemoteWorkspaceSyncResponse = syncClientWorkspace({
        nodeDataDir: dataDir,
        clientInstanceId: clientId,
        manifest: syncReq.manifest,
        files: syncReq.files,
      });
      logger(
        'info',
        `workspace sync client=${clientId} written=${result.writtenCount} deleted=${result.deletedCount}`,
      );
      sendJson(res, 200, result);
    } catch (err) {
      if (err instanceof WorkspaceSyncError) {
        sendJson(res, err.statusCode, {
          ok: false,
          error: { code: err.code, message: err.message },
        });
        return;
      }
      sendJson(res, 500, {
        ok: false,
        error: { code: 'WORKSPACE_SYNC_FAILED', message: 'Workspace sync failed' },
      });
    }
  };

  const handleSessionClose = async (clientId: string, req: http.IncomingMessage, res: http.ServerResponse) => {
    const body = await readAuthorizedBody(req, res, maxBodyBytes);
    const id = isRecord(body) ? normalizeAcpSessionId(body.sessionId) : '';
    if (!id || !isValidAcpSessionId(id)) {
      throw new HttpBodyError(400, 'REMOTE_NODE_INVALID_SESSION_ID', 'Invalid sessionId');
    }
    try { assertSessionOwner(id, nodeOwner(clientId)); }
    catch { throw new HttpBodyError(409, 'REMOTE_NODE_SESSION_OWNERSHIP_CONFLICT', 'Foreign session'); }
    const key = normalizeSessionOwnerKey(id);
    if (isSessionInActiveTurn(key) || reconnecting || maintenance || authTransition() || profileChanging) {
      throw new HttpBodyError(409, 'REMOTE_NODE_SESSION_BUSY', 'Session busy');
    }
    const releaseLock = await sessionMutex.acquire(id, 0);
    if (!releaseLock) {
      throw new HttpBodyError(409, 'REMOTE_NODE_SESSION_BUSY', 'Session busy');
    }
    const end = beginNodeOperation();
    try {
      if (isSessionInActiveTurn(key) || reconnecting || maintenance || authTransition() || profileChanging) {
        throw new HttpBodyError(409, 'REMOTE_NODE_SESSION_BUSY', 'Session busy');
      }
      const loaded = [...loadedSessions].find(s => normalizeSessionOwnerKey(s) === key);
      if (loaded) {
        try {
          await transport?.closeSession?.(loaded);
        } catch {
          // Best-effort close on underlying driver.
        }
        loadedSessions.delete(loaded);
      }
      for (const modelKey of [...sessionModels.keys()]) {
        if (normalizeSessionOwnerKey(modelKey) === key) {
          sessionModels.delete(modelKey);
        }
      }
      releaseSessionOwner(id, nodeOwner(clientId));
      sendJson(res, 200, { ok: true, closed: !!loaded });
    } finally {
      releaseLock();
      await end();
    }
  };

  const handleSessionsEnsure = async (
    clientId: string,
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> => {
    const epoch = accountEpoch;
    const checkAccount = () => {
      if (epoch !== accountEpoch || authTransition()) {
        throw new HttpBodyError(409, 'REMOTE_NODE_AUTH_BUSY', ACP_AUTH_MESSAGES.authBusy);
      }
      if (profileChanging) {
        throw new HttpBodyError(409, 'REMOTE_NODE_BUSY', '节点正在切换提示词档位，请稍后重试。');
      }
    };
    const assertNodeOwnershipOrConflictHttp = (sessionId: string): void => {
      try {
        assertSessionOwner(sessionId, nodeOwner(clientId));
      } catch (error) {
        if (
          error instanceof AcpProtocolError &&
          error.code === 'REMOTE_NODE_SESSION_OWNERSHIP_CONFLICT'
        ) {
          throw new HttpBodyError(
            409,
            'REMOTE_NODE_SESSION_OWNERSHIP_CONFLICT',
            '远端会话归属于另一个桥接入口。',
          );
        }
        throw error;
      }
    };
    checkAccount();
    const endOperation = beginNodeOperation();
    try {
      const body = await readAuthorizedBody(req, res, maxBodyBytes);
      if (!isRecord(body)) {
        sendJson(res, 400, {
          ok: false,
          error: { code: 'REMOTE_NODE_INVALID_REQUEST', message: 'Request body must be an object' },
        });
        return;
      }

      checkAccount();
      const ensureReq = body as unknown as RemoteEnsureSessionRequest;
      const chatKey = normalizeAcpChatKey(ensureReq.chatKey);
      if (!chatKey) {
        sendJson(res, 400, {
          ok: false,
          error: { code: 'REMOTE_NODE_INVALID_CHAT_KEY', message: 'Invalid or missing chatKey' },
        });
        return;
      }

      const requestedSessionId = normalizeAcpSessionId(ensureReq.sessionId);
      const requestedModelId = normalizeAcpModelId(ensureReq.modelId);
      const forceNew = ensureReq.forceNew === true;
      const guardrailMode = normalizeGuardrailMode(ensureReq.toolGuardrailMode);
      const customSystemPrompt =
        typeof ensureReq.systemPromptAppend === 'string' ? ensureReq.systemPromptAppend : '';

      // Check runtime + persisted TT ownership before spawning/connecting any transport.
      if (!forceNew && requestedSessionId) {
        assertNodeOwnershipOrConflictHttp(requestedSessionId);
      }

      const workspaceDir = workspaceFor(clientId);
      let activeTransport: AcpTransport;
      try {
        activeTransport = await ensureTransportConnected();
      } catch (error) {
        checkAccount();
        throw error;
      }

      checkAccount();
      const snapshotBefore = getPromptProfileSnapshot();
      const desiredTier = snapshotBefore.effectiveTier;
      const expectedChatScopeKey = resolvePromptLibraryScopeDirName('chat', chatKey);
      const resolveTrustedReadPolicyForEnsure = (): {
        allowRead: boolean;
        allowedScopeDir: string | null;
        allowManagedSkills: boolean;
      } => {
        if (guardrailMode === 'none') {
          return { allowRead: false, allowedScopeDir: null, allowManagedSkills: false };
        }
        if (ensureReq.toolReadAllowManagedSkills === true) {
          return { allowRead: true, allowedScopeDir: null, allowManagedSkills: true };
        }
        const rawScope =
          typeof ensureReq.toolReadScopeDir === 'string' ? ensureReq.toolReadScopeDir.trim() : '';
        const allowedScopeDir =
          rawScope === 'global' || rawScope === expectedChatScopeKey ? rawScope : null;
        return { allowRead: true, allowedScopeDir, allowManagedSkills: false };
      };
      const trustedReadPolicy = resolveTrustedReadPolicyForEnsure();
      let sessionId = '';
      let resumed = false;
      let recreated = false;
      let currentModelId = '';
      let binding: SessionPromptBinding | undefined;

      if (!forceNew && requestedSessionId) {
        assertNodeOwnershipOrConflictHttp(requestedSessionId);
        const existingBinding = getSessionBinding(requestedSessionId);
        // P0-A：复用已有会话必须同时满足档位/工具模式与原会话读取授权范围/对话身份完全一致，
        // 绝不允许通过重复 ensure 改写或扩大已有会话的读取授权。
        const bindingValid =
          doesSessionPromptBindingMatch(existingBinding, desiredTier, guardrailMode) &&
          doesSessionReadPolicyMatch(existingBinding, {
            allowedReadScopeDir: trustedReadPolicy.allowedScopeDir,
            allowManagedSkills: trustedReadPolicy.allowManagedSkills,
            chatScopeKey: expectedChatScopeKey,
          });
        if (!bindingValid) {
          if (ensureReq.expectedSessionId) {
            throw new HttpBodyError(
              409,
              'REMOTE_NODE_PROFILE_CHANGED',
              '节点提示词档位、工具模式或读取授权范围已变更，当前会话已失效，请重新发送以新建会话。',
            );
          }
          // 旧会话无绑定或与当前节点档位/工具模式/授权范围不匹配：跳过复用/恢复，直接走新建分支。
          loadedSessions.delete(requestedSessionId);
        } else if (loadedSessions.has(requestedSessionId)) {
          sessionId = requestedSessionId;
          currentModelId = sessionModels.get(sessionId) ?? '';
          binding = existingBinding;
        } else {
          try {
            const resumedSession = await activeTransport.resumeSession({
              sessionId: requestedSessionId,
              cwd: workspaceDir,
            });
            checkAccount();
            if (ensureReq.expectedSessionId && resumedSession.sessionId !== ensureReq.expectedSessionId) {
              throw new Error('Unexpected resumed session');
            }
            sessionId = resumedSession.sessionId;
            resumed = true;
            binding = existingBinding;
            claimSessionOwner(sessionId, nodeOwner(clientId));
            loadedSessions.add(sessionId);
            currentModelId = normalizeAcpModelId(resumedSession.models?.currentModelId);
            updateModelsCache(
              resumedSession.models?.availableModels,
              resumedSession.models?.currentModelId,
            );
          } catch (error) {
            if (
              error instanceof AcpProtocolError &&
              error.code === 'REMOTE_NODE_SESSION_OWNERSHIP_CONFLICT'
            ) {
              throw new HttpBodyError(
                409,
                'REMOTE_NODE_SESSION_OWNERSHIP_CONFLICT',
                '远端会话归属于另一个桥接入口。',
              );
            }
            checkAccount();
            if (isTransientResumeError(error)) throw transientResumeHttpError(error);
            // Fall back to creating a fresh session below.
          }
        }
      }

      if (ensureReq.expectedSessionId && (!sessionId || sessionId !== ensureReq.expectedSessionId)) {
        throw new HttpBodyError(409, 'REMOTE_NODE_SESSION_LOST', '远端会话恢复失败，请重新发送。');
      }
      if (!sessionId) {
        const snapshotForCreate = getPromptProfileSnapshot();
        const createTier = snapshotForCreate.effectiveTier;
        const useCustomAgent = !options.acpArgs?.length && usesCustomNarrativeAgent(createTier);
        const composedAppend = composeNarrativeSystemPromptAppend(customSystemPrompt, guardrailMode, {
          omitBuiltin: shouldOmitBuiltinSystemPromptGuardrail(createTier, guardrailMode),
        });
        const created = useCustomAgent
          ? await withNarrativeAgentLock(agentHostDir, async () => {
              checkAccount();
              syncWorkspaceNarrativeAgent(agentHostDir, {
                allowReadFile: guardrailMode !== 'none',
                excludeDefaultComponents: createTier === 'exclude_default',
              });
              return activeTransport.createSession({ cwd: workspaceDir, systemPromptAppend: composedAppend });
            })
          : await (async () => {
              removeWorkspaceNarrativeAgent(workspaceDir);
              removeWorkspaceNarrativeAgent(agentHostDir);
              return activeTransport.createSession({ cwd: workspaceDir, systemPromptAppend: composedAppend });
            })();
        checkAccount();
        sessionId = created.sessionId;
        recreated = true;
        resumed = false;
        const actualTier = getPromptProfileSnapshot().effectiveTier;
        binding = createSessionPromptBinding(actualTier, guardrailMode, {
          allowedReadScopeDir: trustedReadPolicy.allowedScopeDir,
          allowManagedSkills: trustedReadPolicy.allowManagedSkills,
          chatScopeKey: expectedChatScopeKey,
        });
        recordSessionBinding(sessionId, binding);
        claimSessionOwner(sessionId, nodeOwner(clientId));
        loadedSessions.add(sessionId);
        currentModelId = normalizeAcpModelId(created.models?.currentModelId);
        updateModelsCache(created.models?.availableModels, created.models?.currentModelId);
      } else {
        claimSessionOwner(sessionId, nodeOwner(clientId));
      }

      // P0-A：写入/刷新会话 PreToolUse 只读授权策略；对既有会话先拿同一把 sessionMutex，防止并发生成竞态。
      const boundGrantPolicy = {
        allowRead: (binding?.toolGuardrailMode ?? guardrailMode) !== 'none',
        allowedScopeDir: binding?.allowedReadScopeDir ?? null,
        allowManagedSkills: binding?.allowManagedSkills === true,
      };
      const releaseEnsureGrantLock = recreated ? null : await sessionMutex.acquire(sessionId, sessionLockWaitMs);
      if (!recreated && !releaseEnsureGrantLock) {
        throw new HttpBodyError(409, 'REMOTE_NODE_SESSION_BUSY', '当前会话正在生成，请稍后重试。');
      }
      try {
        cleanupStaleToolReadGrants(workspaceDir);
        writeToolReadGrant(workspaceDir, sessionId, boundGrantPolicy);
      } catch {
        throw new HttpBodyError(500, 'TOOL_READ_GRANT_WRITE_FAILED', '工具读取权限策略写入失败，已取消本次会话准备。');
      } finally {
        releaseEnsureGrantLock?.();
      }

      let effectiveModelId = currentModelId || DEFAULT_ACP_MODEL_ID;
      if (requestedModelId && requestedModelId !== currentModelId) {
        await activeTransport.setModel({ sessionId, modelId: requestedModelId });
        checkAccount();
        effectiveModelId = requestedModelId;
      }
      sessionModels.set(sessionId, effectiveModelId);

      let workspaceManifestHash: string | undefined;
      try {
        if (!isHostWorkspace(clientId)) workspaceManifestHash = computeClientWorkspaceManifestHash(dataDir, clientId);
      } catch {
        workspaceManifestHash = undefined;
      }

      const finalSnapshot = getPromptProfileSnapshot();
      const payload: RemoteEnsureSessionResponse = {
        ok: true,
        sessionId,
        modelId: effectiveModelId,
        recreated,
        resumed,
        ...(workspaceManifestHash !== undefined ? { workspaceManifestHash } : {}),
        effectivePromptProfile: finalSnapshot.effectiveTier,
        promptProfileDegradedReason: finalSnapshot.degradedReason ?? null,
        promptProfile: finalSnapshot,
        ...(binding ? { promptBinding: binding } : {}),
      };
      sendJson(res, 200, payload);
    } finally {
      await endOperation();
    }
  };

  const handleTurnPrompt = async (
    clientId: string,
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> => {
    const epoch = accountEpoch;
    if (authTransition()) throw new HttpBodyError(409, 'REMOTE_NODE_AUTH_BUSY', ACP_AUTH_MESSAGES.authBusy);
    if (profileChanging) throw new HttpBodyError(409, 'REMOTE_NODE_BUSY', '节点正在切换提示词档位，请稍后重试。');
    const body = await readAuthorizedBody(req, res, maxBodyBytes);
    if (!isRecord(body)) {
      sendJson(res, 400, {
        ok: false,
        error: { code: 'REMOTE_NODE_INVALID_REQUEST', message: 'Request body must be an object' },
      });
      return;
    }

    const promptReq = body as unknown as RemoteTurnPromptRequest;
    const turnId = typeof promptReq.turnId === 'string' ? promptReq.turnId.trim() : '';
    if (!turnId || turnId.length > MAX_TURN_ID_LENGTH) {
      sendJson(res, 400, {
        ok: false,
        error: { code: 'REMOTE_NODE_INVALID_TURN_ID', message: 'Invalid or missing turnId' },
      });
      return;
    }

    const sessionId = normalizeAcpSessionId(promptReq.sessionId);
    if (!sessionId) {
      sendJson(res, 400, {
        ok: false,
        error: { code: 'REMOTE_NODE_INVALID_SESSION_ID', message: 'Invalid or missing sessionId' },
      });
      return;
    }

    if (typeof promptReq.text !== 'string' || promptReq.text.length === 0) {
      sendJson(res, 400, {
        ok: false,
        error: { code: 'REMOTE_NODE_INVALID_PROMPT', message: 'Prompt text must be non-empty' },
      });
      return;
    }

    try {
      assertSessionOwner(sessionId, nodeOwner(clientId));
    } catch (error) {
      if (
        error instanceof AcpProtocolError &&
        error.code === 'REMOTE_NODE_SESSION_OWNERSHIP_CONFLICT'
      ) {
        sendJson(res, 409, {
          ok: false,
          error: {
            code: 'REMOTE_NODE_SESSION_OWNERSHIP_CONFLICT',
            message: '远端会话归属于另一个桥接入口。',
          },
        });
        return;
      }
      throw error;
    }

    const requestedModelId = normalizeAcpModelId(promptReq.modelId);
    const tailDispatchText =
      typeof promptReq.tailDispatchText === 'string' ? promptReq.tailDispatchText : undefined;

    const releaseLock = await sessionMutex.acquire(sessionId, sessionLockWaitMs);
    if (!releaseLock) {
      sendJson(res, 409, {
        ok: false,
        error: {
          code: 'REMOTE_NODE_SESSION_BUSY',
          message: 'Session is busy with another active turn',
        },
      });
      return;
    }

    // A duplicate ID must not replace a live turn and hide it from the busy check.
    if (activeTurns.has(turnId)) {
      releaseLock();
      throw new HttpBodyError(409, 'REMOTE_NODE_SESSION_BUSY', 'Turn ID already active');
    }
    if (maintenance) {
      releaseLock();
      throw new UpdateError(409, 'REMOTE_NODE_UPDATE_IN_PROGRESS', '节点正在更新或升级，请稍后再试。');
    }
    if (authTransition() || epoch !== accountEpoch) {
      releaseLock();
      throw new HttpBodyError(409, 'REMOTE_NODE_AUTH_BUSY', ACP_AUTH_MESSAGES.authBusy);
    }
    if (profileChanging) {
      releaseLock();
      throw new HttpBodyError(409, 'REMOTE_NODE_BUSY', '节点正在切换提示词档位，请稍后重试。');
    }
    // P0-3 & P0-4：turns/prompt 入口统一执行完整会话绑定与只读作用域校验，严禁未绑定旧会话绕过或扩大权限。
    const turnEffectiveTier = getPromptProfileSnapshot().effectiveTier;
    const existingTurnBinding = getSessionBinding(sessionId);
    const requestedTurnGuardrail =
      promptReq.toolGuardrailMode !== undefined
        ? normalizeGuardrailMode(promptReq.toolGuardrailMode)
        : (existingTurnBinding?.toolGuardrailMode ?? 'none');
    if (
      !existingTurnBinding ||
      !doesSessionPromptBindingMatch(existingTurnBinding, turnEffectiveTier, requestedTurnGuardrail)
    ) {
      releaseLock();
      throw new HttpBodyError(
        409,
        'REMOTE_NODE_PROFILE_CHANGED',
        '节点提示词档位或工具模式已变更，当前会话已失效，请重新发送以新建会话。',
      );
    }
    const boundScope = existingTurnBinding.allowedReadScopeDir ?? null;
    const boundSkills = existingTurnBinding.allowManagedSkills === true;
    const reqScope =
      promptReq.toolReadScopeDir !== undefined
        ? (typeof promptReq.toolReadScopeDir === 'string' && promptReq.toolReadScopeDir.trim()
            ? promptReq.toolReadScopeDir.trim()
            : null)
        : undefined;
    if (
      (reqScope !== undefined && reqScope !== boundScope) ||
      (promptReq.toolReadAllowManagedSkills === true && !boundSkills)
    ) {
      releaseLock();
      throw new HttpBodyError(
        409,
        'REMOTE_NODE_PROFILE_CHANGED',
        '当前会话的工具读取授权范围已变更，请重新发送以刷新会话授权。',
      );
    }
    const workspaceDir = workspaceFor(clientId);
    // 在建立 SSE 之前按绑定策略刷新会话只读授权（只可沿用原绑定策略，写盘失败直接阻断）。
    try {
      cleanupStaleToolReadGrants(workspaceDir);
      writeToolReadGrant(workspaceDir, sessionId, {
        allowRead: existingTurnBinding.toolGuardrailMode !== 'none',
        allowedScopeDir: boundScope,
        allowManagedSkills: boundSkills,
      });
    } catch {
      releaseLock();
      throw new HttpBodyError(500, 'TOOL_READ_GRANT_WRITE_FAILED', '工具读取权限策略写入失败，已取消本轮生成。');
    }
    const abortController = new AbortController();
    let turnFinished = false;
    let disconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let keepAliveTimer: ReturnType<typeof setInterval> | null = null;

    const triggerCancel = (): void => {
      if (abortController.signal.aborted) {
        return;
      }
      abortController.abort();
      try {
        transport?.cancel(sessionId);
      } catch {
        // Best-effort cancel
      }
    };

    activeTurns.set(turnId, {
      clientId,
      sessionId,
      abortController,
      cancel: triggerCancel,
    });

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
      Connection: 'keep-alive',
    });
    res.flushHeaders?.();

    if (sseKeepAliveMs > 0) {
      keepAliveTimer = setInterval(() => {
        if (!res.writableEnded && !res.destroyed) {
          try {
            res.write(': keepalive\n\n');
          } catch {
            // Ignore write errors
          }
        }
      }, sseKeepAliveMs);
      keepAliveTimer.unref?.();
    }

    const onClose = (): void => {
      if (turnFinished || res.writableEnded) {
        return;
      }
      if (disconnectTimer) {
        return;
      }
      disconnectTimer = setTimeout(() => {
        disconnectTimer = null;
        if (!turnFinished) {
          logger('info', `orphan disconnect cancel turn=${turnId.slice(0, 12)}`);
          triggerCancel();
        }
      }, disconnectGraceMs);
      disconnectTimer.unref?.();
    };
    res.on('close', onClose);

    try {
      await withClientTailDispatch(workspaceDir, sessionId, isHostWorkspace(clientId) ? undefined : tailDispatchText, async () => {
        assertSessionOwner(sessionId, nodeOwner(clientId));
        if (promptReq.expectedSessionId && promptReq.expectedSessionId !== sessionId) {
          throw new AcpProtocolError('远端会话已更换，请重新发送。', 'REMOTE_NODE_SESSION_LOST');
        }
        const activeTransport = await ensureTransportConnected();
        assertSessionOwner(sessionId, nodeOwner(clientId));
        if (promptReq.expectedSessionId && !loadedSessions.has(sessionId)) {
          let reservedOwnership = false;
          if (sessionOwners.get(normalizeSessionOwnerKey(sessionId))?.kind !== 'node') {
            claimSessionOwner(sessionId, nodeOwner(clientId), true);
            reservedOwnership = true;
          }
          try {
            const resumed = await activeTransport.resumeSession({ sessionId, cwd: workspaceDir });
            if (resumed.sessionId !== sessionId) throw new Error();
          } catch (error) {
            if (reservedOwnership) {
              releaseSessionOwner(sessionId, nodeOwner(clientId));
            }
            if (
              error instanceof AcpProtocolError &&
              error.code === 'REMOTE_NODE_SESSION_OWNERSHIP_CONFLICT'
            ) {
              throw error;
            }
            throw new AcpProtocolError('远端会话恢复失败，请重新发送。', 'REMOTE_NODE_SESSION_LOST');
          }
          claimSessionOwner(sessionId, nodeOwner(clientId));
          loadedSessions.add(sessionId);
        } else {
          claimSessionOwner(sessionId, nodeOwner(clientId));
        }
        if (requestedModelId && requestedModelId !== sessionModels.get(sessionId)) {
          await activeTransport.setModel({ sessionId, modelId: requestedModelId });
          sessionModels.set(sessionId, requestedModelId);
        }

        const result = await activeTransport.prompt(
          sessionId,
          promptReq.text,
          {
            onThoughtDelta: (delta) => {
              writeSseEvent(res, { type: 'thought', text: delta });
            },
            onContentDelta: (delta) => {
              writeSseEvent(res, { type: 'content', text: delta });
            },
            onTurnUsage: (turnUsage) => {
              writeSseEvent(res, { type: 'usage', turnUsage });
            },
            onUsageUpdate: (contextUsage) => {
              writeSseEvent(res, { type: 'usage', contextUsage });
            },
          },
          abortController.signal,
        );

        writeSseEvent(res, {
          type: 'done',
          stopReason: result.stopReason,
          sessionId: result.sessionId,
          ...(result.modelId !== undefined ? { modelId: result.modelId } : {}),
          ...(result.usage !== undefined ? { usage: result.usage } : {}),
          ...(result.contextUsage !== undefined ? { contextUsage: result.contextUsage } : {}),
          ...(result.cancelled !== undefined ? { cancelled: result.cancelled } : {}),
          ...(result.ttftMs !== undefined ? { ttftMs: result.ttftMs } : {}),
          ...(result.generationMs !== undefined ? { generationMs: result.generationMs } : {}),
          ...(result.elapsedMs !== undefined ? { elapsedMs: result.elapsedMs } : {}),
        });
      });
    } catch (err) {
      const sanitized = sanitizeTurnError(err, abortController.signal.aborted);
      writeSseEvent(res, {
        type: 'error',
        code: sanitized.code,
        message: sanitized.message,
        ...(sanitized.rpcCode !== undefined ? { rpcCode: sanitized.rpcCode } : {}),
        ...(sanitized.upstreamCode !== undefined ? { upstreamCode: sanitized.upstreamCode } : {}),
      });
    } finally {
      turnFinished = true;
      res.off('close', onClose);
      if (keepAliveTimer) {
        clearInterval(keepAliveTimer);
        keepAliveTimer = null;
      }
      if (disconnectTimer) {
        clearTimeout(disconnectTimer);
        disconnectTimer = null;
      }
      activeTurns.delete(turnId);
      releaseLock();
      if (!isBusy() && transportResetPending) await flushTransportReset();
      if (!res.writableEnded) {
        res.end();
      }
    }
  };

  const handleTurnCancel = (clientId: string, turnIdRaw: string, res: http.ServerResponse): void => {
    const turnId = safeDecodePathSegment(turnIdRaw);
    if (!turnId || turnId.length > MAX_TURN_ID_LENGTH) {
      sendJson(res, 400, {
        ok: false,
        error: { code: 'REMOTE_NODE_INVALID_TURN_ID', message: 'Invalid turnId' },
      });
      return;
    }

    const active = activeTurns.get(turnId);
    if (active && active.clientId !== clientId) {
      throw new HttpBodyError(403, 'REMOTE_NODE_SESSION_OWNERSHIP_CONFLICT', 'Turn belongs to another client');
    }
    if (active) {
      active.cancel();
      const payload: RemoteTurnCancelResponse = { ok: true, cancelled: true };
      sendJson(res, 200, payload);
      return;
    }

    const payload: RemoteTurnCancelResponse = { ok: true, cancelled: false };
    sendJson(res, 200, payload);
  };

  const reconnectAcp = async (
    res: http.ServerResponse,
    reconnectOptions: { rejectActiveTurns?: boolean; ttResponse?: boolean; resetTt: boolean },
  ): Promise<void> => {
    const { rejectActiveTurns = false, ttResponse = false } = reconnectOptions;
    if (
      maintenance ||
      authTransition() ||
      reconnecting ||
      profileChanging ||
      activeNodeOperations > 0 ||
      activeTtTurns > 0 ||
      activeTtOperations > 0 ||
      (rejectActiveTurns && activeTurns.size > 0)
    ) {
      sendJson(res, 409, {
        ok: false,
        error: { code: 'REMOTE_NODE_BUSY', message: '节点正忙，请稍后再试。' },
      });
      return;
    }
    reconnecting = true;
    try {
      for (const active of activeTurns.values()) {
        active.cancel();
      }
      clearAccountCaches();
      await disposeTransport(reconnectOptions.resetTt, !hasInjectedTransportOnly);
      const activeTransport = await ensureTransportConnected();
      const connectionEpoch = activeTransport.getConnectionEpoch();
      if (ttResponse && !auth.isBusy() && (!options.probeAuthState || options.authOptions?.probeAccountEmailDetailed)) {
        await auth.refreshAccountEmail({ bypassCooldown: true });
      }
      const authState = await readAuthState(true);
      if (ttResponse) {
        const status = auth.getStatus();
        const accountLabel = authState === 'unauthenticated' ? '' : status.accountLabel;
        sendJson(res, 200, {
          ...status,
          ok: true,
          state: 'idle',
          reconnected: true,
          connectionEpoch,
          accountLabelSource: auth.getAccountEvidence().source,
          accountLabel,
          ...(accountLabel ? { accountEmail: accountLabel } : {}),
          authenticated: authState === 'authenticated',
          remoteAuthState: authState,
          authUrl: null,
          message: '已重载 ACP 连接。',
        });
        return;
      }
      const payload: RemoteReconnectResponse = {
        authState,
        accountEmail: authState === 'authenticated' ? auth.getAccountLabel() : '',
        ok: true,
        reconnected: true,
        connectionEpoch,
      };
      sendJson(res, 200, payload);
    } finally {
      reconnecting = false;
      if (!isBusy() && transportResetPending) await flushTransportReset();
    }
  };

  const handleTranscript = (clientId: string, sessionIdRaw: string, res: http.ServerResponse): void => {
    const sessionId = safeDecodePathSegment(sessionIdRaw);
    if (!sessionId || !isValidAcpSessionId(sessionId)) {
      sendJson(res, 400, {
        ok: false,
        error: { code: 'REMOTE_NODE_INVALID_SESSION_ID', message: 'Invalid sessionId' },
      });
      return;
    }

    const resolvedAppDataDir = resolveRemoteAppDataDir();
    const resolvedId = resolveAcpSessionIdPrefix(resolvedAppDataDir, sessionId);
    // Reject TT-owned transcripts (both runtime and persisted ownership, full IDs
    // and resolved/raw unique prefixes) before ever touching transcript_full.jsonl.
    if (
      (embedded && clientId !== HOST_OWNER && bindings.get(normalizeSessionOwnerKey(resolvedId)) !== clientId) ||
      foreignTranscript(clientId, sessionId) ||
      foreignTranscript(clientId, resolvedId) ||
      blockedByIncompleteIndex(clientId, resolvedId)
    ) {
      sendJson(res, 403, {
        ok: false,
        error: {
          code: 'REMOTE_NODE_SESSION_OWNERSHIP_CONFLICT',
          message: '远端会话归属于另一个桥接入口。',
        },
      });
      return;
    }
    const transcriptPath = resolveAcpTranscriptPath(resolvedAppDataDir, resolvedId);
    if (!transcriptPath || !fs.existsSync(transcriptPath)) {
      const payload: RemoteTranscriptResponse = {
        ok: true,
        sessionId,
        found: false,
        turns: [],
      };
      sendJson(res, 200, payload);
      return;
    }

    const turns = readAcpTranscriptTurns(transcriptPath, estimatePromptTextTokens);
    const payload: RemoteTranscriptResponse = {
      ok: true,
      sessionId: resolvedId,
      found: true,
      turns,
    };
    sendJson(res, 200, payload);
  };

  const getAuthStatus = (res: http.ServerResponse) => sendAuth(res, 'status');
  const refreshAccount = async (res: http.ServerResponse) => {
    if (profileChanging) {
      throw new HttpBodyError(409, 'REMOTE_NODE_BUSY', '节点正在切换提示词档位，请稍后重试。');
    }
    return sendAuth(res, 'refresh-account', await auth.refreshAccountEmail());
  };

  const exportPairing = async (body: unknown, res: http.ServerResponse): Promise<void> => {
    const record = isRecord(body) ? body : {};
    const rawEndpoint = typeof record.endpoint === 'string' ? record.endpoint.trim() : '';
    let overrideEndpoint: string | undefined;
    if (rawEndpoint) {
      const normalized = normalizePairingEndpoint(rawEndpoint);
      if (!normalized) {
        sendJson(res, 400, {
          ok: false,
          error: { code: 'INVALID_ENDPOINT', message: 'Invalid endpoint URL for pairing export.' },
        });
        return;
      }
      overrideEndpoint = normalized;
    }
    const rawName = typeof record.name === 'string' ? record.name.trim() : '';
    const overrideName = rawName ? rawName.slice(0, 48) : undefined;
    try {
      const target = embedded || requestListeners.get(res)?.role === 'internal'
        ? [...listeners.values()].find(l => l.role === 'sharing' && l.address && (l.isEnabled?.() ?? true))
        : requestListeners.get(res);
      if (!target?.address) throw new HttpBodyError(409, 'SHARING_DISABLED', 'Sharing is disabled');
      const { secret, address, tls: tlsCredentials, tlsCertPath } = target;
      const defaults = target.pairingDefaults?.();
      const exported = buildRemoteNodePairingExport({
        dataDir,
        secret,
        bindHost: address.host,
        port: address.port,
        useTls: Boolean(tlsCredentials),
        ...(tlsCredentials?.cert ? { tlsCert: tlsCredentials.cert } : {}),
        ...(tlsCertPath ? { tlsCertPath } : {}),
        overrideName: overrideName ?? defaults?.name,
        overrideEndpoint: overrideEndpoint ?? defaults?.endpoint,
      });
      sendJson(
        res,
        200,
        {
          ok: true,
          pairingUri: exported.pairingUri,
          hasCaPem: exported.hasCaPem,
          endpoint: exported.endpoint,
          name: exported.name,
          loopbackOnly: exported.loopbackOnly,
        },
        { 'Pragma': 'no-cache' },
      );
    } catch (error) {
      if (error instanceof HttpBodyError) throw error;
      const message = error instanceof Error ? error.message : 'Failed to build pairing URI';
      sendJson(res, 500, {
        ok: false,
        error: { code: 'PAIRING_EXPORT_FAILED', message },
      });
    }
  };

  // Both front doors authenticate and parse the body before entering these operations.
  const manage = async (route: string, res: http.ServerResponse, body: unknown): Promise<void> => {
    switch (route) {
      case 'auth/status': return getAuthStatus(res);
      case 'auth/start': return mutateAuth(res, 'start');
      case 'auth/submit': return mutateAuth(res, 'submit', isRecord(body) ? body.code : undefined);
      case 'auth/logout': return mutateAuth(res, 'logout');
      case 'auth/cancel': return mutateAuth(res, 'cancel');
      case 'auth/refresh-account': return refreshAccount(res);
      case 'auth/reconnect': return reconnectAcp(res, { rejectActiveTurns: true, ttResponse: true, resetTt: true });
      case 'quota/refresh':
        if (embedded && options.refreshHostQuota) return sendJson(res, 200, await options.refreshHostQuota({}));
        return sendJson(res, 200, await refreshOfficialQuota({}));
      case 'update/check': return checkUpdate(res);
      case 'update': return runUpdate(body, res);
      case 'agy/upgrade': return runAgyUpgrade(body, res);
      case 'restart': return restartNode(body, res);
      case 'pairing/export': return exportPairing(body, res);
      default: throw new HttpBodyError(404, 'NOT_FOUND', 'Unknown operation');
    }
  };

  const handleRequest = async (
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> => {
    const listener = requestListeners.get(res)!;
    const { secret, limiter: rateLimiter } = listener;
    const rawUrl = req.url ?? '/';
    const pathname = rawUrl.split('?')[0] ?? '/';

    // TT bridge routes live under an isolated namespace and never touch the
    // remote-node Bearer/rate-limit pipeline or /node/v1/* legacy semantics.
    if (pathname.startsWith('/tt/ui/pairing/')) res.setHeader('Cache-Control', 'no-store');
    if (pathname === '/tt' || pathname.startsWith('/tt/')) {
      if (ttBridge) {
        // Device tokens are shared across listeners and never convey host authority.
        await ttBridge.handleRequest(req, res, pathname, { get secret() { return listener.secret; }, embedded });
        return;
      }
      sendJson(res, 500, {
        ok: false,
        error: { code: 'REMOTE_NODE_INTERNAL_ERROR', message: 'TT bridge unavailable' },
      });
      return;
    }

    const ip = extractClientIp(req, env);

    // 1. Fail-closed rate limit + constant-time Bearer auth on EVERY route (including health & unknown).
    const preCheck = rateLimiter.check(ip);
    if (!preCheck.allowed) {
      sendJson(
        res,
        429,
        {
          ok: false,
          error: {
            code: 'REMOTE_NODE_RATE_LIMITED',
            message: 'Too many failed authentication attempts',
          },
        },
        { 'Retry-After': String(preCheck.retryAfterSec) },
      );
      return;
    }

    const token = extractBearerToken(req.headers.authorization);
    const staged = pathname === '/node/v1/pairing/reset/commit' && listener.role === 'sharing'
      ? ttBridge?.pendingSecret() : undefined;
    if (!verifyBearerSecret(token, secret) && !(staged && verifyBearerSecret(token, staged))) {
      const failureStatus = rateLimiter.recordFailure(ip);
      if (!failureStatus.allowed) {
        sendJson(
          res,
          429,
          {
            ok: false,
            error: {
              code: 'REMOTE_NODE_RATE_LIMITED',
              message: 'Too many failed authentication attempts',
            },
          },
          { 'Retry-After': String(failureStatus.retryAfterSec) },
        );
        return;
      }
      sendJson(res, 401, {
        ok: false,
        error: {
          code: 'REMOTE_NODE_AUTH_FAILED',
          message: 'Unauthorized',
        },
      });
      return;
    }

    rateLimiter.recordSuccess(ip);
    if (embedded && listener.role === 'sharing' && pathname.startsWith('/node/v1/') &&
        embeddedHostOnlyRoutes.has(pathname.slice('/node/v1/'.length))) {
      return sendJson(res, 403, {
        ok: false, error: { code: 'EMBEDDED_HOST_FORBIDDEN', message: 'Host-only operation' },
      });
    }

    const method = (req.method ?? 'GET').toUpperCase();

    // 2. GET /node/v1/health — always returns version/capability metadata cleanly after auth.
    if (method === 'GET' && pathname === '/node/v1/health') {
      await handleHealth(req, res);
      return;
    }

    // 3. Reject anything outside /node/v1/* (NEVER expose OpenAI /v1/*).
    if (!pathname.startsWith('/node/v1/')) {
      sendJson(res, 404, {
        ok: false,
        error: { code: 'REMOTE_NODE_NOT_FOUND', message: 'Not found' },
      });
      return;
    }

    // 4. Protocol version check on all non-health /node/v1/* routes.
    const protoHeader = getHeaderString(req, REMOTE_NODE_PROTOCOL_HEADER);
    const clientProtocol = parseStrictPositiveInt(protoHeader);
    if (clientProtocol === null) {
      sendJson(res, 426, {
        ok: false,
        error: {
          code: 'REMOTE_NODE_VERSION_MISMATCH',
          message: 'Missing or invalid X-Agy-Node-Protocol header',
          details: {
            localProtocol: 0,
            remoteProtocol: REMOTE_NODE_PROTOCOL_VERSION,
            minClientProtocol: REMOTE_NODE_MIN_CLIENT_PROTOCOL,
            remoteNodeVersion: nodeVersion,
          },
        },
      });
      return;
    }

    const compat = checkProtocolCompatibility(clientProtocol, {
      protocolVersion: REMOTE_NODE_PROTOCOL_VERSION,
      minClientProtocol: REMOTE_NODE_MIN_CLIENT_PROTOCOL,
      nodeVersion,
    });
    if (!compat.compatible) {
      sendJson(res, 426, {
        ok: false,
        error: {
          code: compat.code,
          message: 'Protocol version mismatch',
          details: {
            localProtocol: compat.localProtocol,
            remoteProtocol: compat.remoteProtocol,
            minClientProtocol: compat.minClientProtocol,
            remoteNodeVersion: nodeVersion,
          },
        },
      });
      return;
    }

    // 5. Client instance ID check on all non-health /node/v1/* routes.
    const clientId = requestClientId(req, listener);
    if (!clientId) {
      sendJson(res, 400, {
        ok: false,
        error: {
          code: 'REMOTE_NODE_INVALID_CLIENT_ID',
          message: 'Invalid or missing X-Agy-Client-Id header',
        },
      });
      return;
    }

    if (method === 'POST' && pathname.startsWith('/node/v1/pairing/')) {
      if (!secureTtTransport(req, env)) return sendJson(res, 403, { ok: false, error: { code: 'INSECURE_TRANSPORT' } });
      const body = await readAuthorizedBody(req, res, 16384);
      if (pathname === '/node/v1/pairing/export') return exportPairing(body, res);
      if (ttBridge && /^\/node\/v1\/pairing\/reset\/(prepare|commit)$/.test(pathname)) {
        return ttBridge.resetPairing(res, pathname, isRecord(body) ? body.operationId : undefined, 'st:' + clientId);
      }
      return sendJson(res, 404, { ok: false });
    }
    if (method === 'GET' && pathname === '/node/v1/auth/status') return getAuthStatus(res);
    if (method === 'POST') {
      switch (pathname) {
        case '/node/v1/update':
        case '/node/v1/agy/upgrade':
        case '/node/v1/restart':
          return manage(pathname.slice('/node/v1/'.length), res, await readAuthorizedBody(req, res, maxBodyBytes));
        case '/node/v1/auth/submit':
          return manage('auth/submit', res, await readAuthorizedBody(req, res, Math.min(maxBodyBytes, 16_384)));
        case '/node/v1/auth/reconnect':
          if (!embedded || listener.role !== 'internal') break;
          req.resume();
          return manage('auth/reconnect', res, {});
        case '/node/v1/update/check':
        case '/node/v1/auth/start':
        case '/node/v1/auth/cancel':
        case '/node/v1/auth/logout':
        case '/node/v1/auth/refresh-account':
          req.resume();
          return manage(pathname.slice('/node/v1/'.length), res, {});
      }
    }

    // 6. Dispatch /node/v1/* routes.
    if (method === 'GET' && pathname === '/node/v1/prompt-profile') {
      sendJson(res, 200, { ok: true, promptProfile: getPromptProfileSnapshot() });
      return;
    }
    if (method === 'POST' && pathname === '/node/v1/prompt-profile') {
      if (!(embedded && listener.role === 'internal') && !secureTtTransport(req, env)) {
        return sendJson(res, 403, {
          ok: false,
          error: { code: 'INSECURE_TRANSPORT', message: '公网明文 HTTP 不允许修改节点提示词档位。' },
        });
      }
      const body = await readAuthorizedBody(req, res, Math.min(maxBodyBytes, 16_384));
      await handleUpdatePromptProfile(body, res);
      return;
    }
    if (method === 'GET' && pathname === '/node/v1/models') {
      await handleModels(clientId, res);
      return;
    }
    if (method === 'POST' && pathname === '/node/v1/quota/refresh') {
      if (embedded && listener.role === 'internal') {
        const body = await readAuthorizedBody(req, res, 16384);
        const input = isRecord(body) ? body : {};
        if (options.refreshHostQuota) return sendJson(res, 200, await options.refreshHostQuota(input));
        return sendJson(res, 200, await refreshOfficialQuota({
          bypassCooldown: input.bypassCooldown === true,
          minIntervalMs: typeof input.minIntervalMs === 'number' ? input.minIntervalMs : undefined,
        }));
      }
      req.resume();
      await manage('quota/refresh', res, {});
      return;
    }
    if (method === 'POST' && pathname === '/node/v1/workspace/sync') {
      if (isHostWorkspace(clientId)) {
        req.resume();
        return sendJson(res, 403, { ok: false, error: { code: 'HOST_WORKSPACE_MANAGED' } });
      }
      await handleWorkspaceSync(clientId, req, res);
      return;
    }
    if (method === 'POST' && pathname === '/node/v1/sessions/close') {
      await handleSessionClose(clientId, req, res);
      return;
    }
    if (method === 'POST' && pathname === '/node/v1/sessions/ensure') {
      await handleSessionsEnsure(clientId, req, res);
      return;
    }
    if (method === 'POST' && pathname === '/node/v1/turns/prompt') {
      await handleTurnPrompt(clientId, req, res);
      return;
    }
    if (method === 'POST' && pathname === '/node/v1/reconnect') {
      await reconnectAcp(res, { rejectActiveTurns: true, resetTt: embedded });
      return;
    }

    const cancelMatch = TURN_CANCEL_PATH_RE.exec(pathname);
    if (method === 'POST' && cancelMatch && cancelMatch[1]) {
      handleTurnCancel(clientId, cancelMatch[1], res);
      return;
    }

    const transcriptMatch = TRANSCRIPT_PATH_RE.exec(pathname);
    if (method === 'GET' && transcriptMatch && transcriptMatch[1]) {
      handleTranscript(clientId, transcriptMatch[1], res);
      return;
    }

    sendJson(res, 404, {
      ok: false,
      error: { code: 'REMOTE_NODE_NOT_FOUND', message: 'Not found' },
    });
  };

  const beginTtOperation = (): (() => Promise<void>) => {
    activeTtOperations += 1;
    let released = false;
    return async () => {
      if (released) {
        return;
      }
      released = true;
      activeTtOperations = Math.max(0, activeTtOperations - 1);
      if (!isBusy() && transportResetPending) {
        await flushTransportReset();
      }
    };
  };

  const beginTtTurn = (): (() => Promise<void>) => {
    activeTtTurns += 1;
    activeTtOperations += 1;
    let released = false;
    return async () => {
      if (released) {
        return;
      }
      released = true;
      activeTtTurns = Math.max(0, activeTtTurns - 1);
      activeTtOperations = Math.max(0, activeTtOperations - 1);
      if (!isBusy() && transportResetPending) {
        await flushTransportReset();
      }
    };
  };

  const isTtAuthRequired = async (): Promise<boolean> => {
    if (auth.isExplicitlySignedOut()) {
      invalidateTtAuthStateOnce();
      return true;
    }
    const official = await probeOfficialAuthStatusCached();
    if (official === 'unauthenticated') {
      invalidateTtAuthStateOnce();
      return true;
    }
    if (official === 'authenticated') {
      ttAuthInvalidated = false;
      return false;
    }
    if (immediateAuthState() === 'authenticated' || positiveEvidence()) {
      ttAuthInvalidated = false;
      return false;
    }
    if (options.probeAuthState) {
      try {
        const tokenState = await options.probeAuthState();
        if (tokenState === 'unauthenticated') {
          invalidateTtAuthStateOnce();
          return true;
        }
        if (tokenState === 'authenticated') {
          ttAuthInvalidated = false;
        }
      } catch {
        // Token evidence unavailable; keep fail-open to the controller.
      }
    }
    // No negative evidence: a new controller round starts, so a later ACP
    // auth-invalidated callback must be able to clear tickets issued in it.
    ttAuthInvalidated = false;
    return false;
  };

  const probeTtAgyStatus = async (): Promise<{
    agyVersion: string;
    acpAvailable: boolean;
    versionProbeFailed: boolean;
  }> => {
    let acpAvailable = false;
    try {
      acpAvailable = Boolean(
        await (options.probeAgyAvailable
          ? options.probeAgyAvailable()
          : defaultProbeAgyAvailable()),
      );
    } catch {
      acpAvailable = false;
    }
    let agyVersion = '';
    let versionProbeFailed = false;
    try {
      const raw = await (options.probeAgyVersionFn ?? probeAgyVersion)(deps);
      if (typeof raw === 'string') {
        agyVersion = raw;
      }
    } catch {
      agyVersion = '';
      versionProbeFailed = true;
    }
    return { agyVersion, acpAvailable, versionProbeFailed };
  };

  ttBridge = createTtBridge({
    hostLanAccess: embedded ? options.hostLanAccess : undefined,
    dataDir,
    embedded,
    nodeSecret: options.secret?.trim() || randomUUID(),
    pluginVersion: currentVersion,
    logger,
    now,
    env,
    agentHostDir,
    mainRateLimiter: rateLimiter,
    getTransportGeneration: () => transportGeneration,
    ensureTransportConnected,
    getActiveTransport: () => transport,
    claimSessionOwner: (sessionId, owner) => claimSessionOwner(sessionId, owner),
    assertSessionOwner: (sessionId, owner) => assertSessionOwner(sessionId, owner),
    prepareSessions(clientId) {
      // Backfill Wave 4 bindings before resetSession can remove them from the store.
      const ids = [...ownership.refresh().values()].filter(row => row.clientId === clientId &&
        !sessionOwners.has(normalizeSessionOwnerKey(row.id))).map(row => row.id);
      if (ownership.corruptedClients.has(clientId)) throw ownershipConflictError();
      if (ids.length) ownership.remember(clientId, ids);
    },
    resolveSession(key) {
      const stored = ownership.refresh();
      const exact = stored.get(key);
      if (exact) return exact.id;
      const candidates = new Set([
        ...stored.keys(),
        ...sessionOwners.keys(),
        ...bindings.keys(),
      ].filter(id => id.startsWith(key)));
      if (candidates.size !== 1) return undefined;
      return stored.get([...candidates][0]!)?.id;
    },
    ownedSessions(clientId) {
      const current = ownership.refresh();
      if (ownership.corruptedClients.has(clientId)) {
        throw new AcpProtocolError('TT session store unavailable', 'TT_OWNERSHIP_UNAVAILABLE');
      }
      if (current !== indexedOwners) {
        indexedOwners = current;
        ownedIds.clear();
      }
      let ids = ownedIds.get(clientId);
      if (!ids) {
        ids = [...current.values()].filter(row => {
          const k = normalizeSessionOwnerKey(row.id);
          return row.clientId === clientId &&
            sessionOwners.get(k)?.kind !== 'node' &&
            !bindings.has(k);
        }).map(row => row.id);
        ownedIds.set(clientId, ids);
      }
      return ids;
    },
    get acpAppDataDir() { return resolveRemoteAppDataDir(); },
    maxRuntimes: options.ttMaxRuntimes ?? 8,
    accountSnapshot,
    manage,
    pairingReset: capabilities.pairingReset === true,
    nextSharingSecret: embedded ? options.nextSharingSecret : undefined,
    rotationBusy: () => {
      const state = getUpdateState();
      return closing || maintenance || reconnecting || profileChanging || authTransition() || isBusy() ||
        state.updateInProgress || state.agyUpgradeInProgress;
    },
    persistSecret(secret) {
      if (embedded) {
        if (!options.persistSharingSecret) throw new Error('Missing sharing credential store');
        options.persistSharingSecret(secret);
      } else {
        const file = path.join(dataDir, 'node-config.json');
        const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { version: 1, createdAt: now() };
        writeJsonAtomicSync(file, { ...previous, secret }, { mode: 0o600 });
      }
      for (const listener of listeners.values()) if (listener.role === 'sharing') listener.secret = secret;
    },
    pinTtSession,
    getPromptProfileSnapshot,
    updatePromptProfile: (body, res) => handleUpdatePromptProfile(body, res),
    recordSessionBinding,
    getSessionBinding,
    isAdmissionBlocked: () =>
      maintenance ||
      authTransition() ||
      reconnecting ||
      profileChanging ||
      Boolean(pendingTransportExit || pendingExitingTransport) ||
      closing,
    beginTtTurn,
    beginTtOperation,
    isTtAuthRequired,
    notifyTtAuthInvalidated: () => invalidateTtAuthStateOnce(),
    probeAgyStatus: probeTtAgyStatus,
    ...(options.ttProbeCacheTtlMs !== undefined
      ? { probeCacheTtlMs: options.ttProbeCacheTtlMs }
      : {}),
    ...(options.ttFallbackModels ? { fallbackModels: options.ttFallbackModels } : {}),
  });

  const createListener = (options: RemoteNodeListenerOptions): RemoteNodeServerHandle => {
    const secret = options.secret.trim();
    if (!secret) throw new Error('RemoteNodeServer requires a non-empty secret');
    if (closing) throw new Error('Runtime already closed');
    const internal = options.role === 'internal';
    const host = options.host ?? REMOTE_NODE_DEFAULT_HOST;
    const port = options.port ?? REMOTE_NODE_DEFAULT_PORT;
    if (embedded && !internal && options.role !== 'sharing') throw new Error('Invalid listener role');
    if (internal && host !== '127.0.0.1') throw new Error('Internal listener requires 127.0.0.1');
    for (const other of listeners.values()) {
      if (other.role !== options.role && other.secret === secret) throw new Error('Distinct listener secrets required');
    }
    const context: ListenerContext = {
      ...options, secret, address: null, tls: resolveTlsCredentials(options),
      limiter: internal ? new AuthRateLimiter({ now }) : rateLimiter,
    };
    const tlsCredentials = context.tls;
    let stopped = false;
    const scheme = tlsCredentials ? 'https' : 'http';

    const requestListener = (req: http.IncomingMessage, res: http.ServerResponse): void => {
      if (stopped || closing || options.isEnabled?.() === false) {
        return sendJson(res, 503, { ok: false, error: { code: 'NODE_UNAVAILABLE' } });
      }
      requestListeners.set(res, context);
      pendingRequests++;
      void handleRequest(req, res).finally(() => { pendingRequests--; }).catch((err) => {
        if (err instanceof UpdateError) {
          const details = {
            ...(err.manualCommand ? { manualCommand: err.manualCommand } : {}),
            ...(err.rolledBack !== undefined ? { rolledBack: err.rolledBack } : {}),
          };
          return sendJson(res, err.statusCode, {
            ok: false, error: { code: err.code, message: err.message, details },
          });
        }
        if (err instanceof HttpBodyError) {
          sendJson(res, err.statusCode, {
            ok: false,
            error: { code: err.code, message: err.message },
          });
          return;
        }
        logger('error', 'unhandled remote-node request error');
        sendJson(res, 500, {
          ok: false,
          error: { code: 'REMOTE_NODE_INTERNAL_ERROR', message: 'Internal server error' },
        });
      });
    };

    const server: http.Server | https.Server = tlsCredentials
      ? https.createServer({ cert: tlsCredentials.cert, key: tlsCredentials.key }, requestListener)
      : http.createServer(requestListener);

    // Harden HTTP/TCP keep-alive for mobile LAN / VPN SSE streaming so idle
    // NAT/VPN hops or long thinking turns do not drop responses prematurely.
    server.keepAliveTimeout = 65_000;
    server.headersTimeout = 70_000;
    server.requestTimeout = 0;
    server.on('connection', (socket) => {
      try {
        socket.setKeepAlive(true, 15_000);
      } catch {
        // Best-effort TCP keep-alive for mocked or already-closed sockets.
      }
    });

    const bind = (): Promise<RemoteNodeServerAddress> =>
      new Promise<RemoteNodeServerAddress>((resolve, reject) => {
        if (closing || stopped) {
          reject(new Error('Server already closed'));
          return;
        }
        const onError = (err: Error): void => {
          server.off('listening', onListening);
          reject(err);
        };
        const onListening = (): void => {
          server.off('error', onError);
          const addr = server.address();
          const boundPort = typeof addr === 'object' && addr ? addr.port : port;
          const boundHost = typeof addr === 'object' && addr ? addr.address : host;
          const formattedHost = boundHost.includes(':') ? `[${boundHost}]` : boundHost;
          context.address = {
            host: boundHost,
            port: boundPort,
            url: `${scheme}://${formattedHost}:${boundPort}`,
          };
          resolve(context.address);
        };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(port, host);
      });

    let starting: Promise<RemoteNodeServerAddress> | undefined;
    let stopping: Promise<void> | undefined;
    const close = async () => {
      stopped = true;
      if (starting) await starting.catch(() => undefined);
      context.address = null;
      await new Promise<void>((resolve) => {
        if (!server.listening) {
          resolve();
          return;
        }
        server.close(() => resolve());
        server.closeIdleConnections?.();
        server.closeAllConnections?.();
      });
      listeners.delete(handle);
    };
    const handle: RemoteNodeServerHandle = {
      server,
      start: () => stopped || closing ? Promise.reject(new Error('Server already closed'))
        : starting ??= bind().catch(err => { starting = undefined; throw err; }),
      close: () => stopping ??= close(),
      getAddress: () => context.address,
      getActiveTurnCount: () => activeTurns.size + activeTtTurns,
    };
    listeners.set(handle, context);
    return handle;
  };

  const close = async (): Promise<void> => {
    closing = true;
    clearLingeringExitTimer();
    if (!options.hostAuth) auth.dispose();
    for (const active of activeTurns.values()) {
      active.cancel();
    }
    activeTurns.clear();
    sessionMutex.clearAll();
    await Promise.all([...listeners.keys()].map(listener => listener.close()));
    const bridge = ttBridge;
    ttBridge = null;
    if (bridge) {
      try {
        await bridge.dispose();
      } catch {
        // Best-effort TT bridge disposal.
      }
    }
    // P0-B：关闭与节点交接必须等待当前与遗留 ACP 子进程退出屏障，避免释放服务锁后与新 runtime 双进程重叠。
    try {
      try {
        await disposeTransport(false, !hasInjectedTransportOnly);
      } catch (error) {
        // A timeout leaves the transport pending for one final exit check.
        if (!(error instanceof HttpBodyError && error.code === 'ACP_PROCESS_EXIT_TIMEOUT')) throw error;
      }
      await awaitPreviousTransportExit(5000);
    } finally {
      clearLingeringExitTimer();
    }
  };

  const getActivity = () => ({
    activeTurns: activeTurns.size,
    activeTtTurns,
    activeOperations: activeNodeOperations + activeTtOperations,
    maintenance,
    busy: isBusy() || maintenance || authTransition() || auth.isBusy() || reconnecting ||
      pendingRequests > 0 || !!quotaInFlight || !!modelsInFlight,
  });
  let shutdown: Promise<void> | undefined;
  return {
    createListener,
    refreshOfficialQuota,
    getQuotaSnapshot: getCurrentQuotaSnapshot,
    async resetAccount() {
      ttAuthInvalidated = false;
      await resetAccountRuntimeState();
    },
    async releaseTransport() {
      transportResetPending = true;
      await flushTransportReset();
    },
    getActivity,
    isBusy: () => getActivity().busy,
    close: () => shutdown ??= close(),
    async rotateTtCredentials(secret) {
      if (!ttBridge || closing) throw new Error('Runtime closed');
      await ttBridge.rotateCredentials(secret);
    },
    registerHostSessions(ids) {
      if (!embedded || closing || nodeOwnersCorrupted) throw ownershipConflictError();
      const next = new Map(bindings);
      for (const id of ids) {
        const key = normalizeSessionOwnerKey(normalizeAcpSessionId(id));
        assertSessionOwner(key, nodeOwner(HOST_OWNER));
        next.set(key, HOST_OWNER);
      }
      if (next.size === bindings.size) return;
      writeJsonAtomicSync(bindingsFile, Object.fromEntries(next), { mode: 0o600 });
      for (const [key, owner] of next) bindings.set(key, owner);
      ownedIds.clear();
    },
  };
}
