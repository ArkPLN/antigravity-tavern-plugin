import type {
  AcpContextUsage,
  AcpModelInfo,
  AcpUsageStats,
} from '../acp-driver/types.js';
import type { NarrativeToolGuardrailMode } from '../acp-driver/workspace-guard.js';
import type {
  AcpPromptProfileDegradedReason,
  AcpPromptProfileTier,
  NodePromptProfileSnapshot,
  NodePromptProfileUpdateRequest,
  SessionPromptBinding,
} from './prompt-profile.js';
import type { OfficialQuotaSnapshot } from './protocol.js';
import type { AcpPromptTurn } from '../st-server-plugin/acp-prompt-inspector.js';

export const LOCAL_NODE_ID = 'local';
export const USAGE_NODE_SCOPE_ACTIVE = '__active__';
export const USAGE_NODE_SCOPE_ALL = '__all__';
export const RESERVED_REMOTE_NODE_IDS = new Set<string>([
  LOCAL_NODE_ID,
  USAGE_NODE_SCOPE_ACTIVE,
  USAGE_NODE_SCOPE_ALL,
]);

export const REMOTE_NODE_PROTOCOL_VERSION = 1;
export const REMOTE_NODE_MIN_CLIENT_PROTOCOL = 1;
export const REMOTE_NODE_PROTOCOL_HEADER = 'x-agy-node-protocol';
export const REMOTE_NODE_CLIENT_ID_HEADER = 'x-agy-client-id';
export const REMOTE_NODE_DEFAULT_HOST = '127.0.0.1';
export const REMOTE_NODE_DEFAULT_PORT = 18767;
export const REMOTE_NODE_SSE_KEEPALIVE_MS = 10_000;
export const REMOTE_NODE_DISCONNECT_GRACE_MS = 1_500;
export const REMOTE_NODE_SESSION_LOCK_WAIT_MS = 3_000;

export type RemoteNodeAuthState = 'authenticated' | 'unauthenticated' | 'unknown';

export interface RemoteNodeErrorPayload {
  code: string;
  message: string;
  details?: Record<string, string | number | boolean>;
}

export interface RemoteNodeRecord {
  id: string;
  name: string;
  note?: string;
  lastKnownEmail?: string;
  endpoint: string;
  secret: string;
  /** Present only while the remote commit outcome is unknown. Never part of public state. */
  previousSecret?: string;
  tlsCaPath?: string;
  allowInsecurePublicHttp?: boolean;
  createdAt: number;
  updatedAt: number;
}

export type RemoteNodePublicRecord = Omit<RemoteNodeRecord, 'secret' | 'previousSecret'> & {
  hasSecret: boolean;
};

export interface AcpNodesStoreData {
  version: 1;
  clientInstanceId: string;
  activeNodeId: string;
  usageNodeScope: string;
  remoteNodes: RemoteNodeRecord[];
}

export interface RemoteNodeCapabilities {
  streaming: boolean;
  cancel: boolean;
  workspaceSync: boolean;
  quotaRefresh: boolean;
  pairingReset?: boolean;
  transcript: boolean;
  tailDispatch: boolean;
  /** 支持节点级官方提示词档位管理（版本号 >= 1）。 */
  promptProfileVersion?: number;
}

export type UpdateMode = 'git' | 'docker-hot' | 'docker-readonly' | 'release-bundle' | 'readonly';
export function isUpdateMode(value: unknown): value is UpdateMode {
  return value === 'git' || value === 'docker-hot' || value === 'docker-readonly' ||
    value === 'release-bundle' || value === 'readonly';
}
export type RuntimePlatform = 'linux' | 'win32' | 'darwin' | 'other';

export interface RemoteNodeHealthResponse {
  readonly pluginVersion?: string;
  readonly commit?: string;
  readonly agyVersion?: string;
  readonly agyOutdated?: boolean;
  readonly minRecommendedAgyVersion?: string;
  readonly updateMode?: UpdateMode;
  readonly platform?: RuntimePlatform;
  readonly bootId?: string;
  ok: boolean;
  protocolVersion: number;
  minClientProtocol: number;
  nodeVersion: string;
  authState: RemoteNodeAuthState;
  accountEmail?: string;
  capabilities: RemoteNodeCapabilities;
  agyAvailable: boolean;
  workspaceManifestHash?: string;
  /** 节点当前官方提示词档位快照（旧节点缺省）。 */
  promptProfile?: NodePromptProfileSnapshot;
}

export interface RemoteNodePromptProfileResponse {
  ok: boolean;
  promptProfile: NodePromptProfileSnapshot;
  processRestarted?: boolean;
  sessionResetRequired?: boolean;
}

export type RemoteNodePromptProfileUpdateRequest = NodePromptProfileUpdateRequest;

export interface RemoteNodeUpdateCheckResponse {
  ok: boolean;
  currentVersion: string;
  currentCommit: string;
  installedVersion?: string;
  installedCommit?: string;
  restartRequired?: boolean;
  latestVersion: string;
  latestCommit: string;
  updateAvailable: boolean;
  behindCount?: number;
  updateMode: UpdateMode;
  platform: RuntimePlatform;
  agyVersion: string;
  agyOutdated: boolean;
  minRecommendedAgyVersion: string;
  checkedAt: number;
  manualCommand?: string;
}

