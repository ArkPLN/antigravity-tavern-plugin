/**
 * ACP 会话管理器：把 `stChatKey` 绑定到 `agy acp` 会话，并负责模型选择与持久化。
 *
 * 核心契约（Phase 0 实测）：
 * - `session/resume` 之后服务端会把活跃模型回退到默认值，因此**每次恢复成功必须
 *   立即 `session/set_model` 还原绑定模型**（坑 1）；
 * - 恢复失败（远端会话已丢失）或无记录时必须新建会话，并让调用方拿到
 *   `recreated: true` 以触发全量首轮 Diff；
 * - 同一 `chatKey` 的提问串行排队，不同 `chatKey` 可并发（多会话隔离）。
 *
 * 依赖纯度：仅 `node:fs` / `node:path` 与本地相对路径。
 * 日志红线：绝不输出密钥、令牌或用户对话正文，只记录 key 短形式与状态。
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  sleepSyncMs,
  TRANSIENT_FS_LOCK_CODES,
  writeJsonAtomicSync,
} from '../shared/atomic-fs.js';
import {
  AcpProtocolError,
  createDefaultAcpLogger,
  normalizeAcpContextUsage,
  normalizeAcpModelId,
  normalizeAcpSessionId,
  normalizeAcpUsageStats,
  type AcpContextUsage,
  type AcpDriverStatus,
  type AcpEnsureSessionResult,
  type AcpEnsureSessionOptions,
  type AcpLogLevel,
  type AcpLogger,
  type AcpModelInfo,
  type AcpPromptResult,
  type AcpPromptStreamOptions,
  type AcpSessionManagerOptions,
  type AcpSessionRecord,
  type AcpSessionStatus,
  type AcpSessionStoreData,
  type AcpStreamCallbacks,
  type AcpTransport,
} from './types.js';
import { AcpClient } from './acp-client.js';
import {
  DEFAULT_NARRATIVE_SYSTEM_PROMPT_APPEND,
  DEFAULT_NARRATIVE_SYSTEM_PROMPT_APPEND_WITH_MANDATORY_TOOLS,
  DEFAULT_NARRATIVE_SYSTEM_PROMPT_APPEND_WITH_ON_DEMAND_TOOLS,
  ensureAcpNarrativeWorkspace,
  getWorkspaceNarrativeAgentPath,
  removeWorkspaceNarrativeAgent,
  syncWorkspaceNarrativeAgent,
  withNarrativeAgentLock,
  resolveNarrativeSystemPromptGuardrail,
  type NarrativeToolGuardrailMode,
} from './workspace-guard.js';
import {
  createSessionPromptBinding,
  doesSessionPromptBindingMatch,
  normalizeSessionPromptBinding,
  shouldOmitBuiltinSystemPromptGuardrail,
  usesCustomNarrativeAgent,
  type AcpPromptProfileTier,
  type SessionPromptBinding,
} from '../shared/prompt-profile.js';

const BUILTIN_GUARDRAIL_PREFIXES = [
  DEFAULT_NARRATIVE_SYSTEM_PROMPT_APPEND,
  DEFAULT_NARRATIVE_SYSTEM_PROMPT_APPEND_WITH_MANDATORY_TOOLS,
  DEFAULT_NARRATIVE_SYSTEM_PROMPT_APPEND_WITH_ON_DEMAND_TOOLS,
] as const;

/**
 * 归一化「自定义 systemPrompt 追加」文本。
 *
 * 关键契约：调用方即使把完整拼接结果（内置护栏 + 自定义）原样传进来，
 * 也会被剥掉护栏前缀，保证护栏永远只有一份且恒在最前。
 */
function normalizeCustomSystemPromptAppend(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let value = raw.trim();
  if (!value) return '';
  for (const guard of BUILTIN_GUARDRAIL_PREFIXES) {
    if (value === guard) return '';
    if (value.startsWith(guard)) {
      value = value.slice(guard.length).trim();
      break;
    }
  }
  return value;
}

/**
 * 合成下发给 `session/new` 的 `systemPrompt.append`。
 *
 * 规则：
 * - 显式传入 `omitBuiltin: true`（如第一档 `official_default`）时，无论工具模式如何，
 *   均省略内置护栏，仅透传用户自定义内容（无自定义内容时返回空串，由 `AcpClient` 彻底省略 `_meta`）；
 * - 显式传入 `omitBuiltinWhenNoTools: true`（第三档 `exclude_default`）且 `toolGuardrailMode === 'none'` 时，
 *   省略内置 3 行全禁护栏（仅透传自定义内容）；
 * - 其余情况（第二档 `narrative` 或第三档开启按需工具提示词）均以内置护栏开头，自定义内容追加在护栏之后。
 */
export function composeNarrativeSystemPromptAppend(
  customAppend?: string,
  toolGuardrailMode: NarrativeToolGuardrailMode = 'none',
  options?: { omitBuiltin?: boolean; omitBuiltinWhenNoTools?: boolean },
): string {
  const custom = normalizeCustomSystemPromptAppend(customAppend);
  if (
    options?.omitBuiltin === true ||
    (options?.omitBuiltinWhenNoTools === true && toolGuardrailMode === 'none')
  ) {
    return custom;
  }
  const guard = resolveNarrativeSystemPromptGuardrail(toolGuardrailMode);
  return custom ? guard + '\n\n' + custom : guard;
}

/**
 * 解析构造期的初始自定义追加文本。
 *
 * 兼容历史字段 `systemPromptAppend`：优先 `customSystemPromptAppend`，
 * 其次把历史字段当作自定义内容处理（护栏仍强制前置）。
 */
function resolveInitialCustomSystemPromptAppend(
  options: { systemPromptAppend?: string; customSystemPromptAppend?: string } | undefined,
): string {
  const custom = normalizeCustomSystemPromptAppend(options?.customSystemPromptAppend);
  if (custom) return custom;
  return normalizeCustomSystemPromptAppend(options?.systemPromptAppend);
}

/** 会话记录文件名（位于 `<dataDir>/acp-sessions.json`）。 */
export const ACP_SESSIONS_FILE_NAME = 'acp-sessions.json';

/** 会话记录文件结构版本号（v2 支持按 `nodeId` 隔离 `sessionsByNode`，同时镜像顶层 `sessions`）。 */
export const ACP_SESSIONS_STORE_VERSION = 2;

/** 默认本地节点 ID（与 `src/shared/remote-node-protocol.ts` 的 `LOCAL_NODE_ID` 同口径）。 */
export const DEFAULT_ACP_SESSION_NODE_ID = 'local';

/** 全局默认模型（与官方默认值一致）。 */
export const DEFAULT_ACP_MODEL_ID = 'gemini-4-neon-high';

/** `stChatKey` 的长度上限（防御异常超长键撑爆记录文件）。 */
const CHAT_KEY_MAX_LENGTH = 256;

/** `nodeId` 的合法形状（安全短 ID，绝不含控制字符或空白）。 */
const SESSION_NODE_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

