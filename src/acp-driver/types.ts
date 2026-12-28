/**
 * Antigravity ACP（Agent Client Protocol）驱动层：公共类型、常量与纯函数工具。
 *
 * 依赖纯度红线（后续被 src/st-server-plugin/ 直接复用）：
 * 本目录下所有文件只允许 node:* 内置模块与本地相对路径，绝不引入任何第三方包。
 *
 * 日志红线：
 * 任何日志出口都不得输出密钥、令牌或用户对话正文，只允许输出会话标识短形式、
 * 长度、状态码等可诊断信息。
 */

import type { NarrativeToolGuardrailMode } from './workspace-guard.js';
import type {
  AcpPromptProfileTier,
  SessionPromptBinding,
} from '../shared/prompt-profile.js';

/** 驱动层日志级别。 */
export type AcpLogLevel = 'debug' | 'info' | 'warn' | 'error';

/** 可注入的日志出口（生产默认写 console，单测注入收集器做断言）。 */
export type AcpLogger = (level: AcpLogLevel, message: string) => void;

/** 协议错误的脱敏上游元数据（绝不含对话正文或凭据）。 */
export interface AcpProtocolErrorMeta {
  /** JSON-RPC 原始错误码（如 -32000 / -32002）。 */
  rpcCode?: number;
  /** 按安全白名单提取的上游状态码 / 原因令牌（如 "429 RESOURCE_EXHAUSTED"）。 */
  upstreamCode?: string;
}

/** 驱动层协议错误：带上稳定错误码与脱敏上游码，便于调用方分支处理与展示。 */
export class AcpProtocolError extends Error {
  readonly code: string;
  readonly rpcCode?: number;
  readonly upstreamCode?: string;

  constructor(
    message: string,
    code = 'ACP_PROTOCOL_ERROR',
    meta?: AcpProtocolErrorMeta,
  ) {
    super(message);
    this.name = 'AcpProtocolError';
    this.code = code;
    if (typeof meta?.rpcCode === 'number' && Number.isFinite(meta.rpcCode)) {
      this.rpcCode = Math.trunc(meta.rpcCode);
    }
    if (typeof meta?.upstreamCode === 'string' && meta.upstreamCode.trim()) {
      this.upstreamCode = meta.upstreamCode.trim().slice(0, 80);
    }
  }
}

/** 默认日志出口：debug 级静默，其余写标准输出/标准错误。 */
export function createDefaultAcpLogger(): AcpLogger {
  return (level, message) => {
    if (level === 'debug') return;
    const line = '[acp-driver] ' + message;
    if (level === 'error') {
      console.error(line);
      return;
    }
    if (level === 'warn') {
      console.warn(line);
      return;
    }
    console.log(line);
  };
}

/** 官方模型 ID 的合法形状（与 agy 一致：首字符字母数字、无空白、长度 ≤ 128）。 */
export const ACP_MODEL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/;

/** 会话 ID 的合法形状：不透明服务端标识，只要求非空、无空白、长度 ≤ 256。 */
export const ACP_SESSION_ID_PATTERN = /^\S{1,256}$/;

/** 归一化任意来源的模型 ID；非法/空值一律返回空串。 */
export function normalizeAcpModelId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const value = raw.trim();
  if (!value) return '';
  return ACP_MODEL_ID_PATTERN.test(value) ? value : '';
}

/** 归一化会话 ID；非法/空值一律返回空串。 */
export function normalizeAcpSessionId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const value = raw.trim();
  if (!value || value.length > 256) return '';
  return ACP_SESSION_ID_PATTERN.test(value) ? value : '';
}

/** ACP 模型条目（models.availableModels 的元素）。 */
export interface AcpModelInfo {
  /** 官方模型 ID（发送给 session/set_model 的原始值）。 */
  modelId: string;
  /** 展示名（UI 直接显示）。 */
  name: string;
}

/** 归一化模型列表：过滤非法项、按 modelId 去重、展示名回落为 ID。 */
export function normalizeAcpModelInfoList(raw: unknown): AcpModelInfo[] {
  if (!Array.isArray(raw)) return [];
  const models: AcpModelInfo[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const modelId = normalizeAcpModelId(record.modelId);
    if (!modelId || seen.has(modelId)) continue;
    seen.add(modelId);
    const rawName = typeof record.name === 'string' ? record.name.trim() : '';
    models.push({ modelId, name: (rawName || modelId).slice(0, 160) });
  }
  return models;
}

/** 单轮 Token 用量统计（session/prompt 返回值里的 usage）。 */
export interface AcpUsageStats {
  inputTokens?: number;
  outputTokens?: number;
  cachedReadTokens?: number;
  cachedWriteTokens?: number;
  thoughtTokens?: number;
  totalTokens?: number;
}