export interface RemoteNodeUpdateResponse {
  ok: boolean;
  updated: boolean;
  restarting: boolean;
  previousVersion: string;
  previousCommit: string;
  newVersion: string;
  newCommit: string;
  installedVersion?: string;
  installedCommit?: string;
  restartRequired?: boolean;
  updateMode: UpdateMode;
  message?: string;
}

export interface RemoteNodeAgyUpgradeResponse {
  ok: boolean;
  previousVersion: string;
  newVersion: string;
  reloaded: boolean;
  rolledBack?: boolean;
  message?: string;
}

export interface RemoteNodeRestartResponse {
  ok: boolean;
  restarting: boolean;
  previousBootId?: string;
  message?: string;
}

export interface SystemUpdateStatusResponse {
  ok: boolean;
  currentVersion: string;
  currentCommit: string;
  installedVersion?: string;
  installedCommit?: string;
  restartRequired?: boolean;
  agyVersion: string;
  agyOutdated: boolean;
  agyCliUpdateRequired: boolean;
  minRecommendedAgyVersion: string;
  updateMode: UpdateMode;
  platform: RuntimePlatform;
  canRestart: boolean;
  canRestartService?: boolean;
  manualCommand?: string;
  updateInProgress: boolean;
  agyUpgradeInProgress: boolean;
}

export interface RemoteNodeModelsResponse {
  ok: boolean;
  models: AcpModelInfo[];
  defaultModelId: string;
}

export interface RemoteNodeQuotaRefreshResponse {
  ok: boolean;
  refreshed: boolean;
  cooldown: boolean;
  quota: OfficialQuotaSnapshot;
}

export interface RemoteWorkspaceManifestEntry {
  path: string;
  sha256: string;
  bytes: number;
}

export interface RemoteWorkspaceSyncFile {
  path: string;
  content: string;
}

export interface RemoteWorkspaceSyncRequest {
  manifest: RemoteWorkspaceManifestEntry[];
  files: RemoteWorkspaceSyncFile[];
}

export interface RemoteWorkspaceSyncResponse {
  ok: boolean;
  workspaceManifestHash: string;
  writtenCount: number;
  deletedCount: number;
  incomplete?: boolean;
  missingPaths?: string[];
}

export interface RemoteEnsureSessionRequest {
  expectedSessionId?: string;
  chatKey: string;
  sessionId?: string;
  modelId?: string;
  systemPromptAppend?: string;
  toolGuardrailMode?: NarrativeToolGuardrailMode;
  /** 本轮 PreToolUse 会话级只读授权作用域（`global` / `chat-xxx` / `null`）。 */
  toolReadScopeDir?: string | null;
  /** 本轮 PreToolUse 是否允许读取受管 Skill 文档（`agy-tp-*`）。 */
  toolReadAllowManagedSkills?: boolean;
  forceNew?: boolean;
}

export interface RemoteEnsureSessionResponse {
  ok: boolean;
  sessionId: string;
  modelId: string;
  recreated: boolean;
  resumed: boolean;
  workspaceManifestHash?: string;
  /** 节点本次实际生效的提示词档位与快照。 */
  effectivePromptProfile?: AcpPromptProfileTier;
  promptProfileDegradedReason?: AcpPromptProfileDegradedReason | null;
  promptProfile?: NodePromptProfileSnapshot;
  promptBinding?: SessionPromptBinding;
}

export interface RemoteTurnPromptRequest {
  expectedSessionId?: string;
  turnId: string;
  sessionId: string;
  text: string;
  modelId?: string;
  tailDispatchText?: string;
  toolGuardrailMode?: NarrativeToolGuardrailMode;
  toolReadScopeDir?: string | null;
  toolReadAllowManagedSkills?: boolean;
}

export type RemoteTurnSseEvent =
  | { type: 'thought'; text: string }
  | { type: 'content'; text: string }
  | { type: 'usage'; contextUsage?: AcpContextUsage; turnUsage?: AcpUsageStats }
  | {
      type: 'done';
      stopReason: string;
      sessionId: string;
      modelId?: string;
      usage?: AcpUsageStats;
      contextUsage?: AcpContextUsage;
      cancelled?: boolean;
      ttftMs?: number;
      generationMs?: number;
      elapsedMs?: number;
    }
  | {
      type: 'error';
      code: string;
      message: string;
      rpcCode?: number;
      upstreamCode?: string;
    };

export interface RemoteTurnCancelResponse {
  ok: boolean;
  cancelled: boolean;
}

export interface RemoteReconnectResponse {
  authState?: RemoteNodeAuthState;
  accountEmail?: string;
  ok: boolean;
  reconnected: boolean;
  connectionEpoch: number;
}

export interface RemoteTranscriptResponse {
  ok: boolean;
  sessionId: string;
  found: boolean;
  turns: AcpPromptTurn[];
}

export type EndpointSecurityCategory =
  | 'https'
  | 'loopback'
  | 'private'
  | 'tailscale_cgnat'
  | 'public_http';

