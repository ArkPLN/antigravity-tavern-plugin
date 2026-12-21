/**
 * SillyTavern 前端「活跃 OpenAI 预设」只读快照采集（Step 16）。
 *
 * 设计红线（全部为纯内存操作）：
 * - 零 DOM 依赖、零网络调用、零写盘操作；
 * - 绝不调用 `saveSettingsDebounced` / `saveSettings` 等任何持久化入口；
 * - 绝不修改 `context` 或 `chatCompletionSettings` 上的任何属性（只读访问）；
 * - 绝不采集预设正文，只产出 `id` / `name` / `contentHash` 三项摘要。
 *
 * 服务端只需比对相邻回合的摘要，即可无感感知用户停用 / 修改 / 切换预设，
 * 全程不需要触碰酒馆设置，也不会产生任何设置篡改风险。
 */
import { digestText, sanitizePromptSourceHints } from '../shared/exact-digest.js';
import type {
  PresetEntrySummary, PresetSnapshot, PresetDialogueHint, PromptSourceHints,
} from '../shared/protocol.js';

/** 仅在已授权的主聊 settings-ready 现场调用，原文仅用于本地匹配与摘要。 */
export function collectPromptSourceHints(
  context: unknown,
  generateData: Record<string, unknown> | undefined,
  options: { intent?: string; substituteParams?: (text: string) => string } = {},
): PromptSourceHints | undefined {
  try {
    const ctx = asPlainObject(context);
    if (!ctx) return;
    const settings = asPlainObject(ctx.chatCompletionSettings) ?? asPlainObject(ctx.oai_settings);
    const messages = Array.isArray(generateData?.messages) ? generateData.messages : undefined;
    const hints: PromptSourceHints = { version: 1 };
    if (messages) hints.messageCount = messages.length;
    const expand = (value: unknown): string =>
      typeof value === 'string' && value.trim() ? (options.substituteParams?.(value) ?? value) : '';
    const prompts = new Map<string, Record<string, any>>();
    for (const prompt of Array.isArray(settings?.prompts) ? settings.prompts : []) {
      const id = safeString(prompt?.identifier);
      if (id && !prompts.has(id)) prompts.set(id, prompt);
    }
    const order = selectOrderItems(
      Array.isArray(settings?.prompt_order) ? settings.prompt_order : [], parseCharacterId(ctx.characterId),
    );
    const active = (order.length ? order : [...prompts.values()]).filter(item => item.enabled === true);
    const history = active.findIndex(item => item.identifier === 'chatHistory');
    // 只在本次采集内按角色索引原文，避免每个预设条目都重扫整段历史。
    const observed = { user: new Map<string, number>(), assistant: new Map<string, number>() };
    messages?.forEach((message, index) => {
      const role = message?.role;
      if ((role === 'user' || role === 'assistant') && typeof message.content === 'string') {
        const lookup = role === 'user' ? observed.user : observed.assistant;
        const text = message.content.trim();
        if (!lookup.has(text)) lookup.set(text, index);
      }
    });
    const presets: PresetDialogueHint[] = [];
    const groups = new Map<string, { role: PresetDialogueHint['role']; depth: number; parts: string[] }>();
    function record(text: string, role: PresetDialogueHint['role'], depth?: number, merged = false) {
      const placement = depth === undefined ? 'prefix' : 'in_chat';
      const index = observed[role].get(text.trim()) ?? -1;
      if (merged && index < 0) return;
      presets.push({
        role, placement, ...digestText(text),
        ...(depth === undefined ? {} : { depth }),
        ...(index < 0 ? {} : { observedMessageIndex: index }),
      });
    }
    const seenIds = new Set<string>();
    for (const [i, item] of active.entries()) {
      const id = safeString(item.identifier);
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      const prompt = prompts.get(id);
      if (!prompt || isSystemMarker(prompt, id)) continue;
      const role = prompt.role;
      if (role !== 'user' && role !== 'assistant') continue;
      const inChat = Number(prompt.injection_position) === 1;
      if (!inChat && i >= history) continue;
      const text = expand(prompt.content);
      if (!text.trim()) continue;
      if (!inChat) {
        record(text, role);
        continue;
      }
      const depth = Number(prompt.injection_depth ?? 0);
      if (!Number.isSafeInteger(depth) || depth < 0) continue;
      record(text, role, depth);
      const key = role + depth;
      const group = groups.get(key) ?? { role, depth, parts: [] as string[] };
      group.parts.push(text);
      groups.set(key, group);
    }
    const singleCount = presets.length;
    for (const { role, depth, parts } of groups.values()) {
      if (parts.length > 1) record(parts.join('\n'), role, depth, true);
    }
    // 仅在超出传输限额时优先保留已观测的合并摘要。
    if (presets.length) hints.presetDialogueHints = presets.length > 64
      ? presets.slice(singleCount).concat(presets.slice(0, singleCount)) : presets;

    const intent = options.intent ?? generateData?.type;
    if (Array.isArray(ctx.chat)) {
      const recent: Array<{ chatIndex: number; role: 'user' | 'assistant'; text: string }> = [];
      let rawChatLength = 0;
      for (let chatIndex = ctx.chat.length - 1; chatIndex >= 0; chatIndex--) {
        const msg = ctx.chat[chatIndex];
        if (!msg || msg.is_system === true) continue;
        const text = String(msg.mes ?? '');
        if (!text.trim()) continue;
        rawChatLength++;
        if (recent.length < 64) recent.push({ chatIndex, role: msg.is_user === true ? 'user' : 'assistant', text });
      }
      const recentDigests = recent.reverse().map(({ chatIndex, role, text }) =>
        ({ chatIndex, role, ...digestText(text) }));
      hints.rawChatWindowHint = { rawChatLength, recentDigests };
      if (intent !== 'impersonate' && intent !== 'continue') {
        const last = recentDigests.at(-1);
        const retry = intent === 'swipe' || intent === 'regenerate';
        const replacing = retry && last?.role === 'assistant' && last.chatIndex === ctx.chat.length - 1;
        const candidate = replacing ? recentDigests.at(-2) : last;
        if (candidate?.role === 'user' && candidate.chatIndex === ctx.chat.length - (replacing ? 2 : 1)) {
          const { exactDigest, trimmedDigest, length } = candidate;
          hints.rawCurrentUserHint = { exactDigest, trimmedDigest, length };
        }
      }
    }
    if (intent === 'impersonate') {
      const text = expand(settings?.impersonation_prompt ?? ctx.oai_settings?.impersonation_prompt
        ?? ctx.impersonation_prompt ?? generateData?.impersonation_prompt);
      if (text.trim()) {
        const tail = messages?.at(-1);
        const content = typeof tail?.content === 'string' ? tail.content.trim() : '';
        hints.impersonateHint = digestText(text);
        if (messages && (tail?.role === 'system' || tail?.role === 'user')
          && (content === text.trim() || (tail.role === 'system' && content.endsWith('\n' + text.trim())))) {
          hints.impersonateHint.observedMessageIndex = messages.length - 1;
          hints.impersonateHint.observedRole = tail.role;
        }
      }
    }
    return Object.keys(hints).length > 1 ? sanitizePromptSourceHints(hints) : undefined;
  } catch {
    return undefined;
  }
}