/** 归一化会话归属 `nodeId`：非法或空值一律回落 `'local'`。 */
export function normalizeAcpSessionNodeId(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_ACP_SESSION_NODE_ID;
  const value = raw.trim();
  if (!value || value === '__active__' || value === '__all__') {
    return DEFAULT_ACP_SESSION_NODE_ID;
  }
  return SESSION_NODE_ID_PATTERN.test(value) ? value : DEFAULT_ACP_SESSION_NODE_ID;
}

/** 会话标题长度上限。 */
const SESSION_TITLE_MAX_LENGTH = 120;

/** 归一化 `stChatKey`：去首尾空白，空串 / 超长一律返回空串。 */
export function normalizeAcpChatKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const value = raw.trim();
  if (!value || value.length > CHAT_KEY_MAX_LENGTH) return '';
  return value;
}

/** 归一化会话标题。 */
function normalizeTitle(raw: unknown, fallback: string): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  return (value || fallback).slice(0, SESSION_TITLE_MAX_LENGTH);
}

/** 归一化磁盘记录：任何字段非法都视为无效记录（返回 null）。 */
function normalizeSessionRecord(raw: unknown): AcpSessionRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const sessionId = normalizeAcpSessionId(record.sessionId);
  if (!sessionId) return null;
  const modelId = normalizeAcpModelId(record.modelId);
  const createdAt = Number(record.createdAt);
  const updatedAt = Number(record.updatedAt);
  return {
    sessionId,
    modelId,
    title: normalizeTitle(record.title, sessionId),
    createdAt: Number.isFinite(createdAt) && createdAt > 0 ? Math.trunc(createdAt) : Date.now(),
    updatedAt: Number.isFinite(updatedAt) && updatedAt > 0 ? Math.trunc(updatedAt) : Date.now(),
    lastUsage: normalizeAcpUsageStats(record.lastUsage) ?? null,
    // 向后兼容旧 acp-sessions.json：字段缺失或非法时一律置 null（前端按无数据降级）。
    lastContextUsage: normalizeAcpContextUsage(record.lastContextUsage),
    // 老版本 acp-sessions.json 无 promptBinding 时归一化为 tier='unknown'，升级后强制安全重建。
    promptBinding: normalizeSessionPromptBinding(record.promptBinding),
  };
}

const STORE_READ_RETRY_ATTEMPTS = 5;
const STORE_READ_RETRY_BASE_MS = 10;

const TRANSIENT_RESUME_ERROR_CODES = new Set([
  'ACP_TIMEOUT',
  'ACP_RATE_LIMITED',
  'ACP_AUTH_REQUIRED',
  'ACP_NOT_CONNECTED',
  'ACP_PROCESS_EXITED',
  'ACP_SPAWN_FAILED',
  'ACP_DISPOSED',
  'ACP_CANCELLED',
  'REMOTE_NODE_TIMEOUT',
  'REMOTE_NODE_UNREACHABLE',
  'REMOTE_NODE_STREAM_DROPPED',
  'REMOTE_NODE_TLS_ERROR',
  'REMOTE_NODE_AUTH_FAILED',
  'REMOTE_NODE_RATE_LIMITED',
  'REMOTE_NODE_SESSION_BUSY',
  'ETIMEDOUT',
  'ECONNRESET',
  'ECONNREFUSED',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EAI_AGAIN',
  'EPIPE',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_SOCKET',
  'ABORT_ERR',
]);

const TRANSIENT_RESUME_PATTERN =
  /\b(?:401|408|429|502|503|504)\b|RATE_LIMIT|RESOURCE_EXHAUSTED|QUOTA_EXHAUSTED|TOO_MANY_REQUESTS|UNAUTHENTICATED|AUTH_REQUIRED|UNAUTHORIZED|TOKEN_EXPIRED|LOGIN_REQUIRED|DEADLINE_EXCEEDED|SERVICE_UNAVAILABLE|OVERLOADED|MODEL_CAPACITY|TIMEOUT|TIMED OUT|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|EAI_AGAIN|EPIPE/;

/**
 * 判定 `session/resume` 失败是否属于瞬时/环境故障（超时、限流、未登录、进程/网络瞬断）。
 *
 * 瞬时故障不得销毁本地会话绑定（`this.sessions`），而应原样抛给上层重试；
 * 只有会话明确失效（`-32002` / `SESSION_NOT_FOUND` / 非瞬时恢复失败）才允许降级重建。
 */
export function isTransientResumeError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const rec = error as Record<string, unknown>;
  const code = typeof rec.code === 'string' ? rec.code.trim().toUpperCase() : '';
  const upstreamCode =
    typeof rec.upstreamCode === 'string' ? rec.upstreamCode.trim().toUpperCase() : '';
  const rpcCode = typeof rec.rpcCode === 'number' ? rec.rpcCode : undefined;
  if (
    rpcCode === -32002 ||
    code === 'ACP_RPC_ERROR_-32002' ||
    code === 'ACP_SESSION_LOST' ||
    upstreamCode.includes('SESSION_NOT_FOUND')
  ) {
    return false;
  }
  if (code && TRANSIENT_RESUME_ERROR_CODES.has(code)) return true;
  if (upstreamCode.includes('UNAVAILABLE')) return true;
  const message = typeof rec.message === 'string' ? rec.message.trim().toUpperCase() : '';
  if (message.includes('SESSION NOT FOUND') || message.includes('SESSION_NOT_FOUND')) {
    return false;
  }
  return TRANSIENT_RESUME_PATTERN.test(`${code} ${upstreamCode} ${message}`);
}

/** 尽力备份损坏的会话存储文件，避免覆盖后彻底丢失其它节点记录。 */
function backupCorruptedSessionStoreSync(sessionsFile: string, logger?: AcpLogger): boolean {
  const base = `${sessionsFile}.corrupt-${Date.now()}`;
  const candidates = [base, `${base}-${process.pid}-${Math.random().toString(16).slice(2, 6)}`];
  for (const backupPath of candidates) {
    try {
      fs.copyFileSync(sessionsFile, backupPath, fs.constants.COPYFILE_EXCL);
      logger?.('warn', '检测到损坏的会话记录文件，已备份至 ' + path.basename(backupPath));
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === 'EEXIST') continue;
      logger?.('warn', '备份损坏的会话记录文件失败 code=' + describeErrorCode(error));
      return false;
    }
  }
  return false;
}