export type EndpointSecurityResult =
  | {
      ok: true;
      normalizedUrl: string;
      category: EndpointSecurityCategory;
      requiresInsecureConfirm: boolean;
    }
  | {
      ok: false;
      code:
        | 'INVALID_ENDPOINT_URL'
        | 'UNSUPPORTED_ENDPOINT_SCHEME'
        | 'ENDPOINT_CREDENTIALS_FORBIDDEN'
        | 'ENDPOINT_SSRF_BLOCKED';
      message: string;
    };

export type ProtocolCompatibilityResult =
  | {
      compatible: true;
      localProtocol: number;
      remoteProtocol: number;
      minClientProtocol: number;
      remoteNodeVersion?: string;
    }
  | {
      compatible: false;
      code: 'REMOTE_NODE_VERSION_MISMATCH';
      localProtocol: number;
      remoteProtocol: number;
      minClientProtocol: number;
      remoteNodeVersion?: string;
    };

const BLOCKED_METADATA_HOSTS = new Set<string>([
  'metadata.google.internal',
  'metadata.goog',
  'metadata',
  'instance-data',
  'metadata.azure.internal',
]);

const CLIENT_INSTANCE_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const MANAGED_PROMPT_LIB_FILE_RE =
  /^prompt-library\/(?:global|chat-[0-9a-f]{16})\/[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.md$/;
const MANAGED_PROMPT_LIB_SKILL_RE =
  /^prompt-library\/(?:global|chat-[0-9a-f]{16})\/[A-Za-z0-9][A-Za-z0-9._-]{0,127}\/SKILL\.md$/;
const MANAGED_AGENT_SKILL_RE =
  /^\.agents\/skills\/agy-tp-[A-Za-z0-9][A-Za-z0-9._-]{0,127}\/SKILL\.md$/;

type Ipv4Octets = readonly [number, number, number, number];

function parseIpv4(host: string): Ipv4Octets | null {
  const parts = host.split('.');
  if (parts.length !== 4) {
    return null;
  }

  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const value = Number(part);
    if (!Number.isInteger(value) || value < 0 || value > 255) {
      return null;
    }
    octets.push(value);
  }

  const [a, b, c, d] = octets;
  if (a === undefined || b === undefined || c === undefined || d === undefined) {
    return null;
  }
  return [a, b, c, d];
}

function parseIpv6HextetSection(section: string): number[] | null {
  if (section === '') {
    return [];
  }
  const tokens = section.split(':');
  const groups: number[] = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token === undefined || token === '') {
      return null;
    }

    if (token.includes('.')) {
      if (i !== tokens.length - 1) {
        return null;
      }
      const ipv4 = parseIpv4(token);
      if (!ipv4) {
        return null;
      }
      groups.push((ipv4[0] << 8) | ipv4[1], (ipv4[2] << 8) | ipv4[3]);
      continue;
    }

    if (!/^[0-9a-f]{1,4}$/i.test(token)) {
      return null;
    }
    groups.push(Number.parseInt(token, 16));
  }

  return groups;
}

