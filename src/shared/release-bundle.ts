import { createHash, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';

const gunzipAsync = promisify(gunzip);

export class ReleaseBundleError extends Error {
  constructor(
    readonly code: 'RELEASE_CHECKSUM_MISMATCH' | 'RELEASE_ARCHIVE_INVALID',
    message: string,
  ) {
    super(message);
    this.name = 'ReleaseBundleError';
  }
}

export const RELEASE_BUNDLE_SERVER_INDEX = 'plugins/agy-tavern-bridge/index.mjs';
export const RELEASE_BUNDLE_BUILD_META = 'plugins/agy-tavern-bridge/build-meta.json';
export const RELEASE_BUNDLE_UI_INDEX =
  'public/scripts/extensions/third-party/agy-tavern-bridge-ui/index.js';
export const RELEASE_BUNDLE_UI_STYLE =
  'public/scripts/extensions/third-party/agy-tavern-bridge-ui/style.css';
export const RELEASE_BUNDLE_UI_MANIFEST =
  'public/scripts/extensions/third-party/agy-tavern-bridge-ui/manifest.json';
export const RELEASE_BUNDLE_README = 'README_AGY_TAVERN_INSTALL.txt';

export const RELEASE_BUNDLE_CORE_FILES = [
  RELEASE_BUNDLE_SERVER_INDEX,
  RELEASE_BUNDLE_BUILD_META,
  RELEASE_BUNDLE_UI_INDEX,
  RELEASE_BUNDLE_UI_STYLE,
  RELEASE_BUNDLE_UI_MANIFEST,
] as const;

export type ReleaseBundleCoreFile = (typeof RELEASE_BUNDLE_CORE_FILES)[number];

export const STRICT_RELEASE_VERSION_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export interface ReleaseBundleMeta {
  schemaVersion: 1;
  channel: 'release';
  version: string;
  commit: string;
  updatedAt: string;
}

export interface VerifiedReleaseBundle {
  version: string;
  commit: string;
  updatedAt: string;
  meta: ReleaseBundleMeta;
  files: Map<ReleaseBundleCoreFile, Buffer>;
}

const DEFAULT_MAX_GUNZIP_BYTES = 32 * 1024 * 1024;
const MAX_README_BYTES = 256 * 1024;
const CORE_FILE_MAX_BYTES: Record<ReleaseBundleCoreFile, number> = {
  [RELEASE_BUNDLE_SERVER_INDEX]: 16 * 1024 * 1024,
  [RELEASE_BUNDLE_BUILD_META]: 64 * 1024,
  [RELEASE_BUNDLE_UI_INDEX]: 16 * 1024 * 1024,
  [RELEASE_BUNDLE_UI_STYLE]: 4 * 1024 * 1024,
  [RELEASE_BUNDLE_UI_MANIFEST]: 64 * 1024,
};

const ALLOWED_ARCHIVE_MEMBERS = new Set<string>([
  ...RELEASE_BUNDLE_CORE_FILES,
  RELEASE_BUNDLE_README,
]);

const SHA256_LINE_RE = /^([0-9a-fA-F]{64})  ([^\s/\\]+)$/;
const SHA256_HEX_RE = /^[0-9a-fA-F]{64}$/;
const STRICT_OCTAL_FIELD_RE = /^ *([0-7]+)[ \0]*$/;
const COMMIT_HASH_RE = /^[a-f0-9]{4,64}$/i;
const ISO_TIMESTAMP_RE = /^\d{4}-\d\d-\d\dT[\d:.+-]+Z?$/;
const DRIVE_LETTER_RE = /^[a-zA-Z]:/;
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateBareFileName(fileName: string, label: string): void {
  if (
    fileName.length === 0 ||
    fileName.includes('/') ||
    fileName.includes('\\') ||
    fileName.includes('..') ||
    fileName.includes('*') ||
    /\s/.test(fileName) ||
    fileName === '.'
  ) {
    throw new ReleaseBundleError(
      'RELEASE_CHECKSUM_MISMATCH',
      `校验文件中的${label}文件名无效。`,
    );
  }
}

export function parseSha256Sums(text: string, targetFileName: string): string {
  validateBareFileName(targetFileName, '目标');

  const lines = text.split(/\r?\n/);
  const entries = new Map<string, string>();

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (line.trim().length === 0) {
      continue;
    }

    const match = SHA256_LINE_RE.exec(line);
    if (!match) {
      throw new ReleaseBundleError(
        'RELEASE_CHECKSUM_MISMATCH',
        `SHA256SUMS.txt 第 ${i + 1} 行格式无效。`,
      );
    }

    const [, rawHash, fileName] = match;
    validateBareFileName(fileName!, `第 ${i + 1} 行`);

    if (entries.has(fileName!)) {
      throw new ReleaseBundleError(
        'RELEASE_CHECKSUM_MISMATCH',
        `SHA256SUMS.txt 中存在重复条目：${fileName!}`,
      );
    }

    entries.set(fileName!, rawHash!.toLowerCase());
  }

  const targetHash = entries.get(targetFileName);
  if (!targetHash) {
    throw new ReleaseBundleError(
      'RELEASE_CHECKSUM_MISMATCH',
      `SHA256SUMS.txt 缺少目标文件的校验记录：${targetFileName}`,
    );
  }

  return targetHash;
}