/** FNV-1a 32 位质数（FNV prime）。 */
const FNV_PRIME = 0x01000193;
/** FNV-1a 32 位标准初值（offset basis）。 */
const FNV_OFFSET_BASIS = 0x811c9dc5;
/** 第二路哈希的独立初值，保证两路输出不相关。 */
const FNV_SECOND_SEED = 0x9e3779b9;

/** 预设快照中单条目的 id / name 最大长度。 */
const MAX_ID_LENGTH = 80;
/** 预设快照中预设名的最大长度。 */
const MAX_PRESET_NAME_LENGTH = 100;
/** 预设快照最多保留的条目数。 */
const MAX_ENTRIES = 200;

/**
 * SillyTavern 全局默认 preset_order 组使用的虚拟角色 ID（`DUMMY_ID`）。
 *
 * ST 在 OpenAI Prompt Manager 里用该常量保存「所有角色通用」的排序组。
 */
const ST_DUMMY_CHARACTER_ID = 100001;

/**
 * 常见系统占位符标识符兜底清单。
 *
 * 这些条目由 ST 在装配阶段动态填充（角色卡 / 世界书 / 聊天历史等），
 * 不属于用户可编辑的预设正文，必须排除在快照之外，避免世界书内容被混入。
 */
/**
 * 预设快照在 `calling_generate` 追踪请求体中可占用的字节预算。
 *
 * `calling_generate` 阶段门禁为 32 KB（足以无损承载大型预设如 44+ 条目，
 * 避免尾部规则被截断漏检）；这里给快照分配 28 KB，其余追踪字段留足 4 KB 余量。
 */
const PRESET_SNAPSHOT_TRACE_BUDGET_BYTES = 28 * 1024;

/** `{"presetName":"","entries":[]}` 的固定结构开销。 */
const PRESET_SNAPSHOT_JSON_BASE_BYTES = 32;

/** 单条目 `{"id":"","name":"","contentHash":""},` 的固定结构开销。 */
const PRESET_SNAPSHOT_ENTRY_BASE_BYTES = 56;

const BUILTIN_MARKER_IDENTIFIERS = new Set<string>([
  'chatHistory',
  'worldInfoBefore',
  'worldInfoAfter',
  'charDescription',
  'charPersonality',
  'scenario',
  'dialogueExamples',
  'personaDescription',
]);