function parseIpv6(rawHost: string): readonly number[] | null {
  if (!rawHost.includes(':')) {
    return null;
  }

  const zoneIdx = rawHost.indexOf('%');
  const addr = zoneIdx >= 0 ? rawHost.slice(0, zoneIdx) : rawHost;
  const doubleColonParts = addr.split('::');
  if (doubleColonParts.length > 2) {
    return null;
  }

  if (doubleColonParts.length === 1) {
    const groups = parseIpv6HextetSection(doubleColonParts[0] ?? '');
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseIpv6HextetSection(doubleColonParts[0] ?? '');
  const right = parseIpv6HextetSection(doubleColonParts[1] ?? '');
  if (!left || !right) {
    return null;
  }

  const missing = 8 - (left.length + right.length);
  if (missing < 1) {
    return null;
  }

  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function extractMappedIpv4(groups: readonly number[]): Ipv4Octets | null {
  if (
    groups.length !== 8 ||
    groups[0] !== 0 ||
    groups[1] !== 0 ||
    groups[2] !== 0 ||
    groups[3] !== 0 ||
    groups[4] !== 0 ||
    groups[5] !== 0xffff
  ) {
    return null;
  }

  const hi = groups[6];
  const lo = groups[7];
  if (hi === undefined || lo === undefined) {
    return null;
  }
  return [(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff];
}

function isSsrfBlockedIpv4(ipv4: Ipv4Octets): boolean {
  const [a, b] = ipv4;
  return (a === 169 && b === 254) || a === 0;
}

function isLoopbackIpv4(ipv4: Ipv4Octets): boolean {
  return ipv4[0] === 127;
}

function isPrivateIpv4(ipv4: Ipv4Octets): boolean {
  const [a, b] = ipv4;
  return (
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

function isTailscaleCgnatIpv4(ipv4: Ipv4Octets): boolean {
  const [a, b] = ipv4;
  return a === 100 && b >= 64 && b <= 127;
}

function isSsrfBlockedIpv6(groups: readonly number[]): boolean {
  const g0 = groups[0] ?? 0;
  const g1 = groups[1] ?? 0;
  const g2 = groups[2] ?? 0;
  const g3 = groups[3] ?? 0;
  const g4 = groups[4] ?? 0;
  const g5 = groups[5] ?? 0;
  const g6 = groups[6] ?? 0;
  const g7 = groups[7] ?? 0;

  if (
    g0 === 0 &&
    g1 === 0 &&
    g2 === 0 &&
    g3 === 0 &&
    g4 === 0 &&
    g5 === 0 &&
    g6 === 0 &&
    g7 === 0
  ) {
    return true;
  }

  if (
    g0 === 0xfd00 &&
    g1 === 0x0ec2 &&
    g2 === 0 &&
    g3 === 0 &&
    g4 === 0 &&
    g5 === 0 &&
    g6 === 0 &&
    g7 === 0x0254
  ) {
    return true;
  }

  if ((g0 & 0xffc0) === 0xfe80) {
    return true;
  }

  const mappedIpv4 = extractMappedIpv4(groups);
  if (mappedIpv4 && isSsrfBlockedIpv4(mappedIpv4)) {
    return true;
  }

  return false;
}

function isLoopbackIpv6(groups: readonly number[]): boolean {
  return (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0 &&
    groups[6] === 0 &&
    groups[7] === 1
  );
}

function isUlaIpv6(groups: readonly number[]): boolean {
  const g0 = groups[0] ?? 0;
  return (g0 & 0xfe00) === 0xfc00;
}

export function isPublicHttpEndpoint(endpoint: string): boolean {
  const result = classifyEndpointSecurity(endpoint);
  return result.ok && result.category === 'public_http';
}

export function classifyEndpointSecurity(rawUrl: string): EndpointSecurityResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      ok: false,
      code: 'INVALID_ENDPOINT_URL',
      message: 'Endpoint URL must not be empty.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      code: 'INVALID_ENDPOINT_URL',
      message: 'Endpoint URL is malformed.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      code: 'UNSUPPORTED_ENDPOINT_SCHEME',
      message: `Unsupported endpoint scheme "${parsed.protocol}". Only http: and https: are allowed.`,
    };
  }

  if (parsed.username !== '' || parsed.password !== '') {
    return {
      ok: false,
      code: 'ENDPOINT_CREDENTIALS_FORBIDDEN',
      message: 'Endpoint URL must not embed username or password credentials.',
    };
  }

  const rawHostname = parsed.hostname;
  const unbracketedHost =
    rawHostname.startsWith('[') && rawHostname.endsWith(']')
      ? rawHostname.slice(1, -1)
      : rawHostname;
  const normalizedHost = unbracketedHost.toLowerCase().replace(/\.+$/, '');

  if (!normalizedHost) {
    return {
      ok: false,
      code: 'INVALID_ENDPOINT_URL',
      message: 'Endpoint URL must include a valid hostname.',
    };
  }

  if (BLOCKED_METADATA_HOSTS.has(normalizedHost)) {
    return {
      ok: false,
      code: 'ENDPOINT_SSRF_BLOCKED',
      message: `Endpoint host "${normalizedHost}" is blocked for SSRF protection.`,
    };
  }

  const ipv4 = parseIpv4(normalizedHost);
  const ipv6 = ipv4 ? null : parseIpv6(normalizedHost);

  if (ipv4 && isSsrfBlockedIpv4(ipv4)) {
    return {
      ok: false,
      code: 'ENDPOINT_SSRF_BLOCKED',
      message: `Endpoint IP "${normalizedHost}" is blocked for SSRF protection.`,
    };
  }

  if (ipv6 && isSsrfBlockedIpv6(ipv6)) {
    return {
      ok: false,
      code: 'ENDPOINT_SSRF_BLOCKED',
      message: `Endpoint IPv6 address "${normalizedHost}" is blocked for SSRF protection.`,
    };
  }

  const normalizedUrl = parsed.toString().replace(/\/+$/, '');

  if (parsed.protocol === 'https:') {
    return {
      ok: true,
      normalizedUrl,
      category: 'https',
      requiresInsecureConfirm: false,
    };
  }

  if (normalizedHost === 'localhost' || normalizedHost.endsWith('.localhost')) {
    return {
      ok: true,
      normalizedUrl,
      category: 'loopback',
      requiresInsecureConfirm: false,
    };
  }

  const effectiveIpv4 = ipv4 ?? (ipv6 ? extractMappedIpv4(ipv6) : null);

  if (effectiveIpv4) {
    if (isLoopbackIpv4(effectiveIpv4)) {
      return {
        ok: true,
        normalizedUrl,
        category: 'loopback',
        requiresInsecureConfirm: false,
      };
    }
    if (isPrivateIpv4(effectiveIpv4)) {
      return {
        ok: true,
        normalizedUrl,
        category: 'private',
        requiresInsecureConfirm: false,
      };
    }
    if (isTailscaleCgnatIpv4(effectiveIpv4)) {
      return {
        ok: true,
        normalizedUrl,
        category: 'tailscale_cgnat',
        requiresInsecureConfirm: false,
      };
    }
  } else if (ipv6) {
    if (isLoopbackIpv6(ipv6)) {
      return {
        ok: true,
        normalizedUrl,
        category: 'loopback',
        requiresInsecureConfirm: false,
      };
    }
    if (isUlaIpv6(ipv6)) {
      return {
        ok: true,
        normalizedUrl,
        category: 'private',
        requiresInsecureConfirm: false,
      };
    }
  }

  return {
    ok: true,
    normalizedUrl,
    category: 'public_http',
    requiresInsecureConfirm: true,
  };
}

/** Plaintext login is limited to loopback, RFC1918 and mesh VPN IPv4. */
export function allowsRemoteWebLogin(endpoint: string): boolean {
  const security = classifyEndpointSecurity(endpoint);
  if (!security.ok || security.category === 'public_http') return false;
  if (security.category !== 'private') return true;
  const host = new URL(security.normalizedUrl).hostname;
  const ipv6 = parseIpv6(host.replace(/^\[|\]$/g, ''));
  return !ipv6 || !isUlaIpv6(ipv6);
}

export function checkProtocolCompatibility(
  localProtocol: number,
  remote: {
    protocolVersion: number;
    minClientProtocol: number;
    nodeVersion?: string;
  },
): ProtocolCompatibilityResult {
  const compatible =
    Number.isSafeInteger(localProtocol) &&
    Number.isSafeInteger(remote.protocolVersion) &&
    Number.isSafeInteger(remote.minClientProtocol) &&
    localProtocol >= 1 &&
    remote.protocolVersion >= 1 &&
    remote.minClientProtocol >= 1 &&
    remote.minClientProtocol <= remote.protocolVersion &&
    localProtocol >= remote.minClientProtocol &&
    localProtocol <= remote.protocolVersion &&
    remote.protocolVersion >= REMOTE_NODE_MIN_CLIENT_PROTOCOL;

  if (compatible) {
    return {
      compatible: true,
      localProtocol,
      remoteProtocol: remote.protocolVersion,
      minClientProtocol: remote.minClientProtocol,
      ...(remote.nodeVersion !== undefined
        ? { remoteNodeVersion: remote.nodeVersion }
        : {}),
    };
  }

  return {
    compatible: false,
    code: 'REMOTE_NODE_VERSION_MISMATCH',
    localProtocol,
    remoteProtocol: remote.protocolVersion,
    minClientProtocol: remote.minClientProtocol,
    ...(remote.nodeVersion !== undefined
      ? { remoteNodeVersion: remote.nodeVersion }
      : {}),
  };
}

export function normalizeClientInstanceId(raw: unknown): string {
  if (typeof raw !== 'string') {
    return '';
  }
  const trimmed = raw.trim();
  return CLIENT_INSTANCE_ID_RE.test(trimmed) ? trimmed : '';
}

export const REMOTE_WORKSPACE_ROOT_PLACEHOLDER = '{{AGY_WORKSPACE_ROOT}}';

const PROMPT_LIB_SCOPE_SUBPATH_SRC =
  '(?:global|chat-[0-9a-f]{16})(?:[\\\\/][A-Za-z0-9._-]+)+';

const CANONICAL_PLACEHOLDER_PROMPT_LIB_RE = new RegExp(
  '\\{\\{AGY_WORKSPACE_ROOT\\}\\}/prompt-library/((?:global|chat-[0-9a-f]{16})(?:/[A-Za-z0-9._-]+)+)',
  'g',
);

const PROMPT_LIB_SCOPE_EXTRACT_RE = new RegExp(
  '(?:\\{\\{AGY_WORKSPACE_ROOT\\}\\}|[\\\\/])prompt-library[\\\\/](global|chat-[0-9a-f]{16})[\\\\/]',
  'g',
);

function escapeRegexLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Fix 06: Canonicalize local host workspace root paths inside `AGENTS.md` tool catalog
 * entries into the OS-neutral `{{AGY_WORKSPACE_ROOT}}/prompt-library/...` placeholder
 * before SHA-256 hashing and remote workspace sync. Pure string logic (zero `node:*`).
 */
export function canonicalizeAgentsMdForRemoteSync(
  content: string,
  localWorkspaceDir: string,
): string {
  if (typeof content !== 'string' || content.length === 0) return content;
  const trimmedRoot =
    typeof localWorkspaceDir === 'string'
      ? localWorkspaceDir.trim().replace(/[\\/]+$/, '')
      : '';
  if (!trimmedRoot) return content;

  const rootSegments = trimmedRoot.split(/[\\/]+/).filter((seg) => seg.length > 0);
  if (rootSegments.length === 0) return content;

  const leadingSlash = trimmedRoot.startsWith('/') || trimmedRoot.startsWith('\\') ? '[\\\\/]' : '';
  const rootPattern =
    leadingSlash + rootSegments.map((seg) => escapeRegexLiteral(seg)).join('[\\\\/]+');
  const isWindowsDrive = /^[A-Za-z]:[\\/]/.test(trimmedRoot);
  const re = new RegExp(
    `${rootPattern}[\\\\/]+prompt-library[\\\\/]+(${PROMPT_LIB_SCOPE_SUBPATH_SRC})`,
    isWindowsDrive ? 'gi' : 'g',
  );

  return content.replace(re, (_match, relRest: string) => {
    const normalizedRest = relRest.replace(/\\/g, '/').replace(/\/+/g, '/');
    return `${REMOTE_WORKSPACE_ROOT_PLACEHOLDER}/prompt-library/${normalizedRest}`;
  });
}

/**
 * Fix 06: Materialize canonical `{{AGY_WORKSPACE_ROOT}}/prompt-library/...` placeholders
 * in `AGENTS.md` into genuine absolute paths rooted at the remote node's own workspaceDir.
 * Pure string logic (zero `node:*`).
 */
export function materializeAgentsMdOnRemoteNode(
  canonicalContent: string,
  remoteWorkspaceDir: string,
  pathSep?: string,
): string {
  if (
    typeof canonicalContent !== 'string' ||
    !canonicalContent.includes(REMOTE_WORKSPACE_ROOT_PLACEHOLDER)
  ) {
    return canonicalContent;
  }
  const trimmedRoot =
    typeof remoteWorkspaceDir === 'string'
      ? remoteWorkspaceDir.trim().replace(/[\\/]+$/, '')
      : '';
  if (!trimmedRoot) return canonicalContent;

  const sep =
    pathSep === '\\' || pathSep === '/'
      ? pathSep
      : trimmedRoot.includes('\\') && !trimmedRoot.includes('/')
        ? '\\'
        : '/';

  return canonicalContent.replace(CANONICAL_PLACEHOLDER_PROMPT_LIB_RE, (_match, relRest: string) => {
    const nativeRest = relRest.split('/').join(sep);
    return `${trimmedRoot}${sep}prompt-library${sep}${nativeRest}`;
  });
}

/**
 * Extract `prompt-library/<scopeDir>` directory names (`global` or `chat-<hex16>`)
 * referenced by `AGENTS.md`.
 */
export function extractReferencedPromptLibraryScopes(agentsMdContent: string): string[] {
  if (typeof agentsMdContent !== 'string' || agentsMdContent.length === 0) return [];
  const scopes = new Set<string>();
  PROMPT_LIB_SCOPE_EXTRACT_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PROMPT_LIB_SCOPE_EXTRACT_RE.exec(agentsMdContent)) !== null) {
    const scope = match[1];
    if (scope) scopes.add(scope);
  }
  return Array.from(scopes).sort();
}