export function verifySha256(buffer: Buffer, expectedHex: string): void {
  if (!SHA256_HEX_RE.test(expectedHex)) {
    throw new ReleaseBundleError(
      'RELEASE_CHECKSUM_MISMATCH',
      '预期 SHA-256 摘要格式无效。',
    );
  }

  const actualDigest = createHash('sha256').update(buffer).digest();
  const expectedDigest = Buffer.from(expectedHex.toLowerCase(), 'hex');

  if (
    actualDigest.length !== expectedDigest.length ||
    !timingSafeEqual(actualDigest, expectedDigest)
  ) {
    throw new ReleaseBundleError(
      'RELEASE_CHECKSUM_MISMATCH',
      '官方发布包 SHA-256 校验失败，已中止更新。',
    );
  }
}

export async function gunzipReleaseBundle(
  gzBuffer: Buffer,
  maxOutputLength = DEFAULT_MAX_GUNZIP_BYTES,
): Promise<Buffer> {
  if (!Number.isSafeInteger(maxOutputLength) || maxOutputLength <= 0) {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      '解压大小限制参数无效。',
    );
  }

  try {
    const result = await gunzipAsync(gzBuffer, { maxOutputLength });
    const out = Buffer.isBuffer(result) ? result : Buffer.from(result);
    if (out.length > maxOutputLength) {
      throw new ReleaseBundleError(
        'RELEASE_ARCHIVE_INVALID',
        '发布包解压后超出安全大小限制。',
      );
    }
    return out;
  } catch (err) {
    if (err instanceof ReleaseBundleError) {
      throw err;
    }
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      '发布包 gzip 解压失败或超出安全大小限制。',
    );
  }
}

function isZeroBlock(buffer: Buffer, offset: number): boolean {
  for (let i = offset; i < offset + 512; i += 1) {
    if (buffer[i] !== 0) {
      return false;
    }
  }
  return true;
}

function parseStrictOctalField(field: Buffer, label: string): number {
  const raw = field.toString('latin1');
  const match = STRICT_OCTAL_FIELD_RE.exec(raw);
  if (!match) {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      `发布包 tar 头的 ${label} 字段不是合法八进制数值。`,
    );
  }

  const value = Number.parseInt(match[1]!, 8);
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      `发布包 tar 头的 ${label} 字段越界。`,
    );
  }
  return value;
}

function readNullTerminatedUtf8(field: Buffer): string {
  const nullIndex = field.indexOf(0);
  const slice = nullIndex === -1 ? field : field.subarray(0, nullIndex);
  return slice.toString('utf8');
}

function validateTarMemberPath(memberPath: string): void {
  if (memberPath.length === 0) {
    throw new ReleaseBundleError('RELEASE_ARCHIVE_INVALID', '发布包成员路径为空。');
  }
  if (memberPath.startsWith('/') || memberPath.endsWith('/')) {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      '发布包成员路径包含非法的首尾斜杠。',
    );
  }
  if (memberPath.includes('\\')) {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      '发布包成员路径不允许包含反斜杠。',
    );
  }
  if (DRIVE_LETTER_RE.test(memberPath)) {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      '发布包成员路径不允许包含盘符。',
    );
  }
  if (CONTROL_CHAR_RE.test(memberPath)) {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      '发布包成员路径包含非法控制字符。',
    );
  }

  const segments = memberPath.split('/');
  for (const segment of segments) {
    if (segment.length === 0 || segment === '.' || segment === '..') {
      throw new ReleaseBundleError(
        'RELEASE_ARCHIVE_INVALID',
        '发布包成员路径包含不安全的目录穿越片段。',
      );
    }
  }
}

