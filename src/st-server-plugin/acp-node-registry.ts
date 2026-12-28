/**
 * 本地运行节点注册表（`acp-nodes.json`，`0o600` 原子落盘）与统一节点路由器（`AcpNodeRouter`）。
 *
 * 不可违背红线：
 * 1. **严格纯手动切换**：绝不做 429 自动切换（auto-failover）、轮询负载均衡或跨节点配额池；
 * 2. **零后台轮询**：绝不向非活跃节点发定时探测或额度查询；
 * 3. **零明文密钥回显**：`toPublicState()` 恒脱敏为 `hasSecret: true`；
 * 4. **纯 `node:*` 零第三方依赖**。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { writeTextAtomicSync } from '../shared/atomic-fs.js';
import {
  LOCAL_NODE_ID,
  RESERVED_REMOTE_NODE_IDS,
  USAGE_NODE_SCOPE_ACTIVE,
  USAGE_NODE_SCOPE_ALL,
  classifyEndpointSecurity,
  encodeRemoteNodePairingUri,
  isPublicHttpEndpoint,
  type RemoteNodeUpdateCheckResponse,
  type RemoteNodeUpdateResponse,
  type RemoteNodeAgyUpgradeResponse,
  type RemoteNodeRestartResponse,
  normalizeClientInstanceId,
  validateTlsCaPem,
  type AcpNodesStoreData,
  type EndpointSecurityCategory,
  type RemoteNodeHealthResponse,
  type RemoteNodePromptProfileResponse,
  type RemoteNodePromptProfileUpdateRequest,
  type RemoteNodeAuthState,
  type RemoteNodePublicRecord,
  type RemoteNodeQuotaRefreshResponse,
  type RemoteNodeRecord,
  type RemoteTranscriptResponse,
} from '../shared/remote-node-protocol.js';
import {
  AcpProtocolError,
  normalizeAcpModelId,
  type AcpDriverStatus,
  type AcpEnsureSessionOptions,
  type AcpEnsureSessionResult,
  type AcpModelInfo,
  type AcpPromptResult,
  type AcpSessionRecord,
  type AcpSessionStatus,
} from '../acp-driver/types.js';
import { DEFAULT_ACP_MODEL_ID } from '../acp-driver/session-manager.js';
import type { NarrativeToolGuardrailMode } from '../acp-driver/workspace-guard.js';
import {
  RemoteAcpNodeClient,
  type EmbeddedLocalTarget,
  RemoteNodeProtocolError,
  type RemoteNodeConnectionTestResult,
} from '../acp-driver/remote-acp-client.js';
import {
  buildNodePromptProfileSnapshot,
  defaultNodePromptProfileRecord,
  type NodePromptProfileSnapshot,
} from '../shared/prompt-profile.js';
import { getUpdateState, scrubErrorText } from '../shared/update-core.js';
import type { AcpManagerLike } from './acp-handler.js';

export const ACP_NODES_FILE_NAME = 'acp-nodes.json';
export const REMOTE_NODE_CERTS_DIR_NAME = 'remote-node-certs';
export const ACP_NODES_STORE_VERSION = 1 as const;
export const UNSELECTED_NODE_ID = '' as const;
export const UNSELECTED_NODE_DISPLAY_NAME = '未选择节点';
export const LOCAL_NODE_DISPLAY_NAME = '本地节点';
export const NODE_NAME_MAX_LENGTH = 48;
export const NODE_SECRET_MIN_LENGTH = 8;

export class AcpNodeRegistryError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly details?: Record<string, string | number | boolean>;

  constructor(
    code: string,
    message: string,
    statusCode = 400,
    details?: Record<string, string | number | boolean>,
  ) {
    super(message);
    this.name = 'AcpNodeRegistryError';
    this.code = code;
    this.statusCode = statusCode;
    if (details !== undefined) {
      this.details = details;
    }
  }
}

export interface ProbeLocalAgyOptions {
  acpCommand?: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
}

function isExecutableFile(filePath: string, platform: NodeJS.Platform): boolean {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    if (platform === 'win32') {
      fs.accessSync(filePath, fs.constants.F_OK);
      return true;
    }
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * 非阻塞探测本机是否安装了 `agy` 可执行文件（不拉起子进程、绝不抛错）。
 */
export function probeLocalAgyAvailable(options: ProbeLocalAgyOptions = {}): boolean {
  try {
    const platform = options.platform ?? process.platform;
    const env = options.env ?? process.env;
    const rawCommand = typeof options.acpCommand === 'string' ? options.acpCommand.trim() : '';

    if (rawCommand.length > 0 && (rawCommand.includes('/') || rawCommand.includes('\\'))) {
      return fs.existsSync(rawCommand) && isExecutableFile(rawCommand, platform);
    }

    const commandBase = rawCommand.length > 0 ? rawCommand : 'agy';
    const candidateNames =
      platform === 'win32'
        ? commandBase.includes('.')
          ? [commandBase]
          : [`${commandBase}.exe`, `${commandBase}.cmd`, `${commandBase}.bat`, commandBase]
        : [commandBase];

    const delimiter = platform === 'win32' ? ';' : ':';
    const rawPath = env.PATH ?? env.Path ?? env.path ?? '';
    if (rawPath.length > 0) {
      for (const rawDir of rawPath.split(delimiter)) {
        const dir = rawDir.trim().replace(/^"(.*)"$/, '$1');
        if (!dir) continue;
        for (const name of candidateNames) {
          const fullPath = path.join(dir, name);
          if (fs.existsSync(fullPath) && isExecutableFile(fullPath, platform)) {
            return true;
          }
        }
      }
    }

    if (platform === 'win32' && commandBase.toLowerCase() === 'agy') {
      const localAppData = env.LOCALAPPDATA ?? env.LocalAppData;
      if (typeof localAppData === 'string' && localAppData.trim().length > 0) {
        const winDefault = path.join(localAppData.trim(), 'agy', 'bin', 'agy.exe');
        if (fs.existsSync(winDefault) && isExecutableFile(winDefault, platform)) {
          return true;
        }
      }
    }

    return false;
  } catch {
    return false;
  }
}

export interface LocalNodePublicInfo {
  accountEmail?: string;
  id: typeof LOCAL_NODE_ID;
  name: string;
  type: 'local';
  available: boolean;
  reason?: 'AGY_BINARY_NOT_FOUND';
}

export interface ActiveNodeInfo {
  id: string;
  name: string;
  type: 'local' | 'remote';
  available: boolean;
  endpoint?: string;
}

export interface AcpNodesPublicState {
  version: 1;
  clientInstanceId: string;
  activeNodeId: string;
  activeNodeName: string;
  activeNodeType: 'local' | 'remote';
  activeNodeAvailable: boolean;
  usageNodeScope: string;
  localAgyAvailable: boolean;
  noAvailableNodes: boolean;
  localNode: LocalNodePublicInfo;
  remoteNodes: RemoteNodePublicRecord[];
}

export interface AddRemoteNodeInput {
  note?: string;
  name: string;
  endpoint: string;
  secret: string;
  tlsCaPath?: string;
  tlsCaPem?: string | null;
  allowInsecurePublicHttp?: boolean;
  activate?: boolean;
}

export interface UpdateRemoteNodePatch {
  note?: string;
  name?: string;
  endpoint?: string;
  secret?: string;
  tlsCaPath?: string | null;
  tlsCaPem?: string | null;
  allowInsecurePublicHttp?: boolean;
}

export interface AcpNodeRegistryOptions {
  getLocalDisplayName?: () => string;
  dataDir: string;
  probeLocalAgy?: () => boolean;
  acpCommand?: string;
  onSecretsChanged?: (secrets: string[]) => void;
}

function validateNodeName(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new AcpNodeRegistryError(
      'REMOTE_NODE_INVALID_NAME',
      `节点名称必须为 1-${NODE_NAME_MAX_LENGTH} 个字符的非空字符串。`,
      400,
    );
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > NODE_NAME_MAX_LENGTH) {
    throw new AcpNodeRegistryError(
      'REMOTE_NODE_INVALID_NAME',
      `节点名称长度必须在 1-${NODE_NAME_MAX_LENGTH} 个字符之间。`,
      400,
    );
  }
  return trimmed;
}

function validateEndpoint(
  raw: unknown,
  allowInsecurePublicHttp?: boolean,
): { normalizedUrl: string; category: EndpointSecurityCategory } {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    throw new AcpNodeRegistryError('REMOTE_NODE_INVALID_ENDPOINT', '远端节点地址不能为空。', 400);
  }
  const sec = classifyEndpointSecurity(raw.trim());
  if (!sec.ok) {
    if (sec.code === 'ENDPOINT_SSRF_BLOCKED') {
      throw new AcpNodeRegistryError('REMOTE_NODE_SSRF_BLOCKED', sec.message, 400);
    }
    throw new AcpNodeRegistryError('REMOTE_NODE_INVALID_ENDPOINT', sec.message, 400);
  }
  if (sec.category === 'public_http' && allowInsecurePublicHttp !== true) {
    throw new AcpNodeRegistryError(
      'REMOTE_NODE_PUBLIC_HTTP_CONFIRM_REQUIRED',
      '公网明文 HTTP 存在密钥与内容泄露风险，请勾选确认后再保存。',
      400,
      { category: 'public_http', requiresInsecureConfirm: true },
    );
  }
  return { normalizedUrl: sec.normalizedUrl, category: sec.category };
}

function validateSecret(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new AcpNodeRegistryError(
      'REMOTE_NODE_INVALID_SECRET',
      `远端节点密钥长度不能少于 ${NODE_SECRET_MIN_LENGTH} 个字符。`,
      400,
    );
  }
  const trimmed = raw.trim();
  if (trimmed.length < NODE_SECRET_MIN_LENGTH) {
    throw new AcpNodeRegistryError(
      'REMOTE_NODE_INVALID_SECRET',
      `远端节点密钥长度不能少于 ${NODE_SECRET_MIN_LENGTH} 个字符。`,
      400,
    );
  }
  return trimmed;
}

