/**
 * 原位展开的风险确认条文案（零方位词 / 零模态弹窗）。
 *
 * 与任务书逐字一致：说明可达成的效果、合规边界与「随时可切回安全模式」。
 */
export const ENGINE_MODE_CONFIRM_NOTICE_TEXT =
  '切至 ACP 模式可全端直聊与真流式输出；仅限个人自用，已自动拦截后台扩展与工具调用，随时可切回安全模式。';

/**
 * ACP 模式状态胶囊文案（独立 ACP 状态栏与安全模式切换入口共用）。
 *
 * 这是两个分支唯一的共享文案常量：安全模式仅用它做风险确认条的标题，
 * ACP 独立状态栏用它渲染绿色 / 青色微光状态胶囊。
 */
export const ACP_MODE_BADGE_TEXT = 'ACP 模式';
/** ACP 模式状态胶囊的元素 ID（独立 ACP 状态栏使用）。 */
export const ACP_MODE_BADGE_ID = 'agy-acp-badge';
/** ACP 前缀缓存命中率胶囊的元素 ID（独立 ACP 状态栏使用）。 */
export const ACP_CACHE_BADGE_ID = 'agy-acp-cache-badge';

/**
 * ACP 模式的合规与风险说明（独立状态栏 `说明` 按钮原位展开的正文）。
 *
 * 要点：官方 ACP 协议直连有状态会话（全端原生输入与真流式输出）；
 * 仅限个人自用，已自动拦截后台静默扩展与工具调用。
 */
export const ACP_MODE_BADGE_TOOLTIP =
  '当前为 ACP 模式（官方 ACP 协议直连有状态会话，全端原生输入与真流式输出）。仅限个人自用，已自动拦截后台静默扩展与工具调用。';

/** ACP 独立状态栏合规说明卡片文案（与 tooltip 同源）。 */
export const ACP_MODE_NOTICE_TEXT = ACP_MODE_BADGE_TOOLTIP;

/** ACP 前缀缓存命中率文案前缀（例如「缓存 93%」）。 */
export const ACP_CACHE_BADGE_PREFIX = '缓存 ';

/** ACP 用量快照（与协议层 `AcpUsageStats` 结构等价，此处只读消费）。 */
export interface AcpUsageLike {
  inputTokens?: number;
  outputTokens?: number;
  cachedReadTokens?: number;
  cachedWriteTokens?: number;
  thoughtTokens?: number;
  totalTokens?: number;
}

/** 前缀缓存命中率的计算结果（纯数据）。 */
export interface AcpCacheHitView {
  /** 命中率整数百分比（0..100）。 */
  percent: number;
  /** 分子：缓存命中的读取 Token 数。 */
  cachedReadTokens: number;
  /** 分母：输入 Token + 缓存命中读取 Token。 */
  totalTokens: number;
  /** 状态行紧凑文案，例如「缓存 93%」。 */
  text: string;
  /** 悬浮精确说明（含 thoughtTokens）。 */
  title: string;
}

/** 安全取非负整数（缺失 / 非法值一律按 0 处理，绝不抛错）。 */
function nonNegativeInt(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  return Math.trunc(numeric);
}

/**
 * 计算 ACP 前缀缓存命中率（纯函数）。
 *
 * - 分母为 `inputTokens + cachedReadTokens`，任一项缺失按 0 处理；
 * - 分母为 0 时返回 `null`（调用方必须保持徽标隐藏，绝不显示 0%）；
 * - 命中率取整为 `Math.round(cachedReadTokens / total * 100)`。
 */
export function computeAcpCacheHit(usage?: AcpUsageLike | null): AcpCacheHitView | null {
  if (!usage || typeof usage !== 'object') return null;
  const cachedReadTokens = nonNegativeInt(usage.cachedReadTokens);
  const inputTokens = nonNegativeInt(usage.inputTokens);
  const totalTokens = inputTokens + cachedReadTokens;
  if (totalTokens <= 0) return null;
  const percent = Math.round((cachedReadTokens / totalTokens) * 100);
  const thoughtTokens = nonNegativeInt(usage.thoughtTokens);
  return {
    percent,
    cachedReadTokens,
    totalTokens,
    text: `${ACP_CACHE_BADGE_PREFIX}${percent}%`,
    title: `前缀缓存命中 ${cachedReadTokens} / ${totalTokens} Token（${percent}%）；思考 Token ${thoughtTokens}`,
  };
}