export function validateManagedWorkspaceRelPath(relPath: unknown): string | null {
  if (typeof relPath !== 'string' || relPath.length === 0) {
    return null;
  }

  if (
    relPath.includes('\0') ||
    relPath.includes('\\') ||
    relPath.includes('..') ||
    relPath.includes('//') ||
    relPath.includes(':') ||
    relPath.startsWith('/') ||
    relPath.endsWith('/')
  ) {
    return null;
  }

  if (
    relPath === 'AGENTS.md' ||
    MANAGED_PROMPT_LIB_FILE_RE.test(relPath) ||
    MANAGED_PROMPT_LIB_SKILL_RE.test(relPath) ||
    MANAGED_AGENT_SKILL_RE.test(relPath)
  ) {
    return relPath;
  }

  return null;
}

export const REMOTE_NODE_PAIRING_URI_PREFIX = 'agy-node://v1/';
export const MAX_TLS_CA_PEM_BYTES = 65536;
export const MIN_PAIRING_NAME_LENGTH = 1;
export const MAX_PAIRING_NAME_LENGTH = 48;
export const MIN_PAIRING_SECRET_LENGTH = 8;
export const MAX_PAIRING_SECRET_LENGTH = 512;

export interface RemoteNodePairingPayload {
  v: 1;
  name: string;
  endpoint: string;
  secret: string;
  caPem?: string;
}