const USAGE_FIELDS = [
  'inputTokens',
  'outputTokens',
  'cachedReadTokens',
  'cachedWriteTokens',
  'thoughtTokens',
  'totalTokens',
] as const;

/** 归一化用量统计：只保留有限非负整数，全部缺失时返回 undefined。 */
export function normalizeAcpUsageStats(raw: unknown): AcpUsageStats | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const record = raw as Record<string, unknown>;
  const stats: AcpUsageStats = {};
  let present = false;
  for (const field of USAGE_FIELDS) {
    const value = record[field];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      stats[field] = Math.trunc(value);
      present = true;
    }
  }
  return present ? stats : undefined;
}

/** 上下文窗口占用（usage_update 推送里的 { used, size }）。 */
export interface AcpContextUsage {
  used: number;
  size: number;
}

/**
 * 归一化上下文窗口占用。
 *
 * 契约：`used` 必须是有限非负整数，`size` 必须是有限正整数（`size > 0`）；
 * 任一条件不满足（缺字段、字符串数字、小数、负数、NaN/Infinity、零容量）一律
 * 返回 `null`，绝不臆造或截断出误导性的百分比。
 */
export function normalizeAcpContextUsage(raw: unknown): AcpContextUsage | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const used = record.used;
  const size = record.size;
  // 严格类型：字符串数字一律视为非法（服务端契约要求 number）。
  if (typeof used !== 'number' || typeof size !== 'number') return null;
  if (!Number.isInteger(used) || !Number.isInteger(size)) return null;
  if (used < 0 || size <= 0) return null;
  return { used, size };
}

/** 单轮提问的完整结果。 */
export interface AcpPromptResult {
  /** 累计正文（已过滤第三方系统提示片段）。 */
  text: string;
  /** 累计思考过程。 */
  thought: string;
  /** end_turn / cancelled 或服务端其它值（缺失时为 unknown）。 */
  stopReason: string;
  usage?: AcpUsageStats;
  sessionId: string;
  modelId?: string;
  /** 本轮是否因恢复失败而重建了会话（调用方据此决定是否触发全量首轮 Diff）。 */
  recreated?: boolean;
  /** 客户端侧是否触发了中途打断。 */
  cancelled?: boolean;
  /** 在真正发送 prompt 之前已取消。 */
  notSent?: boolean;
  /** 本轮最近一次 `usage_update` 推送的上下文窗口占用（未收到时为 undefined）。 */
  contextUsage?: AcpContextUsage;
  /** 首字延迟（毫秒，prompt 开始 → 首个非空 thought/content 增量）。 */
  ttftMs?: number;
  /** 生成耗时（毫秒，首字 → 本轮结束）。 */
  generationMs?: number;
  /** 本轮总耗时（毫秒，prompt 开始 → 本轮结束，含排队与首包等待）。 */
  elapsedMs?: number;
}

/** 流式回调集合（全部可缺省，回调异常绝不影响连接）。 */
export interface AcpStreamCallbacks {
  onThoughtDelta?: (text: string) => void;
  onContentDelta?: (text: string) => void;
  onTurnUsage?: (usage: AcpUsageStats) => void;
  onUsageUpdate?: (usage: AcpContextUsage) => void;
}

/** 持久化的单会话记录（stChatKey -> AcpSessionRecord）。 */
export interface AcpSessionRecord {
  sessionId: string;
  modelId: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  lastUsage: AcpUsageStats | null;
  /** 最近一次上下文窗口占用（旧文件缺失时按 `null` 处理）。 */
  lastContextUsage?: AcpContextUsage | null;
  /** 会话创建时的官方提示词档位与工具护栏绑定（老版本记录缺省按 `unknown` 处理）。 */
  promptBinding?: SessionPromptBinding;
}

/** <dataDir>/acp-sessions.json 的磁盘结构（兼容 v1 与 v2 按节点隔离）。 */
export interface AcpSessionStoreData {
  selectedModelsByNode?: Record<string, string>;
  version: number;
  updatedAt: number;
  /** 全局默认模型（新建会话与无绑定会话时的回落值）。 */
  selectedModel: string;
  /** 向后兼容镜像：始终镜像 `sessionsByNode['local']`。 */
  sessions: Record<string, AcpSessionRecord>;
  /** v2 按运行节点隔离的会话桶：`nodeId -> (chatKey -> AcpSessionRecord)`。 */
  sessionsByNode?: Record<string, Record<string, AcpSessionRecord>>;
}

