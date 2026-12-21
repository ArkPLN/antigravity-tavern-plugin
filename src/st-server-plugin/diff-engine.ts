/**
 * 三模式 Diff 增量引擎（Phase 2：模式 A 全量 / 模式 B 增量；模式 C 预留）。
 *
 * 核心契约：
 * - 按 `conversationId` 隔离状态（状态由 Coordinator 负责持久化到 bridge-state.json）；
 * - 段落级 sha256（前 16 位 hex）去重，只向模型注入新增或变更的 system 段落；
 * - 模式 B 绝不重复历史对话，也绝不重复已注入的角色卡；
 * - **默认不做**定期自动重灌（`DEFAULT_REFRESH_INTERVAL_TURNS = 0`）：用户随时可用
 *   `!sync` 手动全量重同步；调用方显式传入正整数 `refreshIntervalTurns` 时，才在
 *   到达该间隔后用 `<tavern_core_reminder>` 刷新核心人设/规则（仍不灌入历史对话）；
 * - 预设条目发生停用 / 更新 / 整套切换时，用 `<tavern_preset_delta>` 输出极简覆盖
 *   声明，让模型先知道哪些旧规则已作废，再读本轮增量；无变化时 0 字节；
 * - **100% 只搬运酒馆预设原生提示词**：绝不追加插件自造的输出规则，避免与
 *   预设的 Main Prompt / Post-History Instructions 形成三重提示词冲突。
 */
import crypto from 'node:crypto';
import { digestText, hashExactText, sourceDigest } from '../shared/exact-digest.js';
import type {
  PromptSourceHints,
  RawChatWindowHint,
  SourceDigest,
  BridgeState,
  ChatMessage,
  ConversationBridgeState,
  PendingCardActionKind,
  PendingCardActionSource,
  PresetEntrySummary,
  PresetSnapshot,
  StaleBindingNotice,
  DialogueCorrection,
  TurnLayerDialogue,
  TurnLayerSnapshot,
} from '../shared/protocol.js';
import {
  collapseExcessBlankLines,
  escapeTavernTags,
  extractUserInputTagCore,
  formatCanonicalSelectionNotice,
  formatCoreReminder,
  formatDialogueAndNotes,
  formatIncrementalUpdate,
  formatPresetDelta,
  formatRecentContextSync,
  formatSyncOmission,
  formatSystemContext,
  isExpandedTailUserMessage,
  isUserInputCoveredInContext,
  isTailUserCoveredBySystemBlocks,
  prepareTurn,
  type PreparedTurn,
  parsePromptMessages,
  splitSemanticBlocks,
  type ParsePromptMessagesOptions,
} from './prompt-flattener.js';

/**
 * 默认防遗忘刷新间隔（回合）。
 *
 * `0` 表示**默认关闭**定期自动重灌 `<tavern_core_reminder>`：大型预设（图灵 4A
 * + NAI 数据库 + ST 正则）的核心规则动辄上百 KB，第 20 轮突然整块重灌只会无谓
 * 撑爆上下文。用户随时仍可用 `!sync` 手动全量重同步；调用方也可显式传入正整数
 * `refreshIntervalTurns` 恢复定期刷新。
 */
export const DEFAULT_REFRESH_INTERVAL_TURNS = 0;

/**
 * 默认每会话最多保留的哈希数（段落哈希 + 排序块哈希 + 长行哈希 + 短行哈希）。
 *
 * 20,000 足以覆盖 400K~500K+ tokens 长会话的全程：首轮预设哈希绝不会在中途
 * 因截断而被淘汰，从而彻底杜绝「同一段静态规则每隔若干轮被重新注入」。
 */
export const DEFAULT_MAX_STORED_HASHES = 20_000;

/**
 * 失效绑定提示（chat_missing）在启动巡检中的最大保留时长（24 小时）。
 *
 * 提示本身用于「聊天被删除后的一次性双向通知」；超过该窗口的历史提示
 * 已无展示价值，启动时统一清理，避免旧提示永久驻留桥接状态文件。
 */
export const STALE_BINDING_NOTICE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * 纯回退（酒馆历史未分叉）时 `<tavern_recent_context_sync>` 携带的尾部对话条数。
 *
 * 回退到第 K 层时只需让模型看到「从哪里续写」，因此取最近若干条即可；
 * 真实分叉（编辑/划卡/删除）则从最早分歧点开始全量同步，绝不截断。
 */
const ROLLBACK_SYNC_WINDOW = 6;

/** 哈希截断长度（16 位 hex，紧凑且防碰撞）。 */
const HASH_HEX_LENGTH = 16;

/**
 * 全量模式下允许并入系统哈希基线的 `user` 对话消息最小长度（字符）。
 *
 * 酒馆后处理会把预设后半段静态规则合并进一条超长 user 消息；只有这类
 * 「显然不是玩家日常发言」的长消息才参与基线，普通短对话绝不进入。
 */
const FULL_MODE_DIALOGUE_HASH_MIN_LENGTH = 400;

/** 行级哈希前缀与语义行最小长度（避免短分隔符误命中）。 */
const LINE_HASH_PREFIX = 'line:';
const MIN_LINE_HASH_LENGTH = 20;

export interface DiffPromptOptions {
  preparedTurn?: PreparedTurn;
  promptSourceHints?: PromptSourceHints;
  turnIntent?: PreparedTurn['intent'];
  replaceFirstLayerInPlace?: boolean;
  /** 同步对话正文与角色标记的 UTF-8 字节预算，默认 64 KiB。 */
  syncBudgetBytes?: number;
  /** 仅同一活跃会话的普通轮次可节选逐字匹配的助手消息。 */
  compactMatchedNeighbors?: boolean;
  /** 强制模式 A 全量注入（用户编辑/撤回/切换角色时由上层触发）。 */
  forceFull?: boolean;
  /**
   * 防遗忘刷新间隔（回合）。
   *
   * 不传或传 `0` → 关闭定期自动重灌 `<tavern_core_reminder>`（默认）；
   * 显式传入正整数（如 `20` / `5`）→ 到达该轮数时照常刷新。
   */
  refreshIntervalTurns?: number;
  /** 每会话最多保留的哈希数，默认 {@link DEFAULT_MAX_STORED_HASHES}。 */
  maxStoredHashes?: number;
  /**
   * 本轮开始前浏览器上报的**原始** `context.chat.length`（Step 11.6 权威游标）。
   *
   * 优先于存活层 `stChatLengthAfter` 与 `priorDialogue.length`，因此 1-to-N
   * 插件楼层与 `max_context` 滑动窗口都不会再污染层快照。
   */
  stChatLengthBefore?: number;
  /** 本轮完成后浏览器上报的原始 `context.chat.length`（可选）。 */
  stChatLengthAfter?: number;
  /**
   * 用于层栈回退比较的步数（`!retry` 场景专用）。
   *
   * 缺省等于 `initialNumSteps`。`!retry` 场景 B（用户未手动撤回）需要把
   * 栈顶旧层干净弹出，因此传入 `topLayer.initialNumSteps`；而新层快照仍
   * 记录本轮真实的 `initialNumSteps`，保证后续撤回锚点单调准确。
   */
  rollbackSteps?: number;
  /** 本轮前端只读采集的活跃 OpenAI 预设快照（用于无感检测预设停用/微调/切换）。 */
  presetSnapshot?: PresetSnapshot;
  /**
   * 并行 Swipe 重抽（酒馆里保留原楼层为 `1/N`、把新回复写到 `N/N`）。
   *
   * 为 `true` 时：
   * - 先按 {@link DiffPromptOptions.rollbackSteps}（外部传入
   *   `topLayer.initialNumSteps`）把栈顶旧层弹出，从而自动释放该层新增的
   *   `addedSystemHashes` —— 否则「手动撤回后点 `>`」会丢掉本轮世界书 /
   *   角色卡增量；若是第 1 层被重抽则自动回落 `full` 重建；
   * - 新栈顶层写入 `swipeCount = max(1, previousSwipeCount + 1)`；
   * - `rollbackToChatLength` 强制为 `null`：酒馆楼层总数根本没增加，
   *   绝不允许下发任何截断指令。
   */
  isParallelSwipe?: boolean;
  /** 上一版并行 Swipe 次数（`topLayer.swipeCount`，缺省按 0）。 */
  previousSwipeCount?: number;
  /**
   * 情况 C：AGY 撤回了栈顶层，但玩家在酒馆里选中了该轮的历史版本
   * （如 `2/3`）继续发下一句。
   *
   * 为 `true` 时**绝不删楼**（`rollbackToChatLength = null`），并且即便
   * `divergence === -1` 也要把 `priorDialogue` 末尾对应对话同步进
   * `<tavern_recent_context_sync>`，同时释放栈顶层的增量哈希。
   */
  preserveSwipedTopLayer?: boolean;
  /**
   * 兼容「末尾 assistant 预填」（可选，默认 `false`）。
   *
   * 为 `true` 时把末尾的 assistant 预填从历史视图里剥离，并原样透出到
   * {@link DiffPromptResult.trailingAssistantPrefill}，由调用方以
   * `### Prefill Hint` 的形式追加到提示词尾部 —— 它**绝不**进入
   * `dialogueAdded` / `turnLayers`，因此不会让下一轮的历史对齐多出一条。
   */
  compatAssistantPrefill?: boolean;
  /**
   * 本轮是否为「续写」（Continue）。
   *
   * 续写轮末尾的 assistant 消息是上一轮真实回复（酒馆里确实存在），
   * 因此 {@link DiffPromptOptions.compatAssistantPrefill} 对续写轮一律不生效。
   */
  isContinue?: boolean;
}

export interface DiffPromptStats {
  rawDiagnostics?: {
    rawChatLength: number;
    recentDigestCount: number;
    rawCurrentHintPresent: boolean;
    rawAnchorCount: number;
    rawSurvivorCount: number;
    ambiguousRawMatches: number;
    evictedCount: number;
    deletedCount: number;
    editedCount: number;
  };
  alignment?: {
    expectedCount: number;
    actualCount: number;
    expectedRole: string;
    actualRole: string;
    expectedLength: number;
    actualLength: number;
    syncStart: number;
    systemBytes: number;
    syncBytes: number;
  };
  totalInputMessages: number;
  prefixSystemSegments: number;
  inlineSystemSegments: number;
  dialogueCount: number;
  /** 本轮实际写入 `<tavern_incremental_update>` 的段落数（模式 A 为全量段落数）。 */
  newSegmentsInjected: number;
  /** 本轮是否触发 `<tavern_core_reminder>` 防遗忘刷新。 */
  refreshedCore: boolean;
  /** 最终注入文本长度（UTF-16 code units）。 */
  promptLength: number;
  /** 本轮回退弹出的层数（0 表示正常前进）。 */
  poppedLayers: number;
  /** 本轮要求酒馆截断到的对话条数（null 表示无需回退）。 */
  rollbackToChatLength: number | null;
  /** 写入 `<tavern_recent_context_sync>` 的对话条数。 */
  syncedDialogueCount: number;
  /**
   * 本轮是否检测到活跃预设发生变化（停用 / 更新 / 新增 / 整套切换）。
   *
   * 仅当预设快照前后两轮均可比较时才可能为 `true`；无变化时保持缺省/`false`，
   * 且**绝不**产生任何额外输出。
   */
  presetChanged?: boolean;
  /**
   * 只读观测：本轮检测到的历史分歧深度（会话保鲜判定用）。
   *
   * 口径：由 `computeDialogueDivergenceDepth(baselineHistory, historyPriorDialogue)`
   * 按真实尾部受影响消息数折算（至少 1），无分歧恒为 `0`。
   * **绝不改变任何既有 Diff 拼接输出与哈希逻辑**。
   */
  divergenceDepth?: number;
  /** 与 ACP 用量账本的前缀变化标记同源。 */
  prefixChanged?: boolean;
  /**
   * 只读观测：本轮前后快照是否为「整套预设名称切换」。
   *
   * 严格等于 `presetDiff.presetSwitched`（单条条目开关微调不算切换）。
   */
  presetSwitched?: boolean;
}

export interface DiffPromptResult {
  presetTailBeforeInput?: string[];
  presetTailAfterInput?: string[];
  /** 当前输入已由本轮实际发送的容器承载，供 ACP 发送和检视共用。 */
  userInputDelivered?: boolean;
  mode: 'full' | 'incremental';
  systemMessage: string;
  nextState: ConversationBridgeState;
  stats: DiffPromptStats;
  /**
   * 被兼容预填剥离的末尾 assistant 正文（仅在非空时出现）。
   *
   * 它**绝不**参与 `dialogueAdded` / `turnLayers` / 哈希基线；调用方把它以
   * `### Prefill Hint` 追加到提示词尾部即可让模型看到预设要求的起始格式。
   */
  trailingAssistantPrefill?: string;
}

/** 单轮层栈回退计划（`/prepare` 与 diff 引擎共用，纯函数）。 */
export interface TurnRollbackPlan {
  /** 被弹出的层（`initialNumSteps >= 当前步数`，自旧到新）。 */
  poppedLayers: TurnLayerSnapshot[];
  /** 继续存活的层（`initialNumSteps < 当前步数`，自旧到新）。 */
  survivingLayers: TurnLayerSnapshot[];
  /** 酒馆应截断到的对话条数；null 表示无需截断。 */
  rollbackToChatLength: number | null;
}

/** 段落哈希：空白归一化后取 sha256 前 16 位 hex。 */
export function hashBlock(block: string): string {
  const normalized = block.replace(/\s+/g, ' ').trim();
  return crypto
    .createHash('sha256')
    .update(normalized, 'utf8')
    .digest('hex')
    .slice(0, HASH_HEX_LENGTH);
}

/** 会话身份键。 */
export function buildChatKey(characterName: string, chatId: string): string {
  return `${characterName.trim()}::${chatId.trim()}`;
}

/**
 * 会话持久化投影（Diff 快照 + 角色绑定 + 开关）。
 *
 * `bridge-state.json` 的 `conversations[cid]` 同时承担三件事：
 * - Diff 增量状态（哈希、回合数）；
 * - 重开面板时恢复的角色卡 / 聊天 ID；
 * - 该 Antigravity 会话独立的桥接开关。
 */
export interface ConversationPromptState extends ConversationBridgeState {
  characterName: string;
  chatId: string;
  /** 角色卡头像文件名（重开面板恢复的兜底身份）。 */
  avatar?: string;
  /** 该会话是否启用桥接；缺省视为关闭，仅显式 true 才启用。 */
  enabled?: boolean;
}

/** 兼容读取的原始状态形状（旧文件可能缺字段）。 */
export interface BridgePersistentStateLike {
  enabled: boolean;
  updatedAt: string;
  /** @deprecated Step 11.5 起永久停用，读取后恒为 false。 */
  pendingNewConversationEnabled?: boolean;
  conversations?: Record<string, ConversationPromptState>;
}

function finiteNonNegativeInteger(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.trunc(parsed);
}

function optionalTrimmedString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * 保守读取失效绑定提示（Step 14-Fix9）。
 *
 * 只接受结构完整的条目；缺失 / 损坏一律丢弃，绝不让旧文件复活脏数据。
 * `pendingForAgy` 仅显式布尔值保留，缺省视为已消费。
 */
function normalizeStaleBindingNotice(
  value: unknown,
): StaleBindingNotice | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const conversationId = optionalTrimmedString(raw.conversationId);
  const reason =
    raw.reason === 'chat_missing'
      ? 'chat_missing'
      : raw.reason === 'conversation_missing'
        ? 'conversation_missing'
        : undefined;
  if (!conversationId || !reason) return undefined;
  const clearedAtRaw = Number(raw.clearedAt);
  const clearedAt =
    Number.isFinite(clearedAtRaw) && clearedAtRaw > 0
      ? Math.trunc(clearedAtRaw)
      : 0;
  const notice: StaleBindingNotice = {
    conversationId,
    reason,
    clearedAt,
    message: optionalTrimmedString(raw.message) ?? '',
  };
  const characterName = optionalTrimmedString(raw.characterName);
  if (characterName) notice.characterName = characterName;
  const chatId = optionalTrimmedString(raw.chatId);
  if (chatId) notice.chatId = chatId;
  if (typeof raw.pendingForAgy === 'boolean') {
    notice.pendingForAgy = raw.pendingForAgy;
  }
  return notice;
}
/**
 * 兼容读取 `bridge-state.json`。
 *
 * 旧版本只有顶层 `enabled`，没有 `conversations[*].enabled` 与
 * `pendingNewConversationEnabled`；读取时必须保留全部 Diff 字段，
 * 同时把未知/损坏条目安全降级，绝不让心跳写盘覆盖已注入哈希。
 *
 * Step 11.5：`pendingNewConversationEnabled` 永久停用，读取后一律为 `false`。
 */