function validateTlsCaPath(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'string' || raw.includes('\0')) {
    throw new AcpNodeRegistryError('REMOTE_NODE_INVALID_TLS_CA', 'TLS CA 证书路径格式无效。', 400);
  }
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const segments = trimmed.split(/[\\/]/);
  if (!/\.(pem|crt|cer)$/i.test(trimmed) || /^[\\/]{2}/.test(trimmed) ||
    trimmed.replace(/^[a-z]:[\\/]/i, '').includes(':') ||
    segments.some(s => /^\.\. *$/.test(s) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s))) {
    throw new AcpNodeRegistryError('REMOTE_NODE_INVALID_TLS_CA', 'Invalid TLS CA path.', 400);
  }
  return trimmed;
}

function validateOptionalTlsCaPem(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'string') {
    throw new AcpNodeRegistryError('REMOTE_NODE_INVALID_TLS_CA', 'TLS CA 证书内容必须为 PEM 字符串。', 400);
  }
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const check = validateTlsCaPem(trimmed);
  if (!check.ok) {
    throw new AcpNodeRegistryError('REMOTE_NODE_INVALID_TLS_CA', check.message, 400);
  }
  return check.normalizedPem;
}

function writeManagedCaPemAtomicSync(dataDir: string, nodeId: string, pem: string): string {
  const certsDir = path.join(path.resolve(dataDir), REMOTE_NODE_CERTS_DIR_NAME);
  const safeNodeId = path.basename(nodeId);
  const targetPath = path.join(certsDir, `${safeNodeId}.pem`);
  const tmpPath = path.join(certsDir, `.${safeNodeId}.${process.pid}.${Date.now()}.tmp`);
  let committed = false;
  try {
    fs.mkdirSync(certsDir, { recursive: true, mode: 0o700 });
    try {
      fs.chmodSync(certsDir, 0o700);
    } catch {
      // Best-effort permission enforcement
    }
    fs.writeFileSync(tmpPath, `${pem}\n`, { encoding: 'utf8', mode: 0o600 });
    try {
      fs.chmodSync(tmpPath, 0o600);
    } catch {
      // Best-effort
    }
    fs.renameSync(tmpPath, targetPath);
    committed = true;
    try {
      fs.chmodSync(targetPath, 0o600);
    } catch {
      // Best-effort
    }
    return targetPath;
  } catch {
    throw new AcpNodeRegistryError('REMOTE_NODE_STORE_WRITE_FAILED', '节点 CA 证书写入失败，配置未生效。', 500);
  } finally {
    if (!committed) {
      try {
        fs.unlinkSync(tmpPath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          console.warn('[agy-tavern-bridge] 无法清理节点 CA 临时文件');
        }
      }
    }
  }
}

function cleanupManagedCaPemIfOwned(dataDir: string, tlsCaPath: string | undefined): void {
  if (!tlsCaPath) return;
  const certsDir = path.resolve(dataDir, REMOTE_NODE_CERTS_DIR_NAME);
  const resolvedTarget = path.resolve(tlsCaPath);
  const prefix = certsDir.endsWith(path.sep) ? certsDir : `${certsDir}${path.sep}`;
  if (!resolvedTarget.startsWith(prefix)) {
    return;
  }
  try {
    if (fs.existsSync(resolvedTarget)) {
      fs.unlinkSync(resolvedTarget);
    }
  } catch {
    // Best-effort cleanup
  }
}

function nodeNote(value: unknown): { note?: string } {
  if (typeof value !== 'string') return {};
  const clean = value.replace(/[\p{Cc}\p{Cf}<>]/gu, '').trim();
  return clean ? { note: Array.from(clean).slice(0, 32).join('').trim() } : {};
}

export function displayEmail(value: unknown): string {
  return typeof value === 'string' && /^[\w.+%-]+@[\w.-]+\.[a-z]{2,}$/i.test(value) &&
    value.length <= 254 ? value : '';
}

function redactRemoteNode(record: RemoteNodeRecord): RemoteNodePublicRecord {
  return {
    id: record.id,
    name: record.name,
    ...nodeNote(record.note),
    ...(record.lastKnownEmail ? { lastKnownEmail: record.lastKnownEmail } : {}),
    endpoint: record.endpoint,
    hasSecret: record.secret.length > 0,
    ...(record.tlsCaPath ? { tlsCaPath: record.tlsCaPath } : {}),
    ...(record.allowInsecurePublicHttp ? { allowInsecurePublicHttp: true } : {}),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function sanitizeStoredRemoteNodes(rawNodes: unknown): {
  nodes: RemoteNodeRecord[];
  changed: boolean;
} {
  if (!Array.isArray(rawNodes)) {
    return { nodes: [], changed: rawNodes !== undefined };
  }
  const seenIds = new Set<string>();
  const nodes: RemoteNodeRecord[] = [];
  let changed = false;

  for (const item of rawNodes) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      changed = true;
      continue;
    }
    const candidate = item as Record<string, unknown>;
    const id = typeof candidate.id === 'string' ? candidate.id.trim() : '';
    const name = typeof candidate.name === 'string' ? candidate.name.trim() : '';
    const endpoint = typeof candidate.endpoint === 'string' ? candidate.endpoint.trim() : '';
    const secret = typeof candidate.secret === 'string' ? candidate.secret.trim() : '';

    if (
      !id ||
      RESERVED_REMOTE_NODE_IDS.has(id) ||
      seenIds.has(id) ||
      !name ||
      !endpoint ||
      secret.length < NODE_SECRET_MIN_LENGTH
    ) {
      changed = true;
      continue;
    }

    const now = Date.now();
    const createdAt =
      typeof candidate.createdAt === 'number' && Number.isFinite(candidate.createdAt)
        ? Math.trunc(candidate.createdAt)
        : now;
    const updatedAt =
      typeof candidate.updatedAt === 'number' && Number.isFinite(candidate.updatedAt)
        ? Math.trunc(candidate.updatedAt)
        : createdAt;

    let tlsCaPath: string | undefined;
    if (typeof candidate.tlsCaPath === 'string' && !candidate.tlsCaPath.includes('\0')) {
      const trimmedCa = candidate.tlsCaPath.trim();
      try { tlsCaPath = validateTlsCaPath(trimmedCa); } catch { continue; }
    }

    seenIds.add(id);
    nodes.push({
      id,
      name: name.slice(0, NODE_NAME_MAX_LENGTH),
      ...nodeNote(candidate.note),
      ...(typeof candidate.previousSecret === 'string' && candidate.previousSecret.length >= NODE_SECRET_MIN_LENGTH
        ? { previousSecret: candidate.previousSecret } : {}),
      ...(displayEmail(candidate.lastKnownEmail) ? { lastKnownEmail: displayEmail(candidate.lastKnownEmail) } : {}),
      endpoint,
      secret,
      ...(tlsCaPath ? { tlsCaPath } : {}),
      ...(candidate.allowInsecurePublicHttp === true ? { allowInsecurePublicHttp: true } : {}),
      createdAt,
      updatedAt,
    });
  }

  return { nodes, changed };
}

export class AcpNodeRegistry {
  private readonly filePath: string;
  private readonly probeLocalAgyFn: () => boolean;
  private readonly onSecretsChanged?: (secrets: string[]) => void;

  private storedJson: string | null;
  private clientInstanceId: string;
  private activeNodeId: string;
  private usageNodeScope: string;
  private remoteNodes: RemoteNodeRecord[];
  private localAgyAvailable: boolean;
  private readonly authenticatedNodes = new Set<string>();
  private readonly signedOutNodes = new Set<string>();
  private readonly nodeAuthEpochs = new Map<string, number>();

  getRemoteAuthEpoch(id: string): number {
    return this.nodeAuthEpochs.get(id) ?? 0;
  }

  bumpRemoteAuthEpoch(id: string): number {
    const next = this.getRemoteAuthEpoch(id) + 1;
    this.nodeAuthEpochs.set(id, next);
    return next;
  }

  getRemoteAuthState(id: string): RemoteNodeAuthState {
    if (this.authenticatedNodes.has(id)) return 'authenticated';
    return this.signedOutNodes.has(id) ? 'unauthenticated' : 'unknown';
  }
  private testedDraft?: { key: string; email: string; testedAt: number };

  isRemoteAuthenticated(id: string): boolean {
    return this.authenticatedNodes.has(id);
  }

  getLocalDisplayName?: () => string;

  constructor(options: AcpNodeRegistryOptions) {
    this.getLocalDisplayName = options.getLocalDisplayName;
    this.filePath = path.join(options.dataDir, ACP_NODES_FILE_NAME);
    this.probeLocalAgyFn =
      options.probeLocalAgy ?? (() => probeLocalAgyAvailable({ acpCommand: options.acpCommand }));
    this.onSecretsChanged = options.onSecretsChanged;

    this.storedJson = this.readStore();
    let parsed: Record<string, unknown> | null = null;
    if (this.storedJson !== null) {
      try {
        parsed = JSON.parse(this.storedJson);
      } catch {
        throw this.invalidStore();
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
          (parsed.version !== undefined && parsed.version !== ACP_NODES_STORE_VERSION) ||
          !Array.isArray(parsed.remoteNodes) ||
          (parsed.activeNodeId !== undefined && typeof parsed.activeNodeId !== 'string')) {
        throw this.invalidStore();
      }
    }
    const { nodes, changed } = sanitizeStoredRemoteNodes(parsed?.remoteNodes);
    if (changed) throw this.invalidStore();
    this.remoteNodes = nodes;
    let shouldPersist = !parsed;

    const rawClientId = parsed?.clientInstanceId;
    const normalizedClientId = normalizeClientInstanceId(rawClientId);
    if (normalizedClientId) {
      this.clientInstanceId = normalizedClientId;
      if (normalizedClientId !== rawClientId) shouldPersist = true;
    } else {
      this.clientInstanceId = `client-${crypto.randomBytes(8).toString('hex')}`;
      shouldPersist = true;
    }

    this.localAgyAvailable = this.safeProbeLocalAgy();

    const hasStoredActive =
      parsed !== null && typeof parsed.activeNodeId === 'string';
    const rawActive = hasStoredActive ? (parsed!.activeNodeId as string).trim() : '';
    if (!hasStoredActive) {
      this.activeNodeId = LOCAL_NODE_ID;
      shouldPersist = true;
    } else if (
      rawActive === UNSELECTED_NODE_ID ||
      rawActive === LOCAL_NODE_ID ||
      this.remoteNodes.some((n) => n.id === rawActive)
    ) {
      this.activeNodeId = rawActive;
    } else {
      // 持久化记录的远端节点已不存在：进入显式未选择状态，绝不静默切换至其他节点。
      this.activeNodeId = UNSELECTED_NODE_ID;
      shouldPersist = true;
    }

    const rawScope =
      typeof parsed?.usageNodeScope === 'string' ? parsed.usageNodeScope.trim() : '';
    if (
      rawScope === USAGE_NODE_SCOPE_ACTIVE ||
      rawScope === USAGE_NODE_SCOPE_ALL ||
      rawScope === LOCAL_NODE_ID ||
      this.remoteNodes.some((n) => n.id === rawScope)
    ) {
      this.usageNodeScope = rawScope;
    } else {
      this.usageNodeScope = USAGE_NODE_SCOPE_ACTIVE;
      shouldPersist = true;
    }

    if (shouldPersist) {
      this.persist();
    }
    this.notifySecretsChanged();
  }