/** AcpClient 构造参数（command / args / env 可注入，便于单测跑 Mock ACP stdio 脚本）。 */
export interface AcpClientOptions {
  /** 启动命令，缺省 agy。 */
  command?: string;
  /** 缺省不传 `--agent`（第一档官方默认完整 Agent）；传自定义 agent 名（如 `agy-tavern-narrative`）启用精简/高风险档。 */
  agentName?: string | null;
  /** 非空时完整替代默认启动参数。 */
  args?: string[];
  /** Gemini 配置根目录绝对路径或相对用户主目录的名称（默认 Windows/macOS 使用 .gemini-tavern 隔离桌面端全局插件/MCP，Linux 保持 .gemini）。 */
  geminiDir?: string;
  /** 追加/覆盖的环境变量（缺省继承 process.env 并恒设 AGY_TAVERN_ACP_CHILD=1）。 */
  env?: Record<string, string | undefined>;
  /** 子进程工作目录。 */
  cwd?: string;
  /** 缺省 antigravity-tavern-acp。 */
  appDataDir?: string;
  /** 缺省 true。 */
  windowsHide?: boolean;
  /** 普通 RPC（initialize / session/new / ...）超时，缺省 60s。 */
  requestTimeoutMs?: number;
  /** session/prompt 超时，缺省 900s。 */
  promptTimeoutMs?: number;
  /** 打断后等待服务端收口的宽限期，缺省 1500ms。 */
  abortGraceMs?: number;
  /** 日志出口。 */
  logger?: AcpLogger;
}

/** session/new 入参。 */
export interface AcpCreateSessionInput {
  cwd: string;
  mcpServers?: unknown[];
  /** 注入到 _meta.antigravity.systemPrompt.append 的叙事护栏提示词。 */
  systemPromptAppend?: string;
}

/** session/resume 入参。 */
export interface AcpResumeSessionInput {
  sessionId: string;
  cwd: string;
  mcpServers?: unknown[];
}

/** session/set_model 入参。 */
export interface AcpSetModelInput {
  sessionId: string;
  modelId: string;
}

/** session/new / session/resume 返回的模型信息。 */
export interface AcpSessionModels {
  availableModels: AcpModelInfo[];
  currentModelId: string;
}

/** session/new / session/resume 的归一化返回。 */
export interface AcpCreatedSession {
  sessionId: string;
  models: AcpSessionModels | null;
  configOptions?: unknown[];
}

/**
 * 会话管理器依赖的最小传输层契约。
 *
 * 抽象成接口而非直接依赖 AcpClient：单测可注入桩客户端，
 * 且 types.ts 不必反向依赖 acp-client.ts。
 */
export interface AcpTransport {
  isConnected(): boolean;
  /** 连接代际：每次成功握手自增；子进程重启后数值变化，用于判定会话是否需重新 resume。 */
  getConnectionEpoch(): number;
  ensureConnected(): Promise<void>;
  createSession(input: AcpCreateSessionInput): Promise<AcpCreatedSession>;
  resumeSession(input: AcpResumeSessionInput): Promise<AcpCreatedSession>;
  setModel(input: AcpSetModelInput): Promise<void>;
  prompt(
    sessionId: string,
    text: string,
    callbacks?: AcpStreamCallbacks,
    abortSignal?: AbortSignal,
  ): Promise<AcpPromptResult>;
  cancel(sessionId: string): void;
  closeSession(sessionId: string): Promise<void>;
  listSessions(cwd?: string): Promise<unknown>;
  dispose(): Promise<void>;
  /** 回收并等待底层子进程真正退出（防双 ACP 并存）；超时返回 false。 */
  disposeAndWait?(timeoutMs?: number): Promise<boolean>;
  /** 本次连接是否因旧版 CLI 不支持 `--agent` 而回退到官方默认 Agent。 */
  wasAgentFlagFallback?(): boolean;
}

/** ensureSession 的结果：recreated 为 true 时调用方应触发全量首轮 Diff。 */
export interface AcpEnsureSessionResult {
  sessionId: string;
  resumed: boolean;
  recreated: boolean;
  modelId: string;
  /** 节点本次实际生效的提示词档位（可选，新节点恒返回）。 */
  effectivePromptProfile?: AcpPromptProfileTier;
  /** 节点档位修订号（可选）。 */
  promptProfileRevision?: number;
  /** 实际落盘/生效的会话绑定（可选）。 */
  promptBinding?: SessionPromptBinding;
}

