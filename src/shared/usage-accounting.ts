type UsageCounts = Partial<Record<
  'inputTokens' | 'cachedReadTokens' | 'cachedWriteTokens' |
  'outputTokens' | 'thoughtTokens' | 'totalTokens', unknown
>>;

function count(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}

/** agy 的输出已含思考，只有总量明确证明分开计费时才另加思考。 */
export function resolveUsageAccounting(raw: UsageCounts) {
  const input = count(raw.inputTokens) + count(raw.cachedReadTokens) + count(raw.cachedWriteTokens);
  const output = count(raw.outputTokens);
  const thought = count(raw.thoughtTokens);
  const total = count(raw.totalTokens);
  const separate = thought > 0 && total > 0 && total === input + output + thought;
  const outputWithThoughtTokens = separate ? output + thought : Math.max(output, thought);
  return {
    outputWithThoughtTokens,
    visibleOutputTokens: separate ? output : Math.max(0, output - thought),
    accountedTotalTokens: total || input + outputWithThoughtTokens,
  };
}