export type PairingUriErrorCode =
  | 'PAIRING_URI_INVALID_PREFIX'
  | 'PAIRING_URI_INVALID_ENCODING'
  | 'PAIRING_URI_INVALID_JSON'
  | 'PAIRING_URI_UNSUPPORTED_VERSION'
  | 'PAIRING_URI_INVALID_FIELD'
  | 'PAIRING_URI_INVALID_ENDPOINT'
  | 'PAIRING_URI_INVALID_CA_PEM';

export type ValidateTlsCaPemResult =
  | { ok: true; normalizedPem: string }
  | { ok: false; code: 'PAIRING_URI_INVALID_CA_PEM'; message: string };

export type EncodeRemoteNodePairingUriResult =
  | { ok: true; uri: string }
  | { ok: false; code: PairingUriErrorCode; message: string };

export type DecodeRemoteNodePairingUriResult =
  | { ok: true; payload: RemoteNodePairingPayload }
  | { ok: false; code: PairingUriErrorCode; message: string };

const BASE64URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const BASE64URL_LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < BASE64URL_ALPHABET.length; i += 1) {
  BASE64URL_LOOKUP[BASE64URL_ALPHABET.charCodeAt(i)] = i;
}

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

function encodeBase64UrlBytes(bytes: Uint8Array): string {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i] ?? 0;
    const hasB1 = i + 1 < len;
    const hasB2 = i + 2 < len;
    const b1 = hasB1 ? (bytes[i + 1] ?? 0) : 0;
    const b2 = hasB2 ? (bytes[i + 2] ?? 0) : 0;

    out += BASE64URL_ALPHABET[(b0 >> 2) & 0x3f] ?? '';
    out += BASE64URL_ALPHABET[((b0 & 0x03) << 4) | ((b1 >> 4) & 0x0f)] ?? '';
    if (hasB1) {
      out += BASE64URL_ALPHABET[((b1 & 0x0f) << 2) | ((b2 >> 6) & 0x03)] ?? '';
    }
    if (hasB2) {
      out += BASE64URL_ALPHABET[b2 & 0x3f] ?? '';
    }
  }
  return out;
}

