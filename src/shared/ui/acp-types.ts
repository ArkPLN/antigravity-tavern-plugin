import type {
  RemoteNodeUpdateCheckResponse,
  RuntimePlatform,
  UpdateMode,
  RemoteNodeUpdateResponse,
  RemoteNodeAgyUpgradeResponse,
  RemoteNodeRestartResponse,
  SystemUpdateStatusResponse,
} from '../remote-node-protocol.js';
import type {
  AcpVersionStatus,
} from '../protocol.js';
import type {
  AcpPromptLayersApiPayload,
  AcpPromptLayersChatOverrideRequest,
  AcpPromptLayersConfig,
  PromptLayersScope,
  ToolPromptSyncRequest,
  ToolPromptSyncResponse,
} from '../prompt-layers.js';
import type {
  AcpPromptProfileDegradedReason,
  AcpPromptProfileTier,
  NodePromptProfileSnapshot,
  NodePromptProfileUpdateRequest,
} from '../prompt-profile.js';
export type {
  AcpPromptProfileDegradedReason,
  AcpPromptProfileTier,
  NodePromptProfileSnapshot,
  NodePromptProfileUpdateRequest,
};

export interface NodePromptProfileResponse {
  ok: boolean;
  promptProfile?: NodePromptProfileSnapshot | null;
  processRestarted?: boolean;
  sessionResetRequired?: boolean;
  errorCode?: string;
  error?: string;
}


/**
 * Bridge 引擎模式（与 `src/shared/protocol.ts` 的 `BridgeEngineMode` 等价）。
 *
 * - `safe`：现有安全模式（Hooks 全量生效，锁定原生发送入口）；
 * - `acp`：ACP 引擎模式（官方 ACP 协议直连有状态会话，完全解锁原生直聊）。
 *
 * 缺省（不写 / 旧服务端未下发）一律按 `safe` 处理，绝不改变任何既有行为。
 */
export type BridgeEngineMode = 'acp' | 'safe';

/**
 * 单次 ACP 会话的官方 Token 用量快照（脱敏，绝不含任何凭据）。
 *
 * 与 `src/shared/protocol.ts` 的 `AcpUsageStats` 结构等价：前端在此独立
 * 声明一份，避免并行开发期间产生编译顺序耦合。
 */
export interface AcpUsageStats {
  /** 输入 Token 数（含缓存命中的输入）。 */
  inputTokens: number;
  /** 输出 Token 数。 */
  outputTokens: number;
  /** 缓存命中读取的 Token 数。 */
  cachedReadTokens: number;
  /** 写入缓存的 Token 数。 */
  cachedWriteTokens: number;
  /** 思考（thought）Token 数。 */
  thoughtTokens: number;
  /** 该次调用的 Token 总数。 */
  totalTokens: number;
}

/* ------------------------------------------------------------------ *
 * 「用量与控制台」弹窗契约（与 W1 / W2 / W3 服务端精确对齐）
 *
 * 红线：本文件的类型全部**独立声明**，绝不运行时依赖 shared/protocol.ts，
 * 保证并行开发期间不会出现编译顺序耦合。
 * ------------------------------------------------------------------ */

/** 当前会话上下文占用（used / size 均为 Token 数）。 */
export interface AcpContextUsage {
  used: number;
  size: number;
}

/** 上下文窗口分段构成（总占用与容量取自 ACP 实测，各段对齐至 used）。 */
export interface AcpContextBreakdown {
  prefixSystemTokens: number;
  inlineSystemTokens: number;
  userTokens: number;
  assistantTokens: number;
  frameworkOverheadTokens: number;
  estimated: boolean;
}

/** 状态栏「缓存命中率」悬浮卡片的轻量用量总览。 */
export interface AcpUsageOverview {
  scope: 'chat' | 'today';
  totalTokens: number;
  cachedReadTokens: number;
  cachedWriteTokens?: number;
  newInputTokens: number;
  outputTokens: number;
  cacheHitRate: number | null;
  todayTotalTokens: number;
  monthTotalTokens: number;
}

/** 本地 ACP 用量统计周期。 */
export type AcpUsagePeriod = 'today' | '7d' | '30d' | 'all';

/** 单条 ACP 调用明细（已脱敏：绝不含正文与凭据）。 */
export interface AcpUsageLedgerRecord {
  turnId?: string;
  outcome?: 'completed' | 'cancelled' | 'disconnected';
  usageMissing?: boolean;
  visibleOutputTokens?: number;
  rawStTokens?: number;
  estimatedSentTokens?: number;
  sourceTurnNumber?: number;
  turnStartedAt?: number;
  chatRef?: string;
  id: number;
  /** 所属会话内的步序（按同一 ACP 会话从 1 开始计数，旧服务端缺省）。 */
  stepNumber?: number;
  /** 所属酒馆对话内的累计序号（跨换新会话连续递增，仅视图层下发，旧服务端缺省）。 */
  chatStepNumber?: number;
  /** 所属酒馆对话当前保留的总记录数（仅视图层下发，旧服务端缺省）。 */
  chatTotalCount?: number;
  ts: number;
  modelId: string;
  shortSessionId: string;
  /** 该次调用所属的完整 ACP 会话 ID（旧服务端 / 脱敏日志可能缺失）。 */
  sessionId?: string;
  chatLabel: string;
  inputTokens: number;
  cachedReadTokens: number;
  cachedWriteTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  totalTokens: number;
  ttftMs: number | null;
  generationMs: number | null;
  elapsedMs: number;
  tokensPerSec: number | null;
  contextUsed: number | null;
  contextSize: number | null;
  cacheHitRate: number | null;
  nodeId?: string;
  nodeName?: string;
}

/** 趋势图单个分桶（按小时 / 按天由 summary.trendGranularity 决定）。 */
export interface AcpUsageTrendBucket {
  key: string;
  label: string;
  totalTokens: number;
  calls: number;
}

/** 排行条目（模型排行 / 会话排行共用同一结构）。 */
export interface AcpUsageRankItem {
  key: string;
  label: string;
  totalTokens: number;
  calls: number;
  avgTokensPerSec: number | null;
  cacheHitRate: number | null;
}