export function parseUstarTar(tarBuffer: Buffer): Map<string, Buffer> {
  if (tarBuffer.length < 1024 || tarBuffer.length % 512 !== 0) {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      '发布包 tar 长度未按 512 字节对齐或内容残缺。',
    );
  }

  const entries = new Map<string, Buffer>();
  let offset = 0;
  let foundTerminator = false;

  while (offset < tarBuffer.length) {
    if (isZeroBlock(tarBuffer, offset)) {
      if (tarBuffer.length - offset < 1024) {
        throw new ReleaseBundleError(
          'RELEASE_ARCHIVE_INVALID',
          '发布包缺少至少两个 512 字节终止零块。',
        );
      }
      for (let i = offset; i < tarBuffer.length; i += 1) {
        if (tarBuffer[i] !== 0) {
          throw new ReleaseBundleError(
            'RELEASE_ARCHIVE_INVALID',
            '发布包有效归档结束后包含非零尾随数据。',
          );
        }
      }
      foundTerminator = true;
      break;
    }

    const header = tarBuffer.subarray(offset, offset + 512);

    const expectedChecksum = parseStrictOctalField(header.subarray(148, 156), 'checksum');
    let computedChecksum = 0;
    for (let i = 0; i < 512; i += 1) {
      computedChecksum += i >= 148 && i < 156 ? 0x20 : header[i]!;
    }
    if (computedChecksum !== expectedChecksum) {
      throw new ReleaseBundleError(
        'RELEASE_ARCHIVE_INVALID',
        '发布包 tar 头校验和验证失败。',
      );
    }

    const magic = header.subarray(257, 263).toString('latin1');
    const version = header.subarray(263, 265).toString('latin1');
    if (magic !== 'ustar\0' || version !== '00') {
      throw new ReleaseBundleError(
        'RELEASE_ARCHIVE_INVALID',
        '发布包不符合标准 POSIX ustar 归档格式。',
      );
    }

    const typeflag = header[156]!;
    if (typeflag !== 0x30 && typeflag !== 0x00) {
      throw new ReleaseBundleError(
        'RELEASE_ARCHIVE_INVALID',
        '发布包包含不允许的非普通文件条目。',
      );
    }

    if ((header[124]! & 0x80) !== 0) {
      throw new ReleaseBundleError(
        'RELEASE_ARCHIVE_INVALID',
        '发布包不允许使用 base-256 长度编码。',
      );
    }

    const size = parseStrictOctalField(header.subarray(124, 136), 'size');
    const paddedSize = Math.ceil(size / 512) * 512;
    const dataStart = offset + 512;
    if (
      !Number.isSafeInteger(paddedSize) ||
      dataStart + paddedSize > tarBuffer.length
    ) {
      throw new ReleaseBundleError(
        'RELEASE_ARCHIVE_INVALID',
        '发布包成员内容被截断或超出归档边界。',
      );
    }

    const name = readNullTerminatedUtf8(header.subarray(0, 100));
    const prefix = readNullTerminatedUtf8(header.subarray(345, 500));
    const fullName = prefix ? `${prefix}/${name}` : name;

    validateTarMemberPath(fullName);

    if (entries.has(fullName)) {
      throw new ReleaseBundleError(
        'RELEASE_ARCHIVE_INVALID',
        `发布包存在重复成员：${fullName}`,
      );
    }

    entries.set(fullName, Buffer.from(tarBuffer.subarray(dataStart, dataStart + size)));
    offset = dataStart + paddedSize;
  }

  if (!foundTerminator) {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      '发布包缺少终止零块。',
    );
  }

  return entries;
}