function decodeBase64UrlBytes(input: string): Uint8Array | null {
  if (input.length === 0 || input.length % 4 === 1) {
    return null;
  }

  const outLen = Math.floor((input.length * 3) / 4);
  const out = new Uint8Array(outLen);
  let outIdx = 0;

  for (let i = 0; i < input.length; i += 4) {
    const c0 = input.charCodeAt(i);
    const c1 = input.charCodeAt(i + 1);
    const v0 = c0 < 128 ? (BASE64URL_LOOKUP[c0] ?? -1) : -1;
    const v1 = c1 < 128 ? (BASE64URL_LOOKUP[c1] ?? -1) : -1;
    if (v0 < 0 || v1 < 0) {
      return null;
    }

    const hasC2 = i + 2 < input.length;
    const hasC3 = i + 3 < input.length;
    let v2 = 0;
    let v3 = 0;

    if (hasC2) {
      const c2 = input.charCodeAt(i + 2);
      v2 = c2 < 128 ? (BASE64URL_LOOKUP[c2] ?? -1) : -1;
      if (v2 < 0) {
        return null;
      }
    }
    if (hasC3) {
      const c3 = input.charCodeAt(i + 3);
      v3 = c3 < 128 ? (BASE64URL_LOOKUP[c3] ?? -1) : -1;
      if (v3 < 0) {
        return null;
      }
    }

    if (!hasC2 && (v1 & 0x0f) !== 0) {
      return null;
    }
    if (hasC2 && !hasC3 && (v2 & 0x03) !== 0) {
      return null;
    }

    out[outIdx++] = (v0 << 2) | (v1 >> 4);
    if (hasC2) {
      out[outIdx++] = ((v1 & 0x0f) << 4) | (v2 >> 2);
    }
    if (hasC3) {
      out[outIdx++] = ((v2 & 0x03) << 6) | v3;
    }
  }

  return out;
}

const PEM_BEGIN_MARKER = '-----BEGIN CERTIFICATE-----';
const PEM_END_MARKER = '-----END CERTIFICATE-----';

export function validateTlsCaPem(raw: unknown): ValidateTlsCaPemResult {
  if (typeof raw !== 'string') {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_CA_PEM',
      message: 'TLS CA certificate must be a PEM-encoded string.',
    };
  }

  if (utf8Encoder.encode(raw).byteLength > MAX_TLS_CA_PEM_BYTES) {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_CA_PEM',
      message: `TLS CA certificate exceeds maximum size of ${MAX_TLS_CA_PEM_BYTES} bytes.`,
    };
  }

  const normalizedPem = raw.replace(/\r\n?/g, '\n').trim();
  if (!normalizedPem) {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_CA_PEM',
      message: 'TLS CA certificate PEM cannot be empty.',
    };
  }

  if (!/^[\x20-\x7E\n]+$/.test(normalizedPem)) {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_CA_PEM',
      message: 'TLS CA certificate PEM contains non-printable or non-ASCII characters.',
    };
  }

  if (/PRIVATE\s+KEY/i.test(normalizedPem)) {
    return { ok: false, code: 'PAIRING_URI_INVALID_CA_PEM', message: 'TLS CA must not contain a private key.' };
  }
  // Shared browser/Node validation checks the PEM envelope and base64.
  // Certificate chain validation remains the TLS stack's responsibility.
  const blocks = normalizedPem.match(/-----BEGIN CERTIFICATE-----[A-Za-z0-9+/ \n]+={0,2}[ \n]*-----END CERTIFICATE-----/g) ?? [];
  if (!blocks.length || blocks.length !== normalizedPem.split(PEM_BEGIN_MARKER).length - 1 ||
    blocks.length !== normalizedPem.split(PEM_END_MARKER).length - 1 ||
    blocks.some(block => {
      const body = block.slice(PEM_BEGIN_MARKER.length, -PEM_END_MARKER.length).replace(/\s/g, '');
      return !body || body.length % 4 !== 0;
    })) {
    return { ok: false, code: 'PAIRING_URI_INVALID_CA_PEM', message: 'Invalid TLS CA certificate PEM block.' };
  }
  return { ok: true, normalizedPem: blocks.join('\n') };
}

