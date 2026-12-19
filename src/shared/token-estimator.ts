/** Gemini approximation in hundredths of a token, rounded once per text. */
export function estimatePromptTextTokens(text: string): number {
  if (typeof text !== 'string' || !text) return 0;
  const normalized = text.replace(/\r\n/g, '\n');
  let weight = 0;
  for (const ch of normalized) {
    const code = ch.codePointAt(0)!;
    if (
      (code >= 0x3000 && code <= 0x9fff) || // includes Extension A
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xff00 && code <= 0xffef) ||
      (code >= 0x20000 && code <= 0x2fa1f)
    ) {
      weight += 75;
    } else if (code >= 0x30 && code <= 0x39) {
      weight += 100;
    } else if (
      (code >= 0x41 && code <= 0x5a) ||
      (code >= 0x61 && code <= 0x7a) ||
      ch === ' ' || ch === '\t'
    ) {
      weight += 18;
    } else if (ch === '\n' || ch === '\r') {
      weight += 85;
    } else {
      weight += code >= 0x21 && code <= 0x7e ? 75 : 100;
    }
  }
  return Math.ceil(weight / 100);
}