/** 从磁盘无损读取 `acp-sessions.json`（兼容 v1 顶层 `sessions` 与 v2 `sessionsByNode`）。 */
export function readAcpSessionStoreSync(sessionsFile: string): {
  version: number;
  selectedModel: string;
  selectedModelsByNode: Record<string, string>;
  sessionsByNode: Record<string, Record<string, AcpSessionRecord>>;
  corrupted: boolean;
  readErrorCode?: string;
} {
  const empty = {
    version: 1,
    selectedModel: '',
    selectedModelsByNode: {} as Record<string, string>,
    sessionsByNode: {} as Record<string, Record<string, AcpSessionRecord>>,
    corrupted: false,
  };
  let raw = '';
  let readOk = false;
  let lastReadErrorCode = '';
  for (let attempt = 1; attempt <= STORE_READ_RETRY_ATTEMPTS; attempt += 1) {
    try {
      raw = fs.readFileSync(sessionsFile, 'utf8');
      readOk = true;
      break;
    } catch (error) {
      const code = String((error as NodeJS.ErrnoException)?.code ?? '').trim();
      if (code === 'ENOENT') {
        return empty;
      }
      lastReadErrorCode = code || 'READ_ERROR';
      if (!TRANSIENT_FS_LOCK_CODES.has(code) || attempt === STORE_READ_RETRY_ATTEMPTS) {
        break;
      }
      sleepSyncMs(STORE_READ_RETRY_BASE_MS * attempt);
    }
  }
  if (!readOk) {
    return { ...empty, readErrorCode: lastReadErrorCode || 'READ_ERROR' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ...empty, corrupted: true };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ...empty, corrupted: true };
  }
  const store = parsed as Record<string, unknown>;
  const rawVersion = Number(store.version);
  const version = Number.isFinite(rawVersion) && rawVersion >= 1 ? Math.trunc(rawVersion) : 1;
  const selectedModel = normalizeAcpModelId(store.selectedModel);
  const sessionsByNode: Record<string, Record<string, AcpSessionRecord>> = {};

  const mergeBucket = (nodeId: string, rawBucket: unknown): void => {
    if (!rawBucket || typeof rawBucket !== 'object' || Array.isArray(rawBucket)) return;
    const bucket = sessionsByNode[nodeId] ?? (sessionsByNode[nodeId] = {});
    for (const [rawKey, rawRecord] of Object.entries(rawBucket as Record<string, unknown>)) {
      const key = normalizeAcpChatKey(rawKey);
      if (!key) continue;
      const record = normalizeSessionRecord(rawRecord);
      if (!record) continue;
      bucket[key] = record;
    }
  };

  // 先加载 v2 `sessionsByNode`（各节点隔离桶）。
  if (
    store.sessionsByNode &&
    typeof store.sessionsByNode === 'object' &&
    !Array.isArray(store.sessionsByNode)
  ) {
    for (const [rawNodeId, rawBucket] of Object.entries(
      store.sessionsByNode as Record<string, unknown>,
    )) {
      const nodeId = normalizeAcpSessionNodeId(rawNodeId);
      mergeBucket(nodeId, rawBucket);
    }
  }

  // 再无损合并 v1 顶层 `sessions` 到 `'local'` 桶（仅补齐 `sessionsByNode['local']` 缺失的键）。
  if (store.sessions && typeof store.sessions === 'object' && !Array.isArray(store.sessions)) {
    const localBucket =
      sessionsByNode[DEFAULT_ACP_SESSION_NODE_ID] ??
      (sessionsByNode[DEFAULT_ACP_SESSION_NODE_ID] = {});
    for (const [rawKey, rawRecord] of Object.entries(store.sessions as Record<string, unknown>)) {
      const key = normalizeAcpChatKey(rawKey);
      if (!key || Object.prototype.hasOwnProperty.call(localBucket, key)) continue;
      const record = normalizeSessionRecord(rawRecord);
      if (!record) continue;
      localBucket[key] = record;
    }
  }

  const selectedModelsByNode: Record<string, string> = Object.create(null);
  const selections = store.selectedModelsByNode;
  if (selections && typeof selections === 'object' && !Array.isArray(selections)) {
    for (const [id, value] of Object.entries(selections)) {
      const model = normalizeAcpModelId(value);
      if (model) selectedModelsByNode[normalizeAcpSessionNodeId(id)] = model;
    }
  } else if (selectedModel) {
    // Legacy stores had one selection shared by all existing buckets.
    selectedModelsByNode[DEFAULT_ACP_SESSION_NODE_ID] = selectedModel;
    for (const id of Object.keys(sessionsByNode)) selectedModelsByNode[id] = selectedModel;
  }
  return { version, selectedModel, selectedModelsByNode, sessionsByNode, corrupted: false };
}

/**
 * 原子合并并写入单个运行节点的会话桶到 `acp-sessions.json`：
 * - 先回读磁盘其它节点的桶并原样保留，杜绝本地管理器与远端客户端互相覆盖；
 * - 始终将 `sessionsByNode['local']` 镜像到顶层 `sessions`，保证旧读取器与既有单测 100% 兼容；
 * - 仅存在本地单节点且尚未升级为 v2 时保持 `version: 1`，一旦出现任意远端节点桶或已为 v2 即写 `version: 2`。
 */
export function writeAcpSessionNodeBucketSync(
  sessionsFile: string,
  options: {
    nodeId: string;
    sessions: ReadonlyMap<string, AcpSessionRecord>;
    /** 仅在启动读取不完整时传入，保留本节点未触碰的记录。 */
    deletedKeys?: ReadonlySet<string>;
    selectedModel?: string;
    logger?: AcpLogger;
  },
): AcpSessionStoreData | undefined {
  const nodeId = normalizeAcpSessionNodeId(options.nodeId);
  let existing = readAcpSessionStoreSync(sessionsFile);
  if (existing.corrupted) {
    // 偶发并发半截读：短退避复读一次，排除瞬时写入抖动。
    sleepSyncMs(STORE_READ_RETRY_BASE_MS);
    existing = readAcpSessionStoreSync(sessionsFile);
  }
  if (existing.readErrorCode) {
    options.logger?.(
      'warn',
      '会话记录回读失败，已跳过写入以避免覆盖其它节点 code=' + existing.readErrorCode,
    );
    return;
  }
  if (existing.corrupted) {
    if (options.sessions.size === 0) {
      options.logger?.('warn', '会话记录文件损坏且当前桶为空，已跳过覆盖写入');
      return;
    }
    if (!backupCorruptedSessionStoreSync(sessionsFile, options.logger)) {
      options.logger?.('warn', '损坏的会话记录文件备份失败，已跳过写入以避免不可逆覆盖原文件');
      return;
    }
  }
  const mergedByNode: Record<string, Record<string, AcpSessionRecord>> = {};

  for (const [existingNodeId, bucket] of Object.entries(existing.sessionsByNode)) {
    if (existingNodeId === nodeId) continue;
    const sortedBucket: Record<string, AcpSessionRecord> = {};
    for (const key of Object.keys(bucket).sort()) {
      const rec = bucket[key];
      if (rec) sortedBucket[key] = rec;
    }
    if (existingNodeId === DEFAULT_ACP_SESSION_NODE_ID || Object.keys(sortedBucket).length > 0) {
      mergedByNode[existingNodeId] = sortedBucket;
    }
  }

  const ownBucket: Record<string, AcpSessionRecord> = {};
  if (options.deletedKeys) {
    for (const [key, record] of Object.entries(existing.sessionsByNode[nodeId] ?? {})) {
      if (!options.deletedKeys.has(key)) ownBucket[key] = record;
    }
  }
  for (const key of Array.from(options.sessions.keys()).sort()) {
    const rec = options.sessions.get(key);
    if (rec) ownBucket[key] = rec;
  }
  if (nodeId === DEFAULT_ACP_SESSION_NODE_ID || Object.keys(ownBucket).length > 0) {
    mergedByNode[nodeId] = ownBucket;
  }
  if (!mergedByNode[DEFAULT_ACP_SESSION_NODE_ID]) {
    mergedByNode[DEFAULT_ACP_SESSION_NODE_ID] = {};
  }

  const sortedByNode: Record<string, Record<string, AcpSessionRecord>> = {};
  for (const id of Object.keys(mergedByNode).sort()) {
    sortedByNode[id] = mergedByNode[id]!;
  }

  const hasRemoteNodes = Object.keys(sortedByNode).some(
    (id) => id !== DEFAULT_ACP_SESSION_NODE_ID && Object.keys(sortedByNode[id] ?? {}).length > 0,
  );
  const effectiveVersion =
    hasRemoteNodes || nodeId !== DEFAULT_ACP_SESSION_NODE_ID || existing.version >= 2
      ? ACP_SESSIONS_STORE_VERSION
      : 1;

  const selectedModelsByNode = existing.selectedModelsByNode;
  selectedModelsByNode[nodeId] = normalizeAcpModelId(options.selectedModel) ||
    selectedModelsByNode[nodeId] || DEFAULT_ACP_MODEL_ID;
  const selectedModel = selectedModelsByNode[DEFAULT_ACP_SESSION_NODE_ID] || DEFAULT_ACP_MODEL_ID;

  const data: AcpSessionStoreData = {
    version: effectiveVersion,
    updatedAt: Date.now(),
    selectedModel,
    selectedModelsByNode,
    sessions: { ...sortedByNode[DEFAULT_ACP_SESSION_NODE_ID] },
    sessionsByNode: sortedByNode,
  };

  try {
    writeJsonAtomicSync(sessionsFile, data, { pretty: true });
    return data;
  } catch (error) {
    options.logger?.('warn', '会话记录写入失败 code=' + describeErrorCode(error));
  }
}