  private safeProbeLocalAgy(): boolean {
    try {
      return Boolean(this.probeLocalAgyFn());
    } catch {
      return false;
    }
  }

  private invalidStore(): AcpNodeRegistryError {
    return new AcpNodeRegistryError('REMOTE_NODE_STORE_INVALID', '节点文件不可读或格式损坏，已拒绝覆盖。', 500);
  }

  private readStore(): string | null {
    try {
      return fs.readFileSync(this.filePath, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return null;
      throw this.invalidStore();
    }
  }

  // 先提交候选状态，再发布到内存。运行中被替换、损坏或不可读的文件也不能覆盖。
  private persist(next: Partial<Pick<AcpNodesStoreData, 'activeNodeId' | 'usageNodeScope' | 'remoteNodes'>> = {}): void {
    if (this.readStore() !== this.storedJson) {
      throw new AcpNodeRegistryError('REMOTE_NODE_STORE_CHANGED', '节点文件已在外部变更，请重新加载。', 409);
    }
    const data: AcpNodesStoreData = {
      version: ACP_NODES_STORE_VERSION,
      clientInstanceId: this.clientInstanceId,
      activeNodeId: this.activeNodeId,
      usageNodeScope: this.usageNodeScope,
      remoteNodes: this.remoteNodes,
      ...next,
    };
    const json = JSON.stringify(data, null, 2) + '\n';
    try {
      writeTextAtomicSync(this.filePath, json, { mode: 0o600 });
    } catch {
      throw new AcpNodeRegistryError('REMOTE_NODE_STORE_WRITE_FAILED', '节点文件写入失败，配置未生效。', 500);
    }
    this.storedJson = json;
    this.activeNodeId = data.activeNodeId;
    this.usageNodeScope = data.usageNodeScope;
    this.remoteNodes = data.remoteNodes;
  }

  private notifySecretsChanged(): void {
    if (!this.onSecretsChanged) return;
    try {
      this.onSecretsChanged(this.getAllSecrets());
    } catch {
      // Never break registry ops on callback error
    }
  }

  private generateUniqueNodeId(): string {
    for (let i = 0; i < 32; i += 1) {
      const candidate = `node-${crypto.randomBytes(4).toString('hex')}`;
      if (
        !RESERVED_REMOTE_NODE_IDS.has(candidate) &&
        !this.remoteNodes.some((n) => n.id === candidate)
      ) {
        return candidate;
      }
    }
    return `node-${crypto.randomBytes(8).toString('hex')}`;
  }

  refreshLocalAvailability(): boolean {
    this.localAgyAvailable = this.safeProbeLocalAgy();
    return this.localAgyAvailable;
  }

  isLocalAgyAvailable(): boolean {
    return this.localAgyAvailable;
  }

  hasNoAvailableNodes(): boolean {
    return !this.localAgyAvailable && this.remoteNodes.length === 0;
  }

  getClientInstanceId(): string {
    return this.clientInstanceId;
  }

  getDataDir(): string {
    return path.dirname(this.filePath);
  }

  getActiveNodeId(): string {
    return this.activeNodeId;
  }

  getUsageNodeScope(): string {
    return this.usageNodeScope;
  }

  getRemoteNode(id: string): RemoteNodeRecord | null {
    const found = this.remoteNodes.find((n) => n.id === id);
    return found ? { ...found } : null;
  }

  // The pairing dialog tests before saving. Match only the most recent verified draft.
  private draftKey(record: RemoteNodeRecord): string {
    return crypto.createHash('sha256').update(JSON.stringify([record.endpoint, record.secret])).digest('hex');
  }

  rememberTest(record: RemoteNodeRecord, health: RemoteNodeHealthResponse): void {
    const saved = this.getRemoteNode(record.id);
    if (saved && saved.endpoint === record.endpoint && saved.secret === record.secret) {
      this.rememberAccount(record.id, health.accountEmail, health.authState);
      return;
    }
    const email = displayEmail(health.accountEmail);
    this.testedDraft = email && health.authState === 'authenticated'
      ? { key: this.draftKey(record), email, testedAt: Date.now() } : undefined;
  }

  private persistRemoteNode(record: RemoteNodeRecord, activate = false): void {
    const previous = this.getRemoteNode(record.id);
    const changed = !previous || previous.endpoint !== record.endpoint || previous.secret !== record.secret;
    const draft = changed && this.testedDraft?.key === this.draftKey(record) ? this.testedDraft : null;
    if (draft && Date.now() - draft.testedAt <= 300_000) record.lastKnownEmail = draft.email;
    this.persist({
      remoteNodes: !previous ? [...this.remoteNodes, record] : this.remoteNodes.map(n => n.id === record.id ? record : n),
      ...(activate ? { activeNodeId: record.id } : {}),
    });
    if (draft) this.testedDraft = undefined;
    this.bumpRemoteAuthEpoch(record.id);
    if (changed) {
      this.signedOutNodes.delete(record.id);
      if (record.lastKnownEmail) this.authenticatedNodes.add(record.id);
      else this.authenticatedNodes.delete(record.id);
    }
    this.notifySecretsChanged();
  }

  // Display metadata must not invalidate the client's configuration timestamp.
  rememberAccount(id: string, email: unknown, state?: RemoteNodeAuthState, clear = false, expectedAuthEpoch?: number): void {
    if (expectedAuthEpoch !== undefined && expectedAuthEpoch !== this.getRemoteAuthEpoch(id)) return;
    const record = this.remoteNodes.find(node => node.id === id);
    if (!record) return;
    const signedOut = state === 'unauthenticated';
    if (signedOut) {
      // 登录、登出与重连在替换账号前已推进代际。只读探针发现失效时在此推进。
      if (!clear || expectedAuthEpoch === undefined) this.bumpRemoteAuthEpoch(id);
      this.authenticatedNodes.delete(id);
      this.signedOutNodes.add(id);
    } else if (state === 'authenticated') {
      this.signedOutNodes.delete(id);
      this.authenticatedNodes.add(id);
    } else if (clear) {
      this.authenticatedNodes.delete(id);
      this.signedOutNodes.delete(id);
    } else if (this.signedOutNodes.has(id)) return;
    const value = signedOut ? '' : displayEmail(email);
    if ((!value && !signedOut && !clear) || value === (record.lastKnownEmail ?? '')) return;
    const next = { ...record };
    if (value) next.lastKnownEmail = value;
    else delete next.lastKnownEmail;
    try {
      this.persist({ remoteNodes: this.remoteNodes.map(n => n === record ? next : n) });
    } catch { /* Display cache is best effort. */ }
  }

  listRemoteNodes(): RemoteNodeRecord[] {
    return this.remoteNodes.map((n) => ({ ...n }));
  }

  getAllSecrets(): string[] {
    return this.remoteNodes.flatMap(n => n.previousSecret ? [n.secret, n.previousSecret] : [n.secret]);
  }

  getActiveNodeInfo(): ActiveNodeInfo {
    if (this.activeNodeId === UNSELECTED_NODE_ID) {
      return {
        id: UNSELECTED_NODE_ID,
        name: UNSELECTED_NODE_DISPLAY_NAME,
        type: 'local',
        available: false,
      };
    }
    if (this.activeNodeId !== LOCAL_NODE_ID) {
      const remote = this.remoteNodes.find((n) => n.id === this.activeNodeId);
      if (remote) {
        return {
          id: remote.id,
          name: remote.name,
          type: 'remote',
          available: true,
          endpoint: remote.endpoint,
        };
      }
      return {
        id: UNSELECTED_NODE_ID,
        name: UNSELECTED_NODE_DISPLAY_NAME,
        type: 'local',
        available: false,
      };
    }
    return {
      id: LOCAL_NODE_ID,
      name: this.getLocalDisplayName?.()?.trim() || LOCAL_NODE_DISPLAY_NAME,
      type: 'local',
      available: this.localAgyAvailable,
    };
  }

  toPublicState(): AcpNodesPublicState {
    const active = this.getActiveNodeInfo();
    const localNode: LocalNodePublicInfo = {
      id: LOCAL_NODE_ID,
      name: this.getLocalDisplayName?.()?.trim() || LOCAL_NODE_DISPLAY_NAME,
      type: 'local',
      available: this.localAgyAvailable,
      ...(!this.localAgyAvailable ? { reason: 'AGY_BINARY_NOT_FOUND' as const } : {}),
    };
    return {
      version: ACP_NODES_STORE_VERSION,
      clientInstanceId: this.clientInstanceId,
      activeNodeId: active.id,
      activeNodeName: active.name,
      activeNodeType: active.type,
      activeNodeAvailable: active.available,
      usageNodeScope: this.usageNodeScope,
      localAgyAvailable: this.localAgyAvailable,
      noAvailableNodes: this.hasNoAvailableNodes(),
      localNode,
      remoteNodes: this.remoteNodes.map((n) => redactRemoteNode(n)),
    };
  }

  addRemoteNode(input: AddRemoteNodeInput): RemoteNodePublicRecord {
    const name = validateNodeName(input?.name);
    const { normalizedUrl } = validateEndpoint(input?.endpoint, input?.allowInsecurePublicHttp);
    const secret = validateSecret(input?.secret);
    const tlsCaPem = validateOptionalTlsCaPem(input?.tlsCaPem);
    let tlsCaPath = validateTlsCaPath(input?.tlsCaPath);
    const nodeId = this.generateUniqueNodeId();
    if (tlsCaPem) {
      tlsCaPath = writeManagedCaPemAtomicSync(this.getDataDir(), nodeId, tlsCaPem);
    }
    const now = Date.now();

    const record: RemoteNodeRecord = {
      id: nodeId,
      ...nodeNote(input.note),
      name,
      endpoint: normalizedUrl,
      secret,
      ...(tlsCaPath ? { tlsCaPath } : {}),
      ...(input?.allowInsecurePublicHttp === true ? { allowInsecurePublicHttp: true } : {}),
      createdAt: now,
      updatedAt: now,
    };

    try {
      this.persistRemoteNode(record, input.activate === true);
    } catch (error) {
      if (tlsCaPem) cleanupManagedCaPemIfOwned(this.getDataDir(), tlsCaPath);
      throw error;
    }
    return redactRemoteNode(record);
  }

  replaceSecret(id: string, secret: string, previousSecret?: string) {
    this.persist({ remoteNodes: this.remoteNodes.map(node => node.id === id ? { ...node, secret, previousSecret } : node) });
    this.notifySecretsChanged();
  }

  updateRemoteNode(id: string, patch: UpdateRemoteNodePatch): RemoteNodePublicRecord {
    const idx = this.remoteNodes.findIndex((n) => n.id === id);
    if (idx < 0) {
      throw new AcpNodeRegistryError('REMOTE_NODE_NOT_FOUND', '未找到指定的远端节点。', 404);
    }
    const existing = this.remoteNodes[idx]!;
    if (existing.previousSecret && !patch.secret) {
      throw new AcpNodeRegistryError('RESET_UNCONFIRMED', '请先测试连接以确认重置结果。', 409);
    }
    const name = patch.name !== undefined ? validateNodeName(patch.name) : existing.name;
    const allowInsecurePublicHttp =
      patch.allowInsecurePublicHttp !== undefined
        ? patch.allowInsecurePublicHttp === true
        : existing.allowInsecurePublicHttp === true;
    const { normalizedUrl } = validateEndpoint(
      patch.endpoint !== undefined ? patch.endpoint : existing.endpoint,
      allowInsecurePublicHttp,
    );

    const secret =
      typeof patch.secret === 'string' && patch.secret.trim().length > 0
        ? validateSecret(patch.secret)
        : existing.secret;

    let tlsCaPath = existing.tlsCaPath;
    let previousPem: string | undefined;
    let wrotePem = false;
    if (patch.tlsCaPem !== undefined) {
      const nextPem = validateOptionalTlsCaPem(patch.tlsCaPem);
      if (nextPem) {
        const managedPath = path.resolve(this.getDataDir(), REMOTE_NODE_CERTS_DIR_NAME, path.basename(id) + '.pem');
        try {
          previousPem = fs.readFileSync(managedPath, 'utf8');
        } catch (error) {
          if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') throw this.invalidStore();
        }
        tlsCaPath = writeManagedCaPemAtomicSync(this.getDataDir(), existing.id, nextPem);
        wrotePem = true;
      } else {
        tlsCaPath = patch.tlsCaPath !== undefined ? validateTlsCaPath(patch.tlsCaPath) : undefined;
      }
    } else if (patch.tlsCaPath !== undefined) {
      const nextPath = validateTlsCaPath(patch.tlsCaPath);
      tlsCaPath = nextPath;
    }

    const updated: RemoteNodeRecord = {
      id: existing.id,
      ...nodeNote(patch.note === undefined ? existing.note : patch.note),
      ...(existing.lastKnownEmail && normalizedUrl === existing.endpoint && secret === existing.secret
        ? { lastKnownEmail: existing.lastKnownEmail } : {}),
      name,
      endpoint: normalizedUrl,
      secret,
      ...(tlsCaPath ? { tlsCaPath } : {}),
      ...(allowInsecurePublicHttp ? { allowInsecurePublicHttp: true } : {}),
      createdAt: existing.createdAt,
      updatedAt: Date.now(),
    };

    try {
      this.persistRemoteNode(updated);
    } catch (error) {
      if (wrotePem) {
        if (previousPem === undefined) cleanupManagedCaPemIfOwned(this.getDataDir(), tlsCaPath);
        else writeManagedCaPemAtomicSync(this.getDataDir(), id, previousPem.trimEnd());
      }
      throw error;
    }
    if (existing.tlsCaPath !== tlsCaPath) cleanupManagedCaPemIfOwned(this.getDataDir(), existing.tlsCaPath);
    return redactRemoteNode(updated);
  }

  deleteRemoteNode(id: string): {
    deleted: boolean;
    activeNodeId: string;
    usageNodeScope: string;
  } {
    const idx = this.remoteNodes.findIndex((n) => n.id === id);
    if (idx < 0) {
      throw new AcpNodeRegistryError('REMOTE_NODE_NOT_FOUND', '未找到指定的远端节点。', 404);
    }
    const removed = this.remoteNodes[idx]!;
    this.persist({
      remoteNodes: this.remoteNodes.filter(n => n.id !== id),
      activeNodeId: this.activeNodeId === id ? UNSELECTED_NODE_ID : this.activeNodeId,
      usageNodeScope: this.usageNodeScope === id ? USAGE_NODE_SCOPE_ACTIVE : this.usageNodeScope,
    });
    this.bumpRemoteAuthEpoch(id);
    this.signedOutNodes.delete(id);
    this.authenticatedNodes.delete(id);
    cleanupManagedCaPemIfOwned(this.getDataDir(), removed.tlsCaPath);
    this.notifySecretsChanged();
    return {
      deleted: true,
      activeNodeId: this.activeNodeId,
      usageNodeScope: this.usageNodeScope,
    };
  }

  /**
   * 按需导出已保存远端节点的完整 `agy-node://v1/...` 配对串（含内置 CA PEM）。
   * 仅由显式导出端点调用，绝不出现在常规节点列表或状态接口中。
   */
  exportRemoteNodePairingUri(id: string): {
    id: string;
    pairingUri: string;
    hasCaPem: boolean;
  } {
    const cleanId = String(id ?? '').trim();
    const record = this.remoteNodes.find((n) => n.id === cleanId);
    if (!record) {
      throw new AcpNodeRegistryError('REMOTE_NODE_NOT_FOUND', '未找到指定的远端节点。', 404);
    }
    let caPem: string | undefined;
    if (record.tlsCaPath) {
      try {
        const file = validateTlsCaPath(record.tlsCaPath);
        if (!file || !fs.statSync(file).isFile()) throw new Error();
        const caCheck = validateTlsCaPem(fs.readFileSync(file, 'utf8'));
        if (!caCheck.ok) throw new Error();
        caPem = caCheck.normalizedPem;
      } catch {
        throw new AcpNodeRegistryError('REMOTE_NODE_TLS_CA_UNREADABLE', '无法导出有效的 TLS CA 证书。', 422);
      }
    }
    const encoded = encodeRemoteNodePairingUri({
      name: record.name,
      endpoint: record.endpoint,
      secret: record.secret,
      ...(caPem ? { caPem } : {}),
    });
    if (!encoded.ok) {
      throw new AcpNodeRegistryError(
        encoded.code || 'REMOTE_NODE_PAIRING_EXPORT_FAILED',
        encoded.message || '生成节点配对串失败。',
        400,
      );
    }
    return {
      id: record.id,
      pairingUri: encoded.uri,
      hasCaPem: Boolean(caPem),
    };
  }

  setActiveNodeId(nodeId: string): ActiveNodeInfo {
    const trimmed = String(nodeId ?? '').trim();
    if (trimmed !== LOCAL_NODE_ID && !this.remoteNodes.some((n) => n.id === trimmed)) {
      throw new AcpNodeRegistryError('REMOTE_NODE_NOT_FOUND', '目标运行节点不存在。', 404);
    }
    this.persist({ activeNodeId: trimmed });
    return this.getActiveNodeInfo();
  }

  setUsageNodeScope(scope: string): string {
    const trimmed = String(scope ?? '').trim();
    const valid =
      trimmed === USAGE_NODE_SCOPE_ACTIVE ||
      trimmed === USAGE_NODE_SCOPE_ALL ||
      trimmed === LOCAL_NODE_ID ||
      this.remoteNodes.some((n) => n.id === trimmed);
    if (!valid) {
      throw new AcpNodeRegistryError('REMOTE_NODE_INVALID_SCOPE', '无效的用量统计节点筛选范围。', 400);
    }
    this.persist({ usageNodeScope: trimmed });
    return this.usageNodeScope;
  }

  static validateDraftConnectionInput(
    input: {
      endpoint: string;
      secret?: string;
      tlsCaPath?: string;
      tlsCaPem?: string | null;
      allowInsecurePublicHttp?: boolean;
    },
    existing?: RemoteNodeRecord | null,
  ): {
    endpoint: string;
    secret: string;
    tlsCaPath?: string;
    tlsCaPem?: string;
    category: EndpointSecurityCategory;
  } {
    const { normalizedUrl, category } = validateEndpoint(
      input?.endpoint,
      input?.allowInsecurePublicHttp,
    );
    const sameTarget = existing?.endpoint === normalizedUrl ? existing : undefined;
    const supplied = typeof input.secret === 'string' && input.secret.trim().length > 0;
    if (existing && !sameTarget && !supplied) {
      throw new AcpNodeRegistryError('REMOTE_NODE_INVALID_SECRET', '修改节点地址时必须重新输入密钥。', 400);
    }
    const secret = validateSecret(supplied ? input.secret : sameTarget?.secret);
    // 已保存的 PEM 由注册表托管为 tlsCaPath。显式设置任一 CA 字段即覆盖它。
    const tlsCaPath = validateTlsCaPath(
      input.tlsCaPath === undefined && input.tlsCaPem === undefined ? sameTarget?.tlsCaPath : input.tlsCaPath,
    );
    const tlsCaPem = validateOptionalTlsCaPem(input?.tlsCaPem);
    return {
      endpoint: normalizedUrl,
      secret,
      ...(tlsCaPath ? { tlsCaPath } : {}),
      ...(tlsCaPem ? { tlsCaPem } : {}),
      category,
    };
  }
}

/* ------------------------------------------------------------------ *
 * AcpNodeRouter：按当前人工选定的活跃节点路由本地/远端运行端
 * ------------------------------------------------------------------ */

export interface AcpNodeRouterOptions {
  getLocalDisplayName?: () => string;
  registry: AcpNodeRegistry;
  localManager?: AcpManagerLike | null;
  getEmbeddedLocalTarget?: EmbeddedLocalTarget;
  createLocalManager?: () => AcpManagerLike;
  /** 可选数据目录（缺省回落 `registry.getDataDir()`），供远端客户端按 `nodeId` 持久化 `acp-sessions.json`。 */
  dataDir?: string;
  workspaceDir?: string;
  /** Fix 04: 解析指定对话生效的 `prompt-library/<scopeDir>` 目录名白名单。 */
  resolvePromptLibraryScopes?: (chatKey?: string) => readonly string[];
  defaultModelId?: string;
  logger?: (level: 'debug' | 'info' | 'warn' | 'error', message: string) => void;
  createRemoteClient?: (record: RemoteNodeRecord, clientInstanceId: string) => RemoteAcpNodeClient;
  isBusy?: () => boolean;
}

interface CachedRemoteClientEntry {
  client: RemoteAcpNodeClient;
  endpoint: string;
  secret: string;
  tlsCaPath?: string;
  updatedAt: number;
}

const NO_AVAILABLE_NODE_MESSAGE =
  '尚未配置可用运行端，请在本机安装 agy 或前往「高级设置」添加远端节点。';
const UNSELECTED_NODE_MESSAGE =
  '当前未选择活跃运行节点，请前往「用量与控制台 → 控制中心 → 运行节点」手动选择并启用节点后再发送。';
const LOCAL_UNAVAILABLE_MANUAL_SWITCH_MESSAGE =
  '当前选定的本地节点未检测到 agy，请前往「用量与控制台 → 控制中心 → 运行节点」手动切换至已配置的远端节点或在本机安装 agy。';

export interface AcpPinnedTurnHandle {
  nodeId: string;
  target: AcpManagerLike;
  release: () => void;
}

export class AcpNodeRouter implements AcpManagerLike {
  readonly registry: AcpNodeRegistry;

