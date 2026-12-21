import type { PresetDialogueHint, PromptSourceHints, RawChatDigestEntry } from './protocol.js';

/** UTF-8 与 TextEncoder 一致，孤立代理码元替换为 U+FFFD。 */
function utf8(text: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text);
  const bytes = new Uint8Array(text.length * 3);
  let i = 0;
  for (const char of text) {
    let cp = char.codePointAt(0)!;
    if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
    if (cp < 128) {
      bytes[i++] = cp;
      continue;
    }
    if (cp < 0x800) bytes[i++] = 0xc0 | (cp >>> 6);
    else {
      if (cp < 0x10000) bytes[i++] = 0xe0 | (cp >>> 12);
      else {
        bytes[i++] = 0xf0 | (cp >>> 18);
        bytes[i++] = 0x80 | ((cp >>> 12) & 63);
      }
      bytes[i++] = 0x80 | ((cp >>> 6) & 63);
    }
    bytes[i++] = 0x80 | (cp & 63);
  }
  return bytes.subarray(0, i);
}

// FIPS 180-4 §4.2.2
const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotate(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

/** 同步 SHA-256，直接处理原文 UTF-8，不调整空白或换行。 */
export function hashExactText(text: string): string {
  const bytes = utf8(text);
  const padded = new Uint8Array(Math.ceil((bytes.length + 9) / 64) * 64);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bytes.length / 0x20000000));
  view.setUint32(padded.length - 4, bytes.length * 8);

  const state = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15]!, y = w[i - 2]!;
      const s0 = rotate(x, 7) ^ rotate(x, 18) ^ (x >>> 3);
      const s1 = rotate(y, 17) ^ rotate(y, 19) ^ (y >>> 10);
      w[i] = w[i - 16]! + s0 + w[i - 7]! + s1;
    }
    let a = state[0]!, b = state[1]!, c = state[2]!, d = state[3]!;
    let e = state[4]!, f = state[5]!, g = state[6]!, h = state[7]!;
    for (let i = 0; i < 64; i++) {
      const sum1 = rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25);
      const t1 = h + sum1 + ((e & f) ^ (~e & g)) + K[i]! + w[i]!;
      const sum0 = rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22);
      const t2 = sum0 + ((a & b) ^ (a & c) ^ (b & c));
      h = g; g = f; f = e; e = (d + t1) | 0;
      d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    const block = [a, b, c, d, e, f, g, h];
    for (let i = 0; i < 8; i++) state[i] = state[i]! + block[i]!;
  }
  return Array.from(state, word => word.toString(16).padStart(8, '0')).join('');
}

export function hashExactTrimmed(text: string): string {
  return hashExactText(text.trim());
}

export function digestText(text: string) {
  const exactDigest = hashExactText(text);
  const trimmed = text.trim();
  const normalized = trimmed.replace(/\r\n?/g, '\n');
  return {
    exactDigest,
    trimmedDigest: trimmed === text ? exactDigest : hashExactText(trimmed),
    ...(normalized !== trimmed && { normalizedDigest: hashExactText(normalized) }),
    length: text.length,
  };
}

function hintObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function hintInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function sourceDigest(value: unknown): ReturnType<typeof digestText> | undefined {
  if (!hintObject(value)) return;
  const { exactDigest, trimmedDigest, normalizedDigest, length } = value;
  const valid = (s: unknown): s is string => typeof s === 'string' && /^[a-f0-9]{64}$/i.test(s);
  if (!valid(exactDigest) || !valid(trimmedDigest) || !hintInteger(length)) return;
  return {
    exactDigest: exactDigest.toLowerCase(), trimmedDigest: trimmedDigest.toLowerCase(),
    ...(valid(normalizedDigest) && { normalizedDigest: normalizedDigest.toLowerCase() }),
    length,
  };
}

/** 逐字段重建，禁止把调用方的额外属性带进票据或 trace。 */
export function sanitizePromptSourceHints(raw: unknown): PromptSourceHints | undefined {
  if (!hintObject(raw) || raw.version !== 1) return;
  const out: PromptSourceHints = { version: 1 };
  if (hintInteger(raw.messageCount)) out.messageCount = raw.messageCount;
  const current = sourceDigest(raw.rawCurrentUserHint);
  if (current) out.rawCurrentUserHint = current;
  const instruction = sourceDigest(raw.impersonateHint);
  if (instruction && hintObject(raw.impersonateHint)) {
    const { observedMessageIndex, observedRole } = raw.impersonateHint;
    out.impersonateHint = instruction;
    if (hintInteger(observedMessageIndex)) out.impersonateHint.observedMessageIndex = observedMessageIndex;
    if (observedRole === 'system' || observedRole === 'user') out.impersonateHint.observedRole = observedRole;
  }
  if (Array.isArray(raw.presetDialogueHints)) {
    const presets: PresetDialogueHint[] = [];
    for (const item of raw.presetDialogueHints.slice(0, 64)) {
      const digest = sourceDigest(item);
      if (!digest || !hintObject(item)) continue;
      const { role, placement, depth, observedMessageIndex } = item;
      if (role !== 'user' && role !== 'assistant') continue;
      if (placement !== 'prefix' && placement !== 'in_chat') continue;
      const entry: PresetDialogueHint = { ...digest, role, placement };
      if (hintInteger(depth)) entry.depth = depth;
      if (hintInteger(observedMessageIndex)) entry.observedMessageIndex = observedMessageIndex;
      presets.push(entry);
    }
    if (presets.length) out.presetDialogueHints = presets;
  }
  const window = raw.rawChatWindowHint;
  if (hintObject(window) && hintInteger(window.rawChatLength) && Array.isArray(window.recentDigests)) {
    const recentDigests: RawChatDigestEntry[] = [];
    for (const item of window.recentDigests.slice(-80)) {
      const digest = sourceDigest(item);
      if (!digest || !hintObject(item)) continue;
      const { role, chatIndex } = item;
      if (!hintInteger(chatIndex) || (role !== 'user' && role !== 'assistant')) continue;
      recentDigests.push({ ...digest, role, chatIndex });
    }
    recentDigests.sort((a, b) => a.chatIndex - b.chatIndex);
    out.rawChatWindowHint = { rawChatLength: window.rawChatLength, recentDigests };
  }
  return out;
}