/**
 * ACP 会话管理器。
 *
 * 持久化：`<dataDir>/acp-sessions.json`（临时文件 + rename 原子写入，按 `nodeId` 隔离）。
 */
export class AcpSessionManager {
  private readonly dataDir: string;
  private readonly sessionsFile: string;
  private readonly nodeId: string;
  private readonly workspaceDir: string;
  private readonly agentHostDir: string | null;
  /** 自定义 systemPrompt 追加（护栏永远由 compose 强制前置，绝不存完整拼接结果）。 */
  private customSystemPromptAppend: string;
  /** 工具提示词护栏放行模式（缺省 `'none'`，仅在对话启用工具提示词时切换为 `'always'` / `'on_demand'`）。 */
  private toolGuardrailMode: NarrativeToolGuardrailMode = 'none';
  private readonly logger: AcpLogger;
  private readonly transport: AcpTransport;
  private readonly getEffectivePromptTierFn?: () => AcpPromptProfileTier;
  private readonly onSessionBindingCreated?: (sessionId: string, binding: SessionPromptBinding) => void;

  private readonly sessions = new Map<string, AcpSessionRecord>();
  private loadIncomplete = false;
  private readonly deletedKeys = new Set<string>();
  private modelChanged = false;
  /** chatKey -> 当前 ACP 进程内已加载的连接代际。 */
  private readonly loadedEpoch = new Map<string, number>();
  /** chatKey -> 串行队列尾。 */
  private readonly queues = new Map<string, Promise<void>>();
  /** chatKey -> 排队中 + 进行中的提问数。 */
  private readonly busy = new Map<string, number>();

  private selectedModel: string;
  private availableModels: AcpModelInfo[] = [];
  private modelsFetchedAt = 0;
  private modelsGeneration = 0;
  private disposed = false;

  constructor(options: AcpSessionManagerOptions) {
    const dataDir = String(options?.dataDir ?? '').trim();
    if (!dataDir) {
      throw new AcpProtocolError('AcpSessionManager 需要合法的 dataDir', 'ACP_BAD_ARGUMENT');
    }
    this.dataDir = path.resolve(dataDir);
    this.sessionsFile = path.join(this.dataDir, ACP_SESSIONS_FILE_NAME);
    this.nodeId = normalizeAcpSessionNodeId(options?.nodeId);
    this.logger =
      typeof options?.logger === 'function' ? options.logger : createDefaultAcpLogger();
    this.getEffectivePromptTierFn = options?.getEffectivePromptTier;
    this.onSessionBindingCreated = options?.onSessionBindingCreated;
    this.customSystemPromptAppend = resolveInitialCustomSystemPromptAppend(options);
    fs.mkdirSync(this.dataDir, { recursive: true });
    this.workspaceDir =
      typeof options?.workspaceDir === 'string' && options.workspaceDir.trim()
        ? ensureAcpNarrativeWorkspace(path.resolve(options.workspaceDir.trim()))
        : ensureAcpNarrativeWorkspace(this.dataDir);
    const clientOptions = options?.clientOptions;
    const cwd = clientOptions?.cwd?.trim() || (clientOptions?.args?.length ? undefined : this.workspaceDir);
    const explicitAgentHostDir =
      typeof options?.agentHostDir === 'string' && options.agentHostDir.trim()
        ? path.resolve(options.agentHostDir.trim())
        : null;
    const useAgent = !clientOptions?.args?.length && Boolean(clientOptions?.agentName?.trim());
    this.agentHostDir = explicitAgentHostDir ?? (useAgent ? path.resolve(cwd ?? this.workspaceDir) : null);
    const initialTier = this.resolveEffectivePromptTier();
    if (usesCustomNarrativeAgent(initialTier)) {
      const targetAgentDir = this.agentHostDir ?? this.workspaceDir;
      if (!fs.existsSync(getWorkspaceNarrativeAgentPath(targetAgentDir))) {
        syncWorkspaceNarrativeAgent(targetAgentDir, {
          allowReadFile: false,
          excludeDefaultComponents: initialTier === 'exclude_default',
        });
      }
    } else {
      // 第一档官方默认完整 Agent：自动清理工作区中可能残留的自定义 agent 定义，避免被宿主自动扫描。
      removeWorkspaceNarrativeAgent(this.workspaceDir);
      if (this.agentHostDir && this.agentHostDir !== this.workspaceDir) {
        removeWorkspaceNarrativeAgent(this.agentHostDir);
      }
    }
    this.transport =
      options?.client ?? new AcpClient({
        ...options?.clientOptions,
        cwd: this.agentHostDir ?? cwd,
        logger: this.logger,
      });
    this.selectedModel =
      normalizeAcpModelId(options?.defaultModelId) || DEFAULT_ACP_MODEL_ID;
    this.loadStore();
  }

  /** 当前会话管理器归属的运行节点 ID（缺省 `'local'`）。 */
  getNodeId(): string {
    return this.nodeId;
  }

