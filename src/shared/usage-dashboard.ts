import { resolveUsageAccounting } from './usage-accounting.js';
import type {
  AcpUsageChatOption,
  AcpCacheFreshnessInfo,
  AcpCacheTtlSource,
  AcpContextUsage,
  AcpUsageDashboardResponse,
  AcpUsageLedgerRecord,
  AcpUsageOverview,
  AcpUsagePeriod,
  AcpUsageRankItem,
  AcpUsageSummary,
  AcpUsageTrendBucket,
  OfficialQuotaSnapshot,
} from './protocol.js';
/** 本机默认节点 ID 与用量统计节点筛选常量（保持账本模块零跨模块耦合）。 */
const LOCAL_NODE_ID = 'local';
const USAGE_NODE_SCOPE_ACTIVE = '__active__';
const USAGE_NODE_SCOPE_ALL = '__all__';

/** 按日归档桶的最大保留天数（约 3 年，防止极长期运行导致文件无限增长）。 */
export const MAX_DAILY_ARCHIVE_DAYS = 1095;

/** 聊天标签脱敏后的最大长度。 */
export const CHAT_LABEL_MAX_LENGTH = 48;
/** 聊天标签无法脱敏时使用的兜底文案。 */
export const UNNAMED_CHAT_LABEL = '未命名会话';
/** 短会话 ID 的保留长度。 */
export const SHORT_SESSION_ID_MAX_LENGTH = 12;
/** 缺省（缺省 / 非法）用量周期。 */
export const DEFAULT_USAGE_PERIOD: AcpUsagePeriod = 'today';

/** 安全取非负整数（缺失 / 非法 / 负值一律按 0 处理，绝不抛错）。 */
export function nonNegativeInt(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  return Math.trunc(numeric);
}

/** 安全取「非负整数或 null」（用于 ttft / generation 这类可缺失的耗时）。 */
export function nullablePositiveNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) return null;
  return Math.trunc(numeric);
}


/** 保留 1 位小数。 */
export function round1(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10) / 10;
}

/** 归一化任意来源的用量周期（缺省 / 非法回落 `today`）。 */
export function normalizeUsagePeriod(raw: unknown): AcpUsagePeriod {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (value === 'today') return 'today';
  if (value === '7d') return '7d';
  if (value === '30d') return '30d';
  if (value === 'all') return 'all';
  return DEFAULT_USAGE_PERIOD;
}

/**
 * 疑似密钥 / 凭据的标签特征（命中即整体回落为 {@link UNNAMED_CHAT_LABEL}）。
 *
 * 覆盖：Bearer、`sk-*`、api key / access token 一类的键名、常见云厂商前缀、
 * JWT 三段式，以及任何 32 字符以上的连续长串（典型密钥形态）。
 */
const SENSITIVE_LABEL_PATTERNS: readonly RegExp[] = [
  /\bbearer\b/i,
  /\bsk-[A-Za-z0-9_-]{6,}/,
  /\bapi[\s_-]?key\b/i,
  /\b(?:access|refresh|auth|id)?[\s_-]?token\b/i,
  /\bsecret\b/i,
  /\bpassw(?:or)?d\b/i,
  /\bauthorization\b/i,
  /\bcookie\b/i,
  /\bgh[pousr]_[A-Za-z0-9]{10,}/,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\b[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/,
  /[A-Za-z0-9_-]{32,}/,
];

/**
 * 脱敏聊天标签（纯函数）。
 *
 * - 去除全部控制字符并折叠连续空白；
 * - 截断至最多 {@link CHAT_LABEL_MAX_LENGTH} 个字符；
 * - 疑似密钥 / bearer / token 模式或空串一律回落 {@link UNNAMED_CHAT_LABEL}。
 */
export function sanitizeChatLabel(raw: unknown): string {
  if (typeof raw !== 'string') return UNNAMED_CHAT_LABEL;
  const flattened = raw
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!flattened) return UNNAMED_CHAT_LABEL;
  if (SENSITIVE_LABEL_PATTERNS.some((pattern) => pattern.test(flattened))) {
    return UNNAMED_CHAT_LABEL;
  }
  const truncated = flattened.slice(0, CHAT_LABEL_MAX_LENGTH).trim();
  return truncated || UNNAMED_CHAT_LABEL;
}

export function formatAcpChatLabel(chatKey: string): string {
  const raw = chatKey;
  const collapsed = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  const separator = collapsed.indexOf('::');
  const rawName = separator >= 0 ? collapsed.slice(0, separator).trim() : collapsed;
  const rawSuffix = separator >= 0 ? collapsed.slice(separator + 2).trim() : '';
  const timeMatch = rawSuffix.match(
    /(?:^|[^\d])(\d{4})-(\d{2})-(\d{2})@(\d{2})h(\d{2})m(?:\d{2}s(?:\d+ms)?)?(?:$|[^\w-])/,
  );
  const timeTag = timeMatch
    ? `${timeMatch[2]}-${timeMatch[3]} ${timeMatch[4]}:${timeMatch[5]}`
    : '';
  try {
    const safeName = sanitizeChatLabel(rawName);
    if (!timeTag || safeName === '未命名会话') return safeName;
    const suffix = ` · ${timeTag}`;
    const maxNameLen = Math.max(1, 48 - suffix.length);
    const trimmedName = safeName.slice(0, maxNameLen).trim();
    return sanitizeChatLabel(trimmedName + suffix);
  } catch {
    return '未命名会话';
  }
}

export function cleanSessionId(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().replace(/[^A-Za-z0-9_-]/g, '') : '';
}

/** 脱敏短会话 ID（只保留安全字符与固定长度，绝不落盘完整会话 ID）。 */
export function sanitizeShortSessionId(raw: unknown): string {
  return cleanSessionId(raw).slice(0, SHORT_SESSION_ID_MAX_LENGTH);
}

/** 合法节点 ID 形状（安全短 ID，绝不含控制字符或空白）。 */
const LEDGER_NODE_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

/** 节点展示名最大长度（与聊天标签一致）。 */
export const NODE_NAME_MAX_LENGTH = 48;

/** 归一化账本记录的归属节点 ID：缺失、非法或保留筛选字一律回落 `'local'`。 */
export function sanitizeLedgerNodeId(raw: unknown): string {
  if (typeof raw !== 'string') return LOCAL_NODE_ID;
  const value = raw.trim();
  if (!value || value === USAGE_NODE_SCOPE_ACTIVE || value === USAGE_NODE_SCOPE_ALL) {
    return LOCAL_NODE_ID;
  }
  return LEDGER_NODE_ID_PATTERN.test(value) ? value : LOCAL_NODE_ID;
}

/**
 * 脱敏节点展示名（纯函数）：
 * - 去除控制字符并折叠空白，截断至 48 字符；
 * - 命中敏感密钥/令牌特征或空串一律返回 `undefined`，绝不落盘凭据。
 */
export function sanitizeLedgerNodeName(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const flattened = raw
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!flattened) return undefined;
  if (SENSITIVE_LABEL_PATTERNS.some((pattern) => pattern.test(flattened))) {
    return undefined;
  }
  const truncated = flattened.slice(0, NODE_NAME_MAX_LENGTH).trim();
  return truncated || undefined;
}

/** 解析单条账本记录归属的节点 ID（老记录缺省无损视为 `'local'`）。 */
export function resolveRecordNodeId(
  record: { nodeId?: string } | null | undefined,
): string {
  return record?.nodeId ? sanitizeLedgerNodeId(record.nodeId) : LOCAL_NODE_ID;
}

/** 节点筛选参数（可选；未传 `nodeScope` 时默认 `'__all__'` 以保持向后兼容）。 */
export interface AcpUsageNodeFilterOptions {
  includeRecords?: boolean;
  chatRef?: string;
  limit?: number;
  cursor?: string;
  nodeScope?: string;
  activeNodeId?: string;
}

/** 解析 `nodeScope` + `activeNodeId` 为规范筛选范围及目标 `nodeId`（`null` 表示全部节点）。 */
export function resolveUsageNodeFilter(
  options?: AcpUsageNodeFilterOptions,
): { scope: string; activeNodeId: string; targetNodeId: string | null } {
  const activeNodeId = sanitizeLedgerNodeId(options?.activeNodeId);
  const rawScope = typeof options?.nodeScope === 'string' ? options.nodeScope.trim() : '';
  if (!rawScope || rawScope === USAGE_NODE_SCOPE_ALL || rawScope === 'all') {
    return { scope: USAGE_NODE_SCOPE_ALL, activeNodeId, targetNodeId: null };
  }
  if (rawScope === USAGE_NODE_SCOPE_ACTIVE || rawScope === 'active') {
    return { scope: USAGE_NODE_SCOPE_ACTIVE, activeNodeId, targetNodeId: activeNodeId };
  }
  const specific = sanitizeLedgerNodeId(rawScope);
  return { scope: specific, activeNodeId, targetNodeId: specific };
}

/**
 * 计算每秒输出 Token（含思考 Token）。
 *
 * - 分子为含思考输出，`<= 0` 时返回 `null`；
 * - 分母优先取 `generationMs`（`>= 50ms` 才采用），过短 / 缺失时回退
 *   `elapsedMs`（同样要求 `>= 50ms`），仍不满足则返回 `null`；
 * - 结果保留 1 位小数。
 */