  private readonly createLocalManager?: () => AcpManagerLike;
  private localManager: AcpManagerLike | null;
  private embeddedClient?: RemoteAcpNodeClient;
  private readonly getEmbeddedLocalTarget?: EmbeddedLocalTarget;
  private readonly dataDir?: string;
  private readonly workspaceDir?: string;
  private readonly resolvePromptLibraryScopes?: (chatKey?: string) => readonly string[];
  private readonly defaultModelId: string;
  private selectedModel: string;
  private customSystemPromptAppend = '';
  private toolGuardrailMode: NarrativeToolGuardrailMode = 'none';
  private readonly logger?: (level: 'debug' | 'info' | 'warn' | 'error', message: string) => void;
  private readonly createRemoteClientFn?: (
    record: RemoteNodeRecord,
    clientInstanceId: string,
  ) => RemoteAcpNodeClient;
  private isBusyCallback?: () => boolean;
  private readonly remoteClients = new Map<string, CachedRemoteClientEntry>();
  private readonly pinnedTurnCounts = new Map<string, number>();

  constructor(options: AcpNodeRouterOptions) {
    this.registry = options.registry;
    if (options.getLocalDisplayName) this.registry.getLocalDisplayName = options.getLocalDisplayName;
    this.createLocalManager = options.createLocalManager;
    this.localManager = options.localManager ?? null;
    this.dataDir =
      typeof options.dataDir === 'string' && options.dataDir.trim().length > 0
        ? options.dataDir.trim()
        : options.registry.getDataDir();
    this.workspaceDir = options.workspaceDir;
    this.resolvePromptLibraryScopes = options.resolvePromptLibraryScopes;
    this.selectedModel = normalizeAcpModelId(options.defaultModelId) || DEFAULT_ACP_MODEL_ID;
    this.defaultModelId = this.selectedModel;
    this.logger = options.logger;
    this.createRemoteClientFn = options.createRemoteClient;
    this.isBusyCallback = options.isBusy;
    this.getEmbeddedLocalTarget = options.getEmbeddedLocalTarget;
    if (this.getEmbeddedLocalTarget) this.installLocalClient();
  }