  /* ---------------- 持久化 ---------------- */

  private loadStore(): void {
    const store = readAcpSessionStoreSync(this.sessionsFile);
    if (store.corrupted || store.readErrorCode) {
      this.loadIncomplete = true;
      this.log(
        'warn',
        store.readErrorCode
          ? '会话记录文件读取失败，已按空记录启动 code=' + store.readErrorCode
          : '会话记录文件损坏，已按空记录启动',
      );
      return;
    }
    this.selectedModel = store.selectedModelsByNode[this.nodeId] || this.selectedModel;
    const ownBucket = store.sessionsByNode[this.nodeId];
    if (!ownBucket) return;
    for (const [key, record] of Object.entries(ownBucket)) {
      this.sessions.set(key, record);
    }
  }

  /** 原子写入：先回读并保留其它节点桶，再写临时文件并 rename，杜绝半截 JSON 或跨节点覆盖。 */
  private persist(): void {
    if (this.loadIncomplete && (this.disposed ||
        (!this.sessions.size && !this.deletedKeys.size && !this.modelChanged))) return;
    const saved = writeAcpSessionNodeBucketSync(this.sessionsFile, {
      nodeId: this.nodeId,
      sessions: this.sessions,
      deletedKeys: this.loadIncomplete ? this.deletedKeys : undefined,
      selectedModel: this.loadIncomplete && !this.modelChanged ? undefined : this.selectedModel,
      logger: this.logger,
    });
    if (!saved || !this.loadIncomplete) return;
    // 同步恢复内存，否则下一次常规写入仍会丢掉合并进来的历史会话。
    for (const [key, record] of Object.entries(saved.sessionsByNode?.[this.nodeId] ?? {})) {
      this.sessions.set(key, record);
    }
    this.selectedModel = saved.selectedModelsByNode?.[this.nodeId] || this.selectedModel;
    this.deletedKeys.clear();
    this.loadIncomplete = false;
  }

  /* ---------------- 会话生命周期 ---------------- */

  /**
   * 确保 `chatKey` 有可用的 ACP 会话。
   *
   * - 已在本进程加载：必要时切换模型，直接复用；
   * - 有磁盘记录但未加载：`session/resume` + **立即 `session/set_model`**；
   * - 指定 expectedSessionId 时仅复用或恢复该会话，失败抛出 ACP_SESSION_LOST。
   * - 未指定时恢复失败或无记录：`session/new` + `session/set_model`，`recreated: true`。
   */
  async ensureSession(
    chatKey: string,
    requestedModel?: string,
    options: AcpEnsureSessionOptions = {},
  ): Promise<AcpEnsureSessionResult> {
    this.assertUsable();
    const key = normalizeAcpChatKey(chatKey);
    if (!key) {
      throw new AcpProtocolError('ensureSession 需要合法 chatKey', 'ACP_BAD_ARGUMENT');
    }
    return this.runExclusive(key, () => this.ensureSessionUnlocked(key, requestedModel, options));
  }

  private async ensureSessionUnlocked(
    key: string,
    requestedModel: string | undefined,
    options: AcpEnsureSessionOptions,
  ): Promise<AcpEnsureSessionResult> {
    this.assertUsable();
    const expected = String(options.expectedSessionId ?? '').trim();
    let record = this.sessions.get(key);
    if (expected && record?.sessionId !== expected) {
      throw new AcpProtocolError('本地会话已更换或不存在，请重新发送。', 'ACP_SESSION_LOST');
    }
    const explicitModel = normalizeAcpModelId(requestedModel);
    const guardrailMode = options.toolGuardrailMode ?? this.toolGuardrailMode;
    const customAppend = options.systemPromptAppend ?? this.customSystemPromptAppend;
    const allowSwitch = options?.switchModel !== false && explicitModel !== '';

    // P1-01：先完成连接（可能触发旧 CLI --agent 回退），再解析真实生效档位与会话绑定校验。
    await this.transport.ensureConnected();
    const epoch = this.transport.getConnectionEpoch();
    const effectiveTier = this.resolveEffectivePromptTier(options.promptProfileTier);

    // 节点档位 / 工具模式变更或老会话无绑定时强制重建，杜绝静默复用旧档位会话。
    const previousRecord = record;
    if (record) {
      const bindingMatches = doesSessionPromptBindingMatch(
        record.promptBinding,
        effectiveTier,
        guardrailMode,
      );
      if (options.forceNew === true || !bindingMatches) {
        if (expected) {
          throw new AcpProtocolError(
            '节点提示词档位或工具模式已变更，当前会话已失效，请重新发送以新建会话。',
            'ACP_PROFILE_CHANGED',
          );
        }
        this.log(
          'info',
          '会话档位/工具模式不匹配，将重建 key=' + shortKey(key) + ' targetTier=' + effectiveTier,
        );
        this.sessions.delete(key);
        this.loadedEpoch.delete(key);
        record = undefined;
      }
    }

    if (record && this.isLoaded(key, epoch)) {
      if (allowSwitch && explicitModel !== record.modelId) {
        await this.transport.setModel({ sessionId: record.sessionId, modelId: explicitModel });
        record.modelId = explicitModel;
        record.updatedAt = Date.now();
        this.persist();
      }
      return {
        sessionId: record.sessionId,
        resumed: false,
        recreated: false,
        modelId: record.modelId,
        effectivePromptProfile: effectiveTier,
        promptBinding: record.promptBinding,
      };
    }

    if (record) {
      const targetModel = allowSwitch ? explicitModel : record.modelId;
      try {
        const resumed = await this.transport.resumeSession({
          sessionId: record.sessionId,
          cwd: this.workspaceDir,
        });
        const sessionId = resumed.sessionId || record.sessionId;
        if (expected && sessionId !== expected) {
          throw new AcpProtocolError('本地恢复的会话 ID 不匹配。', 'ACP_SESSION_LOST');
        }
        // 坑 1：resume 会让活跃模型回退到默认值，必须立即还原。
        await this.transport.setModel({
          sessionId,
          modelId: targetModel || this.selectedModel || DEFAULT_ACP_MODEL_ID,
        });
        record.sessionId = sessionId;
        record.modelId = targetModel || this.selectedModel || DEFAULT_ACP_MODEL_ID;
        record.updatedAt = Date.now();
        this.captureModels(resumed.models?.availableModels);
        this.markLoaded(key, epoch);
        this.persist();
        return {
          sessionId,
          resumed: true,
          recreated: false,
          modelId: record.modelId,
          effectivePromptProfile: effectiveTier,
          promptBinding: record.promptBinding,
        };
      } catch (error) {
        if (isTransientResumeError(error)) {
          // 瞬时故障（超时、限流、未登录、网络/进程瞬断）：保留本地会话绑定，原样向上抛错。
          this.log('warn', '恢复会话遇到瞬时错误，保留原绑定 key=' + shortKey(key) + ' ' + describeErrorCode(error));
          throw error;
        }
        if (expected) {
          throw new AcpProtocolError('本地会话恢复失败，请重新发送。', 'ACP_SESSION_LOST');
        }
        // 远端会话可能已被回收：降级为新建，并让调用方触发全量 Diff。
        this.log('warn', '恢复会话失败，将重建 key=' + shortKey(key) + ' ' + describeErrorCode(error));
        this.sessions.delete(key);
        this.loadedEpoch.delete(key);
      }
    }

    const targetModel =
      explicitModel || previousRecord?.modelId || this.selectedModel || DEFAULT_ACP_MODEL_ID;
    const created = await this.createNarrativeSession(customAppend, guardrailMode, effectiveTier);
    const createdTier: AcpPromptProfileTier =
      this.transport.wasAgentFlagFallback?.() === true ? 'official_default' : effectiveTier;
    const binding = createSessionPromptBinding(createdTier, guardrailMode);
    // 记录「服务端实际生效的模型」：`set_model` 失败时绝不能把失败的脏模型 ID 落盘，
    // 否则下一次 ensure 会拿这条错误记录去恢复 / 切换，服务端与本地记录彻底漂移。
    let activeModelId = targetModel;
    try {
      await this.transport.setModel({ sessionId: created.sessionId, modelId: targetModel });
    } catch (error) {
      // 服务端建会话时自带的当前模型优先，其次才回落默认模型。
      activeModelId = created.models?.currentModelId || DEFAULT_ACP_MODEL_ID;
      this.log('warn', '新建会话设置模型失败 ' + describeErrorCode(error));
    }
    const now = Date.now();
    const next: AcpSessionRecord = {
      sessionId: created.sessionId,
      modelId: activeModelId,
      title: normalizeTitle(options?.title, previousRecord?.title ?? key),
      createdAt: previousRecord?.createdAt ?? now,
      updatedAt: now,
      lastUsage: previousRecord?.lastUsage ?? null,
      // 重建会话绝不清空上一轮的上下文占用：刷新浏览器后胶囊仍需立即可用。
      lastContextUsage: previousRecord?.lastContextUsage ?? null,
      promptBinding: binding,
    };
    this.sessions.set(key, next);
    this.onSessionBindingCreated?.(next.sessionId, binding);
    this.captureModels(created.models?.availableModels);
    this.markLoaded(key, epoch);
    this.persist();
    return {
      sessionId: next.sessionId,
      resumed: false,
      recreated: true,
      modelId: next.modelId,
      effectivePromptProfile: createdTier,
      promptBinding: binding,
    };
  }