export function computeTokensPerSec(
  outputTokens: number,
  thoughtTokens: number,
  generationMs: number | null | undefined,
  elapsedMs: number | null | undefined,
): number | null {
  const numerator = resolveUsageAccounting({ outputTokens, thoughtTokens }).outputWithThoughtTokens;
  if (numerator <= 0) return null;
  const minimumDenominatorMs = 50;
  let denominator = Number(generationMs);
  if (!Number.isFinite(denominator) || denominator < minimumDenominatorMs) {
    denominator = Number(elapsedMs);
  }
  if (!Number.isFinite(denominator) || denominator < minimumDenominatorMs) {
    return null;
  }
  return round1(numerator / (denominator / 1000));
}

/**
 * 计算前缀缓存命中率（与 `src/st-ui-extension/ui-lock.ts` 的
 * `computeAcpCacheHit` **完全同口径**）。
 *
 * - 分母恒为 `inputTokens + cachedReadTokens`，任一项非正按 0 处理；
 *   该口径天然保证命中率 `<= 100%`，绝不会出现除零或越界；
 * - 分母为 0 时返回 `null`（调用方必须隐藏该指标，绝不显示 0%）；
 * - 返回值范围 `0..100`，保留 1 位小数。
 *
 * 说明：账本中的 `inputTokens` 是「新增输入」、`cachedReadTokens` 是
 * 「缓存命中读取」，与 `ui-lock.ts` 的同名字段拆分口径逐字一致，
 * 因此状态栏徽标与用量看板显示的命中率逐位相同。
 */
export function computeCacheHitRate(
  inputTokens: number,
  cachedReadTokens: number,
): number | null {
  const cachedRead = nonNegativeInt(cachedReadTokens);
  const input = nonNegativeInt(inputTokens);
  const denominator = input + cachedRead;
  if (denominator <= 0) return null;
  const percent = (cachedRead / denominator) * 100;
  if (!Number.isFinite(percent)) return null;
  return round1(Math.min(100, Math.max(0, percent)));
}


/* ------------------------------------------------------------------ *
 * 周期聚合（纯函数）
 * ------------------------------------------------------------------ */