export function normalizeBridgeState(raw: unknown): BridgeState {
  const fallback: BridgeState = {
    enabled: false,
    pendingNewConversationEnabled: false,
    updatedAt: new Date().toISOString(),
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback;

  const value = raw as Record<string, unknown>;
  const conversations: Record<string, ConversationPromptState> = {};
  const rawConversations = value.conversations;
  if (rawConversations && typeof rawConversations === 'object' && !Array.isArray(rawConversations)) {
    for (const [conversationId, item] of Object.entries(
      rawConversations as Record<string, unknown>,
    )) {
      if (!conversationId || !item || typeof item !== 'object' || Array.isArray(item)) {
        continue;
      }
      const conv = item as Record<string, unknown>;
      const characterName = String(conv.characterName ?? '');
      const chatId = String(conv.chatId ?? '');
      const next: ConversationPromptState = {
        characterName,
        chatId,
        chatKey: String(conv.chatKey ?? buildChatKey(characterName, chatId)),
        injectedSystemHashes: normalizeStoredHashes(conv.injectedSystemHashes),
        totalTurns: finiteNonNegativeInteger(conv.totalTurns),
        turnsSinceRefresh: finiteNonNegativeInteger(conv.turnsSinceRefresh),
        lastFullInjectTurn: finiteNonNegativeInteger(conv.lastFullInjectTurn),
        lastInitialNumSteps: finiteNonNegativeInteger(conv.lastInitialNumSteps),
        updatedAt:
          typeof conv.updatedAt === 'string' && conv.updatedAt.length > 0
            ? conv.updatedAt
            : new Date().toISOString(),
      };
      const avatar = optionalTrimmedString(conv.avatar);
      if (avatar) next.avatar = avatar;
      // 官方 AGY 对话标题与自动改名去重键：只做原样透传（旧文件缺省即忽略），
      // 任何脏值一律丢弃，绝不参与绑定 / 开关判定。
      const conversationTitle = optionalTrimmedString(conv.conversationTitle);
      if (conversationTitle) next.conversationTitle = conversationTitle;
      const autoRenamedForChatKey = optionalTrimmedString(
        conv.autoRenamedForChatKey,
      );
      if (autoRenamedForChatKey) {
        next.autoRenamedForChatKey = autoRenamedForChatKey;
      }
      if (typeof conv.enabled === 'boolean') next.enabled = conv.enabled;
      // Step 13B：仅显式 true 才视为「不一致自动暂停」；false / 缺失一律省略，
      // 保证用户主动关闭后绝不被旧文件误恢复。
      if (conv.pausedByMismatch === true) next.pausedByMismatch = true;
      const pendingRollback = Number(conv.pendingRollbackChatLength);
      if (Number.isFinite(pendingRollback) && pendingRollback >= 0) {
        next.pendingRollbackChatLength = Math.trunc(pendingRollback);
      }
      // `!sync` 标记只在显式 true 时保留；false / 缺失一律视为未标记。
      if (conv.forceFullNextTurn === true) next.forceFullNextTurn = true;
      const turnLayers = normalizeTurnLayers(conv.turnLayers);
      if (turnLayers !== undefined) next.turnLayers = turnLayers;
      // Step 14-Fix9：失效绑定提示必须跨进程重启保留，否则 AGY 侧的一次性
      // 提示与 UI 通知会在 ST 重启后静默丢失。
      const staleBindingNotice = normalizeStaleBindingNotice(
        conv.staleBindingNotice,
      );
      // Step 15-Fix10：历史文件里可能同时残留「已重绑到新聊天」的有效 chatId
      // 与旧聊天的 chat_missing 提示。提示的 chatId 与当前绑定不一致即说明
      // 用户早已重绑，必须直接丢弃，绝不能让旧提示跨聊天复活。
      // 注意：这里绝不使用 Date.now() 做 24 小时过期判定（纯函数必须可测），
      // 过期清理统一放在启动巡检的显式 nowMs 清理方法中执行。
      const currentChatId = chatId.trim();
      const noticeChatId = String(staleBindingNotice?.chatId ?? '').trim();
      const noticeStaleForCurrentChat =
        !!staleBindingNotice &&
        currentChatId.length > 0 &&
        noticeChatId.length > 0 &&
        noticeChatId !== currentChatId;
      if (staleBindingNotice && !noticeStaleForCurrentChat) {
        next.staleBindingNotice = staleBindingNotice;
      }
      conversations[conversationId] = next;
    }
  }

  const anyEnabled = Object.values(conversations).some(
    (conv) => conv.enabled === true,
  );
  return {
    // 顶层只是聚合观测值：存在任何显式开启的会话即为 true。
    // 它绝不参与单会话开关判定，也不兼容旧版全局开启。
    enabled: anyEnabled,
    pendingNewConversationEnabled: false,
    updatedAt:
      typeof value.updatedAt === 'string' && value.updatedAt.length > 0
        ? value.updatedAt
        : new Date().toISOString(),
    conversations: Object.keys(conversations).length > 0 ? conversations : undefined,
  };
}

/** 顶层 `enabled` 聚合同步：仅由显式开启的会话决定；pending 永久为 false。 */
export function syncBridgeStateEnabled(state: BridgeState): boolean {
  state.pendingNewConversationEnabled = false;
  const anyEnabled = Object.values(state.conversations ?? {}).some(
    (conv) => conv?.enabled === true,
  );
  state.enabled = anyEnabled;
  return state.enabled;
}

/**
 * 判定某个 Antigravity 会话是否启用桥接。
 *
 * Step 11.5 严格规则（与 Hook 侧共享）：
 * 1. `conversationId` 必须是非空字符串；
 * 2. 仅 `state.conversations[conversationId].enabled === true` 才返回 true；
 * 3. 绝不使用 `pendingNewConversationEnabled`、顶层 `enabled` 或
 *    `initialNumSteps` 猜测/认领未知会话。
 *
 * 第三个参数仅为兼容旧调用签名保留，完全忽略。
 */
export function isConversationBridgeEnabled(
  state: Pick<
    BridgeState,
    'enabled' | 'pendingNewConversationEnabled' | 'conversations'
  > | null | undefined,
  conversationId?: string | null,
  _initialNumSteps?: number,
): boolean {
  const cid = String(conversationId ?? '').trim();
  if (!cid) return false;
  return state?.conversations?.[cid]?.enabled === true;
}

/**
 * 会话当前持有的聊天绑定键（唯一口径，Coordinator 与启动自愈共用）。
 *
 * 优先按 `characterName + chatId` 现场计算，确保旧版文件即使 `chatKey`
 * 缺失 / 过期也不会误判为未绑定；两者任一为空时才回落到持久化的
 * `chatKey`，并继续把历史遗留的 `"::"` 视为「待首次绑定」。
 */
export function resolveBoundChatKey(
  conversation:
    | Pick<ConversationBridgeState, 'characterName' | 'chatId' | 'chatKey'>
    | null
    | undefined,
): string {
  if (!conversation) return '';
  const characterName = String(conversation.characterName ?? '').trim();
  const chatId = String(conversation.chatId ?? '').trim();
  if (characterName && chatId) return buildChatKey(characterName, chatId);
  const stored = String(conversation.chatKey ?? '').trim();
  return stored && stored !== '::' ? stored : '';
}

/** 读取会话 `updatedAt` 的毫秒时间戳；缺失 / 非法一律视为最旧（0）。 */
function conversationUpdatedAtMs(value: unknown): number {
  const parsed = Date.parse(String(value ?? ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

export interface ChatBindingDedupeResult {
  chatKey: string;
  winnerConversationId: string;
  clearedConversationIds: string[];
}

/**
 * 启动自愈：清理「同一酒馆聊天被多个 AGY 会话同时持有」的历史脏绑定。
 *
 * 纯函数：不读写磁盘、不调用 `Date.now()`，只原地修正传入的 state。
 *
 * 保留唯一胜出者的优先级（严格稳定）：
 * 1. `enabled === true`；
 * 2. 同等条件下 `updatedAt` 更新者；
 * 3. 仍相同则按 `conversationId` 字典序（升序）选择。
 *
 * 其余冲突会话清空绑定（含层栈 / 哈希 / 回退锚点），`enabled = false`、
 * `pausedByMismatch = false`，避免残留脏层栈继续参与后续回合。
 *
 * 说明：只处理「至少存在一个 enabled=true 持有者」的冲突组。全部为
 * 历史关闭态的重复绑定属于只读历史提示数据（UI 的 bound_other 归属
 * 提示依赖它），不构成运行期双持有，启动时保持原样。
 *
 * @returns 每个被去重的 chatKey 及其胜出者 / 被清空者（供日志与遥测）。
 */
export function dedupeChatBindings(
  state: BridgeState | null | undefined,
): ChatBindingDedupeResult[] {
  const conversations = state?.conversations;
  if (!conversations) return [];

  const groups = new Map<
    string,
    Array<{ conversationId: string; conversation: ConversationPromptState }>
  >();
  for (const [conversationId, item] of Object.entries(conversations)) {
    if (!item || typeof item !== 'object') continue;
    const conversation = item as ConversationPromptState;
    const chatKey = resolveBoundChatKey(conversation);
    if (!chatKey) continue;
    const group = groups.get(chatKey);
    if (group) group.push({ conversationId, conversation });
    else groups.set(chatKey, [{ conversationId, conversation }]);
  }

  const results: ChatBindingDedupeResult[] = [];
  for (const [chatKey, entries] of groups) {
    if (entries.length <= 1) continue;
    if (!entries.some(({ conversation }) => conversation.enabled === true)) {
      continue;
    }
    const ranked = [...entries].sort((left, right) => {
      const enabledDiff =
        Number(right.conversation.enabled === true) -
        Number(left.conversation.enabled === true);
      if (enabledDiff !== 0) return enabledDiff;
      const updatedDiff =
        conversationUpdatedAtMs(right.conversation.updatedAt) -
        conversationUpdatedAtMs(left.conversation.updatedAt);
      if (updatedDiff !== 0) return updatedDiff;
      return left.conversationId < right.conversationId
        ? -1
        : left.conversationId > right.conversationId
          ? 1
          : 0;
    });
    const winner = ranked[0]!;
    const clearedConversationIds: string[] = [];
    for (const loser of ranked.slice(1)) {
      resetConversationBindingProjection(loser.conversation);
      clearedConversationIds.push(loser.conversationId);
    }
    results.push({
      chatKey,
      winnerConversationId: winner.conversationId,
      clearedConversationIds,
    });
  }
  return results;
}

/** 清空单个会话的绑定投影（与 Coordinator 的失效绑定清理保持同一口径）。 */
function resetConversationBindingProjection(
  conversation: ConversationPromptState,
): void {
  conversation.characterName = '';
  conversation.chatId = '';
  conversation.chatKey = '';
  conversation.avatar = undefined;
  conversation.enabled = false;
  conversation.pausedByMismatch = false;
  conversation.turnLayers = [];
  conversation.injectedSystemHashes = [];
  conversation.totalTurns = 0;
  conversation.turnsSinceRefresh = 0;
  conversation.lastFullInjectTurn = 0;
  conversation.pendingRollbackChatLength = undefined;
  conversation.forceFullNextTurn = false;
}

/**
 * 启动巡检：清理超过 {@link STALE_BINDING_NOTICE_MAX_AGE_MS} 的 chat_missing 提示。
 *
 * 显式传入 `nowMs` 以保证可测试；`normalizeBridgeState` 绝不在此做时间判定。
 *
 * @returns 被清理提示的会话 ID 列表（供日志与保存判定）。
 */
export function clearExpiredStaleBindingNotices(
  state: BridgeState | null | undefined,
  nowMs: number = Date.now(),
  maxAgeMs: number = STALE_BINDING_NOTICE_MAX_AGE_MS,
): string[] {
  const conversations = state?.conversations;
  if (!conversations) return [];
  const now = Number(nowMs);
  if (!Number.isFinite(now)) return [];
  const maxAge = Number.isFinite(maxAgeMs) && maxAgeMs >= 0
    ? maxAgeMs
    : STALE_BINDING_NOTICE_MAX_AGE_MS;
  const cleared: string[] = [];
  for (const [conversationId, item] of Object.entries(conversations)) {
    if (!item || typeof item !== 'object') continue;
    const conversation = item as ConversationPromptState;
    const notice = conversation.staleBindingNotice;
    if (!notice || notice.reason !== 'chat_missing') continue;
    const clearedAt = Number(notice.clearedAt);
    if (!Number.isFinite(clearedAt)) continue;
    if (now - clearedAt <= maxAge) continue;
    delete conversation.staleBindingNotice;
    cleared.push(conversationId);
  }
  return cleared;
}

/** 排序块哈希前缀（顺序无关的语义行指纹）。 */
const SORTED_BLOCK_HASH_PREFIX = 'sorted:';

/**
 * 纯标点 / 分隔符行（`---`、`===`、`***`、`___` 等）判定。
 *
 * 这类行不含任何语言文字，既不该进哈希，也不该被当成「有意义的短行」注入。
 */
function isPunctuationOnlyLine(line: string): boolean {
  if (!line) return true;
  return !/[\p{L}\p{N}]/u.test(line);
}

/** 纯闭合 XML 标签行（如 `</foo>`、`</bar baz>`）。 */
function isClosingTagOnlyLine(line: string): boolean {
  return /^<\/[^<>]*>$/.test(line);
}

/**
 * 提取块内「有意义」的行（供短行微调识别与顺序无关哈希使用）。
 *
 * 单字和数字也是有效值，仅过滤空行、纯标点和闭合标签。
 */
export function extractMeaningfulLines(block: string): string[] {
  const source = typeof block === 'string' ? block : '';
  if (!source) return [];
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || seen.has(line)) continue;
    if (isPunctuationOnlyLine(line) || isClosingTagOnlyLine(line)) continue;
    seen.add(line);
    lines.push(line);
  }
  return lines;
}

/**
 * 顺序无关的排序块哈希：`sorted:` 前缀 + 去重排序后的有意义行拼接再取
 * {@link hashBlock}。行序被 ST 随机打乱时该哈希保持恒定。
 *
 * @param lines 有意义行（`extractMeaningfulLines` 的结果）；无有效行时返回空串。
 */
export function sortedBlockHash(lines: readonly string[]): string {
  if (!Array.isArray(lines) || lines.length === 0) return '';
  const ordered = [...new Set(lines.map((line) => String(line ?? '').trim()))]
    .filter((line) => line.length > 0)
    .sort();
  if (ordered.length === 0) return '';
  return `${SORTED_BLOCK_HASH_PREFIX}${hashBlock(ordered.join('\n'))}`;
}

/**
 * 短行的**归一化**哈希（与 {@link lineHash} 同一口径）：酒馆正则可能给历史
 * 楼层套壳或加粗，同一句 `字数：3000` 在不同轮次会呈现为 `**字数：3000**` 或
 * `＞字数：3000＜`。这里先剥掉首尾的 Markdown / 尖括号修饰符再取哈希，
 * 保证「只是被套了壳」的短行不会被误判成新增内容。
 */
function shortLineHash(line: string): string {
  const text = String(line ?? '').trim();
  if (!text) return '';
  let core = text;
  for (let round = 0; round < 3; round += 1) {
    const stripped = core
      .replace(/^[\s*_~`>]+/, '')
      .replace(/[\s*_~`<]+$/, '')
      .trim();
    if (stripped === core) break;
    core = stripped;
  }
  return lineHash(core || text);
}

function dedupeHashes(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (!value || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result;
}

/** 单行长文本的带前缀哈希。 */
function lineHash(line: string): string {
  return `${LINE_HASH_PREFIX}${hashBlock(line)}`;
}

/** Markdown 表格行判定：以 `|` 开头并以 `|` 结尾。 */
function isMarkdownTableRow(line: string): boolean {
  const text = String(line ?? '').trim();
  return text.length >= 2 && text.startsWith('|') && text.endsWith('|');
}

/** Markdown 表格分隔行判定：形如 `|---|---|` 的纯标点行。 */
function isMarkdownTableSeparatorRow(line: string): boolean {
  const text = String(line ?? '').trim();
  if (!isMarkdownTableRow(text)) return false;
  return isPunctuationOnlyLine(text.replace(/-/g, ''));
}

/**
 * 判定一个语义块是否承载 Markdown 表格。
 *
 * 至少要有 1 条表格分隔行或 2 条表格行，才视为「真实表格」。单条含 `|` 的
 * 普通句子绝不会被误判。
 */
function isMarkdownTableBlock(block: string): boolean {
  let rows = 0;
  for (const rawLine of String(block ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (isMarkdownTableSeparatorRow(line)) return true;
    if (isMarkdownTableRow(line)) rows += 1;
    if (rows >= 2) return true;
  }
  return false;
}

/**
 * 提取表格块的 1 行表头锚点（形如 `| 姓名 | 性别/年龄 | ... |`）。
 *
 * 该行让模型一眼看出本次变更属于哪张表；调用方仍须自行做「未注入过」判定，
 * 且绝不下发任何未变更的数据行与分隔符行。无表头（表格直接以数据行开头，
 * 或首行就是分隔行）时返回 `undefined`。
 */
function extractTableAnchor(block: string): string | undefined {
  const lines = String(block ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim());
  for (const line of lines) {
    if (!isMarkdownTableRow(line)) continue;
    if (isMarkdownTableSeparatorRow(line)) return undefined;
    return line;
  }
  return undefined;
}

function systemFingerprint(block: string) {
  const anchor = isMarkdownTableBlock(block) ? extractTableAnchor(block) : undefined;
  const tag = block.match(/^<([\w:.-]+)\b[^>]*>[\s\S]*<\/\1\s*>$/i)?.[1];
  const lines = extractMeaningfulLines(block);
  const rows = lines.map(line => {
    const scope = anchor && isMarkdownTableRow(line) ? anchor : tag;
    const hash = scope ? lineHash(scope + '\0' + line)
      : line.length < MIN_LINE_HASH_LENGTH ? shortLineHash(line) : lineHash(line);
    return { line, hash };
  });
  const paragraph = hashBlock(block);
  const sorted = anchor ? sortedBlockHash([anchor + '\0', ...lines]) : sortedBlockHash(lines);
  return { block, paragraph, sorted, rows, anchor, tag };
}

/** 重放存活层的生效集。被替换草稿的变化和历史投递记录一同跳过。 */
function activeSystemHashes(layers: readonly TurnLayerSnapshot[]) {
  const active = new Set<string>();
  for (const [index, layer] of layers.entries()) {
    if (index && layer.mode === 'incremental' && layers[index + 1]?.releasePreviousDraftHashes) continue;
    for (const hash of layer.activeSystemDelta?.removed ?? []) active.delete(hash);
    for (const hash of layer.activeSystemDelta?.added ?? layer.addedSystemHashes) active.add(hash);
  }
  return active;
}

/** 只保留含变更行的成对 XML 容器，按原顺序输出。 */
function partialBlock(block: string, selected: Set<string>): string {
  const lines = block.split(/\r?\n/).map(line => line.trim());
  const keep = lines.map(line => selected.has(line));
  const stack: { tag: string; index: number; count: number }[] = [];
  let count = 0;
  for (const [index, line] of lines.entries()) {
    const tag = line.match(/^<(\/?)([\w:.-]+)\b[^>]*>$/);
    if (tag && !line.endsWith('/>')) {
      if (!tag[1]) stack.push({ tag: tag[2]!, index, count });
      else if (stack.at(-1)?.tag === tag[2]) {
        const open = stack.pop()!;
        if (count > open.count) keep[index] = keep[open.index] = true;
      }
    }
    if (keep[index]) count++;
  }
  return lines.filter((_, index) => keep[index]).join('\n');
}

function isBlankChatKey(key: string): boolean {
  return !key || key === '::';
}

function positiveInteger(value: unknown, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.max(1, Math.trunc(parsed));
}

/** 是否为「显式传入的 0」（`null` / `undefined` / 空串 / 布尔不算）。 */
function isExplicitZero(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return false;
  if (typeof value === 'boolean') return false;
  return Number(value) === 0;
}

/** 显式传入的正整数（`>= 1`）；其余一律 `null`。 */
function explicitPositiveInteger(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'boolean') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) return null;
  return Math.max(1, Math.trunc(parsed));
}

/**
 * 归一化防遗忘刷新间隔（回合）。
 *
 * 语义（与旧 API 100% 兼容）：
 * - 显式传入正整数（`20` / `5`）→ 原样返回，照常触发 `<tavern_core_reminder>`；
 * - 未传 / `0` / 非法值 → 返回 `0`，即关闭定期自动重灌；
 * - `fallback` 同样为 `0`（默认值）时不可能凭空开启刷新。
 *
 * 负数、`NaN`、`Infinity`、布尔与空串一律按「未显式传入」处理，绝不抛错。
 */
export function normalizeRefreshInterval(
  value: unknown,
  fallback: number,
): number {
  const explicit = explicitPositiveInteger(value);
  if (explicit !== null) return explicit;
  // 显式传入 0（含 '0'）→ 明确关闭自动刷新，绝不被 fallback 复活。
  if (isExplicitZero(value)) return 0;
  const base = Number(fallback);
  if (!Number.isFinite(base) || base < 1) return 0;
  return Math.max(1, Math.trunc(base));
}

function normalizeInitialNumSteps(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.trunc(parsed);
}

function normalizeStoredHashes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is string => typeof item === 'string' && item.length > 0,
  );
}