  /**
   * 单轮流式提问（同一 `chatKey` 串行，不同 `chatKey` 并发）。
   *
   * 结果中的 `recreated` 供调用方决定是否触发全量首轮 Diff。
   */
  async promptStream(options: AcpPromptStreamOptions): Promise<AcpPromptResult> {
    const toolGuardrailMode = options.toolGuardrailMode ?? this.toolGuardrailMode;
    const systemPromptAppend = options.systemPromptAppend ?? this.customSystemPromptAppend;
    this.assertUsable();
    const key = normalizeAcpChatKey(options?.chatKey);
    if (!key) {
      throw new AcpProtocolError('promptStream 需要合法 chatKey', 'ACP_BAD_ARGUMENT');
    }
    const text = typeof options?.text === 'string' ? options.text : '';
    if (!text) {
      throw new AcpProtocolError('promptStream 需要非空正文', 'ACP_BAD_ARGUMENT');
    }
    // 逐条归一化暂存：流式过程中就同步进内存记录，前端下一次轮询即可拿到最新值。
    let streamedContextUsage: AcpContextUsage | null = null;
    const callbacks: AcpStreamCallbacks = {
      onThoughtDelta: options.onThoughtDelta,
      onContentDelta: options.onContentDelta,
      onUsageUpdate: (usage) => {
        const normalized = normalizeAcpContextUsage(usage);
        if (normalized) {
          streamedContextUsage = normalized;
          // 实时更新内存记录（尚未落盘，回合结束统一原子持久化）。
          const live = this.sessions.get(key);
          if (live) live.lastContextUsage = normalized;
        }
        // 红线：无论归一化结果如何，都必须继续回调调用方。
        options.onUsageUpdate?.(usage);
      },
    };

    return this.runExclusive(key, async () => {
      const ensured = await this.ensureSessionUnlocked(key, options.modelId, {
        expectedSessionId: options.expectedSessionId,
        toolGuardrailMode,
        systemPromptAppend,
        switchModel: options.switchModel,
        title: options.title,
        forceNew: options.forceNew,
        promptProfileTier: options.promptProfileTier,
      });
      const result = await this.transport.prompt(
        ensured.sessionId,
        text,
        callbacks,
        options.abortSignal,
      );
      const record = this.sessions.get(key);
      if (record) {
        record.updatedAt = Date.now();
        // 取消轮和前置片均需记账，但不能替换上一轮完成时的命中率。
        const cancelled = result.cancelled === true || result.stopReason === 'cancelled' ||
          options.abortSignal?.aborted === true;
        if (result.usage && !cancelled && !options.intermediateChunk) record.lastUsage = result.usage;
        // 上下文占用：优先用回合终值，其次用本轮流式收到的最新值；
        // 两者都没有时保留既有记录（绝不把已知占用清空成 null）。
        const finalContextUsage =
          normalizeAcpContextUsage(result.contextUsage) ?? streamedContextUsage;
        if (finalContextUsage) record.lastContextUsage = finalContextUsage;
        this.persist();
      }
      return {
        ...result,
        sessionId: ensured.sessionId,
        modelId: ensured.modelId,
        recreated: ensured.recreated,
      };
    });
  }

  /**
   * `✨ 换新会话`：关闭旧会话（静默容错）并清除绑定，下轮强制新建。
   *
   * P1-18：必须走同一 `chatKey` 的 `runExclusive` 串行队列。
   *
   * 换新会话会在中途向服务端下发 `session/close`：如果在途回合（`promptStream`）
   * 尚未收尾就撞进来，服务端会立刻对正在执行的 `session/prompt` 回
   * `-32002 session not found`，在途回合被迫以协议错误收口、用户看到的是
   * 「换新档把本轮打挂了」。排队后两者严格串行：在途回合正常收尾，换新动作
   * 再执行，绝不互相踩踏。
   *
   * 重入边界：队列内部（`promptStream` / `ensureSession`）**绝不**调用本方法，
   * 一律走不排队的私有 `resetSessionUnlocked`，因此同键永远不会重入死锁。
   */
  async resetSession(chatKey: string, requestedModel?: string): Promise<void> {
    this.assertUsable();
    const key = normalizeAcpChatKey(chatKey);
    if (!key) {
      throw new AcpProtocolError('resetSession 需要合法 chatKey', 'ACP_BAD_ARGUMENT');
    }
    await this.runExclusive(key, () => this.resetSessionUnlocked(key, requestedModel));
  }