  getLocalClient() { return this.embeddedClient; }

  invalidateLocalClient(): void {
    const stale = this.embeddedClient;
    if (!stale) return;
    this.installLocalClient();
    void stale.dispose().catch(() => {});
  }

  private installLocalClient() {
    const resolve = this.getEmbeddedLocalTarget!;
    let bound: Awaited<ReturnType<EmbeddedLocalTarget>> | undefined;
    // Omitting workspaceDir disables both file sync and tail-dispatch copying.
    const client: RemoteAcpNodeClient = new RemoteAcpNodeClient({
      nodeId: LOCAL_NODE_ID,
      clientInstanceId: this.registry.getClientInstanceId(),
      dataDir: this.dataDir,
      defaultModelId: this.selectedModel,
      logger: this.logger,
      getEmbeddedLocalTarget: async () => {
        const next = await resolve();
        if (client === this.embeddedClient && bound &&
            (bound.endpoint !== next.endpoint || bound.secret !== next.secret)) this.invalidateLocalClient();
        bound = next;
        return client === this.embeddedClient ? next : { ...next, replacement: this.embeddedClient };
      },
    });
    client.setCustomSystemPromptAppend(this.customSystemPromptAppend);
    client.setToolGuardrailMode(this.toolGuardrailMode);
    this.localManager = this.embeddedClient = client;
  }

  /** 允许控制器在构造 engine 后挂载忙碌判定回调，避免循环依赖。 */
  setBusyChecker(checker: (() => boolean) | undefined): void {
    this.isBusyCallback = checker;
  }

  getActiveNodeId(): string {
    return this.registry.getActiveNodeId();
  }

  getActiveNodeName(): string {
    return this.registry.getActiveNodeInfo().name;
  }

  getActiveNodeInfo(): ActiveNodeInfo {
    return this.registry.getActiveNodeInfo();
  }

  invalidateEmbeddedCaches(): void {
    this.embeddedClient?.invalidateAccountCaches();
  }

  isLocalUsingNodeProtocol(): boolean {
    return !!this.embeddedClient;
  }

  isActiveRemote(): boolean {
    return this.getActiveNodeInfo().type === 'remote';
  }

  private createClientInstance(
    record: RemoteNodeRecord,
    options: { persistSessions?: boolean; tlsCaPem?: string } = {},
  ): RemoteAcpNodeClient {
    if (this.createRemoteClientFn) {
      return this.createRemoteClientFn(record, this.registry.getClientInstanceId());
    }
    const shouldPersist = options.persistSessions !== false && Boolean(this.dataDir);
    return new RemoteAcpNodeClient({
      nodeId: record.id,
      endpoint: record.endpoint,
      secret: record.secret,
      allowInsecurePublicHttp: record.allowInsecurePublicHttp === true,
      clientInstanceId: this.registry.getClientInstanceId(),
      ...(shouldPersist && this.dataDir ? { dataDir: this.dataDir } : {}),
      ...(record.tlsCaPath ? { tlsCaPath: record.tlsCaPath } : {}),
      ...(options.tlsCaPem ? { tlsCaPem: options.tlsCaPem } : {}),
      ...(this.workspaceDir ? { workspaceDir: this.workspaceDir } : {}),
      ...(this.resolvePromptLibraryScopes
        ? { resolvePromptLibraryScopes: this.resolvePromptLibraryScopes }
        : {}),
      defaultModelId: this.defaultModelId,
      customSystemPromptAppend: this.customSystemPromptAppend,
      toolGuardrailMode: this.toolGuardrailMode,
      ...(this.logger ? { logger: this.logger } : {}),
    });
  }

  getRemoteClientForNode(nodeId: string): RemoteAcpNodeClient | null {
    const record = this.registry.getRemoteNode(nodeId);
    if (!record) return null;

    const cached = this.remoteClients.get(nodeId);
    if (
      cached &&
      cached.endpoint === record.endpoint &&
      cached.secret === record.secret &&
      cached.tlsCaPath === record.tlsCaPath &&
      cached.updatedAt === record.updatedAt
    ) {
      return cached.client;
    }

    if (cached) {
      void cached.client.dispose().catch(() => {});
      this.remoteClients.delete(nodeId);
    }

    const client = this.createClientInstance(record);
    client.setCustomSystemPromptAppend(this.customSystemPromptAppend);
    client.setToolGuardrailMode(this.toolGuardrailMode);
    this.remoteClients.set(nodeId, {
      client,
      endpoint: record.endpoint,
      secret: record.secret,
      tlsCaPath: record.tlsCaPath,
      updatedAt: record.updatedAt,
    });
    return client;
  }

  getActiveRemoteClient(): RemoteAcpNodeClient | null {
    const active = this.getActiveNodeInfo();
    if (active.type !== 'remote') return null;
    return this.getRemoteClientForNode(active.id);
  }

  private resolveActiveTarget(): AcpManagerLike | null {
    const active = this.getActiveNodeInfo();
    if (!active.id) {
      return null;
    }
    if (active.type === 'remote') {
      return this.getRemoteClientForNode(active.id);
    }
    if (!this.registry.isLocalAgyAvailable()) return null;
    if (!this.localManager && this.createLocalManager) {
      this.localManager = this.createLocalManager();
      this.setCustomSystemPromptAppend(this.customSystemPromptAppend);
      this.setToolGuardrailMode(this.toolGuardrailMode);
    }
    return this.localManager;
  }

  private requireActiveTarget(): AcpManagerLike {
    const target = this.resolveActiveTarget();
    if (!target) {
      const active = this.getActiveNodeInfo();
      if (!active.id) {
        throw new AcpProtocolError(
          this.registry.hasNoAvailableNodes() ? NO_AVAILABLE_NODE_MESSAGE : UNSELECTED_NODE_MESSAGE,
          this.registry.hasNoAvailableNodes() ? 'AGY_BINARY_NOT_FOUND' : 'REMOTE_NODE_UNSELECTED',
        );
      }
      if (
        active.id === LOCAL_NODE_ID &&
        !this.registry.isLocalAgyAvailable() &&
        this.registry.listRemoteNodes().length > 0
      ) {
        throw new AcpProtocolError(LOCAL_UNAVAILABLE_MANUAL_SWITCH_MESSAGE, 'AGY_BINARY_NOT_FOUND');
      }
      throw new AcpProtocolError(NO_AVAILABLE_NODE_MESSAGE, 'AGY_BINARY_NOT_FOUND');
    }
    return target;
  }