/** 兼容读取持久化的对话快照（只保留 user/assistant 与非空正文）。 */
function normalizeDialogue(value: unknown): TurnLayerDialogue[] {
  if (!Array.isArray(value)) return [];
  const result: TurnLayerDialogue[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const entry = item as Record<string, unknown>;
    const role = entry.role === 'assistant' ? 'assistant' : entry.role === 'user' ? 'user' : null;
    if (!role) continue;
    const content = typeof entry.content === 'string' ? entry.content : '';
    if (!content) continue;
    const rawSource = sourceDigest(entry.rawSource);
    const normalized: TurnLayerDialogue = { role, content, ...(rawSource ? { rawSource } : {}) };
    const c = entry.comparison as Partial<TurnLayerDialogue['comparison']> | undefined;
    if (role === 'user' && c?.kind === 'temporary_user_envelope' && c.version === 1 &&
        typeof c.coreDigest === 'string' && /^[a-f0-9]{64}$/i.test(c.coreDigest) &&
        typeof c.coreLength === 'number' && Number.isSafeInteger(c.coreLength) && c.coreLength >= 0) {
      normalized.comparison = { kind: c.kind, version: 1,
        coreDigest: c.coreDigest.toLowerCase(), coreLength: c.coreLength };
    }
    result.push(normalized);
  }
  return result;
}

/**
 * 防御性清洗单个预设条目摘要（只保留 `id` / `name` / `contentHash` 三个字符串）。
 *
 * `id` 与 `contentHash` 都为空时该条目无法参与任何比对，直接丢弃。
 */
function normalizePresetEntry(value: unknown): PresetEntrySummary | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const entry = value as Record<string, unknown>;
  const id = optionalTrimmedString(entry.id) ?? '';
  const name = optionalTrimmedString(entry.name) ?? '';
  const contentHash = optionalTrimmedString(entry.contentHash) ?? '';
  if (!id && !contentHash) return null;
  return { id, name, contentHash };
}

/**
 * 防御性清洗预设快照。
 *
 * 缺失 / 非对象 / 既无预设名又无有效条目时返回 `undefined`（调用方直接省略该
 * 字段），保证旧版 `bridge-state.json`（完全没有该字段）100% 向后兼容。
 */
export function normalizePresetSnapshot(
  value: unknown,
): PresetSnapshot | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const presetName = optionalTrimmedString(raw.presetName) ?? '';
  const entries: PresetEntrySummary[] = [];
  const seenIds = new Set<string>();
  if (Array.isArray(raw.entries)) {
    for (const item of raw.entries) {
      const entry = normalizePresetEntry(item);
      if (!entry) continue;
      if (entry.id) {
        if (seenIds.has(entry.id)) continue;
        seenIds.add(entry.id);
      }
      entries.push(entry);
    }
  }
  if (!presetName && entries.length === 0) return undefined;
  return { presetName, entries };
}

/** 预设快照差异（停用 / 更新 / 新增 / 整套切换）。 */
export interface PresetSnapshotDiff {
  /** 前后两轮的预设名称都非空且不同 → 整套预设被切换。 */
  presetSwitched: boolean;
  /** 上一轮的预设名称（清洗后，可能为空串）。 */
  prevPresetName: string;
  /** 本轮的预设名称（清洗后，可能为空串）。 */
  currPresetName: string;
  /** 上一轮存在、本轮已不存在的条目展示名（按 `name || id`，已去重）。 */
  disabledEntries: string[];
  /** 同一个 `id` 但 `contentHash` 发生变化的条目展示名（已去重）。 */
  modifiedEntries: string[];
  /** 本轮新增（上一轮不存在）的条目展示名（已去重）。 */
  addedEntries: string[];
}

/** 条目展示名：优先 `name`，回退 `id`。 */
function presetEntryLabel(entry: PresetEntrySummary): string {
  const name = String(entry.name ?? '').trim();
  if (name) return name;
  return String(entry.id ?? '').trim();
}

/** 按 `id`（缺 `id` 时回退展示名）建立索引，同键仅保留首个条目。 */
function indexPresetEntries(
  entries: readonly PresetEntrySummary[],
): Map<string, PresetEntrySummary> {
  const index = new Map<string, PresetEntrySummary>();
  for (const entry of entries) {
    const key = presetEntryKey(entry);
    if (!key || index.has(key)) continue;
    index.set(key, entry);
  }
  return index;
}

/** 条目比对键：`id` 优先，缺失时回退展示名。 */
function presetEntryKey(entry: PresetEntrySummary): string {
  const id = String(entry.id ?? '').trim();
  if (id) return `id:${id}`;
  const label = presetEntryLabel(entry);
  return label ? `name:${label}` : '';
}

/**
 * 计算两个预设快照之间的差异（纯函数，供单元测试直接调用）。
 *
 * 判定口径：
 * - `presetSwitched`：双方 `presetName` 非空且不同；
 * - `disabledEntries`：上一轮存在（按 `id`，缺 `id` 时按展示名）但本轮已不存在；
 * - `modifiedEntries`：同一个 `id` 但 `contentHash` 不同；
 * - `addedEntries`：本轮新增的条目。
 */
export function diffPresetSnapshots(
  prev: PresetSnapshot | null | undefined,
  curr: PresetSnapshot | null | undefined,
): PresetSnapshotDiff {
  const previous = normalizePresetSnapshot(prev);
  const current = normalizePresetSnapshot(curr);
  if (!previous || !current) {
    return {
      presetSwitched: false,
      prevPresetName: '',
      currPresetName: '',
      disabledEntries: [],
      modifiedEntries: [],
      addedEntries: [],
    };
  }
  const prevName = String(previous.presetName ?? '').trim();
  const currName = String(current.presetName ?? '').trim();
  const presetSwitched = !!prevName && !!currName && prevName !== currName;
  const prevIndex = indexPresetEntries(previous.entries);
  const currIndex = indexPresetEntries(current.entries);
  const disabledEntries: string[] = [];
  const modifiedEntries: string[] = [];
  const addedEntries: string[] = [];
  const pushUnique = (target: string[], label: string): void => {
    if (!label || target.includes(label)) return;
    target.push(label);
  };
  for (const [key, entry] of prevIndex) {
    const next = currIndex.get(key);
    if (!next) {
      pushUnique(disabledEntries, presetEntryLabel(entry));
      continue;
    }
    if (String(entry.contentHash ?? '') !== String(next.contentHash ?? '')) {
      pushUnique(modifiedEntries, presetEntryLabel(next) || presetEntryLabel(entry));
    }
  }
  for (const [key, entry] of currIndex) {
    if (prevIndex.has(key)) continue;
    pushUnique(addedEntries, presetEntryLabel(entry));
  }
  return {
    presetSwitched,
    prevPresetName: prevName,
    currPresetName: currName,
    disabledEntries,
    modifiedEntries,
    addedEntries,
  };
}

/** 差异是否真的包含任何变化。 */
function presetDiffHasChanges(diff: PresetSnapshotDiff): boolean {
  return (
    diff.presetSwitched ||
    diff.disabledEntries.length > 0 ||
    diff.modifiedEntries.length > 0 ||
    diff.addedEntries.length > 0
  );
}

/**
 * 生成极简中文覆盖声明（每类一行，无变化时为空数组）。
 *
 * 绝不含方位词，也绝不复述预设正文：只声明「哪些旧规则已作废 / 已更新」，
 * 让模型先知道旧内容失效，再读本轮新增的增量内容。
 */
export function buildPresetDeltaLines(diff: PresetSnapshotDiff): string[] {
  const lines: string[] = [];
  if (diff.presetSwitched) {
    lines.push(
      `配置已切换（${diff.prevPresetName} → ${diff.currPresetName}）：原配置独有条款作废，本轮起以当前配置与以下更新内容为准。`,
    );
  }
  if (diff.disabledEntries.length > 0) {
    lines.push(
      `以下规则条目已停用/移除，本轮起不再执行：${diff.disabledEntries.join('、')}`,
    );
  }
  if (diff.modifiedEntries.length > 0) {
    lines.push(
      `以下规则条目已更新，请以本轮最新增量内容为准覆盖此前旧版本：${diff.modifiedEntries.join('、')}`,
    );
  }
  if (diff.addedEntries.length) {
    lines.push('本轮新增或重新启用规则：' + diff.addedEntries.join('、') + '。同名旧版本作废。');
  }
  if (diff.presetSwitched) lines.push('切回曾用配置时，恢复当前配置启用的全部规则。');
  return lines;
}

/**
 * 兼容读取 `turnLayers` 层栈。
 *
 * 旧文件没有该字段时返回 `undefined`（保持旧版扁平哈希语义）；一旦存在，
 * 则严格按 `initialNumSteps` 升序重排并重新编号，保证「存活层并集」可复算。
 */
/** 合法的 `PendingCardActionKind` 取值集合（与共享协议严格一致）。 */
const LAYER_CARD_ACTION_KINDS: ReadonlySet<string> = new Set(['textarea', 'trigger']);

/** 合法的 `PendingCardActionSource` 取值集合（与共享协议严格一致）。 */
const LAYER_CARD_ACTION_SOURCES: ReadonlySet<string> = new Set([
  'input',
  'send_intercept',
  'background_reject',
]);

/**
 * 兼容读取层快照里的 `cardAction`（`!go` 撤回还原用的原始卡片捕获）。
 *
 * 只接受 `kind` / `source` 为合法枚举、`text` 为字符串的完整条目；任何缺失
 * 或脏值一律返回 `undefined`（省略该字段），完全向后兼容旧 `bridge-state.json`。
 */
export function normalizeLayerCardAction(
  value: unknown,
): TurnLayerSnapshot['cardAction'] | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const kind = String(record.kind ?? '').trim();
  if (!LAYER_CARD_ACTION_KINDS.has(kind)) return undefined;
  const source = String(record.source ?? '').trim();
  if (!LAYER_CARD_ACTION_SOURCES.has(source)) return undefined;
  if (typeof record.text !== 'string') return undefined;
  return {
    kind: kind as PendingCardActionKind,
    text: record.text,
    source: source as PendingCardActionSource,
  };
}

const correctionReasons = new Set<DialogueCorrection['reason']>([
  'historical_edit', 'draft_selection', 'history_deletion', 'continue', 'baseline_repair', 'full_sync',
]);

function normalizeCorrections(value: unknown): DialogueCorrection[] {
  const result: DialogueCorrection[] = [];
  if (!Array.isArray(value)) return result;
  for (const item of value) {
    if (!item || !Number.isSafeInteger(item.startIndex) || item.startIndex < 0 ||
        !Number.isSafeInteger(item.deleteCount) || item.deleteCount < 0 ||
        !correctionReasons.has(item.reason) || !Array.isArray(item.insert)) continue;
    const insert = normalizeDialogue(item.insert);
    if (insert.length !== item.insert.length) continue;
    result.push({ startIndex: item.startIndex, deleteCount: item.deleteCount, insert, reason: item.reason });
  }
  return result;
}

function normalizeTurnLayers(value: unknown): TurnLayerSnapshot[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const layers: TurnLayerSnapshot[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const layer = item as Record<string, unknown>;
    const mode = layer.mode === 'incremental' ? 'incremental' : 'full';
    const baseDialogue = normalizeDialogue(layer.baseDialogue);
    const dialogueAdded = normalizeDialogue(layer.dialogueAdded);
    const userInput =
      typeof layer.userInput === 'string' && layer.userInput.length > 0
        ? layer.userInput
        : undefined;
    // Step 11.6：以浏览器上报的原始 chat 游标为准，绝不能再用 baseDialogue
    // 长度反向抬高（否则 1-to-N 插件楼层 / max_context 会互相污染）。
    const rawBefore = Number(layer.stChatLengthBefore);
    const stChatLengthBefore =
      Number.isFinite(rawBefore) && rawBefore >= 0
        ? Math.trunc(rawBefore)
        : baseDialogue.length;
    const rawAfter = Number(layer.stChatLengthAfter);
    // 预设快照：缺失 / 损坏一律省略，100% 兼容旧版 `bridge-state.json`。
    const presetSnapshot = normalizePresetSnapshot(layer.presetSnapshot);
    // `!go` 撤回还原锚点：缺失 / 非法一律省略，绝不污染无法识别的旧数据。
    const cardAction = normalizeLayerCardAction(layer.cardAction);
    // 并行 Swipe 次数：只有合法正整数才保留，避免给无重抽层平白写入
    // `"swipeCount": 0` 污染 `bridge-state.json` 体积。
    const swipeCount = finiteNonNegativeInteger(layer.swipeCount);
    const dialogueCorrections = normalizeCorrections(layer.dialogueCorrections);
    const source = layer.stChatLengthSource;
    layers.push({
      ...(source === 'observed' || source === 'rollback_derived' || source === 'heartbeat' ||
        source === 'estimated' || source === 'unknown' ? { stChatLengthSource: source } : {}),
      ...(layer.releasePreviousDraftHashes === true ? { releasePreviousDraftHashes: true } : {}),
      ...(dialogueCorrections.length ? { dialogueCorrections } : {}),
      initialNumSteps: finiteNonNegativeInteger(layer.initialNumSteps),
      turnNumber: 0,
      mode,
      addedSystemHashes: normalizeStoredHashes(layer.addedSystemHashes),
      ...(layer.activeSystemDelta && typeof layer.activeSystemDelta === 'object' &&
          'added' in layer.activeSystemDelta && 'removed' in layer.activeSystemDelta ? {
        activeSystemDelta: {
          added: normalizeStoredHashes(layer.activeSystemDelta.added),
          removed: normalizeStoredHashes(layer.activeSystemDelta.removed),
        },
      } : {}),
      baseDialogue,
      dialogueAdded,
      stChatLengthBefore,
      stChatLengthAfter:
        Number.isFinite(rawAfter) && rawAfter >= stChatLengthBefore
          ? Math.trunc(rawAfter)
          : stChatLengthBefore + 2,
      ...(userInput ? { userInput } : {}),
      ...(presetSnapshot ? { presetSnapshot } : {}),
      ...(cardAction ? { cardAction } : {}),
      ...(swipeCount > 0 ? { swipeCount } : {}),
    });
  }
  return layers.length > 0 ? renumberLayers(layers) : [];
}

/** 按 `initialNumSteps` 升序重排并写入 1-based `turnNumber`。 */
export function renumberLayers(
  layers: readonly TurnLayerSnapshot[],
): TurnLayerSnapshot[] {
  return [...layers]
    .sort((left, right) => left.initialNumSteps - right.initialNumSteps)
    .map((layer, index) => ({ ...layer, turnNumber: index + 1 }));
}

/** 存活层 `addedSystemHashes` 的去重并集（旧→新顺序，保持稳定）。 */
export function unionLayerHashes(
  layers: readonly TurnLayerSnapshot[],
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const [index, layer] of layers.entries()) {
    if (index > 0 && layer.mode === 'incremental' && layers[index + 1]?.releasePreviousDraftHashes) continue;
    for (const hash of layer.addedSystemHashes) {
      if (!hash || seen.has(hash)) continue;
      seen.add(hash);
      result.push(hash);
    }
  }
  return result;
}

/**
 * 重建某一层栈的**完整**对话历史（不截断到 6 条）。
 *
 * 按层回放基础对话、历史修正和本轮新增对话。
 * 因为每层只存增量，`bridge-state.json` 体积随回合数线性增长（O(N)）。
 */
export function buildLayerHistory(
  layers: readonly TurnLayerSnapshot[],
): TurnLayerDialogue[] {
  const ordered = renumberLayers(layers);
  const history: TurnLayerDialogue[] = [];
  for (const layer of ordered) {
    for (const entry of layer.baseDialogue) history.push(entry);
    for (const patch of layer.dialogueCorrections ?? []) {
      const { startIndex, deleteCount, insert } = patch;
      if (!Number.isSafeInteger(startIndex) || startIndex < 0 ||
          !Number.isSafeInteger(deleteCount) || deleteCount < 0 ||
          startIndex + deleteCount > history.length || !Array.isArray(insert)) continue;
      if (deleteCount === insert.length) {
        for (const [i, item] of insert.entries()) history[startIndex + i] = item;
      } else {
        const tail = history.slice(startIndex + deleteCount);
        history.length = startIndex;
        for (const item of insert) history.push(item);
        for (const item of tail) history.push(item);
      }
    }
    for (const entry of layer.dialogueAdded) history.push(entry);
  }
  // Keep physical metadata on persisted layers. The rendered replay view
  // exposes it for alignment without spreading it into prompt messages.
  return history.map(entry => {
    if (!entry.rawSource) return entry;
    const { rawSource, ...rendered } = entry;
    return Object.defineProperty(rendered, 'rawSource', { value: rawSource, enumerable: false });
  });
}