/** 32 位整数混入（`Math.imul` 保证跨引擎 32 位语义一致）。 */
function fnv1a32(text: string, seed: number): number {
  let hash = seed >>> 0;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash >>> 0;
}

/** 反向遍历 + 独立初值的第二路 32 位哈希（提升顺序敏感度）。 */
function fnv1a32Reverse(text: string, seed: number): number {
  let hash = seed >>> 0;
  for (let index = text.length - 1; index >= 0; index -= 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash >>> 0;
}

/**
 * 预设正文的同步轻量哈希（固定 16 位小写 hex）。
 *
 * - 先做空白归一化（连续空白折叠为单个空格并 trim），
 *   保证缩进 / 换行 / 行尾空格的小改动不会误判为「预设被修改」；
 * - 使用纯 JS 确定性双 32 位 FNV-1a（正序 + 反序、不同初值），
 *   浏览器与 Node 端结果 100% 一致，同步执行零异步开销；
 * - 任何真正的内容改动（例如 `字数：3000` → `字数：5000`）都会改变哈希。
 */
export function hashPresetContent(content: string): string {
  const normalized = String(content ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  const forward = fnv1a32(normalized, FNV_OFFSET_BASIS);
  const backward = fnv1a32Reverse(normalized, FNV_SECOND_SEED);
  return forward.toString(16).padStart(8, '0') + backward.toString(16).padStart(8, '0');
}

/**
 * 纯 JS 计算的 UTF-8 字节长度（不依赖 `TextEncoder` / `Buffer`）。
 *
 * 浏览器与 Node 结果一致，且对代理对（emoji 等）按 4 字节计。
 */
export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (
      code >= 0xd800 &&
      code <= 0xdbff &&
      index + 1 < text.length &&
      (text.charCodeAt(index + 1) & 0xfc00) === 0xdc00
    ) {
      bytes += 4;
      index += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

/**
 * 把预设快照裁剪到追踪请求体可承载的字节预算内（按生效顺序优保留前段）。
 *
 * `/ui/trace` 有 4 KB 硬上限，超限会让整条追踪（含 `chatLengthBefore`）
 * 被服务端丢弃。这里只在**上报阶段**裁剪，采集结果本身仍保留全部条目。
 * 预设名永远优先保留，因为它才是「用户切换了哪个预设」的关键信号。
 */
export function trimPresetSnapshotForTrace(
  snapshot: PresetSnapshot | undefined,
  maxBytes = PRESET_SNAPSHOT_TRACE_BUDGET_BYTES,
): PresetSnapshot | undefined {
  if (!snapshot) return undefined;
  const presetName = String(snapshot.presetName ?? '');
  const entries = Array.isArray(snapshot.entries) ? snapshot.entries : [];
  let used = PRESET_SNAPSHOT_JSON_BASE_BYTES + utf8ByteLength(presetName);
  const kept: PresetEntrySummary[] = [];
  for (const entry of entries) {
    const id = String(entry?.id ?? '');
    const name = String(entry?.name ?? '');
    const contentHash = String(entry?.contentHash ?? '');
    if (!id || !contentHash) continue;
    const cost =
      PRESET_SNAPSHOT_ENTRY_BASE_BYTES +
      utf8ByteLength(id) +
      utf8ByteLength(name) +
      utf8ByteLength(contentHash);
    if (used + cost > maxBytes) break;
    used += cost;
    kept.push({ id, name: name || id, contentHash });
  }
  if (!presetName && kept.length === 0) return undefined;
  return { presetName, entries: kept };
}

/** 只取普通对象（数组 / null / 原始值一律视为缺失）。 */
function asPlainObject(value: unknown): Record<string, any> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  return value as Record<string, any>;
}

/** 安全转字符串并 trim（对象直接 toString 不会抛错，但这里仍做防御）。 */
function safeString(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

/** 把 `characterId` 解析为非负整数（无法解析时返回 undefined）。 */
function parseCharacterId(value: unknown): number | undefined {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return undefined;
    return Math.trunc(value);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    // 空串 / 非纯数字一律视为无效，避免 `Number('')` 静默变成 0。
    if (!/^\d+$/.test(trimmed)) return undefined;
    return Math.trunc(Number(trimmed));
  }
  return undefined;
}

/**
 * 按 SillyTavern OpenAI Prompt Manager 规范挑选当前生效的 `order` 分组。
 *
 * 优先级：
 * 1. `character_id === 当前角色 ID` 且有非空 order 的分组；
 * 2. ST 全局默认分组 `character_id === 100001`（DUMMY_ID）；
 * 3. 第一个有非空 order 的分组；
 * 4. 都没有时返回空数组，由调用方走 `prompts` 顺序兜底。
 */
function selectOrderItems(
  promptOrder: unknown[],
  characterId: number | undefined,
): Array<Record<string, any>> {
  const groups: Array<{ group: Record<string, any>; items: unknown[] }> = [];
  for (const rawGroup of promptOrder) {
    const group = asPlainObject(rawGroup);
    if (!group) continue;
    if (!Array.isArray(group.order) || group.order.length === 0) continue;
    groups.push({ group, items: group.order as unknown[] });
  }
  if (groups.length === 0) return [];

  const toItems = (items: unknown[]): Array<Record<string, any>> =>
    items
      .map((item) => asPlainObject(item))
      .filter((item): item is Record<string, any> => item !== undefined);

  if (characterId !== undefined) {
    const matched = groups.find(
      ({ group }) => Number(group.character_id) === characterId,
    );
    if (matched) return toItems(matched.items);
  }

  const dummy = groups.find(
    ({ group }) => Number(group.character_id) === ST_DUMMY_CHARACTER_ID,
  );
  if (dummy) return toItems(dummy.items);

  return toItems(groups[0]!.items);
}

/** 判断是否为系统占位符（`marker` 或常见内置标识符）。 */
function isSystemMarker(prompt: Record<string, any>, identifier: string): boolean {
  if (prompt.marker === true) return true;
  return BUILTIN_MARKER_IDENTIFIERS.has(identifier);
}

/**
 * 采集当前活跃 OpenAI 预设的只读摘要快照。
 *
 * 返回 `undefined` 表示「没有任何可用信息」（无设置对象 / 预设名与条目都为空），
 * 调用方应跳过上报，绝不能让采集失败影响发送主流程。
 *
 * 本函数严格只读：`context` 与 `chatCompletionSettings` 上的任何对象
 * 都不会被写入、删除或重新赋值。
 */
export function collectActivePresetSnapshot(
  context: unknown,
): PresetSnapshot | undefined {
  try {
    const ctx = asPlainObject(context);
    if (!ctx) return undefined;

    // 只读取值：优先 ST 官方 `chatCompletionSettings`，兼容旧版 `oai_settings`。
    const oaiSettings =
      asPlainObject(ctx.chatCompletionSettings) ?? asPlainObject(ctx.oai_settings);
    if (!oaiSettings) return undefined;

    const presetName = safeString(oaiSettings.preset_settings_openai).slice(
      0,
      MAX_PRESET_NAME_LENGTH,
    );

    const prompts = Array.isArray(oaiSettings.prompts) ? oaiSettings.prompts : [];
    const promptByIdentifier = new Map<string, Record<string, any>>();
    for (const rawPrompt of prompts) {
      const prompt = asPlainObject(rawPrompt);
      if (!prompt) continue;
      const identifier = safeString(prompt.identifier);
      if (!identifier) continue;
      if (!promptByIdentifier.has(identifier)) {
        promptByIdentifier.set(identifier, prompt);
      }
    }

    const promptOrder = Array.isArray(oaiSettings.prompt_order)
      ? oaiSettings.prompt_order
      : [];
    const characterId = parseCharacterId(ctx.characterId);
    const orderItems = selectOrderItems(promptOrder, characterId);

    /** 按生效顺序收集，返回 `{ entry, sourcePrompt }` 交给调用方判定。 */
    const candidates: Array<{ identifier: string; prompt: Record<string, any> }> = [];
    if (orderItems.length > 0) {
      for (const item of orderItems) {
        if (item.enabled !== true) continue;
        const identifier = safeString(item.identifier);
        if (!identifier) continue;
        const prompt = promptByIdentifier.get(identifier);
        if (!prompt) continue;
        candidates.push({ identifier, prompt });
      }
    } else if (promptByIdentifier.size > 0) {
      // 兼容兜底：`prompt_order` 缺失（旧版设置 / 首次加载）时按 prompts 顺序取启用项。
      for (const [identifier, prompt] of promptByIdentifier) {
        if (prompt.enabled !== true) continue;
        candidates.push({ identifier, prompt });
      }
    }

    const entries: PresetEntrySummary[] = [];
    const seenIds = new Set<string>();
    for (const { identifier, prompt } of candidates) {
      if (entries.length >= MAX_ENTRIES) break;
      const safeId = safeString(prompt.identifier) || identifier;
      if (!safeId) continue;
      if (isSystemMarker(prompt, safeId)) continue;
      if (typeof prompt.content !== 'string' || prompt.content.trim().length === 0) {
        continue;
      }
      const id = safeId.slice(0, MAX_ID_LENGTH);
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      const safeName = safeString(prompt.name);
      entries.push({
        id,
        name: (safeName || id).slice(0, MAX_ID_LENGTH),
        contentHash: hashPresetContent(prompt.content),
      });
    }

    if (!presetName && entries.length === 0) return undefined;
    return { presetName, entries };
  } catch {
    // 任何异常都静默降级：采集失败绝不阻断发送主流程。
    return undefined;
  }
}