  isNodeBusy(nodeId: string, externalBusy?: boolean): boolean {
    const trimmed = String(nodeId ?? '').trim();
    if (!trimmed) return false;
    if ((this.pinnedTurnCounts.get(trimmed) ?? 0) > 0) {
      return true;
    }
    if (
      trimmed === this.registry.getActiveNodeId() &&
      (externalBusy === true || this.isBusyCallback?.() === true)
    ) {
      return true;
    }
    if (trimmed === LOCAL_NODE_ID) {
      try {
        if (this.localManager && this.localManager.getStatus().busyChats > 0) {
          return true;
        }
      } catch {
        // Ignore status errors
      }
      return false;
    }
    const entry = this.remoteClients.get(trimmed);
    if (entry) {
      try {
        if (entry.client.getStatus().busyChats > 0) {
          return true;
        }
      } catch {
        // Ignore status errors
      }
    }
    return false;
  }

  isAnyTargetBusy(): boolean {
    for (const count of this.pinnedTurnCounts.values()) {
      if (count > 0) return true;
    }
    try {
      if (this.localManager && this.localManager.getStatus().busyChats > 0) {
        return true;
      }
    } catch {
      // Ignore status errors
    }
    for (const entry of this.remoteClients.values()) {
      try {
        if (entry.client.getStatus().busyChats > 0) {
          return true;
        }
      } catch {
        // Ignore status errors
      }
    }
    return false;
  }

  /**
   * 为整轮对话锁定单一运行节点实例（覆盖 ensureSession 与全部 promptStream 分片）。
   * 锁定期间禁止删除或修改该节点连接参数；即使底层注册表被异常移除，也直接中止本轮，绝不回落至其他节点。
   */
  pinActiveTargetForTurn(): AcpPinnedTurnHandle {
    const active = this.getActiveNodeInfo();
    const state = getUpdateState();
    if (state.updateInProgress || (state.agyUpgradeInProgress && active.id === LOCAL_NODE_ID)) {
      throw new AcpNodeRegistryError(state.updateInProgress ? 'SYSTEM_UPDATE_IN_PROGRESS' : 'AGY_UPGRADE_IN_PROGRESS',
        '更新或升级正在进行，请稍后再发送消息。', 409);
    }
    const pinnedTarget = this.requireActiveTarget();
    const pinnedNodeId = active.id;
    const isRemote = active.type === 'remote';
    this.pinnedTurnCounts.set(pinnedNodeId, (this.pinnedTurnCounts.get(pinnedNodeId) ?? 0) + 1);
    let released = false;

    const assertStillAvailable = (): void => {
      if (isRemote && !this.registry.getRemoteNode(pinnedNodeId)) {
        throw new AcpProtocolError(
          '当前对话绑定的远端节点已被移除或不可用，本轮已中止（绝不自动切换至其他节点）。',
          'REMOTE_NODE_REMOVED_MID_TURN',
        );
      }
    };

    const guardedTarget: AcpManagerLike & {
      setToolGuardrailMode?: (mode: NarrativeToolGuardrailMode) => void;
      setCustomSystemPromptAppend?: (text: string) => void;
    } = {
      ensureSession: async (chatKey, requestedModel, options) => {
        assertStillAvailable();
        return pinnedTarget.ensureSession(chatKey, requestedModel, options);
      },
      promptStream: async (options) => {
        assertStillAvailable();
        return pinnedTarget.promptStream(options);
      },
      resetSession: async (chatKey, requestedModel) => {
        assertStillAvailable();
        return pinnedTarget.resetSession(chatKey, requestedModel);
      },
      setGlobalModel: (modelId) => pinnedTarget.setGlobalModel(modelId),
      getSelectedModel: () => pinnedTarget.getSelectedModel(),
      getAvailableModels: (forceRefresh) => pinnedTarget.getAvailableModels(forceRefresh),
      getStatus: (chatKey) => pinnedTarget.getStatus(chatKey),
      getActiveNodeId: () => pinnedNodeId,
      getActiveNodeName: () => active.name,
      getActiveNodeInfo: () => ({ id: pinnedNodeId, name: active.name, type: active.type }),
      ...(typeof pinnedTarget.fetchTranscript === 'function'
        ? { fetchTranscript: (sessionId: string) => pinnedTarget.fetchTranscript!(sessionId) }
        : {}),
      setToolGuardrailMode: (mode: NarrativeToolGuardrailMode) => {
        this.toolGuardrailMode = mode;
        const withSetter = pinnedTarget as AcpManagerLike & {
          setToolGuardrailMode?: (m: NarrativeToolGuardrailMode) => void;
        };
        if (typeof withSetter.setToolGuardrailMode === 'function') {
          withSetter.setToolGuardrailMode(mode);
        }
      },
      setCustomSystemPromptAppend: (text: string) => {
        this.customSystemPromptAppend = typeof text === 'string' ? text : '';
        const withSetter = pinnedTarget as AcpManagerLike & {
          setCustomSystemPromptAppend?: (v: string) => void;
        };
        if (typeof withSetter.setCustomSystemPromptAppend === 'function') {
          withSetter.setCustomSystemPromptAppend(this.customSystemPromptAppend);
        }
      },
    };

    return {
      nodeId: pinnedNodeId,
      target: guardedTarget,
      release: () => {
        if (released) return;
        released = true;
        const next = (this.pinnedTurnCounts.get(pinnedNodeId) ?? 1) - 1;
        if (next <= 0) {
          this.pinnedTurnCounts.delete(pinnedNodeId);
        } else {
          this.pinnedTurnCounts.set(pinnedNodeId, next);
        }
      },
    };
  }

  /* ---------------- AcpManagerLike 统一路由 ---------------- */

  async ensureSession(
    chatKey: string,
    requestedModel?: string,
    options?: AcpEnsureSessionOptions,
  ): Promise<AcpEnsureSessionResult> {
    const target = this.requireActiveTarget();
    return target.ensureSession(chatKey, requestedModel, options);
  }

  async promptStream(options: AcpEnsureSessionOptions & {
    chatKey: string;
    text: string;
    modelId?: string;
    abortSignal?: AbortSignal;
    onThoughtDelta?: (text: string) => void;
    onContentDelta?: (text: string) => void;
    onUsageUpdate?: (usage: { used: number; size: number }) => void;
  }): Promise<AcpPromptResult> {
    const target = this.requireActiveTarget();
    return target.promptStream(options);
  }

  async resetSession(chatKey: string, requestedModel?: string): Promise<void> {
    const target = this.resolveActiveTarget();
    if (!target) return;
    await target.resetSession(chatKey, requestedModel);
  }

  setGlobalModel(modelId: string): string {
    const normalized = normalizeAcpModelId(modelId);
    if (normalized) {
      this.selectedModel = normalized;
    }
    const target = this.resolveActiveTarget();
    if (target) {
      return target.setGlobalModel(modelId);
    }
    return this.selectedModel;
  }

  getSelectedModel(): string {
    const target = this.resolveActiveTarget();
    if (target) {
      return target.getSelectedModel();
    }
    return this.selectedModel;
  }

  async getAvailableModels(forceRefresh = false): Promise<AcpModelInfo[]> {
    const target = this.resolveActiveTarget();
    if (!target) return [];
    return target.getAvailableModels(forceRefresh);
  }

  getStatus(chatKey?: string): AcpDriverStatus {
    const target = this.resolveActiveTarget();
    if (!target) {
      return {
        connected: false,
        totalSessions: 0,
        loadedSessions: 0,
        busyChats: 0,
        selectedModel: this.selectedModel,
        availableModels: [],
        session: null,
      };
    }
    return target.getStatus(chatKey);
  }

  getSessionStatus(chatKey: string): AcpSessionStatus | null {
    const target = this.resolveActiveTarget() as
      | (AcpManagerLike & { getSessionStatus?: (key: string) => AcpSessionStatus | null })
      | null;
    if (!target || typeof target.getSessionStatus !== 'function') return null;
    return target.getSessionStatus(chatKey);
  }

  listSessionRecords(): AcpSessionRecord[] {
    const target = this.resolveActiveTarget() as
      | (AcpManagerLike & { listSessionRecords?: () => AcpSessionRecord[] })
      | null;
    if (!target || typeof target.listSessionRecords !== 'function') return [];
    return target.listSessionRecords();
  }

  setCustomSystemPromptAppend(customAppend: string): void {
    this.customSystemPromptAppend = typeof customAppend === 'string' ? customAppend : '';
    const localWithSetter = this.localManager as
      | (AcpManagerLike & { setCustomSystemPromptAppend?: (v: string) => void })
      | null;
    if (localWithSetter && typeof localWithSetter.setCustomSystemPromptAppend === 'function') {
      localWithSetter.setCustomSystemPromptAppend(this.customSystemPromptAppend);
    }
    for (const entry of this.remoteClients.values()) {
      entry.client.setCustomSystemPromptAppend(this.customSystemPromptAppend);
    }
  }

  setToolGuardrailMode(mode: NarrativeToolGuardrailMode): void {
    this.toolGuardrailMode = mode;
    const localWithSetter = this.localManager as
      | (AcpManagerLike & { setToolGuardrailMode?: (m: NarrativeToolGuardrailMode) => void })
      | null;
    if (localWithSetter && typeof localWithSetter.setToolGuardrailMode === 'function') {
      localWithSetter.setToolGuardrailMode(mode);
    }
    for (const entry of this.remoteClients.values()) {
      entry.client.setToolGuardrailMode(mode);
    }
  }

  private getPromptProfileClientForNode(nodeId?: string): {
    nodeId: string;
    client: RemoteAcpNodeClient | null;
  } {
    const active = this.registry.getActiveNodeInfo();
    const targetId = typeof nodeId === 'string' && nodeId.trim() ? nodeId.trim() : active.id;
    if (!targetId) {
      return { nodeId: '', client: null };
    }
    if (targetId === LOCAL_NODE_ID) {
      return { nodeId: LOCAL_NODE_ID, client: this.embeddedClient ?? null };
    }
    return { nodeId: targetId, client: this.getRemoteClientForNode(targetId) };
  }

  getCachedActiveNodePromptProfile(): NodePromptProfileSnapshot | null {
    const { nodeId, client } = this.getPromptProfileClientForNode();
    if (!nodeId) return null;
    if (client) {
      return client.getCachedPromptProfile();
    }
    // 直连兼容路径（未走 node runtime）：固定第一档且不可配置，绝不制造第二份配置真相。
    return buildNodePromptProfileSnapshot(defaultNodePromptProfileRecord(), {
      supported: true,
      writable: false,
      nodeId,
      effectiveTier: 'official_default',
      degradedReason: 'direct_manager',
    });
  }