/**
 * 计算本轮层栈回退计划（纯函数，`/prepare` 与 diff 引擎共用）。
 *
 * 弹出规则：`initialNumSteps > 0` 时，凡 `layer.initialNumSteps >= 当前步数`
 * 的层都属于被回退的分支后缀。回退到第 1 层（首个对话层）时全部弹出，
 * 上层的 `full` 角色卡随之重建。
 */
export function computeTurnRollback(
  layers: readonly TurnLayerSnapshot[] | undefined | null,
  initialNumSteps: number,
): TurnRollbackPlan {
  const all = Array.isArray(layers) ? renumberLayers(layers) : [];
  const current = normalizeInitialNumSteps(initialNumSteps);
  if (all.length === 0 || current <= 0) {
    return { poppedLayers: [], survivingLayers: all, rollbackToChatLength: null };
  }

  const poppedLayers = all.filter((layer) => layer.initialNumSteps >= current);
  if (poppedLayers.length === 0) {
    return { poppedLayers: [], survivingLayers: all, rollbackToChatLength: null };
  }

  const survivingLayers = all.filter((layer) => layer.initialNumSteps < current);
  const firstPopped = poppedLayers[0];
  const lastSurvivor = survivingLayers[survivingLayers.length - 1];
  // Step 11.6：回退目标必须是「最早被弹出层开始前」浏览器上报的真实
  // `context.chat.length` 游标。它天然包含了存活层期间插件追加的全部
  // 1-to-N 楼层（数据库召回等），绝不能退化为 `lastSurvivor.stChatLengthAfter`。
  //
  // P0-1：**0 绝不是合法观测游标**。旧版升级时 buildLegacyBaseLayer() 合成的占位层
  // 只有哈希锚点、没有真实楼层游标（硬写 0）。若把 0 当作权威游标往下发，前端会
  // 直接 chat.splice(0) 清空含开场白在内的整条聊天并落盘，用户全部对话永久丢失。
  // 因此只有 > 0 的游标才算有效观测值。
  const checkpoint = Number(firstPopped?.stChatLengthBefore);
  const survivorFallback = Number(lastSurvivor?.stChatLengthAfter);
  const target =
    Number.isFinite(checkpoint) && checkpoint > 0
      ? Math.trunc(checkpoint)
      : Number.isFinite(survivorFallback) && survivorFallback > 0
        ? Math.trunc(survivorFallback)
        : null;
  return {
    poppedLayers,
    survivingLayers,
    // 两者均无有效观测游标时返回 null（不截断），回退只作用于层栈与提示词。
    rollbackToChatLength: target === null ? null : Math.max(0, target),
  };
}

/* ------------------------------------------------------------------ *
 * Step 12A：`!sync` / `!retry` 纯函数
 * ------------------------------------------------------------------ */

/**
 * `!sync`：标记下一轮强制全量重同步（纯函数，不修改入参）。
 *
 * **关键不变量**：完整保留 `turnLayers` 的每一层及其回退游标（`initialNumSteps`、
 * `stChatLengthBefore/After`、`baseDialogue`、`dialogueAdded`、`userInput` 等），
 * 只清空顶层 `injectedSystemHashes` 与各层 `addedSystemHashes`，使下一轮 full
 * 重新注入最新预设/角色卡/世界书。绝不清空/截断层栈，否则会破坏既有楼层锚点。
 */
export function markConversationForceSync(
  existingState: ConversationBridgeState | undefined,
  nowIso?: string,
): ConversationBridgeState | undefined {
  if (!existingState) return undefined;
  const layers = Array.isArray(existingState.turnLayers)
    ? existingState.turnLayers.map((layer) => ({
        ...layer,
        addedSystemHashes: [],
        activeSystemDelta: undefined,
      }))
    : undefined;
  return {
    ...existingState,
    injectedSystemHashes: [],
    turnsSinceRefresh: 0,
    forceFullNextTurn: true,
    ...(layers !== undefined ? { turnLayers: layers } : {}),
    updatedAt:
      typeof nowIso === 'string' && nowIso.length > 0
        ? nowIso
        : new Date().toISOString(),
  };
}

/** `!retry` 目标解析成功结果。 */
export interface RetryTargetSuccess {
  ok: true;
  /** 被重抽轮的原用户台词（已转义，绝不包含 `"!retry"`）。 */
  userInput: string;
  /** 酒馆应截断到的原始 `context.chat.length`。 */
  rollbackToChatLength: number;
  /** 需要弹出的层数（场景 A 为被撤回的后缀，场景 B 固定为 1）。 */
  poppedLayersCount: number;
  /** 计算层回退时使用的步数（场景 A 为当前步数，场景 B 为栈顶旧层步数）。 */
  effectiveRollbackSteps: number;
  /** 被重抽层的 1-based 层号（诊断用）。 */
  retriedTurnNumber: number;
}

/** `!retry` 目标解析结果。 */
export type RetryTargetResult =
  | RetryTargetSuccess
  | { ok: false; reason: 'no_previous_turn' };

/** 提取层内用户输入：优先 `userInput`，否则取最后一条 user 对话。 */
function extractLayerUserInput(layer: TurnLayerSnapshot): string | undefined {
  const direct =
    typeof layer.userInput === 'string' ? layer.userInput.trim() : '';
  if (direct) return direct;
  const dialogue = Array.isArray(layer.dialogueAdded) ? layer.dialogueAdded : [];
  for (let index = dialogue.length - 1; index >= 0; index -= 1) {
    const entry = dialogue[index];
    if (!entry || entry.role !== 'user') continue;
    const content = String(entry.content ?? '').trim();
    if (content) return content;
  }
  return undefined;
}

function nonNegativeChatLength(value: unknown): number {
  const raw = Number(value);
  if (!Number.isFinite(raw) || raw < 0) return 0;
  return Math.trunc(raw);
}

/**
 * 解析 `!retry` 的重抽目标（纯函数）。
 *
 * - 场景 A：用户已在 Antigravity 点过撤回，`computeTurnRollback` 会弹出后缀层，
 *   目标即最早被弹出的那一轮，回退游标取该层 `stChatLengthBefore`；
 * - 场景 B：用户未撤回、直接在新楼层输入 `!retry`，目标为栈顶最近一轮；
 *   此时 `effectiveRollbackSteps = topLayer.initialNumSteps`，让新生成轮次能
 *   干净替换旧栈顶层（若是第 1 层被重抽则自动回落 full 模式）；
 * - 场景 C：无历史层或提取不到非空用户台词 → `no_previous_turn`。
 */
export function resolveRetryTarget(
  existingState: ConversationBridgeState | undefined,
  currentInitialNumSteps: number,
): RetryTargetResult {
  const layers = Array.isArray(existingState?.turnLayers)
    ? renumberLayers(existingState.turnLayers)
    : [];
  if (layers.length === 0) {
    return { ok: false, reason: 'no_previous_turn' };
  }

  const current = normalizeInitialNumSteps(currentInitialNumSteps);
  const plan = computeTurnRollback(layers, current);

  // 场景 A：先手动撤回，再发 !retry。
  if (plan.poppedLayers.length > 0) {
    const target = plan.poppedLayers[0];
    if (!target) return { ok: false, reason: 'no_previous_turn' };
    const userInput = extractLayerUserInput(target);
    if (!userInput) return { ok: false, reason: 'no_previous_turn' };
    return {
      ok: true,
      userInput,
      rollbackToChatLength: nonNegativeChatLength(target.stChatLengthBefore),
      poppedLayersCount: plan.poppedLayers.length,
      effectiveRollbackSteps: current,
      retriedTurnNumber: target.turnNumber,
    };
  }

  // 场景 B：未撤回，直接重抽栈顶最近一轮。
  const target = layers[layers.length - 1];
  if (!target) return { ok: false, reason: 'no_previous_turn' };
  const userInput = extractLayerUserInput(target);
  if (!userInput) return { ok: false, reason: 'no_previous_turn' };
  const effectiveRollbackSteps = normalizeInitialNumSteps(target.initialNumSteps);
  return {
    ok: true,
    userInput,
    rollbackToChatLength: nonNegativeChatLength(target.stChatLengthBefore),
    poppedLayersCount: 1,
    effectiveRollbackSteps:
      effectiveRollbackSteps > 0 ? effectiveRollbackSteps : current,
    retriedTurnNumber: target.turnNumber,
  };
}