  /**
   * `resetSession` 的无锁实现：**只允许**在 `runExclusive(key, ...)` 内部调用。
   *
   * 供队列内部复用（如同键重入场景）；对外公开入口一律走 `resetSession`。
   */
  private async resetSessionUnlocked(key: string, requestedModel?: string): Promise<void> {
    const record = this.sessions.get(key);
    this.sessions.delete(key);
    if (this.loadIncomplete) this.deletedKeys.add(key);
    this.loadedEpoch.delete(key);
    this.persist();
    if (record) {
      try {
        await this.transport.closeSession(record.sessionId);
      } catch (error) {
        // 关闭失败不影响换新：会话可能早已被服务端回收。
        this.log('debug', '关闭旧会话失败 ' + describeErrorCode(error));
      }
    }
    const requested = normalizeAcpModelId(requestedModel);
    if (requested && requested !== this.selectedModel) {
      this.selectedModel = requested;
      this.modelChanged = true;
      this.persist();
    }
  }

  /** 丢弃内存绑定（不触碰远端会话），供进程退出/重连场景使用。 */
  clearRuntimeState(): void {
    this.loadedEpoch.clear();
  }

  /* ---------------- systemPrompt（Layer 0 系统层） ---------------- */

  /**
   * 更新自定义 systemPrompt 追加。
   *
   * 只保存自定义部分；下发时恒由 `composeNarrativeSystemPromptAppend` 前置内置护栏。
   */
  setCustomSystemPromptAppend(customAppend: string): void {
    this.customSystemPromptAppend = normalizeCustomSystemPromptAppend(customAppend);
  }

  /** 当前自定义 systemPrompt 追加（不含内置护栏，空串表示无自定义内容）。 */
  getCustomSystemPromptAppend(): string {
    return this.customSystemPromptAppend;
  }

  /** 更新工具提示词护栏放行模式（`none` / `always` / `on_demand`）。 */
  setToolGuardrailMode(mode: NarrativeToolGuardrailMode): void {
    this.toolGuardrailMode =
      mode === 'always' || mode === 'on_demand' ? mode : 'none';
  }

  /** 当前工具提示词护栏放行模式。 */
  getToolGuardrailMode(): NarrativeToolGuardrailMode {
    return this.toolGuardrailMode;
  }

  /** 解析当前生效的节点档位（缺省 `official_default`）。 */
  getEffectivePromptTier(): AcpPromptProfileTier {
    return this.resolveEffectivePromptTier();
  }

  private resolveEffectivePromptTier(explicit?: AcpPromptProfileTier): AcpPromptProfileTier {
    if (explicit === 'official_default' || explicit === 'narrative' || explicit === 'exclude_default') {
      return explicit;
    }
    if (typeof this.getEffectivePromptTierFn === 'function') {
      return this.getEffectivePromptTierFn();
    }
    return this.agentHostDir ? 'narrative' : 'official_default';
  }

  /** 只读返回内置护栏（第一档全态与第三档 `none` 态返回空串，其余按工具模式返回对应护栏）。 */
  getBuiltinSystemPromptAppend(): string {
    const fallbackToOfficial = this.transport.wasAgentFlagFallback?.() === true;
    const tier = fallbackToOfficial ? 'official_default' : this.resolveEffectivePromptTier();
    if (shouldOmitBuiltinSystemPromptGuardrail(tier, this.toolGuardrailMode)) {
      return '';
    }
    return resolveNarrativeSystemPromptGuardrail(this.toolGuardrailMode);
  }

  /** 当前实际下发给 `session/new` 的完整 append（按档位决定是否前置内置护栏）。 */
  getNarrativeSystemPromptAppend(): string {
    return this.buildSystemPromptAppend();
  }

  /** 内部统一出口：按档位与探活场景统一合成 `systemPrompt.append`。 */
  private createNarrativeSession(
    customAppend: string,
    mode: NarrativeToolGuardrailMode,
    tier?: AcpPromptProfileTier,
    options?: { isProbe?: boolean },
  ) {
    const resolvedTier = this.resolveEffectivePromptTier(tier);
    const fallbackToOfficial = this.transport.wasAgentFlagFallback?.() === true;
    const effectiveTier: AcpPromptProfileTier = fallbackToOfficial
      ? 'official_default'
      : resolvedTier;
    const omitBuiltin =
      options?.isProbe === true || shouldOmitBuiltinSystemPromptGuardrail(effectiveTier, mode);
    const create = () => this.transport.createSession({
      cwd: this.workspaceDir,
      systemPromptAppend: options?.isProbe === true
        ? ''
        : composeNarrativeSystemPromptAppend(customAppend, mode, { omitBuiltin }),
    });
    const host = this.agentHostDir;
    if (!host || !usesCustomNarrativeAgent(resolvedTier) || fallbackToOfficial) {
      removeWorkspaceNarrativeAgent(this.workspaceDir);
      if (host && host !== this.workspaceDir) {
        removeWorkspaceNarrativeAgent(host);
      }
      return create();
    }
    return withNarrativeAgentLock(host, () => {
      syncWorkspaceNarrativeAgent(host, {
        allowReadFile: mode !== 'none',
        excludeDefaultComponents: resolvedTier === 'exclude_default',
      });
      return create();
    });
  }

  private buildSystemPromptAppend(): string {
    const resolvedTier = this.resolveEffectivePromptTier();
    const fallbackToOfficial = this.transport.wasAgentFlagFallback?.() === true;
    const effectiveTier: AcpPromptProfileTier = fallbackToOfficial
      ? 'official_default'
      : resolvedTier;
    return composeNarrativeSystemPromptAppend(
      this.customSystemPromptAppend,
      this.toolGuardrailMode,
      { omitBuiltin: shouldOmitBuiltinSystemPromptGuardrail(effectiveTier, this.toolGuardrailMode) },
    );
  }

  /* ---------------- 模型 ---------------- */

  /** 归一化后的全局默认模型。 */
  getSelectedModel(): string {
    return this.selectedModel;
  }

  /** 设置全局默认模型；返回归一化后的模型 ID（空串表示被拒绝）。 */
  setGlobalModel(modelId: string): string {
    const normalized = normalizeAcpModelId(modelId);
    if (!normalized) return '';
    if (normalized === this.selectedModel) return normalized;
    this.selectedModel = normalized;
    this.modelChanged = true;
    this.persist();
    return normalized;
  }

  /** 清空当前账号缓存的可用模型列表（登出 / 换号 / 重连时调用），并令在途探测失效。 */
  clearAvailableModels(): void {
    this.modelsGeneration += 1;
    this.availableModels = [];
    this.modelsFetchedAt = 0;
  }