  async getActiveNodePromptProfile(nodeId?: string): Promise<NodePromptProfileSnapshot> {
    const { nodeId: resolvedId, client } = this.getPromptProfileClientForNode(nodeId);
    if (!resolvedId) {
      throw new AcpNodeRegistryError('NODE_NOT_SELECTED', '尚未选择运行节点。', 409);
    }
    if (!client) {
      if (resolvedId === LOCAL_NODE_ID) {
        return buildNodePromptProfileSnapshot(defaultNodePromptProfileRecord(), {
          supported: true,
          writable: false,
          nodeId: resolvedId,
          effectiveTier: 'official_default',
          degradedReason: 'direct_manager',
        });
      }
      throw new AcpNodeRegistryError('REMOTE_NODE_NOT_FOUND', '指定的运行节点不存在。', 404);
    }
    return client.getPromptProfile();
  }

  async updateActiveNodePromptProfile(
    patch: RemoteNodePromptProfileUpdateRequest,
  ): Promise<RemoteNodePromptProfileResponse> {
    const activeId = this.registry.getActiveNodeId();
    const requestedNodeId = typeof patch?.nodeId === 'string' ? patch.nodeId.trim() : '';
    // P1-02：ST 写请求强制要求显式携带非空 nodeId 且与当前活跃节点一致，杜绝缺省误改其他节点。
    if (!requestedNodeId) {
      throw new AcpNodeRegistryError(
        'NODE_ID_REQUIRED',
        '修改节点提示词档位必须提供目标节点 ID。',
        400,
      );
    }
    if (requestedNodeId !== activeId) {
      throw new AcpNodeRegistryError(
        'NODE_MISMATCH',
        '当前活跃运行节点已切换，请刷新最新节点状态后再操作。',
        409,
      );
    }
    const { nodeId: resolvedId, client } = this.getPromptProfileClientForNode(requestedNodeId);
    if (!resolvedId) {
      throw new AcpNodeRegistryError('NODE_NOT_SELECTED', '尚未选择运行节点。', 409);
    }
    if (!client) {
      throw new AcpNodeRegistryError(
        'PROMPT_PROFILE_READONLY',
        '当前直连模式不支持通过面板切换提示词档位。',
        409,
      );
    }
    const { nodeId: _ignored, ...nodePatch } = patch;
    return client.updatePromptProfile(nodePatch);
  }

  /* ---------------- 节点切换、探测与远端能力 ---------------- */

  /**
   * 严格纯手动切换当前活跃节点。
   * 若当前有任何正在生成的轮次，拒绝切换并抛出 HTTP 409 `REMOTE_NODE_SWITCH_BUSY`。
   */
  switchActiveNode(
    nodeId: string,
    options?: { busy?: boolean },
  ): { previousNodeId: string; activeNode: ActiveNodeInfo; changed: boolean } {
    if (
      options?.busy === true ||
      this.isBusyCallback?.() === true ||
      this.isAnyTargetBusy()
    ) {
      throw new AcpNodeRegistryError(
        'REMOTE_NODE_SWITCH_BUSY',
        '当前有正在生成的对话轮次，请等待本轮结束或停止生成后再切换运行节点。',
        409,
      );
    }
    const previousNodeId = this.registry.getActiveNodeId();
    const activeNode = this.registry.setActiveNodeId(nodeId);
    return {
      previousNodeId,
      activeNode,
      changed: previousNodeId !== activeNode.id,
    };
  }

  /** 新增远端节点；若显式请求 activate: true 且当前正在生成，拒绝并返回 409。 */
  addRemoteNode(
    input: AddRemoteNodeInput,
    options?: { busy?: boolean },
  ): RemoteNodePublicRecord {
    if (
      input?.activate === true &&
      (options?.busy === true || this.isBusyCallback?.() === true || this.isAnyTargetBusy())
    ) {
      throw new AcpNodeRegistryError(
        'REMOTE_NODE_SWITCH_BUSY',
        '当前有正在生成的对话轮次，请等待本轮结束或停止生成后再切换运行节点。',
        409,
      );
    }
    return this.registry.addRemoteNode(input);
  }

  /** 更新远端节点；若该节点正处于生成轮次中，拒绝修改连接/密钥参数并返回 409。 */
  updateRemoteNode(
    id: string,
    patch: UpdateRemoteNodePatch,
    options?: { busy?: boolean },
  ): RemoteNodePublicRecord {
    const mutatesConnection =
      patch.endpoint !== undefined ||
      patch.secret !== undefined ||
      patch.tlsCaPath !== undefined ||
      patch.tlsCaPem !== undefined ||
      patch.allowInsecurePublicHttp !== undefined;
    if (mutatesConnection && this.isNodeBusy(id, options?.busy)) {
      throw new AcpNodeRegistryError(
        'REMOTE_NODE_SWITCH_BUSY',
        '当前有正在生成的对话轮次，请等待本轮结束或停止生成后再删除或修改该运行节点。',
        409,
      );
    }
    return this.registry.updateRemoteNode(id, patch);
  }

  /** 删除远端节点；若该节点正处于生成轮次中，拒绝删除并返回 409。 */
  deleteRemoteNode(
    id: string,
    options?: { busy?: boolean },
  ): { deleted: boolean; activeNodeId: string; usageNodeScope: string } {
    if (this.isNodeBusy(id, options?.busy)) {
      throw new AcpNodeRegistryError(
        'REMOTE_NODE_SWITCH_BUSY',
        '当前有正在生成的对话轮次，请等待本轮结束或停止生成后再删除或修改该运行节点。',
        409,
      );
    }
    return this.registry.deleteRemoteNode(id);
  }

  private async remoteUpdate<T>(
    nodeId: string,
    action: 'check' | 'update' | 'upgrade' | 'restart',
    invoke: (client: RemoteAcpNodeClient) => Promise<T>,
  ): Promise<T> {
    const record = this.registry.getRemoteNode(nodeId);
    if (!record) {
      throw new AcpNodeRegistryError('REMOTE_NODE_NOT_FOUND', '未找到指定的远端节点。', 404);
    }
    const verb = action === 'check' ? '检查更新'
      : action === 'update' ? '更新'
      : action === 'restart' ? '重启节点'
      : '升级 agy';
    if (isPublicHttpEndpoint(record.endpoint)) {
      throw new AcpNodeRegistryError('REMOTE_NODE_PUBLIC_HTTP_UPDATE_BLOCKED',
        `安全拦截：公网明文 HTTP 节点禁止远程${verb}，请改用 HTTPS 自签证书或 Tailscale。`, 403);
    }
    if (action !== 'check') {
      if (this.isNodeBusy(record.id)) {
        throw new AcpNodeRegistryError('REMOTE_NODE_UPDATE_BUSY',
          `当前节点有对话正在生成，请等待本轮结束后再${verb}。`, 409);
      }
    }
    const client = this.getRemoteClientForNode(record.id);
    if (!client) throw new AcpNodeRegistryError('REMOTE_NODE_NOT_FOUND', '未找到指定的远端节点。', 404);
    try {
      return this.sanitizeRemoteResult(await invoke(client), record.secret);
    } catch (err) {
      if (!(err instanceof RemoteNodeProtocolError)) throw err;
      const { code, message, details } = this.sanitizeRemoteResult({
        code: err.code, message: err.message, details: err.details,
      }, record.secret);
      throw new AcpNodeRegistryError(code, message, err.statusCode ?? 502, details);
    }
  }

  // Treat responses as untrusted even when the remote endpoint is authenticated.
  private sanitizeRemoteResult<T>(result: T, secret: string): T {
    return JSON.parse(JSON.stringify(result, (key, value) => {
      if (key.includes(secret) || /^(?:nodeSecret|secret|token|authorization|password)$/i.test(key)) return undefined;
      if (typeof value === 'string') return scrubErrorText(value.replaceAll(secret, '[redacted]'));
      return value;
    }));
  }

  checkRemoteNodeUpdate(nodeId: string): Promise<RemoteNodeUpdateCheckResponse> {
    return this.remoteUpdate(nodeId, 'check', client => client.checkUpdate());
  }

  triggerRemoteNodeUpdate(nodeId: string): Promise<RemoteNodeUpdateResponse> {
    return this.remoteUpdate(nodeId, 'update', client => client.triggerUpdate());
  }

  upgradeRemoteNodeAgy(nodeId: string): Promise<RemoteNodeAgyUpgradeResponse> {
    return this.remoteUpdate(nodeId, 'upgrade', client => client.upgradeAgy());
  }

  restartRemoteNode(nodeId: string): Promise<RemoteNodeRestartResponse> {
    return this.remoteUpdate(nodeId, 'restart', client => client.restartNode());
  }

  private readonly resetting = new Set<string>();