export function encodeRemoteNodePairingUri(input: {
  name: string;
  endpoint: string;
  secret: string;
  caPem?: string;
}): EncodeRemoteNodePairingUriResult {
  const name = typeof input?.name === 'string' ? input.name.trim() : '';
  if (name.length < MIN_PAIRING_NAME_LENGTH || name.length > MAX_PAIRING_NAME_LENGTH) {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_FIELD',
      message: `Pairing node name must be between ${MIN_PAIRING_NAME_LENGTH} and ${MAX_PAIRING_NAME_LENGTH} characters.`,
    };
  }

  const secret = typeof input?.secret === 'string' ? input.secret.trim() : '';
  if (secret.length < MIN_PAIRING_SECRET_LENGTH || secret.length > MAX_PAIRING_SECRET_LENGTH) {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_FIELD',
      message: `Pairing secret must be between ${MIN_PAIRING_SECRET_LENGTH} and ${MAX_PAIRING_SECRET_LENGTH} characters.`,
    };
  }

  if (typeof input?.endpoint !== 'string' || !input.endpoint.trim()) {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_ENDPOINT',
      message: 'Pairing endpoint must be a non-empty URL string.',
    };
  }

  const sec = classifyEndpointSecurity(input.endpoint);
  if (!sec.ok) {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_ENDPOINT',
      message: sec.message,
    };
  }

  const payload: RemoteNodePairingPayload = {
    v: 1,
    name,
    endpoint: sec.normalizedUrl,
    secret,
  };

  if (input.caPem !== undefined && input.caPem !== '') {
    const caCheck = validateTlsCaPem(input.caPem);
    if (!caCheck.ok) {
      return caCheck;
    }
    payload.caPem = caCheck.normalizedPem;
  }

  const jsonBytes = utf8Encoder.encode(JSON.stringify(payload));
  return {
    ok: true,
    uri: `${REMOTE_NODE_PAIRING_URI_PREFIX}${encodeBase64UrlBytes(jsonBytes)}`,
  };
}

export function decodeRemoteNodePairingUri(rawUri: string): DecodeRemoteNodePairingUriResult {
  if (typeof rawUri !== 'string') {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_PREFIX',
      message: `Pairing URI must start with "${REMOTE_NODE_PAIRING_URI_PREFIX}".`,
    };
  }

  const trimmed = rawUri.replace(/\s+/g, '');
  if (!trimmed.startsWith(REMOTE_NODE_PAIRING_URI_PREFIX)) {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_PREFIX',
      message: `Pairing URI must start with "${REMOTE_NODE_PAIRING_URI_PREFIX}".`,
    };
  }

  const encodedPart = trimmed.slice(REMOTE_NODE_PAIRING_URI_PREFIX.length);
  const decodedBytes = decodeBase64UrlBytes(encodedPart);
  if (!decodedBytes) {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_ENCODING',
      message: 'Pairing URI payload is not valid base64url.',
    };
  }

  let jsonText: string;
  try {
    jsonText = utf8Decoder.decode(decodedBytes);
  } catch {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_ENCODING',
      message: 'Pairing URI payload is not valid UTF-8.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_JSON',
      message: 'Pairing URI payload is not valid JSON.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_JSON',
      message: 'Pairing URI payload must be a JSON object.',
    };
  }

  const record = parsed as Record<string, unknown>;
  if (record.v !== 1) {
    return {
      ok: false,
      code: 'PAIRING_URI_UNSUPPORTED_VERSION',
      message: 'Unsupported pairing URI payload version.',
    };
  }

  if (typeof record.name !== 'string') {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_FIELD',
      message: 'Pairing URI field "name" must be a string.',
    };
  }
  const name = record.name.trim();
  if (name.length < MIN_PAIRING_NAME_LENGTH || name.length > MAX_PAIRING_NAME_LENGTH) {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_FIELD',
      message: `Pairing URI field "name" must be between ${MIN_PAIRING_NAME_LENGTH} and ${MAX_PAIRING_NAME_LENGTH} characters.`,
    };
  }

  if (typeof record.secret !== 'string') {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_FIELD',
      message: 'Pairing URI field "secret" must be a string.',
    };
  }
  const secret = record.secret.trim();
  if (secret.length < MIN_PAIRING_SECRET_LENGTH || secret.length > MAX_PAIRING_SECRET_LENGTH) {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_FIELD',
      message: `Pairing URI field "secret" must be between ${MIN_PAIRING_SECRET_LENGTH} and ${MAX_PAIRING_SECRET_LENGTH} characters.`,
    };
  }

  if (typeof record.endpoint !== 'string' || !record.endpoint.trim()) {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_ENDPOINT',
      message: 'Pairing URI field "endpoint" must be a non-empty URL string.',
    };
  }

  const sec = classifyEndpointSecurity(record.endpoint);
  if (!sec.ok) {
    return {
      ok: false,
      code: 'PAIRING_URI_INVALID_ENDPOINT',
      message: 'Invalid pairing endpoint.',
    };
  }

  const payload: RemoteNodePairingPayload = {
    v: 1,
    name,
    endpoint: sec.normalizedUrl,
    secret,
  };

  if (record.caPem !== undefined) {
    const caCheck = validateTlsCaPem(record.caPem);
    if (!caCheck.ok) {
      return caCheck;
    }
    payload.caPem = caCheck.normalizedPem;
  }

  return { ok: true, payload };
}