/** 比较用归一化：折叠空白并裁剪首尾空白。 */
function normalizeForDialogueCompare(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/**
 * 常见「非剧情正文」成对标签块（思维链 / 面板 / 选项 / 状态栏 / 变量分析）。
 *
 * 口径来自真实「图灵 + NAI」形态：期望回复（ACP 原始输出）含
 * `<build>` / `<time>` / `<now_plot>` / `<UpdateVariable><Analysis>` /
 * `<critique>` / `<choices>`，而酒馆正则清洗后的历史只剥掉
 * `<build>` / `<Analysis>` / `<critique>` / `<choices>`，正文与
 * `<time>` / `<now_plot>` / `<JSONPatch>` 原样保留。
 *
 * `analysis` 大小写不敏感（正则带 `i`）：同时覆盖 `<Analysis>` 与
 * `<analysis>`，避免「变量分析块只在历史侧被剥离」造成每轮假分叉。
 */
const NON_STORY_XML_BLOCK_TAGS =
  'build|thinking|thought|critique|choices|status|analysis|details|summary';

/**
 * 剥离常见的思考 / 面板 XML 块后再做空白归一化。
 *
 * 酒馆预设正则经常在发送前移除 `<build>` / `<critique>` / `<choices>` /
 * `<status>` / `<Analysis>` 等中间块，使同一楼层在提示词里只剩正文。层栈
 * 保留的是原始全文，两者直接比对会误判分叉；剥离后再比才能对齐。
 */
export function stripNonStoryXmlBlocks(value: string): string {
  const source = typeof value === 'string' ? value : '';
  const tags = new RegExp('<(/?)(' + NON_STORY_XML_BLOCK_TAGS + ')\\b[^>]*>', 'gi');
  const stack: string[] = [];
  let cursor = 0;
  let start = 0;
  let output = '';
  for (const match of source.matchAll(tags)) {
    const name = match[2]!.toLowerCase();
    if (!match[1]) {
      if (match[0].endsWith('/>')) continue;
      if (!stack.length) start = match.index!;
      stack.push(name);
    } else if (stack.at(-1) === name) {
      stack.pop();
      if (stack.length) continue;
      const end = match.index! + match[0].length;
      // 展示容器可能嵌套实际状态变更，保守保留整个容器。
      if (/<(?:UpdateVariable|tableEdit)\b/i.test(source.slice(start, end))) continue;
      output += source.slice(cursor, start) + ' ';
      cursor = end;
    }
  }
  return normalizeForDialogueCompare(output + source.slice(cursor));
}

/**
 * 两段核心 / 全文的「前缀或子串」容忍匹配。
 *
 * @param minShorterLength 较短者最小长度；双方都有 `<User_Input>` 核心时传 0，
 *   仅一方有核心、与另一方全文比对时传 8（避免一句话里的短词误命中）。
 */
function coreMatchesOther(
  core: string,
  other: string,
  minShorterLength = 0,
): boolean {
  if (!core || !other) return false;
  if (core === other) return true;
  const [shorter, longer] = core.length <= other.length ? [core, other] : [other, core];
  if (shorter.length < minShorterLength) return false;
  if (shorter.length / longer.length < 0.85) return false;
  return longer.startsWith(shorter) || longer.includes(shorter);
}

/** 仅容忍可识别的展示清洗，正文前后增加剧情仍是编辑。 */
export function dialogueContentMatches(left: string, right: string): boolean {
  if (left === right) return true;
  const a = normalizeForDialogueCompare(left);
  const b = normalizeForDialogueCompare(right);
  if (a === b) return true;
  if (!a || !b) return false;
  const strippedA = stripNonStoryXmlBlocks(a);
  const strippedB = stripNonStoryXmlBlocks(b);
  if (strippedA && (strippedA === strippedB ||
      ((a !== strippedA || b !== strippedB) &&
        strippedA.replace(/\s/g, '') === strippedB.replace(/\s/g, '')))) return true;
  if (/<(?:UpdateVariable|tableEdit)\b/i.test(a) || /<(?:UpdateVariable|tableEdit)\b/i.test(b)) return false;
  const coreA = extractUserInputTagCore(a);
  const coreB = extractUserInputTagCore(b);
  if (coreA && coreB) return coreA === coreB;
  if (coreA || coreB) return coreMatchesOther((coreA ?? coreB)!, coreA ? b : a, 8);
  return false;
}

const recallTags = new Set(['recall', 'supplement', 'nai']);
const auxiliaryTags = new Set(['advice_output_boundary', 'crisis_content', 'narrative_mechanics',
  'research_execution', 'tech_info']);
const protectedState = /<\/?(?:UpdateVariable|tableEdit)\b/i;

/** 只移除正文两侧完整的顶级容器。扫描失败时保留整条消息。 */
function envelopeCore(text: string, verifiedSource = false): string | undefined {
  if (!text.includes('<') || protectedState.test(text)) return;
  const stack: string[] = [];
  let start = 0;
  let left = 0;
  let right = text.length;
  let bodyStart = 0;
  let explicit = false;
  let wrapped = false;
  const tag = /<(\/?)([a-zA-Z_][\w:.-]*)(?:\s[^<>]*)?\/?>/y;
  for (let i = 0; i < text.length;) {
    if (text[i++] !== '<') continue;
    tag.lastIndex = i - 1;
    const m = tag.exec(text);
    if (!m) {
      if (/[a-zA-Z_/]/.test(text[i] ?? '')) return;
      continue;
    }
    i = tag.lastIndex;
    const name = m[2]!;
    if (!m[1]) {
      if (m[0].endsWith('/>')) continue;
      if (stack.length >= 128) return;
      if (!stack.length) start = m.index;
      stack.push(name);
      continue;
    }
    if (stack.pop() !== name || m[0] !== '</' + name + '>') return;
    if (stack.length || (!recallTags.has(name) && !auxiliaryTags.has(name))) continue;
    wrapped = true;
    explicit ||= recallTags.has(name);
    if (right !== text.length) {
      if (text.slice(left, start).trim()) return;
    } else if (text.slice(left, start).trim()) {
      bodyStart = left;
      right = start;
    }
    left = i;
  }
  if (stack.length || !wrapped || (!verifiedSource && !explicit)) return;
  if (right < text.length && text.slice(left).trim()) return;
  // 后置容器之前的正文起点由首个非空片段确定。
  const body = right < text.length ? text.slice(bodyStart, right) : text.slice(left);
  const core = body.trim();
  const tagged = /^<user_input>([^<]*)<\/user_input>$/i.exec(core);
  return (tagged ? tagged[1]!.trim() : core) || undefined;
}

function userEntry(content: string, turn?: PreparedTurn): TurnLayerDialogue {
  const entry: TurnLayerDialogue = { role: 'user', content };
  const hint = turn?.rawCurrentUserHint;
  const raw = turn?.rawCurrentInput;
  // Only the selected current slot may inherit its physical identity. An
  // expanded tail selected by similarity alone can belong to a different turn.
  const selected = raw && escapeTavernTags(raw) === content;
  if (selected && turn?.rawSourceUserHint && (!hint || raw === turn.currentInput.trim())) {
    entry.rawSource = turn.rawSourceUserHint;
  }
  if (raw && !hint) return entry;
  const source = selected ? raw : content;
  const core = envelopeCore(source, !!hint);
  if (!core || (hint && hashExactText(core) !== hint.trimmedDigest)) return entry;
  if (selected && hint) entry.rawSource = hint;
  const stored = escapeTavernTags(core);
  entry.comparison = { kind: 'temporary_user_envelope', version: 1,
    coreLength: stored.length, coreDigest: hashExactText(stored) };
  return entry;
}

export function dialogueEntriesMatch(expected?: TurnLayerDialogue, actual?: TurnLayerDialogue): boolean {
  if (!expected || !actual || expected.role !== actual.role) return false;
  if (dialogueContentMatches(expected.content, actual.content)) return true;
  if (expected.role !== 'user' || protectedState.test(expected.content) || protectedState.test(actual.content)) return false;
  const core = actual.content.trim();
  const comparison = expected.comparison;
  if (comparison?.kind === 'temporary_user_envelope') {
    return core.length === comparison.coreLength && hashExactText(core) === comparison.coreDigest;
  }
  return !!core && envelopeCore(expected.content) === core;
}

type History = readonly TurnLayerDialogue[];

function exactEntry(a: TurnLayerDialogue, b: TurnLayerDialogue): boolean {
  return a.role === b.role && a.content === b.content;
}

export function detectCorruptedFixedPrefixDuplication(history: History, length: number): boolean {
  if (!Number.isInteger(length) || length < 2 || history.length < 2 * length) return false;
  const prefix = history.slice(0, length);
  const texts = prefix.map(entry => entry.content.trim());
  const distinctive = texts.some(text => text.length >= 16)
    || texts.reduce((sum, text) => sum + text.length, 0) >= 24;
  // 短协议标记也可能来自旧预设。普通短句自然重复不能证明基线污染。
  const handshake = prefix[0]?.role === 'user' && prefix[1]?.role === 'assistant'
    && /握手|\bhandshake\b/i.test(texts[0]!) && /回执|\back\b/i.test(texts[1]!);
  const compactMarkers = texts.every(text => /^[A-Z][A-Z0-9_]*$/.test(text));
  if (!distinctive && !handshake && !compactMarkers) return false;
  for (let i = length; i <= history.length - length; i++) {
    if (prefix.every((entry, j) => exactEntry(entry, history[i + j]!))) return true;
  }
  return false;
}

// 只接受完整历史的唯一子序列映射。相邻同文导致槽位歧义时交回常规对齐。
function verifiedTailRepair(history: History, actual: History, turn?: PreparedTurn): DialogueCorrection[] {
  if (!turn?.hasVerifiedHints || history.length <= actual.length) return [];
  const raw = alignmentOptions(turn).rawChatWindowHint;
  if (raw && raw.rawChatLength > actual.length - turn.fixedPrefixLength) return [];
  // prepareTurn 只把与 in_chat 提示摘要吻合且已移除的原文放入这两个数组。
  const verified = new Set([...turn.tailBeforeInput, ...turn.tailAfterInput]
    .flatMap(t => [hashExactText(t), hashExactText(t.trim())]));
  if (!verified.size) return [];
  const kept: number[] = [];
  const patches: DialogueCorrection[] = [];
  for (const [i, entry] of history.entries()) {
    const next = actual[kept.length];
    if (next && dialogueEntriesMatch(entry, next)) kept.push(i);
    else if (i >= turn.fixedPrefixLength && entry.role === 'user' && verified.has(hashExactText(entry.content))) {
      patches.push({ startIndex: i, deleteCount: 1, insert: [], reason: 'baseline_repair' });
    } else return [];
  }
  if (kept.length !== actual.length) return [];
  let i = history.length;
  for (let j = actual.length - 1; j >= 0; j--) {
    while (i && !dialogueEntriesMatch(history[i - 1]!, actual[j]!)) i--;
    if (--i !== kept[j]) return [];
  }
  return patches.reverse();
}

export interface AlignDialogueOptions {
  fixedPrefixLength?: number;
  rawChatWindowHint?: RawChatWindowHint;
}

type Range = { start: number; end: number };
type Mapping = Array<number | null>;

/** 小窗口用有界编辑距离对齐，首部允许滑出。大窗口先锁定两端，避免分配整张矩阵。 */
function mapWindow(pool: number[], body: History, expected: History): Mapping {
  const n = pool.length;
  const m = body.length;
  const matches = (i: number, j: number) => dialogueEntriesMatch(expected[pool[i]!], body[j]);
  const offset = Math.max(0, n - m);
  let best = offset;
  let score = -1;
  let hits = 0;
  const budget = 250_000;
  let remaining = Math.max(budget, n + m);
  for (let s = offset; s >= 0 && remaining > 0; s--) {
    let count = 0;
    let roles = 0;
    for (let j = Math.min(n, m) - 1; j >= 0; j--) {
      if (roles + count + 2 * (j + 1) <= score) break;
      remaining--;
      if (expected[pool[s + j]!]!.role === body[j]!.role) {
        roles++;
        if (matches(s + j, j)) count++;
      }
    }
    if (roles + count > score) {
      score = roles + count;
      hits = count;
      best = s;
    }
    if (count === m || !n) break;
  }
  const result: Mapping = body.map((_, j) => pool[best + j] ?? null);
  if (!n || !m || hits === m) return result;
  let a = n;
  let b = m;
  const candidate: Mapping = Array(m).fill(null);
  let count = 0;
  while (a && b && matches(a - 1, b - 1)) {
    candidate[--b] = pool[--a]!;
    count++;
  }
  let left = 0;
  while (left < a && left < b && matches(left, left)) {
    candidate[left] = pool[left]!;
    left++;
    count++;
  }
  const rows = b - left;
  const cols = a - left;
  if (rows && cols && rows * cols <= budget) {
    const width = cols + 1;
    const moves = new Uint8Array((rows + 1) * width);
    const cost = new Int32Array(width);
    // 可见窗口常因删楼缩短。跳过旧楼比插入新楼便宜，角色冲突比两者之和更贵。
    const skipCost = 1;
    const insertCost = 4;
    for (let i = 1; i <= cols; i++) cost[i] = left ? i * skipCost : 0;
    for (let j = 1; j <= rows; j++) {
      let diagonal = cost[0]!;
      cost[0] = j * insertCost;
      for (let i = 1; i <= cols; i++) {
        const up = cost[i]!;
        const same = matches(left + i - 1, left + j - 1);
        const sameRole = expected[pool[left + i - 1]!]!.role === body[left + j - 1]!.role;
        const replace = diagonal + (same ? 0 : sameRole ? 2 : 7);
        const skip = cost[i - 1]! + skipCost;
        const insert = up + insertCost;
        cost[i] = Math.min(replace, skip, insert);
        moves[j * width + i] = cost[i] === replace ? 1 : cost[i] === skip ? 2 : 3;
        diagonal = up;
      }
    }
    while (a > left && b > left) {
      const move = moves[(b - left) * width + a - left];
      if (move === 2) a--;
      else if (move === 3) b--;
      else {
        candidate[--b] = pool[--a]!;
        if (matches(a, b)) count++;
      }
    }
  } else {
    while (a > left && b > left) {
      candidate[--b] = pool[--a]!;
      if (matches(a, b)) count++;
    }
  }
  const conflicts = (mapping: Mapping) => mapping.reduce<number>((sum, index, j) =>
    sum + Number(index !== null && expected[index]!.role !== body[j]!.role), 0);
  const delta = conflicts(candidate) - conflicts(result);
  return delta < 0 || (delta === 0 && count > hits) ? candidate : result;
}

/** Match one ordered stream of visible rows and gaps against the bounded raw suffix.
 * Prefix/suffix scores identify slots forced in every optimal alignment. */
function rawSurvivors(expected: History, actual: History, mapping: Mapping, pool: number[],
  hint: RawChatWindowHint, prefix: number, windowLength: number) {
  const recent = hint.recentDigests;
  const n = recent.length;
  const width = n + 1;
  const survivors = new Set<number>();
  const replacements = new Map<number, SourceDigest>();
  const matchesRaw = (a: SourceDigest, b: SourceDigest) =>
    a.trimmedDigest === b.trimmedDigest ||
    (a.normalizedDigest ?? a.trimmedDigest) === (b.normalizedDigest ?? b.trimmedDigest);
  const rows: Array<{ i: number; j: number }> = [];
  let k = 0;
  for (let j = prefix; j < windowLength; j++) {
    const i = mapping[j];
    if (i == null) {
      rows.push({ i: -1, j });
      continue;
    }
    while (k < pool.length && pool[k]! < i) rows.push({ i: pool[k++]!, j: -1 });
    rows.push({ i, j });
    k++;
  }
  while (k < pool.length) rows.push({ i: pool[k++]!, j: -1 });

  // Maximize visible anchors first, then direct evidence over inferred edits,
  // then gaps. A rendered envelope digest alone is not a physical identity.
  const weights = rows.map(({ i, j }) => {
    const old = expected[i];
    const current = actual[j];
    const entry = current ?? old!;
    const edited = old && current && !dialogueEntriesMatch(old, current);
    const canReuse = old && old.role === entry.role && (!edited ||
      (!protectedState.test(old.content) && !protectedState.test(entry.content)));
    const source = current?.rawSource ?? (canReuse ? old.rawSource : undefined);
    const physical = (r: typeof recent[number]) => r.role === entry.role && source &&
      (source.exactDigest === r.exactDigest || matchesRaw(source, r));
    const usePhysical = !edited && source && recent.some(physical);
    const digest = usePhysical ? undefined : digestText(entry.content.trim());
    const previous = edited && canReuse && !source ? digestText(old.content.trim()) : undefined;
    return recent.map(r => {
      if (r.role !== entry.role) return 0;
      const direct = digest ? matchesRaw(digest, r) : physical(r);
      if (direct) return current ? width * width + width : 1;
      if (edited && (physical(r) || (previous && matchesRaw(previous, r)))) return width * width;
      return 0;
    });
  });
  const forward = new Int32Array((rows.length + 1) * width);
  for (let t = 0; t < rows.length; t++) {
    const base = t * width;
    for (let r = 0; r < n; r++) {
      forward[base + width + r + 1] = Math.max(forward[base + r + 1]!,
        forward[base + width + r]!, forward[base + r]! + weights[t]![r]!);
    }
  }
  const best = forward[rows.length * width + n]!;
  let suffix = new Int32Array(width);
  let rawAnchorCount = 0;
  let ambiguousRawMatches = 0;
  let firstRecent = -1;
  for (let t = rows.length - 1; t >= 0; t--) {
    const { i, j } = rows[t]!;
    const base = t * width;
    const next = new Int32Array(width);
    let slot = -1;
    let optional = forward[base + n] === best;
    let ambiguous = false;
    for (let r = n - 1; r >= 0; r--) {
      const weight = weights[t]![r]!;
      const take = weight + suffix[r + 1]!;
      next[r] = Math.max(next[r + 1]!, suffix[r]!, take);
      if (forward[base + r]! + suffix[r]! === best) optional = true;
      if (weight && forward[base + r]! + take === best) {
        if (slot >= 0) ambiguous = true;
        slot = r;
      }
    }
    suffix = next;
    if (slot < 0) continue;
    if (optional || ambiguous) {
      ambiguousRawMatches++;
      continue;
    }
    if (slot === 0) firstRecent = t;
    if (j < 0) survivors.add(i);
    else {
      rawAnchorCount++;
      if (i >= 0 && !dialogueEntriesMatch(expected[i], actual[j]) &&
          !protectedState.test(expected[i]!.content) && !protectedState.test(actual[j]!.content)) {
        const old = expected[i]!;
        const raw = recent[slot]!;
        const priorDigest = old.rawSource ?? digestText(old.content.trim());
        if (old.role === raw.role && matchesRaw(priorDigest, raw)) {
          const identity = old.rawSource ?? sourceDigest(raw);
          if (identity) replacements.set(i, identity);
        }
      }
    }
  }
  // chatIndex includes system rows. Only infer gaps before a proven suffix
  // boundary, and never exceed the remaining physical history capacity.
  const mappedVisible = rows.filter(r => r.i >= 0 && r.j >= 0).length;
  let older = Math.max(0, Math.min(hint.rawChatLength - n,
    hint.rawChatLength - mappedVisible - survivors.size));
  for (let t = firstRecent - 1; t >= 0 && older > 0; t--) {
    const { i, j } = rows[t]!;
    if (j >= 0) continue;
    survivors.add(i);
    older--;
  }
  return { survivors, replacements, rawAnchorCount, ambiguousRawMatches };
}

export function alignDialogue(expected: History, actual: History, appended = 0, options: AlignDialogueOptions = {}) {
  const windowLength = Math.max(0, actual.length - appended);
  let p = 0;
  while (p < Math.min(options.fixedPrefixLength ?? 0, windowLength) &&
      dialogueEntriesMatch(expected[p], actual[p])) p++;
  const body = actual.slice(p, windowLength);
  const rest = expected.slice(p);
  const hidden = body.length > 0 && body.every(m => m.role === 'assistant') &&
    rest.some(m => m.role === 'user') && (!p || rest.some(m => m.role === 'assistant'));
  const pool = rest.map((_, i) => i + p).filter(i => !hidden || expected[i]!.role === 'assistant');
  const alignedIndices: Mapping = Array.from({ length: p }, (_, i) => i);
  const mapped = mapWindow(pool, body, expected);
  for (const i of mapped) alignedIndices.push(i);
  while (alignedIndices.length < actual.length) alignedIndices.push(null);
  const indices = alignedIndices.filter((i): i is number => i !== null);
  const evictedRanges: Range[] = [];
  const deletedRanges: Range[] = [];
  const edits: Array<{ actualIndex: number; expectedIndex: number }> = [];
  const insertions: Array<{ actualIndex: number; beforeExpectedIndex: number }> = [];
  let matchedCount = 0;
  let firstMismatch = -1;
  let change = expected.length;
  const mark = (i: number, j: number) => {
    change = Math.min(change, i);
    if (firstMismatch < 0 || j < firstMismatch) firstMismatch = j;
  };
  let before = expected.length;
  for (let j = actual.length - 1; j >= 0; j--) {
    const i = alignedIndices[j];
    if (i == null) {
      insertions.push({ actualIndex: j, beforeExpectedIndex: before });
      mark(before, j);
    } else {
      before = i;
      if (dialogueEntriesMatch(expected[i], actual[j])) matchedCount++;
      else {
        edits.push({ actualIndex: j, expectedIndex: i });
        mark(i, j);
      }
    }
  }
  edits.reverse();
  insertions.reverse();
  // 完整原始窗口可以证明被隐藏的玩家楼已物理删除；部分窗口不能据此删楼。
  const hint = options.rawChatWindowHint;
  const physical = hidden && hint && hint.rawChatLength === hint.recentDigests.length
    ? rest.map((_, i) => i + p) : pool;
  const raw = hint
    ? rawSurvivors(expected, actual, alignedIndices, physical, hint, p, windowLength) : undefined;
  const survivors = raw?.survivors;
  let j = p;
  let head = true;
  for (const i of physical) {
    while (j < windowLength && alignedIndices[j] === null) j++;
    if (alignedIndices[j] === i) {
      j++;
      head = false;
      continue;
    }
    if (hidden && expected[i]!.role === 'user' && survivors?.has(i)) continue;
    const evicted = survivors ? survivors.has(i) : head && j < windowLength;
    const ranges = evicted ? evictedRanges : deletedRanges;
    if (!evicted) mark(i, j);
    const last = ranges.at(-1);
    if (last?.end === i) last.end++;
    else ranges.push({ start: i, end: i + 1 });
  }
  const deletion = deletedRanges.length > 0;
  // 隐藏投影按存活助手槽位折算，不能把已经计入物理历史的用户再算一次。
  const depth = hidden ? pool.filter(i => i >= change).length * 2 : expected.length - change;
  const divergenceDepth = !expected.length || firstMismatch < 0 ? 0 : Math.max(1, depth);
  const syncMismatch = deletion && firstMismatch === actual.length
    ? Math.max(p, actual.length - 2) : firstMismatch;
  const projection: 'hidden_user' | 'normal' = hidden ? 'hidden_user' : 'normal';
  const alignmentKind = hidden ? 'hidden_user' : deletion ? 'deletion' : evictedRanges.length ? 'window' : 'full';
  return { expectedStart: indices[0] ?? expected.length, matchedCount, firstMismatch, alignmentKind,
    divergenceDepth, syncMismatch, deletion, indices, alignedIndices, fixedPrefixLength: p, projection,
    evictedRanges, deletedRanges, edits, insertions, rawReplacements: raw?.replacements,
    rawCounts: {
      rawAnchorCount: raw?.rawAnchorCount ?? 0,
      rawSurvivorCount: survivors?.size ?? 0,
      ambiguousRawMatches: raw?.ambiguousRawMatches ?? 0,
      evictedCount: evictedRanges.reduce((sum, r) => sum + r.end - r.start, 0),
      deletedCount: deletedRanges.reduce((sum, r) => sum + r.end - r.start, 0),
      editedCount: edits.length,
    } };
}

export type DialogueAlignment = ReturnType<typeof alignDialogue>;

export function findDialogueDivergence(expected?: History | null, actual?: History | null): number {
  return alignDialogue(expected ?? [], actual ?? []).syncMismatch;
}

export function computeDialogueDivergenceDepth(expected?: History | null, actual?: History | null): number {
  return alignDialogue(expected ?? [], actual ?? []).divergenceDepth;
}

function historyCorrections(actual: History, alignment: DialogueAlignment,
  reason: DialogueCorrection['reason']): DialogueCorrection[] {
  const patches = new Map<number, DialogueCorrection>();
  const entryAt = (j: number) => {
    const entry = actual[j]!;
    return entry.role === 'user' ? userEntry(entry.content) : entry;
  };
  for (const { start, end } of alignment.deletedRanges) {
    patches.set(start, { startIndex: start, deleteCount: end - start, insert: [],
      reason: reason === 'baseline_repair' ? reason : 'history_deletion' });
  }
  for (const { expectedIndex, actualIndex } of alignment.edits) {
    const rawSource = alignment.rawReplacements?.get(expectedIndex);
    const replacement = entryAt(actualIndex);
    patches.set(expectedIndex, { startIndex: expectedIndex, deleteCount: 1,
      insert: [rawSource ? { ...replacement, rawSource } : replacement], reason });
  }
  // 同坐标的插入必须排在替换内容之前，同时避免对长数组反复 unshift。
  const groups = new Map<number, TurnLayerDialogue[]>();
  for (const { actualIndex, beforeExpectedIndex } of alignment.insertions) {
    const start = alignment.projection === 'hidden_user' && reason === 'baseline_repair' &&
      beforeExpectedIndex === alignment.expectedStart ? 0 : beforeExpectedIndex;
    const entries = groups.get(start) ?? [];
    entries.push(entryAt(actualIndex));
    groups.set(start, entries);
  }
  for (const [startIndex, entries] of groups) {
    const patch = patches.get(startIndex) ?? { startIndex, deleteCount: 0, insert: [], reason };
    patch.insert = entries.concat(patch.insert);
    patches.set(startIndex, patch);
  }
  return [...patches.values()].sort((a, b) => b.startIndex - a.startIndex);
}

/**
 * 遗留扁平状态升级：把已有哈希折叠为合成基础层。
 *
 * 升级前的 `bridge-state.json` 没有 `turnLayers`，只有一坨扁平
 * `injectedSystemHashes`。把这些哈希挂到步数更小的合成 `full` 层上，
 * 升级后的首轮即可保持增量语义，同时回退时仍能保住角色卡。
 */
function buildLegacyBaseLayer(
  conversationState: ConversationBridgeState | undefined,
  normalizedSteps: number,
): TurnLayerSnapshot | null {
  const hashes = normalizeStoredHashes(conversationState?.injectedSystemHashes);
  if (hashes.length === 0) return null;
  const lastSteps = normalizeInitialNumSteps(conversationState?.lastInitialNumSteps);
  const baseSteps =
    lastSteps > 0 && (normalizedSteps === 0 || lastSteps < normalizedSteps)
      ? lastSteps
      : Math.max(0, normalizedSteps - 1);
  return {
    initialNumSteps: baseSteps,
    turnNumber: 1,
    mode: 'full',
    addedSystemHashes: hashes,
    baseDialogue: [],
    dialogueAdded: [],
    // P0-1：合成层没有真实楼层游标，这里只能是占位值 0；computeTurnRollback
    // 明确把 `<= 0` 视为"未观测"，绝不据此下发截断指令。
    stChatLengthBefore: 0,
    stChatLengthAfter: 0,
  };
}

const wrapperLine = /^\s*<\/?[a-zA-Z_][\w:.-]*(?:\s[^<>]*)?\/?>\s*$/;
const excerptMarker = '…（节选）…';

function neighborExcerpts(actual: History, expected: History, alignment: DialogueAlignment,
  neighbors: Set<number>, changed: Set<number>, forcedChange: boolean) {
  const excerpts = new Map<number, string>();
  const groups = new Map<string, number[]>();
  const narrative = (content: string) => {
    const lines = content.split('\n');
    const skip = (line: string) => !line.trim() || wrapperLine.test(line);
    let first = 0, end = lines.length;
    while (first < end && skip(lines[first]!)) first++;
    while (first < end && skip(lines[end - 1]!)) end--;
    return Array.from(lines.slice(first, end).join('\n'));
  };
  const label = (i: number) => '〔#' + (i + 1) + '·原文节选〕';
  const render = (i: number, points: string[], middle?: string) => {
    const latest = i === actual.length - 1;
    const cap = (latest ? 1024 : 640) - Buffer.byteLength(label(i));
    const tailLength = latest ? 224 : 96;
    if (points.length <= 96 + tailLength && Buffer.byteLength(points.join('')) <= cap) return points.join('');
    const separator = middle ? excerptMarker + middle + excerptMarker : excerptMarker;
    const head = points.slice(0, 96), tail = points.slice(-tailLength);
    let bytes = Buffer.byteLength(head.join('') + separator + tail.join(''));
    // 按两段原始比例收缩，始终保留完整码点。
    while (bytes > cap) {
      const removed = head.length * tailLength >= tail.length * 96 ? head.pop() : tail.shift();
      bytes -= Buffer.byteLength(removed!);
    }
    return head.join('') + separator + tail.join('');
  };
  for (const i of neighbors) {
    const entry = actual[i]!;
    const latest = i === actual.length - 1;
    const mapped = alignment.alignedIndices[i];
    if (changed.has(i) || (latest && forcedChange) || entry.role !== 'assistant' ||
        mapped == null || !expected[mapped] || !exactEntry(expected[mapped]!, entry) ||
        protectedState.test(entry.content) || Buffer.byteLength(entry.content) <= (latest ? 1280 : 768)) continue;
    const threshold = latest ? 500 : 300;
    // 只需数到阈值，外壳也属于原消息长度。
    let length = 0;
    for (const point of entry.content) {
      if (++length > threshold) break;
    }
    if (length <= threshold) continue;
    const points = narrative(entry.content);
    if (!points.length) continue;
    const key = JSON.stringify([points.slice(0, 96).join(''), points.slice(-96).join('')]);
    excerpts.set(i, label(i) + render(i, points));
    const group = groups.get(key) ?? [];
    group.push(i);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const texts = group.map(i => narrative(actual[i]!.content));
    const minLen = texts.reduce((min, t) => Math.min(min, t.length), Infinity);
    const maxLen = texts.reduce((max, t) => Math.max(max, t.length), 0);
    // 为组内每条寻找偏离其余多数成员的首个位置；仅两条时取首个差异点。
    group.forEach((i, j) => {
      const points = texts[j]!;
      let center = -1;
      if (texts.length === 2) {
        const other = texts[1 - j]!;
        for (let p = 0; p < maxLen; p++) {
          if (points[p] !== other[p]) { center = p; break; }
        }
      } else {
        for (let p = 0; p < maxLen; p++) {
          const ch = points[p];
          let matchCount = 0;
          for (let k = 0; k < texts.length; k++) {
            if (k !== j && texts[k]![p] === ch) matchCount++;
          }
          if (matchCount * 2 < texts.length - 1) { center = p; break; }
        }
        if (center < 0) {
          for (let p = 0; p < minLen; p++) {
            if (texts.some(t => t[p] !== points[p])) { center = p; break; }
          }
        }
      }
      if (center < 0) center = Math.floor(points.length / 2);
      const start = Math.max(0, Math.min(center - 28, points.length - 56));
      excerpts.set(i, label(i) + render(i, points, points.slice(start, start + 56).join('')));
    });
  }
  return excerpts;
}

/**
 * 构造 `<tavern_recent_context_sync>` 内容（无分叉时返回空数组）。
 *
 * 触发场景：
 * 1. Antigravity 侧回退（`poppedLayers > 0`）：同步酒馆存活历史，给出续写起点；
 * 2. 酒馆侧编辑、划卡、删除时，在字节预算内同步分歧及其上下文。
 *
 * 正常前进且历史完全一致时返回空数组，绝不重复灌历史对话。
 */
function buildRecentContextSync(
  actual: History, expected: History, alignment: DialogueAlignment,
  forceTail: boolean, selected: boolean, budgetBytes?: number, compactMatchedNeighbors = false,
) {
  const mismatch = expected.length ? alignment.syncMismatch : -1;
  const messages: TurnLayerDialogue[] = [];
  const indices: number[] = [];
  if (!actual.length || (mismatch < 0 && !forceTail)) return { messages, indices, start: -1 };
  const start = Math.max(alignment.fixedPrefixLength, mismatch < 0 ? actual.length - ROLLBACK_SYNC_WINDOW : mismatch - 1);
  let remaining = positiveInteger(budgetBytes, 64 * 1024);
  const gapBytes = (left?: number, right?: number) =>
    left === undefined || right === undefined ? 0 : Buffer.byteLength(formatSyncOmission(right - left - 1));
  let forcedChange = false;
  let note: string | undefined;
  let activationBytes = 0;
  const compactNote = alignment.deletion
    ? '历史对话校订。删除 ' + alignment.rawCounts.deletedCount + ' 条消息。节选项原文未变。'
    : '历史对话校订。序号为当前历史窗口内的消息序号。节选项原文未变。';
  const take = (i: number, priority = false, excerpt?: string) => {
    if (i < start || i >= actual.length) return;
    let pos = 0, end = indices.length;
    while (pos < end) {
      const mid = (pos + end) >>> 1;
      if (indices[mid]! < i) pos = mid + 1;
      else end = mid;
    }
    if (indices[pos] === i) return;
    // 按优先级插入时，原有间隔可能被拆分、缩短或填平，只计标记的净变化。
    const left = indices[pos - 1], right = indices[pos];
    const gapDelta = gapBytes(left, i) + gapBytes(i, right) - gapBytes(left, right);
    const entry = actual[i]!;
    const overhead = (entry.role === 'user' ? 9 : 14) + gapDelta;
    const cost = Buffer.byteLength(excerpt ?? entry.content) + overhead + (excerpt && !note ? activationBytes : 0);
    if (cost <= remaining) {
      remaining -= cost;
      if (excerpt) note = compactNote;
      messages.splice(pos, 0, excerpt ? { role: entry.role, content: excerpt } : entry);
    } else if (priority && remaining > overhead + 32) {
      // 单条变更超过预算时保留首尾摘录。只裁剪发送视图，修正层始终记录全文。
      forcedChange = true;
      const bytes = Buffer.from(entry.content);
      const half = Math.min(2048, Math.floor((remaining - overhead - Buffer.byteLength(excerptMarker)) / 2));
      let head = half;
      let tail = bytes.length - half;
      while (head && (bytes[head]! & 0xc0) === 0x80) head--;
      while (tail < bytes.length && (bytes[tail]! & 0xc0) === 0x80) tail++;
      const content = bytes.toString('utf8', 0, head) + excerptMarker + bytes.toString('utf8', tail);
      remaining -= Buffer.byteLength(content) + overhead;
      messages.splice(pos, 0, { role: entry.role, content });
    } else return;
    indices.splice(pos, 0, i);
  };
  // 先选草稿和编辑，再选相邻上下文及最近历史，输出顺序始终按时间。
  if (selected) take(actual.length - 1, true);
  const changed = [...alignment.edits, ...alignment.insertions].map(item => item.actualIndex);
  for (const i of changed) take(i, true);
  const neighbors: number[] = [];
  const addNeighbor = (i: number) => {
    if (i >= start && i < actual.length) neighbors.push(i);
  };
  let cursor = 0;
  for (const range of alignment.deletedRanges) {
    while (cursor < actual.length && (alignment.alignedIndices[cursor] ?? -1) < range.end) cursor++;
    addNeighbor(cursor - 1);
    addNeighbor(cursor);
  }
  for (const i of changed) {
    addNeighbor(i - 1);
    addNeighbor(i + 1);
  }
  if (!forceTail) addNeighbor(actual.length - 1);
  if (compactMatchedNeighbors === true && !forceTail && !selected) {
    const labels = new Map<number, string>();
    const excerpts = neighborExcerpts(actual, expected, alignment, new Set(neighbors), new Set(changed), forcedChange);
    if (excerpts.size) {
      for (const { actualIndex: i } of alignment.edits) labels.set(i, '〔#' + (i + 1) + '·替换〕');
      for (const { actualIndex: i } of alignment.insertions) labels.set(i, '〔#' + (i + 1) + '·新增〕');
      // 仅首条入选节选承担标题、说明与变更标签。每条已计两个换行，末条退回。
      activationBytes = Buffer.byteLength('### Synced Dialogue\n' + compactNote + '\n') - 2;
      for (const i of indices) activationBytes += Buffer.byteLength(labels.get(i) ?? '');
    }
    for (const i of neighbors) take(i, false, excerpts.get(i));
    if (note) indices.forEach((i, pos) => {
      const label = labels.get(i);
      if (label) messages[pos] = { ...messages[pos]!, content: label + messages[pos]!.content };
    });
  } else {
    for (const i of neighbors) take(i);
  }
  if (forceTail) {
    for (let i = actual.length - 1; i >= start; i--) take(i);
  }
  return { messages, indices, start: indices[0] ?? -1, note };
}

/** 全栈按段落、排序块、行统一限容，过滤原层，不把指纹迁到新层。 */
function limitLayerHashes(layers: TurnLayerSnapshot[], limit: number) {
  const all = dedupeHashes(layers.flatMap(layer => layer.addedSystemHashes));
  if (all.length <= limit) return layers;
  const rank = (hash: string) => hash.startsWith(LINE_HASH_PREFIX) ? 2
    : hash.startsWith(SORTED_BLOCK_HASH_PREFIX) ? 1 : 0;
  const retained = new Set(all.sort((a, b) => rank(a) - rank(b)).slice(0, limit));
  return layers.map(layer => ({
    ...layer,
    addedSystemHashes: layer.addedSystemHashes.filter(hash => retained.has(hash)),
    ...(layer.activeSystemDelta ? { activeSystemDelta: {
      added: layer.activeSystemDelta.added.filter(hash => retained.has(hash)),
      removed: layer.activeSystemDelta.removed.filter(hash => retained.has(hash)),
    } } : {}),
  }));
}

/**
 * 预测本轮模式（供 `PREPARE_TURN` 提前告知 UI）。
 *
 * 与 {@link buildDiffPrompt} 使用完全相同的判定条件，保证预告与实际一致：
 * - 层栈存在时，存活层为空（回退到第 1 层）必然全量；
 * - 旧版扁平状态（无层栈）保持原逻辑：无哈希即全量。
 */
export function predictDiffMode(
  conversationState: ConversationBridgeState | undefined,
  characterName: string,
  chatId: string,
  forceFull = false,
  initialNumSteps = 0,
): 'full' | 'incremental' {
  if (forceFull || conversationState?.forceFullNextTurn === true) return 'full';
  if (!conversationState) return 'full';

  const layers = conversationState.turnLayers;
  const hasLayers = Array.isArray(layers) && layers.length > 0;
  if (hasLayers) {
    const plan = computeTurnRollback(layers, initialNumSteps);
    if (plan.survivingLayers.length === 0) return 'full';
  } else {
    if (normalizeStoredHashes(conversationState.injectedSystemHashes).length === 0) {
      return 'full';
    }
    // 旧版扁平状态：步数回退同样必须全量重建（96fbcd50 现场根因）。
    const organized = normalizeInitialNumSteps(initialNumSteps);
    const previousSteps = normalizeInitialNumSteps(
      conversationState.lastInitialNumSteps,
    );
    if (organized > 0 && previousSteps > 0 && organized <= previousSteps) {
      return 'full';
    }
  }

  const previousKey = String(conversationState.chatKey ?? '').trim();
  const nextKey = buildChatKey(characterName, chatId);
  if (
    !isBlankChatKey(previousKey) &&
    !isBlankChatKey(nextKey) &&
    previousKey !== nextKey
  ) {
    return 'full';
  }
  return 'incremental';
}

/**
 * 模式 C（Phase 3）撤回接口预留。
 *
 * 清空指定会话的已注入哈希并重置刷新计数，使下一轮自动回落模式 A 全量注入。
 * Phase 3 的编辑/划卡/撤回可直接复用该入口，无需改动引擎内部逻辑。
 */
export function rewindConversationState(
  conversationState: ConversationBridgeState | undefined,
): ConversationBridgeState | undefined {
  if (!conversationState) return undefined;
  return {
    ...conversationState,
    injectedSystemHashes: [],
    turnLayers: [],
    turnsSinceRefresh: 0,
    lastFullInjectTurn: 0,
    totalTurns: 0,
    forceFullNextTurn: false,
    updatedAt: new Date().toISOString(),
  };
}

/** 读取消息数组长度（非法输入按 0 处理）。 */
function inputMessageCount(messages: readonly ChatMessage[] | undefined | null): number {
  return Array.isArray(messages) ? messages.length : 0;
}

function splitTurnHistory(parsed: ReturnType<typeof parsePromptMessages>, lastUserInput: string,
  prepared?: PreparedTurn) {
  // 酒馆侧本轮之前的完整对话（已剥离末尾与原生输入重复 / 已被尾部块覆盖的 user 消息）。
  const priorDialogue: TurnLayerDialogue[] = parsed.dialogueMessages.map(
    (message) => ({ role: message.role, content: message.content }),
  );

  // NAI 召回可能把本轮用户输入扩写成上万字，而预设没有 <latest_human_message>
  // 之类的尾部块把它覆盖掉。此时这条消息会留在对话末尾：若直接当作历史，
  // 既会比 baselineHistory 多一条而误触发 <tavern_recent_context_sync>，
  // 又会在首层同时进入 baseDialogue 与 dialogueAdded。这里把它精准拆出来：
  // - 历史对齐只用 historyPriorDialogue（不含本轮扩写）；
  // - 本轮层快照 / 增量注入仍原样记录该正文（下轮对齐才不会假分叉）。
  let expandedTailUser: string | undefined;
  let historyPriorDialogue = priorDialogue;
  if (
    !parsed.hadDuplicateTailUser &&
    !parsed.hadCoveredTailUser &&
    priorDialogue.length > 0
  ) {
    const lastPrior = priorDialogue[priorDialogue.length - 1];
    if (
      lastPrior &&
      lastPrior.role === 'user' &&
      (isExpandedTailUserMessage(lastPrior.content, lastUserInput) ||
        (!!lastUserInput.trim() && envelopeCore(lastPrior.content, !!prepared?.rawCurrentUserHint) ===
          escapeTavernTags(lastUserInput.trim())))
    ) {
      expandedTailUser = lastPrior.content;
      historyPriorDialogue = priorDialogue.slice(0, -1);
    }
  }

  return { priorDialogue, historyPriorDialogue, expandedTailUser };
}

function alignmentOptions(turn?: PreparedTurn): AlignDialogueOptions {
  const hint = turn?.rawChatWindowHint;
  if (!turn || !hint || !turn.rawCurrentInput) return turn ?? {};
  // 新发送的同文不能作为已删除旧楼仍在原聊天中的证据。
  const recent = hint.recentDigests;
  const last = recent.at(-1);
  const count = (turn.intent === 'swipe' || turn.intent === 'regenerate') &&
    last?.role === 'assistant' ? 2 : 1;
  const current = recent.at(-count);
  if (current?.role !== 'user' || current.trimmedDigest !==
      (turn.rawCurrentUserHint?.trimmedDigest ?? hashExactText(turn.rawCurrentInput))) return turn;
  return { fixedPrefixLength: turn.fixedPrefixLength, rawChatWindowHint: {
    rawChatLength: Math.max(0, hint.rawChatLength - count), recentDigests: recent.slice(0, -count),
  } };
}

/** 首轮扩写可能保存在 baseDialogue，替换草稿时必须连同原输入一起撤下。 */
export function firstSwipeBaseline(layer: TurnLayerSnapshot): TurnLayerSnapshot {
  const last = layer.baseDialogue.at(-1);
  const inBase = last?.role === 'user' && last.content === layer.userInput &&
    !layer.dialogueAdded.some(m => m.role === 'user');
  return { ...layer, baseDialogue: inBase ? layer.baseDialogue.slice(0, -1) : layer.baseDialogue,
    dialogueAdded: [] };
}

export function precheckDialogueDepth(layers: TurnLayerSnapshot[], prepared: PreparedTurn) {
  const { historyPriorDialogue } = splitTurnHistory(prepared.parsed, prepared.currentInput, prepared);
  const history = buildLayerHistory(layers);
  if (detectCorruptedFixedPrefixDuplication(history, prepared.fixedPrefixLength) ||
      verifiedTailRepair(history, historyPriorDialogue, prepared).length) return 0;
  return alignDialogue(history, historyPriorDialogue, 0, alignmentOptions(prepared)).divergenceDepth;
}

/**
 * 构建本轮注入提示词。
 *
 * 层栈语义（Step 11.3）：
 * - 先按 `initialNumSteps` 弹出被回退的层后缀（任意深度）；
 * - `injectedSystemHashes` 严格等于存活层 `addedSystemHashes` 的并集，
 *   因此被弹出层注入的世界书 / 数据库召回会在本层重新注入；
 * - 存活层为空（回退到第 1 层）时强制 `full`，重建角色卡与开场白；
 * - 酒馆历史与存活层期望历史发生分歧时输出 `<tavern_recent_context_sync>`。
 *
 * @param messages SillyTavern 发往 Bridge 的 OpenAI 消息数组。
 * @param lastUserInput Antigravity 原生用户输入（用于剥离末尾重复 user 消息）。
 * @param conversationState 该 `conversationId` 的上一轮状态（缺失/空哈希 → 模式 A）。
 * @param characterName UI 心跳上报的当前角色名。
 * @param chatId UI 心跳上报的当前聊天 ID。
 * @param initialNumSteps `PreInvocation` 上报的 transcript 步数锚点。
 */
export function buildDiffPrompt(
  messages: readonly ChatMessage[] | undefined | null,
  lastUserInput: string,
  conversationState: ConversationBridgeState | undefined,
  characterName: string,
  chatId: string,
  initialNumSteps: number,
  options: DiffPromptOptions = {},
): DiffPromptResult {
  const prepared = options.preparedTurn ?? (options.promptSourceHints ? prepareTurn(messages ?? [], {
    intent: options.turnIntent, promptSourceHints: options.promptSourceHints,
    lastUserInputOverride: lastUserInput, dedupeCurrentInput: true,
    compatAssistantPrefill: options.compatAssistantPrefill, isContinue: options.turnIntent === 'impersonate' || options.isContinue,
  }) : undefined);
  if (prepared) lastUserInput = prepared.currentInput;
  const tails = prepared ? {
    presetTailBeforeInput: prepared.tailBeforeInput, presetTailAfterInput: prepared.tailAfterInput,
  } : {};
  const parsed = prepared?.parsed ?? parsePromptMessages(messages, lastUserInput, {
    dedupeCurrentInput: true,
    compatAssistantPrefill: options.compatAssistantPrefill,
    isContinue: options.isContinue,
  });
  const totalInputMessages = inputMessageCount(messages);
  const maxStoredHashes = Math.min(DEFAULT_MAX_STORED_HASHES, positiveInteger(
    options.maxStoredHashes,
    DEFAULT_MAX_STORED_HASHES,
  ));
  // 需求 D：默认（不传或传 0）**关闭**定期自动重灌 `<tavern_core_reminder>`；
  // 显式传入正整数时照常按该间隔刷新。
  const refreshIntervalTurns = normalizeRefreshInterval(
    options.refreshIntervalTurns,
    DEFAULT_REFRESH_INTERVAL_TURNS,
  );
  const normalizedName = characterName.trim();
  const normalizedChatId = chatId.trim();
  const chatKey = buildChatKey(normalizedName, normalizedChatId);
  const normalizedSteps = normalizeInitialNumSteps(initialNumSteps);

  // ---- 层栈回退（任意深度） ----------------------------------------
  // 切换角色 / 聊天（chatKey 变化）必须彻底丢弃旧层栈，否则旧角色卡哈希会污染新会话。
  const previousChatKey = String(conversationState?.chatKey ?? '').trim();
  const nextChatKey = buildChatKey(characterName.trim(), chatId.trim());
  const identityChanged =
    !isBlankChatKey(previousChatKey) &&
    !isBlankChatKey(nextChatKey) &&
    previousChatKey !== nextChatKey;

  const existingLayers = identityChanged
    ? []
    : Array.isArray(conversationState?.turnLayers)
      ? conversationState.turnLayers
      : [];

  // 旧版扁平状态兼容：层栈为空但步数回退时，重置全部增量锚点。
  const legacyRewind =
    existingLayers.length === 0 &&
    normalizedSteps > 0 &&
    (conversationState?.lastInitialNumSteps ?? 0) > 0 &&
    normalizedSteps <= (conversationState?.lastInitialNumSteps ?? 0);

  // 升级路径：扁平哈希折叠为合成基础层，保证升级后首轮仍是增量。
  const legacyBaseLayer =
    !identityChanged && existingLayers.length === 0 && !legacyRewind
      ? buildLegacyBaseLayer(conversationState, normalizedSteps)
      : null;
  const effectiveLayers = legacyBaseLayer
    ? [legacyBaseLayer]
    : existingLayers;

  // 并行 Swipe（酒馆里保留原楼层为 `1/N`、把新回复写到 `N/N`）：
  // 必须显式借助 `rollbackSteps`（外部传入 `topLayer.initialNumSteps`）把栈顶
  // 旧层弹出 —— 这样该层新增的 `addedSystemHashes`（本轮世界书 / 数据库召回）
  // 会自动释放并在新层重新下发，而存活层的静态预设哈希绝不重复灌。
  // 若被重抽的正是第 1 层，存活层为空 → 自动回落 `full` 重建角色卡。
  const isParallelSwipe = options.isParallelSwipe === true;
  // 情况 C：AGY 撤回了栈顶层，但玩家在酒馆选中了历史 swipe 继续发下一句。
  const preserveSwipedTopLayer = options.preserveSwipedTopLayer === true;

  // `!retry` 场景 B 需要按栈顶旧层的步数弹出，而新层快照仍记录本轮真实步数，
  // 保证后续撤回锚点单调准确（见 DiffPromptOptions.rollbackSteps）。
  const rollbackSteps = isParallelSwipe
    ? normalizeInitialNumSteps(options.rollbackSteps ?? normalizedSteps)
    : options.rollbackSteps !== undefined
      ? normalizeInitialNumSteps(options.rollbackSteps)
      : normalizedSteps;
  const forceFull =
    options.forceFull === true || conversationState?.forceFullNextTurn === true;

  const replacement = options.replaceFirstLayerInPlace && !forceFull && existingLayers.length === 1
    ? firstSwipeBaseline(existingLayers[0]!) : undefined;
  const plan = computeTurnRollback(effectiveLayers, replacement ? 0 : rollbackSteps);
  const poppedLayers = plan.poppedLayers;
  const survivingLayers = replacement
    ? [replacement] : plan.survivingLayers;
  // 并行 Swipe / 情况 C 绝不删楼：酒馆楼层总数没有增加（或玩家已选定历史版本），
  // 这两种模式下永远不下发截断目标。
  const rollbackToChatLength =
    replacement || isParallelSwipe || preserveSwipedTopLayer ? null : plan.rollbackToChatLength;
  // 情况 C 的栈顶层被弹出后仍然「代表玩家选中的历史版本」，必须单独持有引用。
  const preservedTopLayer =
    preserveSwipedTopLayer && poppedLayers.length > 0
      ? poppedLayers[0] ?? null
      : null;
  // 并行 Swipe 的新栈顶层：在上一版基础上 +1（首版按 1 计），
  // 供下一轮继续判定情况 A / B / C。
  const nextSwipeCount = Math.max(
    1,
    finiteNonNegativeInteger(options.previousSwipeCount) + 1,
  );

  // 需求 E：本轮活跃预设快照（清洗后可能为 undefined，旧版调用方无需传参）。
  const currentPreset = normalizePresetSnapshot(options.presetSnapshot);

  // 并行 Swipe：旧版层已被本轮弹出，若它恰好是第 1 层则存活层为空、引擎本就
  // 自动回落 `full`；但 `predictDiffMode` 会按「步数回退」再判一次，
  // 这里必须显式传入弹出后的存活状态，避免出现预告与实际不一致。
  const predictedFromState: ConversationBridgeState | undefined = isParallelSwipe
    ? {
        ...(conversationState ?? {
          characterName: normalizedName,
          chatId: normalizedChatId,
          chatKey,
          injectedSystemHashes: [],
          totalTurns: 0,
          turnsSinceRefresh: 0,
          lastFullInjectTurn: 0,
          lastInitialNumSteps: 0,
          updatedAt: new Date().toISOString(),
        }),
        turnLayers: survivingLayers,
        lastInitialNumSteps: normalizeInitialNumSteps(
          survivingLayers[survivingLayers.length - 1]?.initialNumSteps ?? 0,
        ),
      }
    : conversationState;
  const mode = replacement ? 'incremental' : predictDiffMode(
    predictedFromState,
    normalizedName,
    normalizedChatId,
    forceFull || legacyRewind,
    rollbackSteps,
  );

  const { priorDialogue, historyPriorDialogue, expandedTailUser } =
    splitTurnHistory(parsed, lastUserInput, prepared);

  // 兼容预填：被剥离的末尾 assistant 正文只透传给调用方（提示词尾部），
  // **绝不**进入 `dialogueAdded` / `baseDialogue` / 哈希基线，
  // 否则下一轮的历史对齐会稳定多出一条并触发 `### Synced Dialogue` 抖动。
  const trailingAssistantPrefill = parsed.trailingAssistantPrefill;

  // 本层用户输入以酒馆实际写入的正文为准（转义后与下轮快照完全一致）。
  // 三种来源都必须原样回填：酒馆聊天里存的就是这段正文，层快照少一个字都会
  // 让下一轮的历史对齐检测误判为「酒馆侧分叉」并灌入整块同步提示词。
  const currentUserContent =
    expandedTailUser ??
    parsed.duplicateTailUserContent ??
    parsed.coveredTailUserContent ??
    escapeTavernTags(String(lastUserInput ?? '').trim());
  let dialogueAdded: TurnLayerDialogue[] = currentUserContent
    ? [userEntry(currentUserContent, prepared)]
    : [];

  // 首层记录栈底历史（开场白等）；后续层只记本层增量，避免重复与 O(N²) 体积。
  // 首层还必须防止同一条消息被双记：strict / None 模式下本轮用户消息可能没被
  // isDuplicateUserMessage 剥离，若栈底末尾与 currentUserContent 判定为同一条，
  // 就只保留在 dialogueAdded，避免层历史出现两条一模一样的 user 楼层。
  let baseDialogue: TurnLayerDialogue[] =
    survivingLayers.length === 0 ? historyPriorDialogue : [];
  if (!survivingLayers.length && expandedTailUser) {
    baseDialogue = [...historyPriorDialogue, dialogueAdded[0]!];
    dialogueAdded = [];
  } else if (
    survivingLayers.length === 0 &&
    !parsed.hadDuplicateTailUser && !parsed.hadCoveredTailUser &&
    currentUserContent &&
    baseDialogue.length > 0
  ) {
    const lastBase = baseDialogue[baseDialogue.length - 1];
    if (
      lastBase &&
      lastBase.role === 'user' &&
      dialogueContentMatches(lastBase.content, currentUserContent)
    ) {
      baseDialogue = baseDialogue.slice(0, -1);
    }
  }

  // 基线历史 = 存活层的完整历史（截至上一层助手回复）。
  // `priorDialogue` 应与它逐条一致；任何差异都代表酒馆侧分叉。
  const baselineHistory = buildLayerHistory(survivingLayers);

  // Step 11.6：本层开始前的原始 chat 游标。
  // 1) 浏览器 `calling_generate` 追踪（最准确，含全部插件楼层）；
  // 2) 存活层 `stChatLengthAfter` 与 `priorDialogue.length` 取大，
  //    绝不让 `max_context` 截断后的较短提示词把游标反向缩小。
  const previousSurvivor = survivingLayers[survivingLayers.length - 1];
  const reportedBefore = Number(options.stChatLengthBefore);
  const stChatLengthBefore =
    Number.isFinite(reportedBefore) && reportedBefore >= 0
      ? Math.trunc(reportedBefore)
      : previousSurvivor
        ? Math.max(previousSurvivor.stChatLengthAfter, priorDialogue.length)
        : priorDialogue.length;
  const reportedAfter = Number(options.stChatLengthAfter);
  const stChatLengthAfter =
    Number.isFinite(reportedAfter) && reportedAfter >= stChatLengthBefore
      ? Math.trunc(reportedAfter)
      : stChatLengthBefore + 2;

  /* ---- 情况 A / B / C：下一轮续聊防串戏 ---- */
  // 「上一轮」在层栈里对应的层：正常前进时是存活层栈顶；情况 C 时该层已被
  // 本轮弹出，落点为 `preservedTopLayer`（即 `poppedLayers[0]`）。
  // 并行 Swipe 属于「同一轮再次生成」，不存在续聊串戏问题，故不参与本判定。
  const previousTopLayer = replacement || isParallelSwipe
    ? null
    : preserveSwipedTopLayer
      ? preservedTopLayer
      : survivingLayers.length > 0
        ? survivingLayers[survivingLayers.length - 1] ?? null
        : null;
  const previousTopSwipeCount = Math.max(
    0,
    Number(previousTopLayer?.swipeCount) || 0,
  );
  const visibleUsers = preservedTopLayer &&
    historyPriorDialogue.slice(prepared?.fixedPrefixLength ?? 0).some(m => m.role === 'user');
  const appended = preservedTopLayer
    ? preservedTopLayer.dialogueAdded.filter(entry => entry.role === 'assistant' || visibleUsers).length : 0;
  const tailRepair = verifiedTailRepair(baselineHistory, historyPriorDialogue, prepared);
  const alignedHistory = tailRepair.length ? historyPriorDialogue : baselineHistory;
  const alignment = alignDialogue(alignedHistory, historyPriorDialogue, appended, alignmentOptions(prepared));
  const { divergenceDepth, firstMismatch, alignedIndices } = alignment;
  const topReply = previousTopLayer?.dialogueAdded.at(-1);
  const previousTopReplyIndex = alignedHistory.length - 1;
  const actualIdx = alignedIndices.indexOf(previousTopReplyIndex);
  const counterpart = actualIdx >= 0 ? historyPriorDialogue[actualIdx] : undefined;
  const selectedHistoricalDraft = !isParallelSwipe && !preserveSwipedTopLayer &&
    previousTopSwipeCount > 0 && topReply?.role === 'assistant' &&
    counterpart?.role === 'assistant' && !dialogueEntriesMatch(topReply, counterpart);
  // 安全模式显式选稿也要发送声明，即使撤回后原稿已经不在存活历史中。
  const syncSelectedDraft = selectedHistoricalDraft || (!isParallelSwipe && preserveSwipedTopLayer);
  const releaseSurvivingTopLayerHashes = selectedHistoricalDraft &&
    survivingLayers.length > 1 && previousTopLayer?.mode === 'incremental';
  // 情况 A：无分叉、玩家就停留在最新版 `N/N`，但该轮确实抽过并行卡。
  const canonicalSelectionOnly =
    !isParallelSwipe &&
    !syncSelectedDraft &&
    previousTopSwipeCount > 0;

  // 历史对齐必须使用「去掉本轮扩写用户消息」的视图；否则会稳定多出一条，
  // 每轮都倒出上一楼并触发假分叉。
  const { messages: syncMessages, indices: syncIndices, start: syncStart, note: syncNote } = buildRecentContextSync(
    historyPriorDialogue, alignedHistory, alignment,
    syncSelectedDraft || (!isParallelSwipe && poppedLayers.length > 0),
    syncSelectedDraft, options.syncBudgetBytes,
    options.compactMatchedNeighbors === true && !isParallelSwipe && !options.isContinue &&
      (prepared?.intent ?? options.turnIntent ?? 'normal') === 'normal',
  );
  const cleared = alignment.deletion && historyPriorDialogue.length === alignment.fixedPrefixLength;
  const recentSync = cleared
    ? '### Synced Dialogue\n当前对话历史已清空，请忽略旧剧情，以本轮输入为准。'
    : formatRecentContextSync(syncMessages, syncNote ?? (syncSelectedDraft
      ? '同一轮此前生成的其它备选草稿均已作废，请仅以本段对话作为唯一剧情基准继续叙事，不要复述这些内容。'
      : alignment.deletion ? '部分历史楼层已删除，请忽略已删除的内容，以以下存活对话为准。' : undefined),
      syncIndices);
  const root = survivingLayers[0];
  const repair = root && !root.baseDialogue.length && !root.dialogueAdded.length &&
    !root.stChatLengthAfter && !survivingLayers.some(layer =>
      layer.dialogueCorrections?.some(p => p.reason === 'baseline_repair'));
  const reason = repair ? 'baseline_repair' : mode === 'full' ? 'full_sync' :
    selectedHistoricalDraft ? 'draft_selection' : 'historical_edit';
  const corrections = tailRepair.length ? tailRepair : root ? historyCorrections(historyPriorDialogue, alignment, reason) : [];
  const layerChanges = {
    ...(corrections.length ? { dialogueCorrections: corrections } : {}),
    ...(releaseSurvivingTopLayerHashes ? { releasePreviousDraftHashes: true } : {}),
  };
  // 情况 A：不重复灌原文，只用一句极短定稿声明阻断模型被同轮废弃草稿串戏。
  const canonicalSelectionNotice = canonicalSelectionOnly
    ? formatCanonicalSelectionNotice()
    : '';
  // ---- 需求 E：无感预设变更自动声明（观测点提前到分支之前） ----------------
  // 取存活层中最近一个带 `presetSnapshot` 的层作为上一次观测点；四类变化全无
  // 时输出 0 字节（此时系统提示词长度与此前完全一致）。这里提前到模式分支之前
  // 只是为了让 `baseStats` 能读到只读观测字段，绝不改变任何既有输出。
  let prevPreset: PresetSnapshot | undefined;
  for (let index = survivingLayers.length - 1; index >= 0; index -= 1) {
    const candidate = survivingLayers[index]?.presetSnapshot;
    if (!candidate) continue;
    prevPreset = candidate;
    break;
  }
  const presetDiff =
    prevPreset && currentPreset
      ? diffPresetSnapshots(prevPreset, currentPreset)
      : null;

  // Batch 2 只读观测：会话保鲜判定需要「历史分歧深度」，但**绝不改变**任何
  // 既有 Diff 拼接输出与哈希逻辑。
  // 口径：#16 起改由 computeDialogueDivergenceDepth 统一折算——滑窗分支返回的
  // 是窗口内下标，绝不能直接拿 baselineHistory.length 去减（否则重 roll 最新
  // 1 轮会被误算成整段历史的深度分歧）。无分歧恒为 0。
  const expectedEntry = firstMismatch < 0 ? undefined : baselineHistory[alignedIndices[firstMismatch] ?? -1];
  const actualEntry = historyPriorDialogue[firstMismatch];
  const baseStats = {
    rawDiagnostics: {
      rawChatLength: prepared?.rawChatWindowHint?.rawChatLength ?? 0,
      recentDigestCount: prepared?.rawChatWindowHint?.recentDigests.length ?? 0,
      rawCurrentHintPresent: !!prepared?.rawSourceUserHint,
      ...alignment.rawCounts,
    },
    alignment: {
      expectedCount: baselineHistory.length, actualCount: historyPriorDialogue.length,
      expectedRole: expectedEntry?.role ?? '', actualRole: actualEntry?.role ?? '',
      expectedLength: expectedEntry?.content.length ?? 0, actualLength: actualEntry?.content.length ?? 0,
      syncStart, systemBytes: 0, syncBytes: Buffer.byteLength(recentSync),
    },
    totalInputMessages,
    prefixSystemSegments: parsed.prefixSystemBlocks.length,
    inlineSystemSegments: parsed.inlineSystemBlocks.length,
    dialogueCount: parsed.dialogueMessages.length,
    poppedLayers: poppedLayers.length,
    rollbackToChatLength,
    syncedDialogueCount: syncMessages.length,
    divergenceDepth,
    presetSwitched: presetDiff?.presetSwitched === true,
    prefixChanged: presetDiff?.presetSwitched === true || divergenceDepth > 0,
  };

  const baselineLayers = releaseSurvivingTopLayerHashes ? survivingLayers.slice(0, -1) : survivingLayers;
  const active = activeSystemHashes(baselineLayers);
  const blocks = [...parsed.prefixSystemBlocks, ...parsed.inlineSystemBlocks].map(systemFingerprint);
  // 仅有明确后处理标识的长消息可贡献规则行，普通长篇发言不进入系统基线。
  const derived = mode === 'full' ? parsed.dialogueMessages
    .filter(message => message.role === 'user' && message.content.length >= FULL_MODE_DIALOGUE_HASH_MIN_LENGTH &&
      (DYNAMIC_RECALL_TAG_PATTERN.test(message.content) || /<(?:rules|instructions|system_prompt)\b/i.test(message.content)))
    .flatMap(message => splitSemanticBlocks(message.content)).map(systemFingerprint) : [];
  const sources = [...blocks, ...derived];
  const paragraphHashes = dedupeHashes(blocks.map(item => item.paragraph));
  const current = new Set(dedupeHashes([
    ...paragraphHashes, ...sources.map(item => item.sorted),
    ...sources.flatMap(item => item.rows.map(row => row.hash)),
  ]));
  const activeSystemDelta = {
    added: [...current].filter(hash => replacement || !active.has(hash)),
    removed: replacement ? [] : [...active].filter(hash => !current.has(hash)),
  };
  if (mode === 'full') {
    const layer: TurnLayerSnapshot = {
      initialNumSteps: normalizedSteps,
      turnNumber: survivingLayers.length + 1,
      mode: 'full',
      ...layerChanges,
      addedSystemHashes: [...current],
      activeSystemDelta,
      baseDialogue,
      dialogueAdded,
      stChatLengthBefore,
      stChatLengthAfter,
      ...(currentUserContent ? { userInput: currentUserContent } : {}),
      ...(currentPreset ? { presetSnapshot: currentPreset } : {}),
      ...(isParallelSwipe ? { swipeCount: nextSwipeCount } : {}),
    };
    const nextLayers = limitLayerHashes(renumberLayers([...survivingLayers, layer]), maxStoredHashes);
    const stackStats = layerStackStats(nextLayers);
    const nextState: ConversationBridgeState = {
      characterName: normalizedName,
      chatId: normalizedChatId,
      chatKey,
      // 全量层重建角色卡，但存活层的哈希仍需保留（否则下轮会重复注入）。
      // 段落 / 排序块哈希继续享有最高保留优先级。
      injectedSystemHashes: unionLayerHashes(nextLayers),
      totalTurns: stackStats.totalTurns,
      turnsSinceRefresh: stackStats.turnsSinceRefresh,
      lastFullInjectTurn: stackStats.lastFullInjectTurn,
      lastInitialNumSteps: normalizedSteps,
      turnLayers: nextLayers,
      updatedAt: new Date().toISOString(),
    };

    const sections: string[] = [];
    // 完全剥离后既无 system 块也无历史对话：交由上层 passthrough。
    if (
      parsed.prefixSystemBlocks.length > 0 ||
      parsed.inlineSystemBlocks.length > 0 ||
      parsed.orderedEntries.length > 0
    ) {
      const systemContext = formatSystemContext(parsed.prefixSystemBlocks);
      if (systemContext) sections.push(systemContext);
      const dialogue = formatDialogueAndNotes(parsed.orderedEntries);
      if (dialogue) sections.push(dialogue);
      // 全量模式已完整携带酒馆当前对话，绝不重复输出同步块。
      // Step 11.4：绝不追加 `<tavern_output_rules>`，100% 使用酒馆预设原生提示词。
    }
    // 情况 A：上一轮抽过并行卡且玩家停在最新版 —— 全量重建同样需要一句
    // 极短定稿声明，避免模型把提示词里的旧草稿当成并行分支继续写。
    if (cleared) sections.push(recentSync);
    if (canonicalSelectionNotice) sections.push(canonicalSelectionNotice);
    // 只收敛「连续多余空行」与行尾水平空白，正文语义与哈希口径完全不变。
    const systemMessage = collapseExcessBlankLines(sections.join('\n\n'));

    const deliveredContainers = [...parsed.prefixSystemBlocks, ...(parsed.tailSystemBlocks ?? [])];
    baseStats.alignment.systemBytes = Buffer.byteLength(blocks.map(item => item.block).join('\n\n'));
    if (!cleared) baseStats.alignment.syncBytes = 0;
    return {
      ...tails,
      mode: 'full',
      userInputDelivered: !!expandedTailUser || parsed.hadCoveredTailUser ||
        isUserInputCoveredInContext(deliveredContainers.join('\n\n'), lastUserInput),
      systemMessage,
      nextState,
      stats: {
        ...baseStats,
        newSegmentsInjected: paragraphHashes.length,
        refreshedCore: false,
        promptLength: systemMessage.length,
      },
      // 兼容预填只在提示词尾部以 `### Prefill Hint` 出现，绝不进入层快照。
      ...(trailingAssistantPrefill ? { trailingAssistantPrefill } : {}),
    };
  }

  // ---- 模式 B：增量 -------------------------------------------------
  // 基线哈希严格来自存活层并集；被弹出层的世界书召回因此自动释放。
  //
  // Step 18：情况 B 且栈顶层仍在存活层里时，必须额外释放该层独有哈希 ——
  // 那些世界书 / 数据库召回属于被玩家切走的旧版本，本轮要重新下发；
  // 已知哈希基线因此改用 `survivingLayers.slice(0, -1)` 的并集计算，
  // 第 1~2 层的静态预设哈希仍然完整保留，绝不重复灌。
  const knownHashes = new Set(effectiveLayers.length
    ? unionLayerHashes(baselineLayers) : normalizeStoredHashes(conversationState?.injectedSystemHashes));
  const addedThisRound = new Set<string>();
  const newBlocks: string[] = [];
  const presetActivation = presetDiff && (presetDiff.presetSwitched ||
    presetDiff.addedEntries.length || presetDiff.modifiedEntries.length);
  for (const { block, paragraph, sorted, rows, anchor, tag } of blocks) {
    const dynamic = presetActivation || anchor || tag || DYNAMIC_RECALL_TAG_PATTERN.test(block) ||
      /(?:[:：=]|\bis\b|\d|^[\p{L}]$)/imu.test(block);
    const known = (hash: string) => addedThisRound.has(hash) ||
      (knownHashes.has(hash) && (!dynamic || active.has(hash)));
    if (known(paragraph) || (sorted && known(sorted))) continue;
    if (anchor || (block.includes('\n') && (tag || rows.some(row => row.line.length >= MIN_LINE_HASH_LENGTH)))) {
      const novel = new Set(rows.filter(row => !known(row.hash)).map(row => row.line));
      if (!novel.size) continue;
      if (anchor) novel.add(anchor);
      newBlocks.push(partialBlock(block, novel));
    } else {
      newBlocks.push(block);
    }
    addedThisRound.add(paragraph);
    if (sorted) addedThisRound.add(sorted);
    for (const row of rows) addedThisRound.add(row.hash);
  }

  // 未被尾部 system 块覆盖的 NAI 扩写当前轮用户消息：增量模式必须把这份正文
  // 交给模型（它是本轮唯一的用户输入），只在同一轮内去重。
  if (expandedTailUser) {
    const expandedHash = hashBlock(expandedTailUser);
    if (!newBlocks.includes(expandedTailUser)) {
      newBlocks.push(expandedTailUser);
      addedThisRound.add(expandedHash);
    }
  }

  // 刷新计数从存活层推导（回退后必须整体回拨，不能沿用旧计数器）。
  const survivingStats = layerStackStats(survivingLayers);
  const turnsSinceRefreshBase = survivingStats.turnsSinceRefresh;

  // ---- 需求 E：无感预设变更自动声明 --------------------------------
  // `prevPreset` / `presetDiff` 已在模式分支之前算好（供只读观测字段复用）。
  const presetChanged = presetDiff ? presetDiffHasChanges(presetDiff) : false;
  const presetDelta = presetDiff
    ? formatPresetDelta(buildPresetDeltaLines(presetDiff))
    : '';

  let refreshedCore = false;
  const sections: string[] = [];

  // 先声明哪些旧规则已停用/更新，再读本轮新规则。
  if (presetDelta) sections.push(presetDelta);

  if (newBlocks.length > 0) {
    sections.push(formatIncrementalUpdate(newBlocks));
  }

  // `refreshIntervalTurns === 0` 表示默认关闭定期自动重灌。
  if (refreshIntervalTurns > 0 && turnsSinceRefreshBase + 1 >= refreshIntervalTurns) {
    refreshedCore = true;
    const coreReminder = formatCoreReminder(parsed.prefixSystemBlocks);
    if (coreReminder) sections.push(coreReminder);
  }

  if (recentSync) sections.push(recentSync);
  // 情况 A：同轮并行草稿已存在但玩家停在最新版 —— 只用一句极短定稿声明防串戏。
  if (canonicalSelectionNotice) sections.push(canonicalSelectionNotice);

  // Step 11.4：正常前进且无新增段落 / 无回退 / 无核心刷新时，此处自然为 `''`。
  // 绝不追加 `<tavern_output_rules>`，整轮注入 0 字节，由 Coordinator 放行。
  // 只收敛「连续多余空行」与行尾水平空白，正文语义与哈希口径完全不变。
  const systemMessage = collapseExcessBlankLines(sections.join('\n\n'));

  const newHashes = [...addedThisRound].filter(hash => !knownHashes.has(hash));
  const layer: TurnLayerSnapshot = {
    activeSystemDelta,
    initialNumSteps: normalizedSteps,
    turnNumber: survivingLayers.length + 1,
    mode: 'incremental',
    ...layerChanges,
    addedSystemHashes: newHashes,
    baseDialogue,
    dialogueAdded,
    stChatLengthBefore,
    stChatLengthAfter,
    ...(currentUserContent ? { userInput: currentUserContent } : {}),
    ...(currentPreset ? { presetSnapshot: currentPreset } : {}),
    ...(isParallelSwipe ? { swipeCount: nextSwipeCount } : {}),
  };
  const nextLayers = limitLayerHashes(replacement ? [{
    ...replacement,
    activeSystemDelta,
    ...(currentPreset ? { presetSnapshot: currentPreset } : {}),
    userInput: layer.userInput,
    dialogueAdded,
    ...(corrections.length ? {
      dialogueCorrections: [...(replacement.dialogueCorrections ?? []), ...corrections],
    } : {}),
    addedSystemHashes: dedupeHashes([...replacement.addedSystemHashes, ...newHashes]),
    swipeCount: Math.max(1, (replacement.swipeCount ?? 0) + 1),
  }] : renumberLayers([...survivingLayers, layer]), maxStoredHashes);
  const stackStats = layerStackStats(nextLayers);
  const nextState: ConversationBridgeState = {
    characterName: normalizedName,
    chatId: normalizedChatId,
    chatKey,
    injectedSystemHashes: unionLayerHashes(nextLayers),
    totalTurns: stackStats.totalTurns,
    turnsSinceRefresh: stackStats.turnsSinceRefresh,
    lastFullInjectTurn: stackStats.lastFullInjectTurn,
    lastInitialNumSteps: replacement?.initialNumSteps ?? normalizedSteps,
    turnLayers: nextLayers,
    updatedAt: new Date().toISOString(),
  };

  const injected = newBlocks.join('\n\n');
  baseStats.alignment.systemBytes = Buffer.byteLength(injected);
  return {
    ...tails,
    mode: 'incremental',
    userInputDelivered: (!!expandedTailUser && newBlocks.includes(expandedTailUser)) ||
      isUserInputCoveredInContext(injected, lastUserInput) ||
      (parsed.hadCoveredTailUser && isTailUserCoveredBySystemBlocks([injected], currentUserContent)),
    systemMessage,
    nextState,
    stats: {
      ...baseStats,
      newSegmentsInjected: newBlocks.length,
      refreshedCore,
      promptLength: systemMessage.length,
      presetChanged,
    },
    // 同上：预填只透传给调用方，绝不污染 `dialogueAdded` / `turnLayers`。
    ...(trailingAssistantPrefill ? { trailingAssistantPrefill } : {}),
  };
}

/* ------------------------------------------------------------------ *
 * Batch 2：长对话预设保活（静态预设块提取，只读纯函数）
 * ------------------------------------------------------------------ */

/**
 * 动态召回标签（大小写不敏感）：命中即视为「本轮临时召回」，绝不进入保活快照。
 *
 * 这些标签承载的是 NAI 数据库 / 世界书按轮注入的动态内容，逐轮都在变；
 * 若被当作「静态预设」周期性重灌，只会污染上下文并白烧 Token。
 */
const DYNAMIC_RECALL_TAG_PATTERN =
  /<(latest_human_message|latest_user_message|user_input|nai|recall|supplement|UpdateVariable|mvu|var_update)\b[^>]*>/i;

/**
 * 只读提取「酒馆原生静态预设 + 角色卡」段落，供长对话保活周期性重灌。
 *
 * 语义（**绝不改变任何既有 Diff 行为**，纯只读）：
 * 1. 复用 {@link parsePromptMessages} 得到与 Diff 引擎**逐字同源**的分段视图；
 * 2. 全部收录 `prefixSystemBlocks`（Main Prompt / 角色卡 / 作者注释等静态规则）；
 * 3. 从 `inlineSystemBlocks` 中只保留静态块，剔除：
 *    - 含动态召回标签的块（见 {@link DYNAMIC_RECALL_TAG_PATTERN}）；
 *    - Markdown 表格块（表格由增量 Diff 逐行同步，整块重灌会重复吐数据行）；
 * 4. 去重后按原顺序返回。
 *
 * 红线：**绝不包含任何历史对话**（`dialogueMessages` 完全不参与），
 * 也绝不含任何动态召回内容。
 *
 * @param messages SillyTavern 后端构造的 OpenAI 消息数组。
 * @param lastUserInput 本轮人类真实输入（仅用于末尾 user 消息去重判定）。
 * @param options 与 `parsePromptMessages` 完全一致的兼容开关（可选）。
 * @returns 静态规则 / 角色卡段落数组（无内容时为空数组）。
 */
export function extractStaticPresetBlocksForKeepAlive(
  messages: readonly ChatMessage[] | undefined | null,
  lastUserInput: string,
  options?: ParsePromptMessagesOptions & { preparedTurn?: PreparedTurn },
): string[] {
  const clean = options?.preparedTurn?.parsed;
  const source = clean ? [...clean.prefixSystemBlocks, ...clean.inlineSystemBlocks]
    .map(content => ({ role: 'system' as const, content })) : messages;
  const filtered = source?.map(message => {
    if (typeof message.content !== 'string') return message;
    const content = message.content.replace(
      /<(latest_human_message|latest_user_message|user_input|nai|recall|supplement|UpdateVariable|mvu|var_update)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, '\n\n');
    return { ...message, content };
  });
  const parsed = parsePromptMessages(filtered, lastUserInput, options);
  const collected: string[] = [];
  for (const block of [...parsed.prefixSystemBlocks, ...parsed.inlineSystemBlocks]) {
    const text = String(block ?? '').trim();
    if (!text) continue;
    // 动态召回（NAI 数据库 / 世界书按轮注入）绝不进入保活快照。
    if (DYNAMIC_RECALL_TAG_PATTERN.test(text)) continue;
    // Markdown 数据表由增量 Diff 逐行同步，整块重灌只会重复搬运旧行。
    if (isMarkdownTableBlock(text)) continue;
    collected.push(block);
  }
  // 去重（保持首次出现顺序）：预设里常见同一段规则被 ST 重复拼进多个 system 消息。
  const seen = new Set<string>();
  const result: string[] = [];
  for (const block of collected) {
    const text = String(block ?? '');
    if (!text.trim()) continue;
    if (seen.has(text)) continue;
    seen.add(text);
    result.push(text);
  }
  return result;
}

/**
 * 层栈统计：总层数 / 最近一次全量层号 / 距全量注入的回合数。
 *
 * 回退后必须从存活层重新推导，绝不能沿用单调递增的旧计数器，
 * 否则 `!status`、防遗忘刷新间隔都会与实际栈深度脱节。
 */
function layerStackStats(layers: readonly TurnLayerSnapshot[]): {
  totalTurns: number;
  lastFullInjectTurn: number;
  turnsSinceRefresh: number;
} {
  const ordered = renumberLayers(layers);
  let lastFull = 0;
  for (const layer of ordered) {
    if (layer.mode === 'full') lastFull = layer.turnNumber;
  }
  const totalTurns = ordered.length;
  return {
    totalTurns,
    lastFullInjectTurn: lastFull,
    turnsSinceRefresh: Math.max(0, totalTurns - lastFull),
  };
}