/** 本地时区当天 00:00:00.000 的时间戳。 */
function startOfLocalDay(ms: number): number {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** 以「本地日」为步长平移（自动处理夏令时）。 */
function shiftLocalDays(ms: number, deltaDays: number): number {
  const date = new Date(ms);
  date.setDate(date.getDate() + deltaDays);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** 以「本地小时」为步长平移。 */
function shiftLocalHours(ms: number, deltaHours: number): number {
  const date = new Date(ms);
  date.setHours(date.getHours() + deltaHours, 0, 0, 0);
  return date.getTime();
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** 小时桶的 key（两位小时）。 */
function hourKey(ms: number): string {
  return pad2(new Date(ms).getHours());
}

/** 小时桶的展示文案。 */
function hourLabel(ms: number): string {
  return `${hourKey(ms)}时`;
}

/** 天桶的 key（YYYY-MM-DD）。 */
export function dayKey(ms: number): string {
  const date = new Date(ms);
  return String(date.getFullYear()) + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
}

/** 天桶的展示文案（MM-DD）。 */
function dayLabel(ms: number): string {
  const date = new Date(ms);
  return pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
}

/** 周期起点（负无穷表示不设下限）。 */
function periodStartMs(period: AcpUsagePeriod, todayStart: number): number {
  if (period === 'today') return todayStart;
  if (period === '7d') return shiftLocalDays(todayStart, -6);
  if (period === '30d') return shiftLocalDays(todayStart, -29);
  return Number.NEGATIVE_INFINITY;
}

/** 按周期筛选记录（all 不做时间上限裁剪）。 */
function filterRecords(
  records: readonly AcpUsageLedgerRecord[],
  period: AcpUsagePeriod,
  todayStart: number,
  nowMs: number,
): AcpUsageLedgerRecord[] {
  const start = periodStartMs(period, todayStart);
  const result: AcpUsageLedgerRecord[] = [];
  for (const record of records) {
    if (!record) continue;
    const ts = Number(record.ts);
    if (!Number.isFinite(ts)) continue;
    if (ts < start) continue;
    if (period !== 'all' && ts > nowMs) continue;
    result.push(record);
  }
  return result;
}

/** 归档桶中的单个模型 / 会话聚合项（脱敏纯数值）。 */
export interface AcpUsageArchivedRankEntry {
  totalTokens: number;
  calls: number;
  inputTokens: number;
  cachedReadTokens: number;
  rateSum: number;
  rateCount: number;
}

/** 归档桶中的按小时聚合项（保障单日超 500 条时今日小时图依然无损）。 */
export interface AcpUsageArchivedHourEntry {
  totalTokens: number;
  calls: number;
}

/** 按日归档桶中单个运行节点的聚合统计（脱敏纯数值）。 */
export interface AcpUsageDailyArchiveNodeStats {
  calls: number;
  totalTokens: number;
  inputTokens: number;
  cachedReadTokens: number;
  cachedWriteTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  hourly?: Record<string, AcpUsageArchivedHourEntry>;
  byModel: Record<string, AcpUsageArchivedRankEntry>;
  byChat: Record<string, AcpUsageArchivedRankEntry>;
}

/** 被滚动淘汰的历史明细折叠成的按日归档桶（脱敏纯数值，绝不含正文与凭据）。 */
export interface AcpUsageDailyArchiveBucket {
  /** 本地自然日（YYYY-MM-DD）。 */
  date: string;
  calls: number;
  totalTokens: number;
  inputTokens: number;
  cachedReadTokens: number;
  cachedWriteTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  hourly?: Record<string, AcpUsageArchivedHourEntry>;
  byModel: Record<string, AcpUsageArchivedRankEntry>;
  byChat: Record<string, AcpUsageArchivedRankEntry>;
  /** 按运行节点拆分的归档统计；旧账本缺失此字段时整桶无损归属 `'local'`。 */
  byNode?: Record<string, AcpUsageDailyArchiveNodeStats>;
}

/** 合法自然日键格式（YYYY-MM-DD）。 */
export const ARCHIVE_DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
/** 合法小时键格式（00..23）。 */
export const ARCHIVE_HOUR_KEY_PATTERN = /^(?:[01]\d|2[0-3])$/;

/** 按周期筛选按日归档桶（按 YYYY-MM-DD 字典序闭区间比较，与本地时区日界完全一致）。 */
function filterArchivedDays(
  archivedDays: readonly AcpUsageDailyArchiveBucket[] | undefined,
  period: AcpUsagePeriod,
  todayStart: number,
): AcpUsageDailyArchiveBucket[] {
  if (!Array.isArray(archivedDays) || archivedDays.length === 0) return [];
  const todayKey = dayKey(todayStart);
  const startKey =
    period === 'today'
      ? todayKey
      : period === '7d'
        ? dayKey(shiftLocalDays(todayStart, -6))
        : period === '30d'
          ? dayKey(shiftLocalDays(todayStart, -29))
          : '';
  const result: AcpUsageDailyArchiveBucket[] = [];
  for (const bucket of archivedDays) {
    if (!bucket || typeof bucket.date !== 'string') continue;
    if (!ARCHIVE_DATE_KEY_PATTERN.test(bucket.date)) continue;
    if (bucket.calls <= 0 && bucket.totalTokens <= 0) continue;
    if (period !== 'all') {
      if (bucket.date < startKey || bucket.date > todayKey) continue;
    }
    result.push(bucket);
  }
  return result;
}

/** 按目标 `nodeId` 投影按日归档桶（旧桶缺失 `byNode` 时无损归属 `'local'`）。 */
function projectArchivedDaysForNode(
  archivedDays: readonly AcpUsageDailyArchiveBucket[] | undefined,
  targetNodeId: string | null,
): AcpUsageDailyArchiveBucket[] {
  if (!Array.isArray(archivedDays) || archivedDays.length === 0) return [];
  if (targetNodeId === null) return archivedDays.slice();
  const projected: AcpUsageDailyArchiveBucket[] = [];
  for (const bucket of archivedDays) {
    if (!bucket || typeof bucket.date !== 'string') continue;
    if (bucket.byNode && Object.keys(bucket.byNode).length > 0) {
      const nodeStats = Object.prototype.hasOwnProperty.call(bucket.byNode, targetNodeId)
        ? bucket.byNode![targetNodeId] : undefined;
      if (!nodeStats || (nodeStats.calls <= 0 && nodeStats.totalTokens <= 0)) continue;
      projected.push({
        date: bucket.date,
        calls: nodeStats.calls,
        totalTokens: nodeStats.totalTokens,
        inputTokens: nodeStats.inputTokens,
        cachedReadTokens: nodeStats.cachedReadTokens,
        cachedWriteTokens: nodeStats.cachedWriteTokens,
        outputTokens: nodeStats.outputTokens,
        thoughtTokens: nodeStats.thoughtTokens,
        ...(nodeStats.hourly ? { hourly: nodeStats.hourly } : {}),
        byModel: nodeStats.byModel,
        byChat: nodeStats.byChat,
      });
    } else if (targetNodeId === LOCAL_NODE_ID) {
      // 向后兼容：旧归档桶不含 `byNode` 时整桶无损归属 `'local'`。
      projected.push(bucket);
    }
  }
  return projected;
}

/** 将一条即将被滚动淘汰的明细折叠进按日归档桶（同时更新总计与 `byNode[nodeId]`）。 */
export function foldRecordIntoDailyArchive(
  archive: Map<string, AcpUsageDailyArchiveBucket>,
  record: AcpUsageLedgerRecord,
): void {
  const ts = Number(record?.ts);
  if (!Number.isFinite(ts) || ts <= 0) return;
  const date = dayKey(ts);
  let bucket = archive.get(date);
  if (!bucket) {
    bucket = { date, ...emptyArchiveStats(), byNode: Object.create(null) };
    archive.set(date, bucket);
  }
  const total = resolveUsageAccounting(record).accountedTotalTokens;
  const input = nonNegativeInt(record.inputTokens);
  const cachedRead = nonNegativeInt(record.cachedReadTokens);
  const cachedWrite = nonNegativeInt(record.cachedWriteTokens);
  const output = resolveUsageAccounting(record).outputWithThoughtTokens;
  const thought = nonNegativeInt(record.thoughtTokens);
  const hour = hourKey(ts);
  const rate = Number(record.tokensPerSec);
  const validRate = Number.isFinite(rate) && rate > 0 ? rate : 0;
  const modelKey =
    (typeof record.modelId === 'string' && record.modelId.trim()
      ? normalizeModelId(record.modelId)
      : 'unknown') || 'unknown';
  const chatKey =
    typeof record.chatLabel === 'string' && record.chatLabel.trim()
      ? sanitizeChatLabel(record.chatLabel)
      : UNNAMED_CHAT_LABEL;

  const foldIntoTarget = (target: AcpUsageDailyArchiveNodeStats): void => {
    target.outputTokens = resolveUsageAccounting(target).outputWithThoughtTokens + output;
    target.calls += 1;
    target.totalTokens += total;
    target.inputTokens += input;
    target.cachedReadTokens += cachedRead;
    target.cachedWriteTokens += cachedWrite;
    target.thoughtTokens += thought;
    if (!target.hourly) target.hourly = {};
    const hourEntry = target.hourly[hour] ?? { totalTokens: 0, calls: 0 };
    hourEntry.totalTokens += total;
    hourEntry.calls += 1;
    target.hourly[hour] = hourEntry;

    const addRank = (
      map: Record<string, AcpUsageArchivedRankEntry>,
      rawKey: string,
    ): void => {
      const existing = map[rawKey] ?? {
        totalTokens: 0,
        calls: 0,
        inputTokens: 0,
        cachedReadTokens: 0,
        rateSum: 0,
        rateCount: 0,
      };
      existing.totalTokens += total;
      existing.calls += 1;
      existing.inputTokens += input;
      existing.cachedReadTokens += cachedRead;
      if (validRate > 0) {
        existing.rateSum = round1(existing.rateSum + validRate);
        existing.rateCount += 1;
      }
      map[rawKey] = existing;
    };
    addRank(target.byModel, modelKey);
    addRank(target.byChat, chatKey);
  };

  // 若旧桶刚从磁盘恢复且原本没有 `byNode`，先把旧桶已有总计无损迁入 `byNode['local']`
  // 再累加新淘汰记录，确保同一天新旧混合淘汰时总计与各节点之和严格守恒。
  if (!bucket.byNode || Object.keys(bucket.byNode).length === 0) {
    bucket.byNode = Object.create(null);
    if (bucket.calls > 0 || bucket.totalTokens > 0) {
      const clonedHourly: Record<string, AcpUsageArchivedHourEntry> = Object.create(null);
      if (bucket.hourly) {
        for (const [h, e] of Object.entries(bucket.hourly)) {
          if (e) clonedHourly[h] = { ...e };
        }
      }
      const clonedModel: Record<string, AcpUsageArchivedRankEntry> = Object.create(null);
      for (const [k, e] of Object.entries(bucket.byModel)) {
        if (e) clonedModel[k] = { ...e };
      }
      const clonedChat: Record<string, AcpUsageArchivedRankEntry> = Object.create(null);
      for (const [k, e] of Object.entries(bucket.byChat)) {
        if (e) clonedChat[k] = { ...e };
      }
      bucket.byNode![LOCAL_NODE_ID] = {
        calls: bucket.calls,
        totalTokens: bucket.totalTokens,
        inputTokens: bucket.inputTokens,
        cachedReadTokens: bucket.cachedReadTokens,
        cachedWriteTokens: bucket.cachedWriteTokens,
        outputTokens: bucket.outputTokens,
        thoughtTokens: bucket.thoughtTokens,
        hourly: clonedHourly,
        byModel: clonedModel,
        byChat: clonedChat,
      };
    }
  }

  foldIntoTarget(bucket);
  const nodeId = resolveRecordNodeId(record);
  let nodeStats = bucket.byNode![nodeId];
  if (!nodeStats) {
    nodeStats = emptyArchiveStats();
    bucket.byNode![nodeId] = nodeStats;
  }
  foldIntoTarget(nodeStats);
}

// 长期桶仅参与全部周期汇总，不作为某个实际日期展示。
export const LIFETIME_DATE = '0000-00-00';

function emptyArchiveStats(): AcpUsageDailyArchiveNodeStats {
  return {
    calls: 0, totalTokens: 0, inputTokens: 0, cachedReadTokens: 0,
    cachedWriteTokens: 0, outputTokens: 0, thoughtTokens: 0,
    byModel: Object.create(null), byChat: Object.create(null),
  };
}

export function emptyLifetime(): AcpUsageDailyArchiveBucket {
  return { date: LIFETIME_DATE, ...emptyArchiveStats(), byNode: Object.create(null) };
}

function mergeStats(target: AcpUsageDailyArchiveNodeStats, source: AcpUsageDailyArchiveNodeStats): void {
  target.outputTokens = resolveUsageAccounting(target).outputWithThoughtTokens +
    resolveUsageAccounting(source).outputWithThoughtTokens;
  for (const key of ['calls', 'totalTokens', 'inputTokens', 'cachedReadTokens',
    'cachedWriteTokens', 'thoughtTokens'] as const) target[key] += source[key];
  for (const field of ['byChat', 'byModel'] as const) {
    for (const [key, entry] of Object.entries(source[field])) {
      const existing = target[field][key];
      if (!existing) target[field][key] = { ...entry };
      else {
        for (const k of ['calls', 'totalTokens', 'inputTokens', 'cachedReadTokens',
          'rateCount', 'rateSum'] as const) existing[k] += entry[k];
        existing.rateSum = round1(existing.rateSum);
      }
    }
  }
}

/** 将超期日桶合并进终身统计，按日期升序返回本次移除的键。 */
export function pruneDailyArchive(
  archive: Map<string, AcpUsageDailyArchiveBucket>,
  lifetime: AcpUsageDailyArchiveBucket,
): string[] {
  if (archive.size <= MAX_DAILY_ARCHIVE_DAYS) return [];
  const evicted = [...archive.keys()].sort().slice(0, -MAX_DAILY_ARCHIVE_DAYS);
  const nodes = lifetime.byNode ??= Object.create(null);
  for (const date of evicted) {
    const day = archive.get(date)!;
    mergeStats(lifetime, day);
    for (const [id, stats] of Object.entries(day.byNode ?? { local: day })) {
      if (!nodes[id]) nodes[id] = emptyArchiveStats();
      mergeStats(nodes[id]!, stats);
    }
    archive.delete(date);
  }
  return evicted;
}

/** 生成连续补齐的趋势桶骨架（无调用的桶保持 0）。 */
function buildTrendSkeleton(
  period: AcpUsagePeriod,
  todayStart: number,
  nowMs: number,
  records: readonly AcpUsageLedgerRecord[],
  archivedDays: readonly AcpUsageDailyArchiveBucket[] = [],
): { granularity: 'hour' | 'day'; buckets: AcpUsageTrendBucket[] } {
  if (period === 'today') {
    const buckets: AcpUsageTrendBucket[] = [];
    const lastHour = new Date(nowMs);
    lastHour.setMinutes(0, 0, 0);
    const lastHourMs = lastHour.getTime();
    for (let cursor = todayStart; cursor <= lastHourMs; cursor = shiftLocalHours(cursor, 1)) {
      buckets.push({ key: hourKey(cursor), label: hourLabel(cursor), totalTokens: 0, calls: 0 });
    }
    return { granularity: 'hour', buckets };
  }
  if (period === '7d' || period === '30d') {
    const spanDays = period === '7d' ? 7 : 30;
    const buckets: AcpUsageTrendBucket[] = [];
    let cursor = shiftLocalDays(todayStart, -(spanDays - 1));
    for (let index = 0; index < spanDays; index += 1) {
      buckets.push({ key: dayKey(cursor), label: dayLabel(cursor), totalTokens: 0, calls: 0 });
      cursor = shiftLocalDays(cursor, 1);
    }
    return { granularity: 'day', buckets };
  }
  // all：按活跃记录与按日归档桶实际覆盖的日期生成有序天桶（无记录时为空）。
  const byKey = new Map<string, AcpUsageTrendBucket>();
  for (const record of records) {
    const ts = Number(record.ts);
    if (!Number.isFinite(ts)) continue;
    const key = dayKey(ts);
    if (!byKey.has(key)) {
      byKey.set(key, { key, label: dayLabel(ts), totalTokens: 0, calls: 0 });
    }
  }
  for (const archived of archivedDays) {
    if (!archived || archived.date === LIFETIME_DATE || !ARCHIVE_DATE_KEY_PATTERN.test(archived.date)) continue;
    if (!byKey.has(archived.date)) {
      byKey.set(archived.date, {
        key: archived.date,
        label: archived.date.slice(5),
        totalTokens: 0,
        calls: 0,
      });
    }
  }
  const buckets = Array.from(byKey.keys())
    .sort()
    .map((key) => byKey.get(key) as AcpUsageTrendBucket);
  return { granularity: 'day', buckets };
}

/** 把活跃记录与按日归档桶累加进趋势桶。 */
function accumulateTrend(
  buckets: readonly AcpUsageTrendBucket[],
  granularity: 'hour' | 'day',
  records: readonly AcpUsageLedgerRecord[],
  archivedDays: readonly AcpUsageDailyArchiveBucket[] = [],
): AcpUsageTrendBucket[] {
  const byKey = new Map<string, AcpUsageTrendBucket>();
  for (const bucket of buckets) byKey.set(bucket.key, bucket);
  for (const record of records) {
    const ts = Number(record.ts);
    if (!Number.isFinite(ts)) continue;
    const key = granularity === 'hour' ? hourKey(ts) : dayKey(ts);
    const bucket = byKey.get(key);
    if (!bucket) continue;
    bucket.totalTokens += resolveUsageAccounting(record).accountedTotalTokens;
    bucket.calls += 1;
  }
  for (const archived of archivedDays) {
    if (!archived) continue;
    if (granularity === 'hour') {
      if (!archived.hourly) continue;
      for (const [hour, entry] of Object.entries(archived.hourly)) {
        const bucket = byKey.get(hour);
        if (!bucket || !entry) continue;
        bucket.totalTokens += nonNegativeInt(entry.totalTokens);
        bucket.calls += nonNegativeInt(entry.calls);
      }
    } else {
      const bucket = byKey.get(archived.date);
      if (!bucket) continue;
      bucket.totalTokens += resolveUsageAccounting(archived).accountedTotalTokens;
      bucket.calls += nonNegativeInt(archived.calls);
    }
  }
  return buckets.slice();
}

/** 取峰值桶（最大 totalTokens 的非零桶；全 0 或空返回 null）。 */
function pickPeakBucket(
  buckets: readonly AcpUsageTrendBucket[],
): AcpUsageTrendBucket | null {
  let peak: AcpUsageTrendBucket | null = null;
  for (const bucket of buckets) {
    if (!bucket || bucket.totalTokens <= 0) continue;
    if (!peak || bucket.totalTokens > peak.totalTokens) peak = bucket;
  }
  return peak ? { ...peak } : null;
}

/** 排行累加器。 */
interface RankAccumulator {
  key: string;
  label: string;
  totalTokens: number;
  calls: number;
  rateSum: number;
  rateCount: number;
  inputTokens: number;
  cachedReadTokens: number;
}

/** 把记录累加进排行表。 */
function accumulateRank(
  table: Map<string, RankAccumulator>,
  key: string,
  label: string,
  record: AcpUsageLedgerRecord,
): void {
  let item = table.get(key);
  if (!item) {
    item = {
      key,
      label,
      totalTokens: 0,
      calls: 0,
      rateSum: 0,
      rateCount: 0,
      inputTokens: 0,
      cachedReadTokens: 0,
    };
    table.set(key, item);
  }
  item.totalTokens += resolveUsageAccounting(record).accountedTotalTokens;
  item.calls += 1;
  item.inputTokens += nonNegativeInt(record.inputTokens);
  item.cachedReadTokens += nonNegativeInt(record.cachedReadTokens);
  const rate = Number(record.tokensPerSec);
  if (Number.isFinite(rate) && rate > 0) {
    item.rateSum = round1(item.rateSum + rate);
    item.rateCount += 1;
  }
}

/** 把按日归档桶里的模型/会话项合并进排行表。 */
function accumulateArchivedRank(
  table: Map<string, RankAccumulator>,
  key: string,
  label: string,
  entry: AcpUsageArchivedRankEntry,
): void {
  let item = table.get(key);
  if (!item) {
    item = {
      key,
      label,
      totalTokens: 0,
      calls: 0,
      rateSum: 0,
      rateCount: 0,
      inputTokens: 0,
      cachedReadTokens: 0,
    };
    table.set(key, item);
  }
  item.totalTokens += nonNegativeInt(entry.totalTokens);
  item.calls += nonNegativeInt(entry.calls);
  item.inputTokens += nonNegativeInt(entry.inputTokens);
  item.cachedReadTokens += nonNegativeInt(entry.cachedReadTokens);
  const rateSum = Number(entry.rateSum);
  const rateCount = nonNegativeInt(entry.rateCount);
  if (Number.isFinite(rateSum) && rateSum > 0 && rateCount > 0) {
    item.rateSum = round1(item.rateSum + rateSum);
    item.rateCount += rateCount;
  }
}

/** 排行表 → 有序排行项（totalTokens 降序，其次 calls 降序，最后按 key 字典序）。 */
function finalizeRanking(table: Map<string, RankAccumulator>): AcpUsageRankItem[] {
  const items = Array.from(table.values()).map<AcpUsageRankItem>((item) => ({
    key: item.key,
    label: item.label,
    totalTokens: item.totalTokens,
    calls: item.calls,
    avgTokensPerSec: item.rateCount > 0 ? round1(item.rateSum / item.rateCount) : null,
    cacheHitRate: computeCacheHitRate(item.inputTokens, item.cachedReadTokens),
  }));
  items.sort((left, right) => {
    if (right.totalTokens !== left.totalTokens) return right.totalTokens - left.totalTokens;
    if (right.calls !== left.calls) return right.calls - left.calls;
    return left.key < right.key ? -1 : left.key > right.key ? 1 : 0;
  });
  return items;
}

/**
 * 聚合一个周期内的账本记录与按日归档桶（纯函数，**不含任何美元费用列**）。
 *
 * 周期过滤一律按**本地时区**：today 从当天 00:00 起，7d / 30d 分别从 6 / 29 天前的
 * 00:00 起，all 不做时间裁剪；被显式滚动上限淘汰的旧记录通过 `archivedDays`
 * 无损并入汇总、趋势与排行。
 */
export function aggregateLedger(
  records: readonly AcpUsageLedgerRecord[],
  period: AcpUsagePeriod,
  nowMs: number = Date.now(),
  archivedDays: readonly AcpUsageDailyArchiveBucket[] = [],
  nodeFilter?: AcpUsageNodeFilterOptions,
): AcpUsageSummary {
  const normalizedPeriod = normalizeUsagePeriod(period);
  const now =
    Number.isFinite(Number(nowMs)) && Number(nowMs) > 0
      ? Math.trunc(Number(nowMs))
      : Date.now();
  const todayStart = startOfLocalDay(now);
  const { targetNodeId } = resolveUsageNodeFilter(nodeFilter);
  const rawRecords = Array.isArray(records) ? records : [];
  const nodeFilteredRecords =
    targetNodeId === null
      ? rawRecords
      : rawRecords.filter((rec) => rec && resolveRecordNodeId(rec) === targetNodeId);
  const nodeFilteredArchived = projectArchivedDaysForNode(archivedDays, targetNodeId);
  const scoped = filterRecords(
    nodeFilteredRecords,
    normalizedPeriod,
    todayStart,
    now,
  );
  const scopedArchived = filterArchivedDays(nodeFilteredArchived, normalizedPeriod, todayStart);

  return aggregateScopedLedger(scoped, normalizedPeriod, now, todayStart, scopedArchived);
}

function aggregateScopedLedger(
  scoped: AcpUsageLedgerRecord[],
  normalizedPeriod: AcpUsagePeriod,
  now: number,
  todayStart: number,
  scopedArchived: AcpUsageDailyArchiveBucket[],
): AcpUsageSummary {
  let calls = scoped.length;
  let totalTokens = 0;
  let inputTokens = 0;
  let cachedReadTokens = 0;
  let cachedWriteTokens = 0;
  let outputTokens = 0;
  let thoughtTokens = 0;
  let outputWithThoughtTokens = 0;
  let visibleOutputTokens = 0;
  const modelTable = new Map<string, RankAccumulator>();
  const chatTable = new Map<string, RankAccumulator>();

  for (const record of scoped) {
    const accounting = resolveUsageAccounting(record);
    totalTokens += accounting.accountedTotalTokens;
    outputWithThoughtTokens += accounting.outputWithThoughtTokens;
    visibleOutputTokens += accounting.visibleOutputTokens;
    inputTokens += nonNegativeInt(record.inputTokens);
    cachedReadTokens += nonNegativeInt(record.cachedReadTokens);
    cachedWriteTokens += nonNegativeInt(record.cachedWriteTokens);
    outputTokens += nonNegativeInt(record.outputTokens);
    thoughtTokens += nonNegativeInt(record.thoughtTokens);
    const modelKey =
      typeof record.modelId === 'string' && record.modelId.trim()
        ? record.modelId.trim()
        : 'unknown';
    accumulateRank(modelTable, modelKey, modelKey, record);
    const chatKey =
      typeof record.chatLabel === 'string' && record.chatLabel.trim()
        ? record.chatLabel.trim()
        : UNNAMED_CHAT_LABEL;
    accumulateRank(chatTable, chatKey, chatKey, record);
  }

  for (const archived of scopedArchived) {
    calls += nonNegativeInt(archived.calls);
    const accounting = resolveUsageAccounting(archived);
    totalTokens += accounting.accountedTotalTokens;
    outputWithThoughtTokens += accounting.outputWithThoughtTokens;
    visibleOutputTokens += accounting.visibleOutputTokens;
    inputTokens += nonNegativeInt(archived.inputTokens);
    cachedReadTokens += nonNegativeInt(archived.cachedReadTokens);
    cachedWriteTokens += nonNegativeInt(archived.cachedWriteTokens);
    outputTokens += nonNegativeInt(archived.outputTokens);
    thoughtTokens += nonNegativeInt(archived.thoughtTokens);
    if (archived.byModel && typeof archived.byModel === 'object') {
      for (const [modelKey, entry] of Object.entries(archived.byModel)) {
        if (!entry) continue;
        const safeKey = modelKey.trim() || 'unknown';
        accumulateArchivedRank(modelTable, safeKey, safeKey, entry);
      }
    }
    if (archived.byChat && typeof archived.byChat === 'object') {
      for (const [chatKey, entry] of Object.entries(archived.byChat)) {
        if (!entry) continue;
        const safeKey = chatKey.trim() || UNNAMED_CHAT_LABEL;
        accumulateArchivedRank(chatTable, safeKey, safeKey, entry);
      }
    }
  }

  // 协议口径：ACP 上报的 `inputTokens` 与 `cachedReadTokens` 为互补拆项
  //（与 `acp-handler.ts` 的 `projectUsage` 及 `computeCacheHitRate` 的
  // `inputTokens + cachedReadTokens` 分母完全一致），因此新增输入直接取
  // `inputTokens`，避免高缓存命中时被二次扣减为 0。
  const newInputTokens = inputTokens;
  const colourDenominator = totalTokens;
  const share = (part: number): number =>
    colourDenominator > 0 ? round1((part / colourDenominator) * 100) : 0;

  const skeleton = buildTrendSkeleton(
    normalizedPeriod,
    todayStart,
    now,
    scoped,
    scopedArchived,
  );
  const trend = accumulateTrend(
    skeleton.buckets,
    skeleton.granularity,
    scoped,
    scopedArchived,
  );

  return {
    period: normalizedPeriod,
    totalTokens,
    calls,
    inputTokens,
    newInputTokens,
    cachedReadTokens,
    cachedWriteTokens,
    outputTokens,
    thoughtTokens,
    visibleOutputTokens,
    outputWithThoughtTokens,
    cacheHitRate: computeCacheHitRate(inputTokens, cachedReadTokens),
    newInputPercent: share(newInputTokens),
    cachedReadPercent: share(cachedReadTokens + cachedWriteTokens),
    outputPercent: share(outputWithThoughtTokens),
    trendGranularity: skeleton.granularity,
    trend,
    peakBucket: pickPeakBucket(trend),
    modelRanking: finalizeRanking(modelTable),
    chatRanking: finalizeRanking(chatTable),
  };
}

export const aggregateUsage = aggregateLedger;

/** 本地时区当月 1 日 00:00:00.000 的时间戳。 */
function startOfLocalMonth(ms: number): number {
  const date = new Date(ms);
  date.setDate(1);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/**
 * 汇总状态栏「缓存命中率」悬浮卡片所需的轻量 Token 总览（纯函数）。
 *
 * - 顶部主数值优先按当前 ACP 会话（`sessionId`）累计，其次按 chatRef 精确匹配，再按聊天标签累计，
 *   均未命中时回落到今日累计；
 * - 底部同步给出「今日用量」与「本月用量」；
 * - 传入 `nodeScope` / `activeNodeId` 时按节点范围过滤明细与按日归档桶。
 */
export function buildUsageOverview(
  records: readonly AcpUsageLedgerRecord[],
  options: {
    sessionId?: string;
    chatRef?: string;
    chatLabel?: string;
    nowMs?: number;
    archivedDays?: readonly AcpUsageDailyArchiveBucket[];
    nodeScope?: string;
    activeNodeId?: string;
  } = {},
): AcpUsageOverview {
  const rawList = Array.isArray(records) ? records : [];
  const rawArchived = Array.isArray(options.archivedDays) ? options.archivedDays : [];
  const { targetNodeId } = resolveUsageNodeFilter({
    nodeScope: options.nodeScope,
    activeNodeId: options.activeNodeId,
  });
  const list =
    targetNodeId === null
      ? rawList
      : rawList.filter((rec) => rec && resolveRecordNodeId(rec) === targetNodeId);
  const archived = projectArchivedDaysForNode(rawArchived, targetNodeId);
  const rawNow = Number(options.nowMs);
  const now = Number.isFinite(rawNow) && rawNow > 0 ? Math.trunc(rawNow) : Date.now();
  const todayStart = startOfLocalDay(now);
  const monthStart = startOfLocalMonth(now);
  const todayKey = dayKey(todayStart);
  const monthStartKey = dayKey(monthStart);

  let todayTotalTokens = 0;
  let monthTotalTokens = 0;
  const todayRecords: AcpUsageLedgerRecord[] = [];

  for (const record of list) {
    if (!record) continue;
    const ts = Number(record.ts);
    if (!Number.isFinite(ts)) continue;
    const total = resolveUsageAccounting(record).accountedTotalTokens;
    if (ts >= monthStart && ts <= now) {
      monthTotalTokens += total;
    }
    if (ts >= todayStart && ts <= now) {
      todayTotalTokens += total;
      todayRecords.push(record);
    }
  }

  let archivedTodayBucket: AcpUsageDailyArchiveBucket | null = null;
  for (const bucket of archived) {
    if (!bucket || typeof bucket.date !== 'string') continue;
    if (!ARCHIVE_DATE_KEY_PATTERN.test(bucket.date)) continue;
    const total = resolveUsageAccounting(bucket).accountedTotalTokens;
    if (bucket.date >= monthStartKey && bucket.date <= todayKey) {
      monthTotalTokens += total;
    }
    if (bucket.date === todayKey) {
      todayTotalTokens += total;
      archivedTodayBucket = bucket;
    }
  }

  const wantedSession = sanitizeShortSessionId(options.sessionId);
  const wantedChat =
    typeof options.chatLabel === 'string' && options.chatLabel.trim()
      ? sanitizeChatLabel(options.chatLabel)
      : '';

  let scoped: AcpUsageLedgerRecord[] = [];
  let scope: 'chat' | 'today' = 'today';

  if (wantedSession) {
    scoped = list.filter((rec) => rec && rec.shortSessionId === wantedSession);
    if (scoped.length > 0) scope = 'chat';
  }
  if (scoped.length === 0 && options.chatRef?.trim()) {
    scoped = list.filter((rec) => rec && rec.chatRef === options.chatRef);
    if (scoped.length > 0) scope = 'chat';
  }
  if (scoped.length === 0 && wantedChat && wantedChat !== UNNAMED_CHAT_LABEL) {
    scoped = list.filter((rec) => rec && rec.chatLabel === wantedChat);
    if (scoped.length > 0) scope = 'chat';
  }
  if (scoped.length === 0) {
    scoped = todayRecords;
    scope = 'today';
  }

  let totalTokens = 0;
  let cachedReadTokens = 0;
  let cachedWriteTokens = 0;
  let newInputTokens = 0;
  let outputTokens = 0;
  for (const record of scoped) {
    const accounting = resolveUsageAccounting(record);
    totalTokens += accounting.accountedTotalTokens;
    cachedWriteTokens += nonNegativeInt(record.cachedWriteTokens);
    cachedReadTokens += nonNegativeInt(record.cachedReadTokens);
    newInputTokens += nonNegativeInt(record.inputTokens);
    outputTokens += accounting.outputWithThoughtTokens;
  }
  if (scope === 'today' && archivedTodayBucket) {
    const accounting = resolveUsageAccounting(archivedTodayBucket);
    totalTokens += accounting.accountedTotalTokens;
    cachedWriteTokens += nonNegativeInt(archivedTodayBucket.cachedWriteTokens);
    cachedReadTokens += nonNegativeInt(archivedTodayBucket.cachedReadTokens);
    newInputTokens += nonNegativeInt(archivedTodayBucket.inputTokens);
    outputTokens += accounting.outputWithThoughtTokens;
  }

  return {
    scope,
    totalTokens,
    cachedReadTokens,
    ...(cachedWriteTokens ? { cachedWriteTokens } : {}),
    newInputTokens,
    outputTokens,
    cacheHitRate: computeCacheHitRate(newInputTokens, cachedReadTokens),
    todayTotalTokens,
    monthTotalTokens,
  };
}

/* ------------------------------------------------------------------ *
 * 方案 C：距上轮间隔 / 本机账本自适应缓存保鲜估算（纯函数）
 * ------------------------------------------------------------------ */

/** 缓存保鲜实测样本的有效下限（秒）：低于 2 分钟的失缓不可能是正常超时，估算下限亦不低于此值。 */
const FRESHNESS_GAP_MIN_SEC = 120;
/** 缓存保鲜实测样本的有效上限（秒）：超过 2 小时的「间隔」几乎不可能真的命中缓存。 */
const FRESHNESS_GAP_MAX_SEC = 7200;
/** 有效样本要求的最小输入体量（低于它缓存命中率没有统计意义）。 */
const FRESHNESS_MIN_TOTAL_INPUT_TOKENS = 5000;
/** 判定「疑似失缓」的命中率上限。 */
const FRESHNESS_DROP_HIT_RATE = 0.15;
/** 判定「稳定命中缓存」的命中率下限（与酒馆实测常规 ≥70% 命中规律对齐）。 */
const FRESHNESS_HELD_HIT_RATE = 0.7;
/** 上一轮被认定为「已热缓存态」的最低命中率（避免冷启动或半残态误判为掉缓存）。 */
const FRESHNESS_PREV_WARM_HIT_RATE = 0.5;
/** 同会话续接允许的最低输入保留比（低于 75% 视为删楼 / 截断 / 上下文骤降，非超时失缓）。 */
const FRESHNESS_MIN_INPUT_RETENTION_RATIO = 0.75;
/** 确认「中长间隔稳定安全上界」所需的最少高间隔命中样本数。 */
const FRESHNESS_PROVEN_BAND_MIN_HELD = 2;
/** 确认「中长间隔稳定安全上界」的最低命中占比（大多数时间能稳定命中）。 */
const FRESHNESS_PROVEN_BAND_HOLD_RATE = 0.65;
/** 检验候选安全上界 T 时的中长间隔下界比例（[0.25*T, T] 避开日常秒回噪音）。 */
const FRESHNESS_PROVEN_BAND_LOWER_RATIO = 0.25;
/** 相邻样本间隔超过 24 小时的异常样本直接忽略。 */
const FRESHNESS_MAX_OBSERVED_GAP_SEC = 86_400;

/** `helium` 模型族的保守参考保鲜时长（秒）：实测可达 20–25 分钟，保守取 15 分钟。 */
const REFERENCE_TTL_HELIUM_SEC = 900;
/** `claude` 模型族的保守参考保鲜时长（秒）。 */
const REFERENCE_TTL_CLAUDE_SEC = 300;
/** `hydrogen` 模型族的保守参考保鲜时长（秒）：实测可达 25–30 分钟，保守取 20 分钟。 */
const REFERENCE_TTL_HYDROGEN_SEC = 1200;
/** `neon` 模型族的保守参考保鲜时长（秒）。 */
const REFERENCE_TTL_NEON_SEC = 1800;

/**
 * 模型族保守参考缓存保鲜时长（秒）。
 *
 * - 归一化小写后含 `helium` → 900（15 分钟）；
 * - 含 `claude` → 300（5 分钟）；
 * - 含 `hydrogen` → 1200（20 分钟）；
 * - 含 `neon` → 1800（30 分钟）；
 * - 其余未知模型 → `null`（绝不臆造 TTL）。
 */
export function resolveReferenceCacheTtlSec(modelId: string): number | null {
  const value = String(modelId ?? '').trim().toLowerCase();
  if (!value) return null;
  if (value.includes('helium')) return REFERENCE_TTL_HELIUM_SEC;
  if (value.includes('claude')) return REFERENCE_TTL_CLAUDE_SEC;
  if (value.includes('hydrogen')) return REFERENCE_TTL_HYDROGEN_SEC;
  if (value.includes('neon')) return REFERENCE_TTL_NEON_SEC;
  return null;
}

/** 第 `p` 百分位（0..1，最近秩法；空数组返回 0）。 */
function percentile(sortedAsc: readonly number[], p: number): number {
  if (sortedAsc.length === 0) return 0;
  const ratio = Math.min(1, Math.max(0, p));
  const index = Math.min(
    sortedAsc.length - 1,
    Math.max(0, Math.ceil(ratio * sortedAsc.length) - 1),
  );
  return sortedAsc[index] ?? 0;
}

/** 把秒数夹取到 `[120, 7200]` 并取整。 */
function clampFreshnessSec(value: number): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return FRESHNESS_GAP_MIN_SEC;
  return Math.min(
    FRESHNESS_GAP_MAX_SEC,
    Math.max(FRESHNESS_GAP_MIN_SEC, Math.floor(numeric)),
  );
}

/** 归一化「活跃会话最近一轮完成时间戳」（非法值一律 `null`）。 */
function normalizeLastTurnAt(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return Math.trunc(numeric);
}

/** 计算相邻两轮的真实空闲间隔（秒）：优先扣除本轮生成耗时，避免长生成拉偏。 */
function computeObservedIdleGapSec(
  prev: AcpUsageLedgerRecord,
  curr: AcpUsageLedgerRecord,
): number {
  const wallGapMs = Number(curr.ts) - Number(prev.ts);
  if (!Number.isFinite(wallGapMs) || wallGapMs <= 0) return 0;
  const currElapsedMs = nonNegativeInt(curr.elapsedMs);
  const effectiveMs =
    currElapsedMs > 0 && currElapsedMs < wallGapMs
      ? wallGapMs - currElapsedMs
      : wallGapMs;
  return effectiveMs / 1000;
}

/**
 * 找出本机实测中「中长间隔仍保持大多数命中」的最高安全上界（秒）。
 *
 * 思路：从高到低枚举实测命中间隔 `T`，检视 `[0.25*T, T]` 这一中长间隔带内：
 * - 至少有 2 次稳定命中（避免单次偶然超长命中虚抬）；
 * - 命中占比 >= 65%（大多数时候都能稳稳命中，而非密集过期）。
 * 凡是严格低于该已验证安全上界的偶发短间隔失缓，视为上游抖动 / 非超时噪声。
 */
function findProvenSafeHeldSec(
  sortedHeld: readonly number[],
  sortedDrops: readonly number[],
): number {
  if (sortedHeld.length < FRESHNESS_PROVEN_BAND_MIN_HELD) return 0;
  for (let i = sortedHeld.length - 1; i >= 0; i -= 1) {
    const candidate = sortedHeld[i] ?? 0;
    if (candidate <= 0) continue;
    const bandLow = candidate * FRESHNESS_PROVEN_BAND_LOWER_RATIO;
    let heldInBand = 0;
    for (const h of sortedHeld) {
      if (h >= bandLow && h <= candidate) heldInBand += 1;
    }
    if (heldInBand < FRESHNESS_PROVEN_BAND_MIN_HELD) continue;
    let dropsInBand = 0;
    for (const d of sortedDrops) {
      if (d >= bandLow && d <= candidate) dropsInBand += 1;
    }
    const bandHoldRate = heldInBand / (heldInBand + dropsInBand);
    if (bandHoldRate >= FRESHNESS_PROVEN_BAND_HOLD_RATE) {
      return candidate;
    }
  }
  return 0;
}

/**
 * 在真实超时下界 `dropBound` 与已验证稳定命中上界 `safeAnchor` 之间收敛安全时间（秒）。
 *
 * 核心原则：
 * - `dropBound` 只是上界约束，绝不能因单次超长离开（如隔 2 小时掉缓存）而把安全时间虚抬；
 * - 若有实测稳定命中 `safeAnchor`，结果不低于 `safeAnchor` 且不超过 `dropBound`；
 * - 若平时只聊短间隔、仅在远大于参考期时掉过缓存，不把模型参考期误拉低；
 * - 若从未观测到高命中，仅用 `dropBound` 收紧上界，绝不反抬参考期。
 */
function convergeSafeTtlWithDropBound(
  dropBound: number,
  safeAnchor: number,
  reference: number | null,
): number {
  const cap = Math.floor(dropBound * 0.85);
  if (safeAnchor > 0) {
    const refFloor = reference !== null ? Math.min(cap, reference) : 0;
    return Math.min(dropBound, Math.max(safeAnchor, refFloor));
  }
  if (reference !== null) {
    return Math.min(cap, reference);
  }
  return cap;
}

/**
 * 按会话分组计算每条账本记录的会话内步序（从 1 开始递增，纯函数）。
 *
 * - 按节点与完整会话摘要分组，老记录回退短 ID：不同酒馆会话 / 新建会话各自从 `#1` 重新计数，
 *   且与「提示词查看器」里的第 1 轮 / 第 2 轮天然对齐；
 * - 极旧记录缺失 `shortSessionId` 时回落按 `chatLabel` 分组；
 * - 始终基于完整账本按 `(ts, id)` 升序编号，因此切换到「今日」筛选时，
 *   跨天续聊的长会话依然保持真实累计步序，不会错误归 1。
 */
export function computeSessionStepMap(
  allRecords: readonly AcpUsageLedgerRecord[],
): Map<number, number> {
  const ordered = (Array.isArray(allRecords) ? allRecords : [])
    .filter((rec): rec is AcpUsageLedgerRecord => Boolean(rec && typeof rec === 'object'))
    .slice()
    .sort((left, right) => Number(left.ts) - Number(right.ts) || Number(left.id) - Number(right.id));
  return sessionStepsInOrder(ordered);
}

function sessionStepsInOrder(ordered: readonly AcpUsageLedgerRecord[]): Map<number, number> {
  const counters = new Map<string, number>();
  const stepMap = new Map<number, number>();
  for (const record of ordered) {
    const sid = String(record.shortSessionId ?? '').trim();
    const label = String(record.chatLabel ?? '').trim();
    const groupKey = JSON.stringify([resolveRecordNodeId(record),
      record.sessionRef || (sid ? 's:' + sid : record.chatRef || 'c:' + label)]);
    const next = (counters.get(groupKey) ?? 0) + 1;
    counters.set(groupKey, next);
    stepMap.set(record.id, next);
  }
  return stepMap;
}

/** 按酒馆对话（跨换新会话连续累计）计算每条记录的对话内序号与该对话现存总条数。 */
function chatStepsInOrder(ordered: readonly AcpUsageLedgerRecord[]): {
  chatStepMap: Map<number, number>;
  chatTotalMap: Map<number, number>;
} {
  const counters = new Map<string, number>();
  const chatStepMap = new Map<number, number>();
  const keyById = new Map<number, string>();
  for (const record of ordered) {
    const ref = typeof record.chatRef === 'string' && record.chatRef.trim() ? record.chatRef.trim() : '';
    const label = String(record.chatLabel ?? '').trim();
    const key = ref || ('label:' + label);
    const next = (counters.get(key) ?? 0) + 1;
    counters.set(key, next);
    chatStepMap.set(record.id, next);
    keyById.set(record.id, key);
  }
  const chatTotalMap = new Map<number, number>();
  for (const [id, key] of keyById) {
    chatTotalMap.set(id, counters.get(key) ?? 1);
  }
  return { chatStepMap, chatTotalMap };
}

/**
 * 方案 C：基于本机脱敏账本，自适应估算某模型的缓存安全保鲜时长。
 *
 * 数据来源只读（`acp-usage-ledger.json` 已加载到内存的 `records`），整套算法
 * **零 IO、绝不写盘、绝不发起任何网络 / 子进程调用**。
 *
 * 算法：
 * 1. 按 `modelId` 归一化筛出同模型记录，按 `(ts, id)` 升序；
 * 2. 仅取同会话（`shortSessionId` 非空且相同）且同聊天（`chatLabel` 不冲突）的相邻对，
 *    并显式剔除换新/重建（`sessionRecreated`）、全量重发（`turnMode === 'full'`）与
 *    前缀改写（`prefixChanged`）回合；
 * 3. 间隔取扣除本轮生成耗时后的真实空闲间隔（忽略 `<= 0` 或 `> 86400`），且双方总输入
 *    体量均 `>= 5000`；
 * 4. 三态分类：
 *    - 命中（`currHitRate >= 0.70`）→ 计入 `heldGaps`；
 *    - 候选超时失缓（`currCached === 0` 或 `currHitRate < 0.15`）：
 *      必须同时满足：间隔 `>= 120s`（2 分钟内偶发失缓不算超时）、输入未骤降
 *      （`currTotalIn >= prevTotalIn * 0.75`，排除删楼/截断），且上一轮已热
 *      （`prevCached > 0 && prevHitRate >= 0.50`）或冷启动间隔明确超过参考期；
 *    - 灰区（`0.15 <= currHitRate < 0.70`）→ 忽略；
 * 5. 多数派抗噪：用 {@link findProvenSafeHeldSec} 求出中长间隔已验证安全上界
 *    `provenSafeHeld`，剔除所有 `< provenSafeHeld` 的偶发短间隔失缓噪声，得到
 *    真实超时样本 `validDrops`；
 * 6. 标定：
 *    - `validDrops.length >= 2` → 取真实超时第 25 百分位，并与低于它的稳定命中上界折中；
 *    - `validDrops.length === 1 && heldGaps.length >= 2` → 在真实超时与稳定命中上界间保守折中；
 *    - `validDrops.length === 0 && heldGaps.length >= 3` → 以 `provenSafeHeld`（无则次大值，
 *      防单点极值虚高）抬升参考值；
 *    - 其余回落模型参考值或 `unknown`。
 *
 * @param records 账本记录（只读，绝不修改调用方数据）。
 * @param modelId 当前真实生效的模型 ID。
 * @param activeSessionLastTurnAt 当前活跃会话最近一轮完成时间戳（无则 `null`）。
 */
export function computeModelCacheFreshness(
  records: readonly AcpUsageLedgerRecord[],
  modelId: string,
  activeSessionLastTurnAt: number | null,
): AcpCacheFreshnessInfo {
  const lastTurnAt = normalizeLastTurnAt(activeSessionLastTurnAt);
  const wantedModel = normalizeModelId(modelId).toLowerCase();
  const reference = resolveReferenceCacheTtlSec(modelId);

  const sameModel = (Array.isArray(records) ? records.slice() : [])
    .filter((record) => {
      if (!record || typeof record !== 'object') return false;
      return String(record.modelId ?? '').trim().toLowerCase() === wantedModel;
    })
    .filter((record) => Number.isFinite(Number(record.ts)) && Number(record.ts) > 0)
    .sort((left, right) => Number(left.ts) - Number(right.ts) || Number(left.id) - Number(right.id));

  const rawDropGaps: number[] = [];
  const heldGaps: number[] = [];

  for (let index = 1; index < sameModel.length; index += 1) {
    const prev = sameModel[index - 1];
    const curr = sameModel[index];
    if (!prev || !curr) continue;
    const prevSession = String(prev.shortSessionId ?? '').trim();
    const currSession = String(curr.shortSessionId ?? '').trim();
    // 只统计「同一会话内相邻两轮」：跨会话的间隔无法反映前缀缓存是否存活。
    if (!prevSession || !currSession || prevSession !== currSession) continue;

    // 跨聊天标签（例如角色/聊天切换）一律剔除，绝不当作同对话超时。
    const prevChat = String(prev.chatLabel ?? '').trim();
    const currChat = String(curr.chatLabel ?? '').trim();
    if (
      prevChat &&
      currChat &&
      prevChat !== UNNAMED_CHAT_LABEL &&
      currChat !== UNNAMED_CHAT_LABEL &&
      prevChat !== currChat
    ) {
      continue;
    }

    // 显式非超时标记：换新 / 洗白 / 无状态重建 / 全量重发 / 前缀改写，一律剔除。
    if (
      curr.sessionRecreated === true ||
      curr.turnMode === 'full' ||
      curr.prefixChanged === true
    ) {
      continue;
    }

    const gapSec = computeObservedIdleGapSec(prev, curr);
    if (!Number.isFinite(gapSec) || gapSec <= 0) continue;
    if (gapSec > FRESHNESS_MAX_OBSERVED_GAP_SEC) continue;

    const prevCached = nonNegativeInt(prev.cachedReadTokens);
    const currCached = nonNegativeInt(curr.cachedReadTokens);
    const prevTotalIn = nonNegativeInt(prev.inputTokens) + prevCached;
    const currTotalIn = nonNegativeInt(curr.inputTokens) + currCached;
    if (prevTotalIn < FRESHNESS_MIN_TOTAL_INPUT_TOKENS) continue;
    if (currTotalIn < FRESHNESS_MIN_TOTAL_INPUT_TOKENS) continue;

    const currHitRate = currCached / currTotalIn;
    const currCachedHardZero = currCached === 0;

    if (currHitRate >= FRESHNESS_HELD_HIT_RATE) {
      heldGaps.push(gapSec);
      continue;
    }

    if (currCachedHardZero || currHitRate < FRESHNESS_DROP_HIT_RATE) {
      // 极短间隔（< 2 分钟）的失缓不可能是正常前缀缓存超时，直接当偶发抖动忽略。
      if (gapSec < FRESHNESS_GAP_MIN_SEC) continue;
      // 输入体量骤降 >25%（如删楼 / 截断 / 切短上下文），属于非超时前缀变化，剔除。
      if (currTotalIn < prevTotalIn * FRESHNESS_MIN_INPUT_RETENTION_RATIO) continue;

      const prevHitRate = prevCached / prevTotalIn;
      const prevWasWarm = prevCached > 0 && prevHitRate >= FRESHNESS_PREV_WARM_HIT_RATE;
      if (prevWasWarm) {
        rawDropGaps.push(gapSec);
        continue;
      }
      // 冷启动样本：只有间隔已明确超过模型参考保鲜期，才视为真实的掉缓存证据。
      if (reference !== null && gapSec > reference) {
        rawDropGaps.push(gapSec);
      }
    }
  }

  const sortedRawDrops = rawDropGaps.slice().sort((a, b) => a - b);
  const sortedHeld = heldGaps.slice().sort((a, b) => a - b);
  const maxHeld = sortedHeld.length > 0 ? sortedHeld[sortedHeld.length - 1]! : 0;

  // 多数派抗噪：低于已验证稳定安全上界的偶发短间隔失缓视为噪声，不参与拉低 TTL。
  const provenSafeHeld = findProvenSafeHeldSec(sortedHeld, sortedRawDrops);
  const sortedDrops =
    provenSafeHeld > 0
      ? sortedRawDrops.filter((gap) => gap >= provenSafeHeld)
      : sortedRawDrops;
  const sampleCount = sortedHeld.length + sortedDrops.length;

  let estimatedTtlSec: number | null = null;
  let ttlSource: AcpCacheTtlSource = 'unknown';

  if (sortedDrops.length >= 2) {
    // 至少 2 次真实超时：取第 25 百分位作为超时下界，并结合已验证稳定命中上界收敛。
    const dropBound = percentile(sortedDrops, 0.25);
    const heldBelowDrop = sortedHeld.filter((gap) => gap <= dropBound);
    const maxHeldBelow =
      heldBelowDrop.length > 0 ? heldBelowDrop[heldBelowDrop.length - 1]! : 0;
    const safeAnchor =
      provenSafeHeld > 0 && provenSafeHeld <= dropBound ? provenSafeHeld : maxHeldBelow;
    estimatedTtlSec = clampFreshnessSec(
      convergeSafeTtlWithDropBound(dropBound, safeAnchor, reference),
    );
    ttlSource = 'measured';
  } else if (sortedDrops.length === 1 && sortedHeld.length >= 2) {
    // 只有 1 次真实超时：以该超时作为上界约束，贴近已验证稳定保住上界收敛。
    const drop = sortedDrops[0]!;
    const heldBelowDrop = sortedHeld.filter((gap) => gap < drop);
    const maxHeldBelowDrop =
      heldBelowDrop.length > 0 ? heldBelowDrop[heldBelowDrop.length - 1]! : 0;
    const anchorHeld =
      provenSafeHeld > 0 && provenSafeHeld < drop ? provenSafeHeld : maxHeldBelowDrop;
    estimatedTtlSec = clampFreshnessSec(
      convergeSafeTtlWithDropBound(drop, anchorHeld, reference),
    );
    ttlSource = 'measured';
  } else if (sortedHeld.length >= 3 && maxHeld > 0) {
    // 从未观测到真实超时（或偶发短时失缓均已被证伪），且已有 >=3 次高命中：
    // 优先采用有多数派支撑的 provenSafeHeld；否则取次大值防止单次孤立极值虚高。
    const secondMaxHeld = sortedHeld[sortedHeld.length - 2] ?? maxHeld;
    const measuredHeldSec = provenSafeHeld > 0 ? provenSafeHeld : secondMaxHeld;
    const base = reference ?? 0;
    estimatedTtlSec = Math.min(
      FRESHNESS_GAP_MAX_SEC,
      Math.max(base, Math.floor(measuredHeldSec)),
    );
    ttlSource = 'measured';
  } else if (reference !== null) {
    estimatedTtlSec = reference;
    ttlSource = 'reference';
  } else {
    estimatedTtlSec = null;
    ttlSource = 'unknown';
  }

  return { lastTurnAt, estimatedTtlSec, ttlSource, sampleCount };
}


/** 模型 ID 的合法形状（与 ACP 驱动层同源：无空白、长度 ≤ 128）。 */
const MODEL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/;

/** 归一化模型 ID（非法 / 超长回落空串）。 */
export function normalizeModelId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const value = raw.trim();
  if (!value) return '';
  return MODEL_ID_PATTERN.test(value) ? value : value.slice(0, 128);
}

/** 归一化上下文占用（非法 / size <= 0 返回 null）。 */
function normalizeContextUsage(
  raw: AcpContextUsage | null | undefined,
): AcpContextUsage | null {
  if (!raw || typeof raw !== 'object') return null;
  const used = nonNegativeInt(raw.used);
  const size = nonNegativeInt(raw.size);
  if (size <= 0) return null;
  return { used, size };
}


/** 按账本修订号缓存，分页时复用同一份会话轮号、对话内序号和倒序明细。 */
export function indexUsageRecords(records: readonly AcpUsageLedgerRecord[]) {
  const ordered = records.slice().sort((a, b) => a.ts - b.ts || a.id - b.id);
  const stepMap = sessionStepsInOrder(ordered);
  const { chatStepMap, chatTotalMap } = chatStepsInOrder(ordered);
  return { newest: ordered.reverse(), stepMap, chatStepMap, chatTotalMap };
}

export interface UsageDashboardInput {
  records: readonly AcpUsageLedgerRecord[];
  current: number;
  periodRaw: unknown;
  contextUsage: AcpContextUsage | null;
  quota: OfficialQuotaSnapshot;
  dailyArchive?: ReadonlyMap<string, AcpUsageDailyArchiveBucket>;
  lifetimeArchive?: AcpUsageDailyArchiveBucket;
  filterOptions?: AcpUsageNodeFilterOptions;
  cachedIndex?: ReturnType<typeof indexUsageRecords>;
}

export function buildUsageDashboard({
  records, current, periodRaw, contextUsage, quota, filterOptions, cachedIndex,
  dailyArchive = new Map<string, AcpUsageDailyArchiveBucket>(), lifetimeArchive = emptyLifetime(),
}: UsageDashboardInput): AcpUsageDashboardResponse {
  const period = normalizeUsagePeriod(periodRaw);
  const todayStart = startOfLocalDay(current);
  const hasFilterOpts =
    filterOptions !== undefined &&
    (filterOptions.nodeScope !== undefined || filterOptions.activeNodeId !== undefined);
  const resolvedFilter = resolveUsageNodeFilter(filterOptions);
  const withRows = filterOptions?.includeRecords !== false;
  const index = withRows ? cachedIndex ?? indexUsageRecords(records) : undefined;
  let totalRecordCount = 0;
  const start = periodStartMs(period, todayStart);
  const scoped: AcpUsageLedgerRecord[] = [];
  const nodeAllNewest: AcpUsageLedgerRecord[] = [];
  for (const row of index?.newest ?? records) {
    if (resolvedFilter.targetNodeId && resolveRecordNodeId(row) !== resolvedFilter.targetNodeId) continue;
    totalRecordCount += 1;
    if (resolvedFilter.targetNodeId && withRows) nodeAllNewest.push(row);
    if (row.ts >= start && (period === 'all' || row.ts <= current)) scoped.push(row);
  }
  const chatIndex = withRows
    ? (resolvedFilter.targetNodeId
        ? chatStepsInOrder(nodeAllNewest.slice().reverse())
        : index
          ? { chatStepMap: index.chatStepMap, chatTotalMap: index.chatTotalMap }
          : undefined)
    : undefined;
  const archivedList = Array.from(dailyArchive.values());
  if (period === 'all' && lifetimeArchive.calls) archivedList.push(lifetimeArchive);
  const summary = aggregateScopedLedger(scoped, period, current, todayStart,
    filterArchivedDays(projectArchivedDaysForNode(archivedList, resolvedFilter.targetNodeId), period, todayStart));
  const groups = new Map<string, AcpUsageChatOption>();
  const rows: AcpUsageLedgerRecord[] = [];
  const cursor = /^(\d+):(\d+)$/.exec(filterOptions?.cursor ?? '');
  const limit = filterOptions?.limit;
  const pageSize = limit && Number.isSafeInteger(limit) && limit > 0 ? limit : Infinity;
  let hasMore = false;
  let filteredRecordCount = 0;
  for (const row of scoped) {
    const id = row.chatRef ?? row.chatLabel;
    const group = groups.get(id) ?? {
      ...(row.chatRef ? { chatRef: row.chatRef } : {}), chatLabel: row.chatLabel, count: 0,
    };
    group.count += 1;
    groups.set(id, group);
    if (filterOptions?.chatRef && filterOptions.chatRef !== id) continue;
    filteredRecordCount += 1;
    if (filterOptions?.includeRecords === false) continue;
    if (cursor && (row.ts > Number(cursor[1]) ||
        (row.ts === Number(cursor[1]) && row.id >= Number(cursor[2])))) continue;
    if (rows.length < pageSize) rows.push(row);
    else hasMore = true;
  }
  const last = rows.at(-1);
  return {
    ok: true,
    period,
    contextUsage: normalizeContextUsage(contextUsage),
    summary,
    // 看板按「最新在前」返回，前端无需二次排序；老记录缺省 nodeId 在视图层归一化为 'local'。
    chatOptions: [...groups.values()],
    filteredRecordCount,
    hasMore,
    ...(hasMore && last ? { nextCursor: last.ts + ':' + last.id } : {}),
    records: rows.map(({ sessionRef: _private, ...record }) => ({
      ...record,
      visibleOutputTokens: resolveUsageAccounting(record).visibleOutputTokens,
      outcome: record.outcome ?? 'completed',
      stepNumber: index?.stepMap.get(record.id) ?? 1,
      ...(chatIndex?.chatStepMap.has(record.id)
        ? {
            chatStepNumber: chatIndex.chatStepMap.get(record.id)!,
            chatTotalCount: chatIndex.chatTotalMap.get(record.id)!,
          }
        : {}),
      nodeId: resolveRecordNodeId(record),
    })),
    totalRecordCount,
    periodRecordCount: scoped.length,
    quota,
    ...(hasFilterOpts
      ? {
          nodeScope: resolvedFilter.scope,
          activeNodeId: resolvedFilter.activeNodeId,
        }
      : {}),
  };
}