  async resetPairing(nodeId: string) {
    const record = this.registry.getRemoteNode(nodeId);
    if (!record) throw new AcpNodeRegistryError('REMOTE_NODE_NOT_FOUND', '未找到节点。', 404);
    if (isPublicHttpEndpoint(record.endpoint)) throw new AcpNodeRegistryError('INSECURE_TRANSPORT', '公网连接需要 HTTPS。', 403);
    if (this.resetting.has(nodeId) || this.isNodeBusy(nodeId)) throw new AcpNodeRegistryError('NODE_BUSY', '节点忙。', 409);
    if (record.previousSecret) throw new AcpNodeRegistryError('RESET_UNCONFIRMED', '请先测试连接以确认重置结果。', 409);
    const client = this.createClientInstance(record, { persistSessions: false });
    this.resetting.add(nodeId);
    try {
      const tx = await client.preparePairingReset();
      if (!tx.ok || typeof tx.operationId !== 'string' || !tx.operationId ||
          !/^[a-f0-9]{64}$/.test(tx.nextSecret) || tx.nextSecret === record.secret) {
        throw new AcpNodeRegistryError('INVALID_RESPONSE', '重置响应无效。', 502);
      }
      const current = this.registry.getRemoteNode(nodeId);
      if (!current || current.secret !== record.secret || current.endpoint !== record.endpoint ||
          current.tlsCaPath !== record.tlsCaPath) throw new AcpNodeRegistryError('NODE_CHANGED', '节点配置已变更。', 409);
      this.registry.replaceSecret(nodeId, tx.nextSecret, record.secret);
      try {
        if (!(await client.commitPairingReset(tx.operationId)).ok) throw new Error('Commit failed');
      } catch (error) {
        if (error instanceof RemoteNodeProtocolError && error.statusCode && error.statusCode < 500) {
          const staged = this.registry.getRemoteNode(nodeId);
          if (staged?.secret === tx.nextSecret && staged.previousSecret === record.secret) {
            this.registry.replaceSecret(nodeId, record.secret);
          }
          throw error;
        }
        const resolved = await this.resolvePendingSecret(nodeId);
        if (resolved === tx.nextSecret) return;
        if (resolved === record.secret) throw error;
        throw new AcpNodeRegistryError('RESET_UNCONFIRMED', '网络中断，恢复后请测试连接以确认重置结果。', 503);
      }
      const saved = this.registry.getRemoteNode(nodeId);
      if (saved?.secret === tx.nextSecret && saved.previousSecret === record.secret) {
        this.registry.replaceSecret(nodeId, tx.nextSecret);
      }
    } catch (error) {
      if (error instanceof AcpNodeRegistryError) throw error;
      const status = error instanceof RemoteNodeProtocolError ? error.statusCode : undefined;
      if (error instanceof RemoteNodeProtocolError && error.code === 'SECRET_ENV_MANAGED') {
        throw new AcpNodeRegistryError(error.code, '请通过环境变量修改密钥，不支持在线重置。', 409);
      }
      throw new AcpNodeRegistryError('PAIRING_RESET_FAILED', status === 409 ? '节点忙或不支持在线重置。' : '重置配对串失败。', status ?? 502);
    } finally {
      this.resetting.delete(nodeId);
      await client.dispose();
    }
  }

  private async resolvePendingSecret(nodeId: string) {
    const record = this.registry.getRemoteNode(nodeId);
    if (!record?.previousSecret) return;
    for (const secret of [record.secret, record.previousSecret]) {
      const probe = this.createClientInstance({ ...record, secret }, { persistSessions: false });
      try {
        const result = await probe.testConnection();
        const current = this.registry.getRemoteNode(nodeId);
        if (current?.secret !== record.secret || current.previousSecret !== record.previousSecret) return;
        if (result.ok) {
          this.registry.replaceSecret(nodeId, secret);
          return secret;
        }
      } finally { await probe.dispose(); }
    }
  }

  async testNodeConnection(nodeId: string): Promise<RemoteNodeConnectionTestResult> {
    const trimmed = String(nodeId ?? '').trim();
    if (trimmed === LOCAL_NODE_ID) {
      if (this.embeddedClient) {
        const result = await this.embeddedClient.testConnection();
        if (result.health?.agyAvailable === false) return { ok: false, latencyMs: result.latencyMs,
          errorCode: 'AGY_BINARY_NOT_FOUND', message: '本机未检测到 agy 命令。' };
        return result;
      }
      const available = this.registry.refreshLocalAvailability();
      return {
        ok: available,
        latencyMs: 0,
        ...(available
          ? {}
          : {
              errorCode: 'AGY_BINARY_NOT_FOUND',
              message: '本机未检测到 agy 命令。',
            }),
      };
    }

    if (!this.resetting.has(trimmed)) await this.resolvePendingSecret(trimmed);
    const client = this.getRemoteClientForNode(trimmed);
    if (!client) {
      throw new AcpNodeRegistryError('REMOTE_NODE_NOT_FOUND', '未找到指定的远端节点。', 404);
    }
    const secret = this.registry.getRemoteNode(trimmed)!.secret;
    const epoch = this.registry.getRemoteAuthEpoch(trimmed);
    const result = this.sanitizeRemoteResult(await client.testConnection(), secret);
    if (result.health && this.remoteClients.get(trimmed)?.client === client) {
      this.registry.rememberAccount(trimmed, result.health.accountEmail, result.health.authState, false, epoch);
    }
    return result;
  }

  async testDraftConnection(input: {
    id?: string;
    endpoint: string;
    secret?: string;
    tlsCaPath?: string;
    tlsCaPem?: string | null;
    allowInsecurePublicHttp?: boolean;
  }): Promise<RemoteNodeConnectionTestResult> {
    const id = typeof input?.id === 'string' ? input.id.trim() : '';
    const validated = AcpNodeRegistry.validateDraftConnectionInput(input, id ? this.registry.getRemoteNode(id) : undefined);
    const tempRecord: RemoteNodeRecord = {
      id: id || 'draft-test',
      name: 'draft',
      endpoint: validated.endpoint,
      secret: validated.secret,
      ...(validated.tlsCaPath ? { tlsCaPath: validated.tlsCaPath } : {}),
      ...(input?.allowInsecurePublicHttp === true ? { allowInsecurePublicHttp: true } : {}),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const client = this.createClientInstance(tempRecord, {
      persistSessions: false,
      ...(validated.tlsCaPem ? { tlsCaPem: validated.tlsCaPem } : {}),
    });
    try {
      const epoch = this.registry.getRemoteAuthEpoch(tempRecord.id);
      const result = await client.testConnection();
      if (result.health && epoch === this.registry.getRemoteAuthEpoch(tempRecord.id)) this.registry.rememberTest(tempRecord, result.health);
      return result;
    } finally {
      await client.dispose().catch(() => {});
    }
  }

  async reloadIdleAcpDriver(): Promise<void> {
    await this.stopIdleLocalAcpDriver();
  }

  // AcpClient.reconnect tears down the child and reconnects lazily on next use.
  async stopIdleLocalAcpDriver(): Promise<void> {
    if (this.isNodeBusy(LOCAL_NODE_ID)) {
      throw new AcpNodeRegistryError('AGY_UPGRADE_BUSY', '本地节点正在生成回复。', 409);
    }
    await this.localManager?.reconnect?.();
  }

  async reconnect(): Promise<boolean> {
    const activeRemote = this.getActiveRemoteClient();
    if (activeRemote) {
      const id = this.registry.getActiveNodeId();
      const epoch = this.registry.getRemoteAuthEpoch(id);
      const result = await activeRemote.reconnectWithStatus();
      if (!result.ok || !result.reconnected) return false;
      // Older nodes only report transport readiness.
      const evidence = result.authState ? result :
        await activeRemote.checkHealth(8_000).then(r => r.health).catch(() => null);
      if (epoch !== this.registry.getRemoteAuthEpoch(id)) return true;
      const state = evidence?.authState ?? 'unknown';
      const nextEpoch = this.registry.bumpRemoteAuthEpoch(id);
      this.registry.rememberAccount(id, evidence?.accountEmail, state, true, nextEpoch);
      return true;
    }
    const local = this.resolveActiveTarget();
    if (typeof local?.reconnect === 'function') {
      return (await local.reconnect()) !== false;
    }
    return false;
  }

  /** 按需单次刷新当前活跃远端节点的官方额度（绝不轮询非活跃节点）。 */
  async refreshActiveRemoteQuota(options?: { bypassCooldown?: boolean; minIntervalMs?: number }): Promise<RemoteNodeQuotaRefreshResponse | null> {
    if (this.getActiveNodeId() === LOCAL_NODE_ID && this.embeddedClient) {
      return this.embeddedClient.refreshOfficialQuota(options);
    }
    const activeRemote = this.getActiveRemoteClient();
    if (!activeRemote) return null;
    const id = this.registry.getActiveNodeId();
    const epoch = this.registry.getRemoteAuthEpoch(id);
    const result = await activeRemote.refreshOfficialQuota();
    return epoch === this.registry.getRemoteAuthEpoch(id) ? result : null;
  }

  /** Read the specified node without activating it. Omission selects the active remote. */
  async fetchActiveRemoteTranscript(
    sessionId: string,
    nodeId?: string,
  ): Promise<RemoteTranscriptResponse | null> {
    if ((nodeId || this.getActiveNodeId()) === LOCAL_NODE_ID && this.embeddedClient) {
      return this.embeddedClient.fetchTranscript(sessionId);
    }
    const remote = nodeId ? this.getRemoteClientForNode(nodeId) : this.getActiveRemoteClient();
    return remote ? remote.fetchTranscript(sessionId) : null;
  }

  async fetchTranscript(sessionId: string, nodeId?: string): Promise<RemoteTranscriptResponse | null> {
    return this.fetchActiveRemoteTranscript(sessionId, nodeId);
  }

  /** 按需只读探测当前活跃远端节点的健康态与登录态。 */
  async probeActiveRemoteHealth(): Promise<RemoteNodeHealthResponse | null> {
    const activeRemote = this.getActiveRemoteClient();
    if (!activeRemote) return null;
    const id = this.registry.getActiveNodeId();
    const updatedAt = this.registry.getRemoteNode(id)?.updatedAt;
    const authEpoch = this.registry.getRemoteAuthEpoch(id);
    const { health } = await activeRemote.checkHealth(8_000);
    if (authEpoch !== this.registry.getRemoteAuthEpoch(id)) return null;
    if (this.registry.getActiveNodeId() === id && updatedAt !== undefined &&
      this.registry.getRemoteNode(id)?.updatedAt === updatedAt &&
      this.remoteClients.get(id)?.client === activeRemote) {
      this.registry.rememberAccount(id, health.accountEmail, health.authState, false, authEpoch);
    }
    return health;
  }

  async pruneRemovedClients(): Promise<void> {
    const validIds = new Set(this.registry.listRemoteNodes().map((n) => n.id));
    for (const [nodeId, entry] of [...this.remoteClients.entries()]) {
      if (!validIds.has(nodeId)) {
        this.remoteClients.delete(nodeId);
        await entry.client.dispose().catch(() => {});
      }
    }
  }

  async dispose(): Promise<void> {
    const localDisposable = this.localManager as
      | (AcpManagerLike & { dispose?: () => Promise<void> | void })
      | null;
    if (localDisposable && typeof localDisposable.dispose === 'function') {
      try {
        await localDisposable.dispose();
      } catch {
        // Ignore dispose errors
      }
    }
    for (const entry of [...this.remoteClients.values()]) {
      try {
        await entry.client.dispose();
      } catch {
        // Ignore dispose errors
      }
    }
    this.remoteClients.clear();
  }
}