export function parseReleaseBundleMeta(
  raw: Buffer | string,
  expectedVersion: string,
): ReleaseBundleMeta {
  const text = Buffer.isBuffer(raw) ? raw.toString('utf8') : raw;

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      'build-meta.json 不是合法的 JSON 文件。',
    );
  }

  if (!isPlainObject(parsed)) {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      'build-meta.json 必须是普通对象。',
    );
  }

  if (parsed.schemaVersion !== 1) {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      'build-meta.json 的 schemaVersion 必须为 1。',
    );
  }

  if (parsed.channel !== 'release') {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      'build-meta.json 的 channel 必须为 release。',
    );
  }

  if (
    typeof parsed.version !== 'string' ||
    !STRICT_RELEASE_VERSION_RE.test(parsed.version) ||
    parsed.version !== expectedVersion
  ) {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      'build-meta.json 的版本号与目标 Release 版本不一致。',
    );
  }

  if (typeof parsed.commit !== 'string' || !COMMIT_HASH_RE.test(parsed.commit)) {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      'build-meta.json 的 commit 提交号无效。',
    );
  }

  if (
    typeof parsed.updatedAt !== 'string' ||
    !ISO_TIMESTAMP_RE.test(parsed.updatedAt) ||
    !Number.isFinite(Date.parse(parsed.updatedAt))
  ) {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      'build-meta.json 的 updatedAt 时间戳无效。',
    );
  }

  return {
    schemaVersion: 1,
    channel: 'release',
    version: parsed.version,
    commit: parsed.commit,
    updatedAt: parsed.updatedAt,
  };
}

function validateUiManifest(raw: Buffer, expectedVersion: string): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.toString('utf8'));
  } catch {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      'manifest.json 不是合法的 JSON 文件。',
    );
  }

  if (!isPlainObject(parsed)) {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      'manifest.json 必须是普通对象。',
    );
  }

  if (parsed.version !== expectedVersion) {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      'manifest.json 的版本号与目标 Release 版本不一致。',
    );
  }

  if (parsed.js !== 'index.js') {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      'manifest.json 的 js 入口必须为 index.js。',
    );
  }

  if (parsed.css !== 'style.css') {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      'manifest.json 的 css 入口必须为 style.css。',
    );
  }
}

export async function verifyAndExtractReleaseBundle(params: {
  tarGzBuffer: Buffer;
  sha256SumsText: string;
  archiveFileName: string;
  expectedVersion: string;
}): Promise<VerifiedReleaseBundle> {
  const expectedHex = parseSha256Sums(params.sha256SumsText, params.archiveFileName);
  verifySha256(params.tarGzBuffer, expectedHex);

  const tarBuffer = await gunzipReleaseBundle(
    params.tarGzBuffer,
    DEFAULT_MAX_GUNZIP_BYTES,
  );
  const rawEntries = parseUstarTar(tarBuffer);

  for (const memberName of rawEntries.keys()) {
    if (!ALLOWED_ARCHIVE_MEMBERS.has(memberName)) {
      throw new ReleaseBundleError(
        'RELEASE_ARCHIVE_INVALID',
        `发布包包含未授权成员：${memberName}`,
      );
    }
  }

  const readmeBuffer = rawEntries.get(RELEASE_BUNDLE_README);
  if (readmeBuffer !== undefined && readmeBuffer.length > MAX_README_BYTES) {
    throw new ReleaseBundleError(
      'RELEASE_ARCHIVE_INVALID',
      '发布包说明文件超出 256 KiB 大小限制。',
    );
  }

  const files = new Map<ReleaseBundleCoreFile, Buffer>();
  for (const coreFile of RELEASE_BUNDLE_CORE_FILES) {
    const buf = rawEntries.get(coreFile);
    if (!buf) {
      throw new ReleaseBundleError(
        'RELEASE_ARCHIVE_INVALID',
        `发布包缺少核心文件：${coreFile}`,
      );
    }
    if (buf.length === 0) {
      throw new ReleaseBundleError(
        'RELEASE_ARCHIVE_INVALID',
        `发布包核心文件为空：${coreFile}`,
      );
    }
    const maxBytes = CORE_FILE_MAX_BYTES[coreFile];
    if (buf.length > maxBytes) {
      throw new ReleaseBundleError(
        'RELEASE_ARCHIVE_INVALID',
        `发布包核心文件超出安全大小限制：${coreFile}`,
      );
    }
    files.set(coreFile, buf);
  }

  const meta = parseReleaseBundleMeta(
    files.get(RELEASE_BUNDLE_BUILD_META)!,
    params.expectedVersion,
  );
  validateUiManifest(files.get(RELEASE_BUNDLE_UI_MANIFEST)!, params.expectedVersion);

  return {
    version: meta.version,
    commit: meta.commit,
    updatedAt: meta.updatedAt,
    meta,
    files,
  };
}