/** 周期汇总（零美元费用字段）。 */
export interface AcpUsageSummary {
  period: AcpUsagePeriod;
  totalTokens: number;
  calls: number;
  inputTokens: number;
  newInputTokens: number;
  cachedReadTokens: number;
  cachedWriteTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  visibleOutputTokens?: number;
  outputWithThoughtTokens: number;
  cacheHitRate: number | null;
  newInputPercent: number;
  cachedReadPercent: number;
  outputPercent: number;
  trendGranularity: 'hour' | 'day';
  trend: AcpUsageTrendBucket[];
  peakBucket: AcpUsageTrendBucket | null;
  modelRanking: AcpUsageRankItem[];
  chatRanking: AcpUsageRankItem[];
}

/** 官方额度窗口（5 小时 / 每周）。 */
export interface OfficialQuotaWindow {
  remainingPercent: number;
  resetAt: string | null;
  unused: boolean;
}

/** 官方额度池（动态多池）。 */
export interface OfficialQuotaPool {
  pool: string;
  fiveHour: OfficialQuotaWindow | null;
  weekly: OfficialQuotaWindow | null;
}

/** 官方额度快照（仅人类手动点击「刷新额度」时更新，绝不后台轮询）。 */
export interface OfficialQuotaSnapshot {
  available: boolean;
  pools: OfficialQuotaPool[];
  fetchedAt: number | null;
  cooldownRemainingSec: number;
  error?: string;
}

/** `GET /ui/acp/usage?period=...` 响应体。 */
export interface AcpUsageDashboardResponse {
  filteredRecordCount?: number;
  hasMore?: boolean;
  nextCursor?: string;
  chatOptions?: Array<{ chatRef?: string; chatLabel: string; count: number }>;
  ok: boolean;
  period: AcpUsagePeriod;
  contextUsage: AcpContextUsage | null;
  summary: AcpUsageSummary;
  records: AcpUsageLedgerRecord[];
  totalRecordCount: number;
  periodRecordCount?: number;
  quota: OfficialQuotaSnapshot;
  /** 当前网页登录账号展示名（缺失 / 旧服务端为 undefined）。 */
  accountLabel?: string;
  /**
   * 是否已确认登录（#8；缺失 / 旧服务端为 undefined）。
   *
   * `accountLabel` 为空**不**等于未登录：缺省时按 `Boolean(accountLabel)` 推断。
   */
  authenticated?: boolean;
  /** 账号三态（`unknown` 表示首屏/探测尚未确认登录态）。 */
  authState?: 'authenticated' | 'unauthenticated' | 'unknown';
  remoteAuthState?: 'authenticated' | 'unauthenticated' | 'unknown';
  /** 账号手动刷新冷却剩余秒数（缺失 / 旧服务端为 undefined）。 */
  accountCooldownRemainingSec?: number;
  /** 本次看板对应的节点筛选范围（__active__ / __all__ / <nodeId>）。 */
  nodeScope?: string;
  /** 服务端当前活跃节点 ID（缺省视为 local）。 */
  activeNodeId?: string;
}

/** `POST /ui/acp/quota/refresh` 响应体。 */
export interface AcpQuotaRefreshResponse {
  activeNodeId?: string;
  ok: boolean;
  refreshed: boolean;
  cooldown: boolean;
  quota: OfficialQuotaSnapshot;
  /** 当前网页登录账号展示名（缺失 / 旧服务端为 undefined）。 */
  accountLabel?: string;
  /** 是否已确认登录（#8；缺失 / 旧服务端为 undefined，缺省按邮箱推断）。 */
  authenticated?: boolean;
  /** 账号三态（`unknown` 表示尚未确认登录态）。 */
  authState?: 'authenticated' | 'unauthenticated' | 'unknown';
  remoteAuthState?: 'authenticated' | 'unauthenticated' | 'unknown';
  /** 账号手动刷新冷却剩余秒数（缺失 / 旧服务端为 undefined）。 */
  accountCooldownRemainingSec?: number;
}

/* ------------------------------------------------------------------ *
 * 「账号与网页登录」契约（前端 / 服务端逐字对齐）
 *
 * 红线：与既有用法一致，本段类型全部**独立声明**，绝不运行时依赖
 * shared/protocol.ts，保证并行开发期间不出现编译顺序耦合。
 * ------------------------------------------------------------------ */

/** 网页登录流程状态。 */
export type AcpAuthFlowState =
  | 'idle'
  | 'starting'
  | 'waiting_code'
  | 'exchanging'
  | 'success'
  | 'error';

/** `/ui/acp/auth/*` 全部端点共用的响应体。 */
export interface AcpAuthStatusResponse extends AcpVersionStatus {
  ok: boolean;
  state: AcpAuthFlowState;
  authUrl: string | null;
  accountLabel: string;
  message: string;
  expiresAt: number | null;
  busy: boolean;
  lastLoginAt: number | null;
  /**
   * 账号手动刷新（`POST /ui/acp/auth/refresh-account`）的本地冷却剩余秒数。
   *
   * 归一化为非负整数，缺省 / 脏值一律收口为 0（= 立即可点）。
   */
  accountCooldownRemainingSec: number;
  quota?: OfficialQuotaSnapshot;
  /**
   * 是否已确认登录（#8；缺失 / 旧服务端为 undefined）。
   *
   * `accountLabel` 为空**不**等于未登录：缺省时按 `Boolean(accountLabel)` 推断。
   */
  authenticated?: boolean;
  /** 账号三态（`unknown` 表示尚未确认登录态）。 */
  authState?: 'authenticated' | 'unauthenticated' | 'unknown';
  remoteAuthState?: 'authenticated' | 'unauthenticated' | 'unknown';
  activeNodeId?: string;
  activeNodeName?: string;
  activeNodeType?: 'local' | 'remote';
  remoteNodeCount?: number;
  localAgyAvailable?: boolean;
  noAvailableNodes?: boolean;
  authMode?: 'local_web' | 'remote_web' | 'remote_terminal';
  /** 服务端显式返回的错误类型（例如多用户拒绝时的 `multi_user_unsupported`）。 */
  errorType?: string;
  /** 客户端侧并发竞态标记：该响应已过期，UI 不得覆盖更新后的账号/登录态。 */
  stale?: boolean;
}