export interface AcpEnsureSessionOptions {
  toolGuardrailMode?: NarrativeToolGuardrailMode;
  systemPromptAppend?: string;
  /** 是否允许在模型不同时切换（缺省 true）。 */
  switchModel?: boolean;
  /** 新建会话时的展示标题（缺省为 chatKey）。 */
  title?: string;
  expectedSessionId?: string;
  /** 强制跳过恢复并新建会话（用于档位/工具模式变更后自动重建）。 */
  forceNew?: boolean;
  /** 本轮冻结的目标节点档位（缺省由管理器/节点实时解析）。 */
  promptProfileTier?: AcpPromptProfileTier;
}

/** promptStream 入参。 */
export interface AcpPromptStreamOptions extends AcpStreamCallbacks, AcpEnsureSessionOptions {
  /** 前置分片回执不代表完成一轮，保留上一轮 lastUsage。 */
  intermediateChunk?: boolean;
  chatKey: string;
  text: string;
  /** 本轮期望模型（缺省沿用绑定模型 / 全局模型）。 */
  modelId?: string;
  abortSignal?: AbortSignal;
}

/** 单个会话的状态快照。 */
export interface AcpSessionStatus {
  chatKey: string;
  sessionId: string;
  modelId: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  lastUsage: AcpUsageStats | null;
  /** 最近一次上下文窗口占用（无数据时为 `null`）。 */
  lastContextUsage?: AcpContextUsage | null;
  /** 当前 ACP 进程内是否已加载（false 表示下轮需 resume）。 */
  loaded: boolean;
  /** 该 chatKey 是否有正在排队或进行中的提问。 */
  busy: boolean;
}

/** 驱动层整体状态（供 !status 与调试面板展示）。 */
export interface AcpDriverStatus {
  connected: boolean;
  totalSessions: number;
  loadedSessions: number;
  busyChats: number;
  selectedModel: string;
  availableModels: AcpModelInfo[];
  session: AcpSessionStatus | null;
}

/** `AGENTS.md` 原子同步结果（绝不携带任何正文）。 */
export interface AcpAgentsMdSyncResult {
  /** 是否写入了磁盘文件。 */
  written: boolean;
  /** `content` 留空时，本次调用是否真的删掉了磁盘上已存在的文件。 */
  deleted: boolean;
  /** `content` 的 UTF-8 字节数（留空时为 0）。 */
  bytes: number;
  /** `<workspaceDir>/AGENTS.md` 的绝对路径。 */
  path: string;
}

/** 单轮尾部提醒投递文件的写入结果（绝不携带任何正文）。 */
export interface AcpTailDispatchWriteResult {
  /** 投递文件绝对路径。 */
  path: string;
  /** 是否真的写入了投递文件（正文留空时为 false，等价于清理）。 */
  written: boolean;
  /** 落盘 JSON 的 UTF-8 字节数（未写入时为 0）。 */
  bytes: number;
}

/** AcpSessionManager 构造参数。 */
export interface AcpSessionManagerOptions {
  /** 持久化根目录（通常是 PLUGIN_DATA）；会话记录写入 <dataDir>/acp-sessions.json。 */
  dataDir: string;
  /** 归属运行节点 ID（缺省 `'local'`，用于 `acp-sessions.json` v2 按节点隔离读写）。 */
  nodeId?: string;
  /** 注入的传输层（单测用）；缺省按 clientOptions 新建 AcpClient。 */
  client?: AcpTransport;
  /** 新建 AcpClient 时的参数。 */
  clientOptions?: AcpClientOptions;
  /** 叙事工作区目录；缺省 ensureAcpNarrativeWorkspace(dataDir)。 */
  workspaceDir?: string;
  /**
   * 叙事护栏提示词（历史字段，向后兼容）。
   *
   * 无论传入什么，最终下发时都会经 `composeNarrativeSystemPromptAppend`
   * 强制前置内置 3 行禁工具护栏，绝不允许覆盖护栏。
   */
  systemPromptAppend?: string;
  /**
   * 自定义追加在「内置 3 行禁工具护栏」之后系统提示词。
   *
   * 缺省为空串（仅发送内置护栏）；优先级高于历史字段 `systemPromptAppend`。
   */
  customSystemPromptAppend?: string;
  /** 全局默认模型；缺省 gemini-4-neon-high。 */
  defaultModelId?: string;
  /** 显式提供节点级实时生效档位（TT 桥接复用节点 runtime 时注入，避免第二份配置真相）。 */
  getEffectivePromptTier?: () => AcpPromptProfileTier;
  /** 节点级自定义 Agent 宿主目录（未传时按 `clientOptions.cwd` / `workspaceDir` 推导）。 */
  agentHostDir?: string;
  /** 可选：节点创建/校验会话绑定后的回调钩子（供 TT 桥接将绑定同步至节点绑定表）。 */
  onSessionBindingCreated?: (sessionId: string, binding: SessionPromptBinding) => void;
  logger?: AcpLogger;
}