  /**
   * 拉取真实可用模型列表。
   *
   * 缓存来源：`createSession` / `resumeSession` 返回的 `availableModels`；
   * 从未建过会话时懒建一个轻量会话（建完立即关闭）以取得真实列表。
   */
  async getAvailableModels(forceRefresh = false): Promise<AcpModelInfo[]> {
    this.assertUsable();
    if (!forceRefresh && this.availableModels.length > 0) {
      return [...this.availableModels];
    }
    const fetchGeneration = this.modelsGeneration;
    try {
      // P1-01：模型探测也先完成连接（可能触发 --agent CLI 回退），且探活会话一律不附带 systemPrompt.append。
      await this.transport.ensureConnected();
      const created = await this.createNarrativeSession('', 'none', this.resolveEffectivePromptTier(), {
        isProbe: true,
      });
      if (fetchGeneration === this.modelsGeneration) {
        this.captureModels(created.models?.availableModels);
      }
      try {
        await this.transport.closeSession(created.sessionId);
      } catch (error) {
        this.log('debug', '关闭探测会话失败 ' + describeErrorCode(error));
      }
    } catch (error) {
      this.log('warn', '拉取模型列表失败 ' + describeErrorCode(error));
    }
    return fetchGeneration === this.modelsGeneration ? [...this.availableModels] : [];
  }

  private captureModels(models: AcpModelInfo[] | undefined): void {
    if (!Array.isArray(models) || models.length === 0) return;
    this.availableModels = models;
    this.modelsFetchedAt = Date.now();
  }

  /** 最近一次模型列表的抓取时间（0 表示从未抓取）。 */
  getModelsFetchedAt(): number {
    return this.modelsFetchedAt;
  }

  /* ---------------- 状态与释放 ---------------- */

  /** 当前驱动层状态快照（纯内存读取，无需等待任何 I/O）。 */
  getStatus(chatKey?: string): AcpDriverStatus {
    const epoch = this.transport.getConnectionEpoch();
    let loadedSessions = 0;
    let busyChats = 0;
    for (const key of this.sessions.keys()) {
      if (this.isLoaded(key, epoch)) loadedSessions += 1;
    }
    for (const count of this.busy.values()) {
      if (count > 0) busyChats += 1;
    }
    const key = normalizeAcpChatKey(chatKey);
    return {
      connected: this.transport.isConnected(),
      totalSessions: this.sessions.size,
      loadedSessions,
      busyChats,
      selectedModel: this.selectedModel,
      availableModels: [...this.availableModels],
      session: key ? this.buildSessionStatus(key, epoch) : null,
    };
  }

  /**
   * 读取单个 `chatKey` 的会话状态快照（无绑定记录时返回 `null`）。
   *
   * `lastContextUsage` 恒为显式值（缺失时回落 `null`），供状态栏上下文胶囊直接取用。
   */
  getSessionStatus(chatKey: string): AcpSessionStatus | null {
    const key = normalizeAcpChatKey(chatKey);
    if (!key) return null;
    return this.buildSessionStatus(key, this.transport.getConnectionEpoch());
  }

  /** 当前绑定的全部会话记录（按 `updatedAt` 倒序，供调试面板展示）。 */
  listSessionRecords(): AcpSessionRecord[] {
    return Array.from(this.sessions.values())
      .slice()
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((record) => ({ ...record }));
  }

  /**
   * 主动回收并重连底层传输层（**绝不置 `disposed`**）。
   *
   * 用途：官方网页登录换号成功后，让 `agy acp --stdio` 以新账号重新拉起。
   *
   * 语义：
   * 1. 先清空 `loadedEpoch`（下一次 `ensureSession` 必然重新 `session/resume`）；
   * 2. 传输层支持 `reconnect()` 时调用它（回收子进程但保持对象可用）；
   *    否则**不**调用 `dispose()`（那会永久销毁连接），仅将内存态标记为未加载；
   * 3. 任何异常都只记脱敏错误码：重连失败绝不影响后续按需懒启动。
   */
  async reconnect(): Promise<void> {
    this.assertUsable();
    this.loadedEpoch.clear();
    this.clearAvailableModels();
    const transport = this.transport as AcpTransport & { reconnect?: () => Promise<void> };
    if (typeof transport.reconnect !== 'function') {
      this.log('debug', '传输层不支持主动重连，已仅清理加载标记');
      return;
    }
    try {
      await transport.reconnect();
    } catch (error) {
      this.log('warn', '重连传输层失败 ' + describeErrorCode(error));
    }
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.persist();
    try {
      await this.transport.dispose();
    } catch (error) {
      this.log('warn', '释放传输层失败 ' + describeErrorCode(error));
    }
    this.queues.clear();
    this.busy.clear();
    this.loadedEpoch.clear();
  }

  /* ---------------- 内部工具 ---------------- */

  private buildSessionStatus(key: string, epoch: number): AcpSessionStatus | null {
    const record = this.sessions.get(key);
    if (!record) return null;
    return {
      chatKey: key,
      sessionId: record.sessionId,
      modelId: record.modelId,
      title: record.title,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      lastUsage: record.lastUsage,
      lastContextUsage: record.lastContextUsage ?? null,
      loaded: this.isLoaded(key, epoch),
      busy: (this.busy.get(key) ?? 0) > 0,
    };
  }

  private isLoaded(key: string, epoch: number): boolean {
    return this.loadedEpoch.get(key) === epoch;
  }

  private markLoaded(key: string, epoch: number): void {
    this.loadedEpoch.set(key, epoch);
  }

  private assertUsable(): void {
    if (this.disposed) {
      throw new AcpProtocolError('会话管理器已释放', 'ACP_DISPOSED');
    }
  }

  /** 单会话互斥队列：同一 chatKey 串行，不同 chatKey 并发。 */
  private runExclusive<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(key) ?? Promise.resolve();
    this.busy.set(key, (this.busy.get(key) ?? 0) + 1);
    const release = (): void => {
      const remaining = (this.busy.get(key) ?? 1) - 1;
      if (remaining > 0) {
        this.busy.set(key, remaining);
      } else {
        this.busy.delete(key);
      }
    };
    // 前序任务无论成功失败都不得阻塞后续提问。
    const run = previous.then(() => task(), () => task());
    run.then(release, release);
    const tail: Promise<void> = run.then(
      () => undefined,
      () => undefined,
    );
    this.queues.set(key, tail);
    void tail.then(() => {
      if (this.queues.get(key) === tail) this.queues.delete(key);
    });
    return run;
  }

  private log(level: AcpLogLevel, message: string): void {
    try {
      this.logger(level, message);
    } catch {
      // 日志出口异常绝不影响会话流程。
    }
  }
}

/** 仅保留 chatKey 的短形式，避免日志泄露完整会话标识。 */
function shortKey(key: string): string {
  return key.length <= 8 ? key : key.slice(0, 4) + '…' + key.slice(-4);
}

/** 仅保留可脱敏的错误码/名称，绝不回显错误正文。 */
function describeErrorCode(error: unknown): string {
  if (!error || typeof error !== 'object') return 'UNKNOWN';
  const record = error as Record<string, unknown>;
  const code = typeof record.code === 'string' ? record.code.trim() : '';
  if (code) return code.slice(0, 64);
  const name = typeof record.name === 'string' ? record.name.trim() : '';
  return name ? name.slice(0, 64) : 'UNKNOWN';
}