/* ------------------------------------------------------------------ *
 * 远端 ACP 运行节点与用量范围契约（与 M2 / M3 服务端对齐）
 * ------------------------------------------------------------------ */

export interface AcpRemoteNodePublicItem {
  lastKnownEmail?: string;
  note?: string;
  id: string;
  name: string;
  endpoint: string;
  hasSecret: boolean;
  tlsCaPath?: string;
  allowInsecurePublicHttp?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AcpLocalNodeConfig {
  version: 1;
  name: string;
  note: string;
  sharingEnabled: boolean;
  bindMode: 'loopback' | 'all' | 'interface';
  bindHost: string;
  port: number;
  publicEndpoint: string;
  updatedAt: number;
}

export type AcpLocalNodeUpdatePayload = Partial<Omit<AcpLocalNodeConfig, 'version' | 'updatedAt'>>;
export interface AcpLocalNodeAddressCandidate {
  address: string;
  kind: 'lan' | 'vpn' | 'private' | 'docker';
  label: string;
  recommended: boolean;
}

export interface AcpLocalNodePublicState {
  config: AcpLocalNodeConfig;
  sharingActive: boolean;
  listeningHost: string;
  listeningPort: number;
  effectiveEndpoint: string;
  lastError: string;
  candidates: AcpLocalNodeAddressCandidate[];
  isDocker: boolean;
}

export interface AcpLocalNodeSettingsResponse {
  ok: boolean;
  localNode?: AcpLocalNodePublicState;
  errorCode?: string;
  error?: string;
}

export interface AcpNodesStateResponse {
  localNode?: AcpLocalNodePublicState;
  savedNodeId?: string;
  activated?: boolean;
  ok: boolean;
  activeNodeId: string;
  activeNodeName: string;
  activeNodeType: 'local' | 'remote';
  activeNodeAvailable?: boolean;
  localAvailable: boolean;
  localAccountEmail?: string;
  localUnavailableReason?: string;
  noAvailableNodes: boolean;
  usageNodeScope: string;
  remoteNodes: AcpRemoteNodePublicItem[];
  clientInstanceId?: string;
  /** 服务端显式返回的错误类型（例如多用户拒绝时的 `multi_user_unsupported`）。 */
  errorType?: string;
  errorCode?: string;
  error?: string;
}

export interface AcpConsoleCapabilities {
  /** 默认允许独立重载 ACP。仅在重载也依赖网页登录时启用。 */
  reconnectRequiresWebLogin?: boolean;
  localNode: boolean;
  engineModeSwitch: boolean;
  lanAccess: boolean;
  pairingExport: boolean;
  customCertificate: boolean;
  nodeSaveMode: 'save' | 'save-and-activate';
}

export interface AcpNodeMutatePayload {
  note?: string;
  name: string;
  endpoint: string;
  secret?: string;
  tlsCaPath?: string;
  tlsCaPem?: string | null;
  allowInsecurePublicHttp?: boolean;
  activate?: boolean;
}

export interface AcpNodeTestPayload {
  id?: string;
  endpoint?: string;
  secret?: string;
  tlsCaPath?: string;
  tlsCaPem?: string | null;
  allowInsecurePublicHttp?: boolean;
}

export interface AcpNodeTestResponse {
  accountEmail?: string;
  ok: boolean;
  reachable: boolean;
  latencyMs?: number;
  protocolVersion?: number;
  minClientProtocol?: number;
  localProtocolVersion?: number;
  nodeVersion?: string;
  pluginVersion?: string;
  updateMode?: UpdateMode;
  platform?: RuntimePlatform;
  bootId?: string;
  commit?: string;
  agyOutdated?: boolean;
  agyVersion?: string;
  authState?: 'authenticated' | 'unauthenticated' | 'unknown';
  agyAvailable?: boolean;
  errorCode?: string;
  error?: string;
  explanation?: string;
}

export interface AcpNodeActivateResponse {
  ok: boolean;
  activeNodeId: string;
  activeNodeName: string;
  activeNodeType: 'local' | 'remote';
  busy?: boolean;
  errorCode?: string;
  error?: string;
}

export interface AcpNodePairingExportResponse {
  ok: boolean;
  id?: string;
  pairingUri?: string;
  hasCaPem?: boolean;
  loopbackOnly?: boolean;
  errorCode?: string;
  error?: string;
}

export interface AcpUsageScopeResponse {
  ok: boolean;
  usageNodeScope: string;
}

/* ------------------------------------------------------------------ *
 * 「提示词查看器」契约（前端 / 服务端精确对齐）
 *
 * 红线：与既有用法一致，本段类型全部**独立声明**，绝不运行时依赖
 * shared/protocol.ts，保证并行开发期间不出现编译顺序耦合。
 * ------------------------------------------------------------------ */

/** 单段提示词的角色分类（决定徽章文案与配色）。 */
export type AcpPromptSegmentRole =
  | 'agy_system'
  | 'system'
  | 'user'
  | 'assistant'
  | 'preset_delta'
  | 'incremental'
  | 'sync'
  | 'prefill_hint'
  | 'notice';

/** 本轮实际发送给 ACP 的单个提示词分段（原文逐字保留）。 */
export interface AcpPromptSegment {
  id: string;
  role: AcpPromptSegmentRole;
  label: string;
  tokens: number;
  /** 原始内容：前端必须以 textContent 逐字渲染，绝不剥离任何 XML / HTML 标签。 */
  content: string;
}

/** 单轮 ACP 提示词与回复快照。 */
export interface AcpPromptTurn {
  sourceTurnNumber?: number;
  turnNumber: number;
  mode: 'full' | 'incremental';
  /** 服务端记录的轮次时间（ISO 字符串或本地时间文本）。 */
  timestamp: string;
  model: string;
  /** 酒馆原始 Prompt 的估算 Token 数（无法估算时为 null）。 */
  rawStTokens: number | null;
  /** 本轮实发 Token 数。 */
  sentTokens: number;
  actualInputTokens: number | null;
  cacheReadTokens: number | null;
  outputTokens: number | null;
  sentSegments: AcpPromptSegment[];
  thought: { id: string; tokens: number; content: string } | null;
  reply: { id: string; tokens: number; content: string } | null;
}

/** `GET /ui/acp/prompts` 响应体。 */
export interface AcpPromptsResponse {
  resolvedFocusTurnNumber?: number;
  ok: boolean;
  engineMode: 'acp' | 'safe';
  sessionId: string | null;
  chatKey: string;
  model: string;
  contextUsedTokens: number | null;
  contextSizeTokens: number | null;
  totalSavedTokens: number;
  source: 'memory+transcript' | 'transcript' | 'memory' | 'empty';
  turns: AcpPromptTurn[];
  error?: string;
}

/* ------------------------------------------------------------------ *
 * Batch 2：「会话保鲜策略 / 长对话保活 / 方案 C 缓存保鲜」契约
 *
 * 红线：与既有用法一致，本段类型全部**独立声明**（逐字段对齐
 * `src/shared/protocol.ts`），绝不运行时依赖共享协议模块，
 * 保证并行开发期间不出现编译顺序耦合。
 * ------------------------------------------------------------------ */

/**
 * ACP 会话保鲜策略（三档互斥枚举）。
 *
 * - `sticky`（默认）：1:1 有状态增量，仅推送温和提醒，绝不自动换新；
 * - `auto_refresh`：平时同样走有状态增量，达到轮数或上下文阈值时自动全量重建；
 * - `stateless`（实验）：每一轮都先回收旧会话再新建并发全量 `messages`。
 */
export type AcpSessionPolicy = 'sticky' | 'auto_refresh' | 'stateless';

/** 定期自动换新配置（持久化于 `bridge-config.json`）。 */
export interface AcpAutoRefreshConfig {
  /** 是否按对话轮数自动换新（默认 true）。 */
  byTurns: boolean;
  /** 满 N 轮后在下一轮发消息前自动换新（整数，范围 2..200，默认 25）。 */
  maxTurns: number;
  /** 是否按上下文占用自动换新（默认 true）。 */
  byContext: boolean;
  /** 上下文占用达到该 Token 数后自动换新（整数，范围 10_000..1_000_000，默认 350_000）。 */
  maxContextTokens: number;
}

/** 触达会话保鲜提醒的信号类别。 */
export type AcpSessionRefreshReason =
  | 'deep_divergence'
  | 'swipe_noise'
  | 'preset_switch'
  | 'context_high'
  | 'auto_refresh_context_exceeded';

/** 会话保鲜提醒（纯本地文案，绝不含任何正文）。 */
export interface AcpSessionRefreshHint {
  reason: AcpSessionRefreshReason;
  /** 本地化短文案（零方位词、绝不含正文）。 */
  message: string;
  /** 首次检测到该信号的时间戳（ms）。 */
  triggeredAt: number;
  /** 可选附带计数（分歧深度 / 连续划卡次数 / 上下文占用 Token）。 */
  metric?: number;
}

/** 长对话预设保活三档。 */
export type AcpKeepAliveMode = 'off' | 'custom' | 'full_preset';

/** 长对话预设保活配置（持久化于 `bridge-config.json`）。 */
export interface AcpKeepAliveConfig {
  mode: AcpKeepAliveMode;
  /** 每隔 N 轮增量刷新一次（正整数，范围 1..50）。 */
  intervalTurns: number;
  /** `mode === 'custom'` 时由用户自填的保活提醒文本（上限 12000 字符）。 */
  customText: string;
}

/** 缓存保鲜 TTL 的估算来源。 */
export type AcpCacheTtlSource = 'measured' | 'reference' | 'unknown';

/** 方案 C：本机账本自适应缓存保鲜估算（脱敏只读）。 */
export interface AcpCacheFreshnessInfo {
  /** 当前活跃会话最近一轮完成时间戳（ms）；未开始或刚换新时为 `null`。 */
  lastTurnAt: number | null;
  /** 估算的缓存保鲜秒数；未知模型且无实测样本时为 `null`。 */
  estimatedTtlSec: number | null;
  /** 估算来源：本机实测 / 模型族参考 / 未知。 */
  ttlSource: AcpCacheTtlSource;
  /** 参与标定的同会话相邻轮次样本数。 */
  sampleCount: number;
}

/** `POST /ui/acp/preferences` 的单次 Patch 载荷（任意非空子集）。 */
export interface AcpPreferencesPatch {
  compatAssistantPrefill?: boolean;
  acpSessionPolicy?: AcpSessionPolicy;
  acpAutoCleanOnDirty?: boolean;
  acpAutoRefresh?: AcpAutoRefreshConfig;
  acpKeepAlive?: AcpKeepAliveConfig;
}

/** `POST /ui/acp/preferences` 响应体（缺失字段保持请求值）。 */
export interface AcpPreferencesResponse {
  ok: boolean;
  compatAssistantPrefill: boolean;
  /** 归一化后的当前生效会话保鲜策略（缺省 `'sticky'`）。 */
  acpSessionPolicy: AcpSessionPolicy;
  /** 归一化后的「大改自动洗白」独立开关（缺省 `false`）。 */
  acpAutoCleanOnDirty: boolean;
  /** 归一化后的定期自动换新配置（缺省双条件启用）。 */
  acpAutoRefresh: AcpAutoRefreshConfig;
  /** 归一化后的当前生效保活配置（缺省整体关闭）。 */
  acpKeepAlive: AcpKeepAliveConfig;
  engineMode: 'acp' | 'safe';
  error?: string;
}

/**
 * `POST /ui/acp/keepalive-now` 请求体（⚡ 立刻保活）。
 *
 * 三种合法的调用形态：
 * - `{ chatKey }`：按服务端当前生效配置在下一轮立刻执行一次保活；
 * - `{ chatKey, cancel: true }`：取消已预约的一次性立刻保活；
 * - `{ chatKey, modeOverride: 'full_preset' }`：`off` 档下一次性的完整预设救援，
 *   **绝不改动**定期保活的持久化配置（依旧保持关闭）。
 */
export interface AcpKeepAliveNowRequest {
  /** 目标酒馆聊天键（空串 / 缺省时由服务端按当前活跃聊天处理）。 */
  chatKey?: string;
  /** 是否取消已预约的一次性立刻保活。 */
  cancel?: boolean;
  /** 仅本次请求生效的模式覆盖（绝不写回持久化配置）。 */
  modeOverride?: 'configured' | 'full_preset';
}

/**
 * `POST /ui/acp/keepalive-now` 响应体。
 *
 * - `pending === true`：已预约下一轮立刻保活；
 * - `pending === false`：已取消预约 / 本次未生效；
 * - `effectiveKind === null`：本次不会执行任何保活（例如 `custom` 文本为空）。
 */
export interface AcpKeepAliveNowResponse {
  ok: boolean;
  /** 是否处于「下一轮立刻保活」的预约态。 */
  pending: boolean;
  /** 本次预约实际要执行的保活种类（`null` = 不执行）。 */
  effectiveKind: AcpKeepAliveMode | null;
  /** 归一化后的目标聊天键（空串 = 由服务端按活跃聊天解析）。 */
  chatKey: string;
  /** 引擎模式回执（旧服务端缺失时按 `acp` 处理）。 */
  engineMode: 'acp' | 'safe';
  /** 失败原因（脱敏短文案，可能为空）。 */
  error?: string;
  /** 是否需要用户先补全自定义保活内容（`custom` 空文本阻断）。 */
  needsCustomText?: boolean;
  /** 服务端附带的可读提示（成功 / 取消 / 阻断时展示）。 */
  message?: string;
}

/* ------------------------------------------------------------------ *
 * 「诊断日志」契约（前端 / 服务端精确对齐）
 *
 * 红线：与既有用法一致，本段类型全部**独立声明**，绝不运行时依赖
 * shared/protocol.ts，保证并行开发期间不出现编译顺序耦合。
 * ------------------------------------------------------------------ */

/**
 * 诊断日志级别。
 *
 * `debug` 为 W5 新增的「Debug 详细诊断日志」级别：只有人类在控制中心
 * 显式开启开关后服务端才会产生该类条目，默认关闭时永远不会出现。
 */
export type AcpLogLevel = 'debug' | 'info' | 'warn' | 'error';

/** 诊断日志分类（决定紧凑分类标签文案）。 */
export type AcpLogCategory =
  | 'turn'
  | 'diff'
  | 'session'
  | 'quota'
  | 'auth'
  | 'guard'
  | 'error'
  | 'system';

/** 单条诊断日志（服务端已完成脱敏，前端只做展示与复制）。 */
export interface AcpDiagnosticLogEntry {
  id: number;
  ts: number;
  level: AcpLogLevel;
  category: AcpLogCategory;
  summary: string;
  /** 具体上游错误代码（如 `429 RESOURCE_EXHAUSTED`）。 */
  errorCode?: string;
  /** 该错误代码可能代表的中文含义（服务端内置说明）。 */
  errorExplanation?: string;
  /** 脱敏参数（仅标量：字符串 / 数字 / 布尔）。 */
  meta?: Record<string, string | number | boolean>;
}

/** `GET /ui/acp/logs` 响应体。 */
export interface AcpLogsResponse {
  ok: boolean;
  total: number;
  entries: AcpDiagnosticLogEntry[];
  /**
   * 服务端「Debug 详细诊断日志」开关的当前状态（W5 契约）。
   *
   * 旧服务端没有该字段时一律按 `false` 处理，绝不让前端开关显示成开启。
   */
  debugEnabled: boolean;
}

/** `POST /ui/acp/logs/clear` 响应体（清空**不改变** Debug 开关，如实回显）。 */
export interface AcpLogsClearResponse {
  ok: boolean;
  cleared: number;
  debugEnabled: boolean;
}

/** `POST /ui/acp/logs/debug` 响应体（切换「Debug 详细诊断日志」）。 */
export interface AcpLogsDebugResponse {
  ok: boolean;
  debugEnabled: boolean;
  /** 服务端下发的失败原因（仅用于内部判定，绝不直接渲染）。 */
  error?: string;
}

/** SSE `ACP_TURN_ERROR` 事件载荷（错误代码 + 可读说明，均为脱敏后文案）。 */
export interface AcpTurnErrorEvent {
  ts: number;
  errorCode: string;
  message: string;
  explanation: string;
  httpStatus: number;
  modelId?: string;
}

/**
 * SSE `ACP_PROMPT_CHUNKED` 事件载荷（超长输入自动分片提示）。
 *
 * 字段缺失 / 类型漂移一律收口为 0 与空串，由调用方回落到固定文案，
 * 绝不把 `undefined` 拼进用户可见的提示里。
 */
export interface AcpPromptChunkedEvent {
  /** 本轮输入总字节数。 */
  totalBytes: number;
  /** 本轮输入总 KB（服务端已取整，前端只做展示）。 */
  totalKb: number;
  /** 实际切分出的片数。 */
  chunkCount: number;
  /** 分片模式（服务端下发，缺省为空串）。 */
  mode: string;
  /** 服务端下发的可读提示文案（缺省为空串，由前端兜底）。 */
  message: string;
  /** 事件时间戳（毫秒；缺省为 0）。 */
  ts: number;
}

/** SSE `MODELS_UPDATED` 事件载荷（后台刷新发现模型列表变动时下发）。 */
export interface ModelsUpdatedEvent {
  models: AgyModelOption[];
  selectedModel: string;
  staleSelectedModel: boolean;
  fetchedAt: number;
}

/** `POST /ui/restart-service` 响应体。 */
export interface RestartServiceResponse {
  previousBootId?: string;
  ok: boolean;
  restarting?: boolean;
  error?: string;
  message?: string;
}

/** 控制台局域网访问认证模式。 */
export type LanAccessAuthMode = 'password' | 'keep_password' | 'no_password';

/** `GET /ui/lan-access` 响应体（绝不含密码原文）。 */
export interface LanAccessStatusResponse {
  managedBy?: 'launcher' | 'direct' | 'docker' | 'unknown';
  restartMode?: 'automatic' | 'manual' | 'external';
  readable?: boolean;
  writable?: boolean;
  requiresManualRestart?: boolean;
  allowNoPassword?: boolean;
  ok: boolean;
  supported: boolean;
  enabled: boolean;
  hasPassword: boolean;
  username: string;
  host: string;
  port: number;
  lanUrls: string[];
  loopbackClient: boolean;
  message?: string;
}

/** `POST /ui/lan-access` 请求载荷。 */
export interface LanAccessUpdateRequest {
  enabled: boolean;
  authMode?: LanAccessAuthMode;
  username?: string;
  password?: string;
  confirmNoPassword?: boolean;
}

/** `POST /ui/lan-access` 响应体。 */
export interface LanAccessUpdateResponse extends LanAccessStatusResponse {
  restarting?: boolean;
  error?: string;
}

/* ------------------------------------------------------------------ *
 * 「扩展程序菜单」契约（暂停 / 开启 / 版本自检）
 *
 * 红线：与既有用法一致，本段类型全部**独立声明**，绝不运行时依赖
 * shared/protocol.ts，保证并行开发期间不出现编译顺序耦合。
 * ------------------------------------------------------------------ */

/**
 * 后端运行环境（由服务端 `GET /health` 增量下发）。
 *
 * 任何无法识别 / 缺失 / 历史服务端未下发的值一律收口为 `unknown`，
 * 由 UI 渲染为「未知」，绝不让脏值漏进用户可见文案。
 */
export type BridgeRuntimeEnv = 'docker' | 'linux' | 'windows' | 'macos' | 'unknown';

/** 后端就绪态状态枚举（由 `GET /health` 的 `readiness.status` 下发）。 */
export type BridgeReadinessStatus = 'ready' | 'needs-node' | 'degraded';

/** 后端就绪态检查快照（脱敏，绝不含密钥或路径）。 */
export interface BridgeReadiness {
  storageWritable: boolean;
  secretReady: boolean;
  secretPersisted: boolean;
  stSecretsReady: boolean;
  v1Ready: boolean;
  registryReady: boolean;
  acpReady: boolean;
  activeNodeAvailable?: boolean;
  requiresNodeSetup: boolean;
  status: BridgeReadinessStatus;
  reasons: string[];
}

/** 后端健康信息（`GET /health`）的前端归一化视图。 */
export interface BridgeHealthInfo {
  bootId?: string;
  agyVersion?: string;
  agyOutdated?: boolean;
  commit?: string;
  /** 服务端是否明确回报健康（`ok === true`）。 */
  ok: boolean;
  /** 后端插件版本（缺失 / 脏值一律空串，UI 显示「未连接」）。 */
  pluginVersion: string;
  /** 后端运行环境（缺失 / 脏值一律 `unknown`）。 */
  runtimeEnv: BridgeRuntimeEnv;
  /** 后端 ACP 子进程是否已暂停（缺失一律按未暂停）。 */
  paused: boolean;
  /** 服务端可选的补充模式标识（缺失时省略）。 */
  mode?: string;
  /** 阶段 1 后端就绪态检查快照（旧服务端缺失时省略）。 */
  readiness?: BridgeReadiness;
}

/** `POST /ui/acp/pause` 与 `POST /ui/acp/resume` 的共用响应体。 */
export interface BridgePauseResponse {
  ok: boolean;
  /** 服务端落盘后的暂停态（缺失时回落到本地期望值）。 */
  paused: boolean;
  /** 后端插件版本（旧服务端不下发）。 */
  pluginVersion?: string;
  /** 后端运行环境（旧服务端不下发）。 */
  runtimeEnv?: BridgeRuntimeEnv;
  /** 失败原因（脱敏短文案）。 */
  error?: string;
}

export interface BridgePluginStatusResponse extends AcpVersionStatus {
  activeNodeId?: string;
  ok: boolean;
  pluginVersion: string;
  runtimeEnv: BridgeRuntimeEnv;
  paused: boolean;
  acpAvailable?: boolean;
  acpConnected?: boolean;
  engineMode?: string;
  bridgeV1Url?: string;
  dockerRemoteOnly?: boolean;
  canRestartService?: boolean;
  nodePromptProfile?: NodePromptProfileSnapshot | null;
}

/**
 * `GET /ui/engine-mode` 响应体（W1 服务端契约）。
 *
 * 首跳分叉的唯一真相源：请求失败 / 字段缺失一律按 `safe` 处理。
 */
export interface EngineModeResponse {
  ok?: boolean;
  /** 当前引擎模式；缺失或非法值一律按 `safe` 处理。 */
  engineMode?: BridgeEngineMode;
  /** 是否被环境变量锁定（锁定时 UI 必须只读展示，不允许切换）。 */
  lockedByEnv?: boolean;
  /** ACP 子进程当前是否可用（不可用时禁止切到 ACP）。 */
  acpAvailable?: boolean;
  /** 酒馆是否支持托管重启。 */
  canRestartService?: boolean;
}

/** `POST /ui/engine-mode` 请求体（安全模式 → ACP 模式热切换）。 */
export interface SetEngineModeRequest {
  mode: BridgeEngineMode;
}

/** `POST /ui/engine-mode` 响应体（旧服务端可能只回 `ok`）。 */
export interface SetEngineModeResponse {
  ok: boolean;
  /** 服务端落盘后的引擎模式（缺失时回落到请求值）。 */
  engineMode: BridgeEngineMode;
  /** 切换前的引擎模式（缺失时省略）。 */
  previousMode?: BridgeEngineMode;
  /** 服务端是否真的发生了变更（幂等命中时为 false）。 */
  changed?: boolean;
  /** 失败原因（脱敏短文案）。 */
  error?: string;
}

/** `GET /ui/engine-mode` 的归一化结果。 */
export interface EngineModeInfo {
  engineMode: BridgeEngineMode;
  lockedByEnv: boolean;
  acpAvailable: boolean;
  /** 酒馆是否支持托管重启（缺失一律按不可用收口）。 */
  canRestartService: boolean;
}

/**
 * `fetchPromptLayers` 的可选作用域参数。
 *
 * 兼容红线：旧调用 `fetchPromptLayers()` / `fetchPromptLayers('chat-A')`
 * 必须逐字节保持原请求形态，对象形式才启用 `?scope=...&chatKey=...`。
 */
export interface PromptLayersFetchOptions {
  scope?: PromptLayersScope;
  chatKey?: string;
}

/**
 * `savePromptLayers` 的可选作用域参数。
 *
 * 兼容红线：旧的纯字符串 `chatKey` 仍只拼查询串、不改请求体，
 * 只有对象形式才把 `scope` / `chatKey` / `chatLabel` 写进请求体。
 */
export interface PromptLayersSaveOptions {
  scope?: PromptLayersScope;
  chatKey?: string;
  chatLabel?: string;
}

/**
 * `POST /ui/human-intent` 请求体（Worker 4，配合 Worker 3 严守合规红线）。
 *
 * 前端在人类真实发起生成前抢先把意图登记到服务端，服务端据此放行本轮真实
 * 调用、并以 0ms 拒绝所有后台静默扩展（自动总结 / 自动翻译 / 后台提取等）。
 */
export interface AcpLedgerChatIdentity {
  kind: 'character' | 'group';
  ownerId: string;
  chatId: string;
}

export interface UsageQuery {
  nodeScope?: string;
  includeRecords?: boolean;
  chatRef?: string;
  limit?: number;
  cursor?: string;
}

export type ChatExistenceResults = Record<string, 'exists' | 'missing' | 'unknown'>;
export type ArchiveResult = { ok: true; archivedCount: number }
  | { ok: false; code?: string; results?: ChatExistenceResults };

/** `POST /ui/fresh-session` 请求体（ACP 模式一键换新会话）。 */
export interface AcpFreshSessionRequest {
  /** 当前酒馆聊天的唯一键（`角色名::聊天ID`）。 */
  chatKey?: string;
  /** 角色名（聊天键缺失时的兜底身份）。 */
  charName?: string;
  /** 新会话锁定的模型 ID（空串 / 缺省跟随产品默认）。 */
  model?: string;
}

/** `POST /ui/fresh-session` 响应体（旧服务端可能只回 `ok`）。 */
export interface AcpFreshSessionResponse {
  ok: boolean;
  /** 新建 ACP 有状态会话 ID。 */
  sessionId?: string;
  /** 服务端预建的目标会话 ID（可选）。 */
  conversationId?: string;
  /** 失败原因（脱敏短文案）。 */
  message?: string;
}

/** 会话模型下拉项（后端 `/ui/models` 的 `models` 数组元素）。 */
export interface AgyModelOption {
  id: string;
  label: string;
}

/**
 * `GET /ui/models` 响应体。
 *
 * - `available === false`：远端酒馆没有可用模型接口（例如远程无该产品），
 *   UI 必须静默回落到「默认模型 + 已保存值」，绝不抛错；
 * - `staleSelectedModel === true`：已保存的 `selectedModel` 不在当前 `models`
 *   列表中（模型已停用），UI 必须高亮告警并阻止静默发起建档。
 */
export interface AgyModelsResponse {
  ok: boolean;
  available: boolean;
  models: AgyModelOption[];
  selectedModel: string;
  staleSelectedModel: boolean;
  fetchedAt?: number;
  error?: string;
}

/** 共享浏览器组件所需的传输接口。 */
export interface AcpUiClient {
  freshAcpSession(payload?: AcpFreshSessionRequest): Promise<AcpFreshSessionResponse>;
  getAcpUsageDashboard(period?: AcpUsagePeriod, options?: UsageQuery | string): Promise<AcpUsageDashboardResponse>;
  archiveAcpUsageChats(input: string[] | { chatRefs?: string[]; legacyLabels?: string[] }): Promise<ArchiveResult>;
  getAcpPrompts(options?: {
    sessionId?: string; chatKey?: string; nodeId?: string;
    focusRecordId?: number; focusTurnNumber?: number;
  }): Promise<AcpPromptsResponse>;
  setAcpPreferences(payload: boolean | AcpPreferencesPatch): Promise<AcpPreferencesResponse>;
  fetchPromptLayers(options?: string | PromptLayersFetchOptions): Promise<AcpPromptLayersApiPayload>;
  savePromptLayers(config: AcpPromptLayersConfig, options?: string | PromptLayersSaveOptions): Promise<AcpPromptLayersApiPayload>;
  updatePromptLayersChatOverride(request: AcpPromptLayersChatOverrideRequest): Promise<AcpPromptLayersApiPayload>;
  syncAcpToolPrompts(request: ToolPromptSyncRequest): Promise<ToolPromptSyncResponse>;
  triggerPromptLayersTail(options?: { cancel?: boolean; chatKey?: string }): Promise<{
    ok: boolean;
    pendingManualTrigger?: boolean;
    error?: string;
  }>;
  triggerAcpKeepAliveNow(payload?: AcpKeepAliveNowRequest): Promise<AcpKeepAliveNowResponse>;
  supportsQuotaRefresh?(): boolean;
  refreshAcpQuota(): Promise<AcpQuotaRefreshResponse>;
  getAcpAuthStatus(): Promise<AcpAuthStatusResponse>;
  startAcpWebLogin(expectedNodeId?: string): Promise<AcpAuthStatusResponse>;
  submitAcpWebLogin(code: string, expectedNodeId?: string): Promise<AcpAuthStatusResponse>;
  cancelAcpWebLogin(expectedNodeId?: string): Promise<AcpAuthStatusResponse>;
  logoutAcpAuth(expectedNodeId?: string): Promise<AcpAuthStatusResponse>;
  refreshAcpAccount(): Promise<AcpAuthStatusResponse>;
  reconnectAcpAuth(): Promise<AcpAuthStatusResponse>;
  getAcpLogs(opts?: {
    level?: 'all' | 'warn' | 'error' | 'debug';
    limit?: number;
  }): Promise<AcpLogsResponse>;
  clearAcpLogs(): Promise<AcpLogsClearResponse>;
  setAcpDiagnosticDebug(enabled: boolean): Promise<AcpLogsDebugResponse>;
  clearAcpUsage(): Promise<{ ok: boolean }>;
  restartService(): Promise<RestartServiceResponse>;
  getLanAccessStatus(): Promise<LanAccessStatusResponse>;
  setLanAccess(payload: LanAccessUpdateRequest): Promise<LanAccessUpdateResponse>;
  fetchHealthInfo(): Promise<BridgeHealthInfo | null>;
  onAgyVersionChange(handler: (patch: AcpVersionStatus & { activeNodeId?: string }) => void): () => void;
  getSystemUpdateStatus(): Promise<SystemUpdateStatusResponse & { dockerRemoteOnly?: boolean }>;
  checkSystemUpdate(): Promise<RemoteNodeUpdateCheckResponse>;
  triggerSystemUpdate(): Promise<RemoteNodeUpdateResponse>;
  upgradeSystemAgy(): Promise<RemoteNodeAgyUpgradeResponse>;
  checkRemoteNodeUpdate(nodeId: string): Promise<RemoteNodeUpdateCheckResponse>;
  triggerRemoteNodeUpdate(nodeId: string): Promise<RemoteNodeUpdateResponse>;
  upgradeRemoteNodeAgy(nodeId: string): Promise<RemoteNodeAgyUpgradeResponse>;
  restartRemoteNode(nodeId: string): Promise<RemoteNodeRestartResponse>;
  getAcpNodes(): Promise<AcpNodesStateResponse>;
  addAcpNode(payload: AcpNodeMutatePayload): Promise<AcpNodesStateResponse & { node?: AcpRemoteNodePublicItem; errorCode?: string; error?: string }>;
  updateAcpNode(id: string, payload: AcpNodeMutatePayload): Promise<AcpNodesStateResponse & { node?: AcpRemoteNodePublicItem; errorCode?: string; error?: string }>;
  deleteAcpNode(id: string): Promise<AcpNodesStateResponse & { errorCode?: string; error?: string }>;
  testAcpNode(idOrDraft: string | AcpNodeTestPayload): Promise<AcpNodeTestResponse>;
  exportAcpNodePairing(id: string): Promise<AcpNodePairingExportResponse>;
  activateAcpNode(nodeId: string): Promise<AcpNodeActivateResponse>;
  setAcpUsageScope(nodeScope: string): Promise<AcpUsageScopeResponse>;
  getNodePromptProfile?(nodeId?: string): Promise<NodePromptProfileResponse>;
  updateNodePromptProfile?(
    patch: NodePromptProfileUpdateRequest,
  ): Promise<NodePromptProfileResponse>;
}

/** 弹窗依赖的 AcpUiClient 子集（便于单测注入假客户端）。 */
export type ConsoleModalClient = Pick<
  AcpUiClient,
  | 'getAcpUsageDashboard'
  | 'supportsQuotaRefresh'
  | 'refreshAcpQuota'
  | 'clearAcpUsage'
  | 'restartService'
  | 'setAcpPreferences'
  | 'triggerAcpKeepAliveNow'
  | 'getAcpAuthStatus'
  | 'startAcpWebLogin'
  | 'submitAcpWebLogin'
  | 'cancelAcpWebLogin'
  | 'refreshAcpAccount'
  | 'reconnectAcpAuth'
  | 'getAcpLogs'
  | 'clearAcpLogs'
  | 'setAcpDiagnosticDebug'
> &
  Partial<
    Pick<
      AcpUiClient,
      | 'archiveAcpUsageChats'
      | 'onAgyVersionChange'
      | 'fetchHealthInfo'
      | 'getSystemUpdateStatus'
      | 'checkSystemUpdate'
      | 'triggerSystemUpdate'
      | 'upgradeSystemAgy'
      | 'checkRemoteNodeUpdate'
      | 'triggerRemoteNodeUpdate'
      | 'upgradeRemoteNodeAgy'
      | 'restartRemoteNode'
      | 'getLanAccessStatus'
      | 'setLanAccess'
      | 'fetchPromptLayers'
      | 'savePromptLayers'
      | 'updatePromptLayersChatOverride'
      | 'triggerPromptLayersTail'
      | 'freshAcpSession'
      | 'getAcpNodes'
      | 'addAcpNode'
      | 'updateAcpNode'
      | 'deleteAcpNode'
      | 'testAcpNode'
      | 'exportAcpNodePairing'
      | 'activateAcpNode'
      | 'setAcpUsageScope'
      | 'logoutAcpAuth'
      | 'getNodePromptProfile'
      | 'updateNodePromptProfile'
    >
  > & {
    supportsPairingReset?(id: string): Promise<boolean>;
    resetAcpNodePairing?(id: string): Promise<{ ok: boolean; error?: string }>;
    getLocalNodeSettings?(): Promise<AcpLocalNodeSettingsResponse>;
    updateLocalNodeSettings?(payload: AcpLocalNodeUpdatePayload): Promise<AcpLocalNodeSettingsResponse>;
    rotateLocalNodeSecret?(): Promise<AcpLocalNodeSettingsResponse>;
  };
/** 弹窗依赖的 AcpUiClient 子集（便于单测注入假客户端）。 */
export type PromptInspectorClient = Pick<AcpUiClient, 'getAcpPrompts'>;

export type ToolPromptSyncClient = Pick<AcpUiClient, 'fetchPromptLayers' | 'syncAcpToolPrompts'>;
