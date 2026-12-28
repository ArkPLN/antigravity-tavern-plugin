/**
 * 统一原子写盘工具（跨平台安全 + 敏感文件权限收口）。
 *
 * 行为约定：
 * 1. 临时文件名携带 `pid + 时间戳 + 6 字节随机十六进制`，同进程并发写入绝不互踩；
 * 2. 优先 `renameSync` 原子替换；Windows 等平台目标被短暂占用或跨卷时退化为
 *    `copyFileSync(temp, target)` 就地覆盖，**绝不先删目标**（消除删除空窗）；
 * 3. 若指定 `mode`（如 `0o600`），写入临时文件时带上权限，并在覆盖完成后补一次
 *    `chmodSync` 收紧既有文件权限（Windows / 不支持 chmod 的文件系统自动忽略异常）；
 * 4. 临时文件始终在 `finally` 中尽力清理，绝不覆盖主链路真实错误。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** 可安全退化为就地覆盖复制的 renameSync 错误码集合。 */
const ATOMIC_OVERWRITE_CODES = new Set([
  'EBUSY',
  'EEXIST',
  'EPERM',
  'EACCES',
  'ENOTEMPTY',
  'EXDEV',
]);

/** Windows 杀毒软件 / 并发读取器引发的瞬时文件锁错误码。 */
export const TRANSIENT_FS_LOCK_CODES = new Set(['EBUSY', 'EPERM', 'EACCES']);

const DEFAULT_LOCK_RETRY_ATTEMPTS = 5;
const DEFAULT_LOCK_RETRY_BASE_MS = 10;

let sharedSleepArray: Int32Array | null | undefined;

/** 短时同步休眠（优先使用 `Atomics.wait`，受限环境回退有界忙等）。 */
export function sleepSyncMs(ms: number): void {
  if (!Number.isFinite(ms) || ms <= 0) return;
  const boundedMs = Math.min(Math.trunc(ms), 250);
  if (boundedMs <= 0) return;
  try {
    if (sharedSleepArray === undefined) {
      sharedSleepArray =
        typeof SharedArrayBuffer === 'function'
          ? new Int32Array(new SharedArrayBuffer(4))
          : null;
    }
    if (sharedSleepArray) {
      Atomics.wait(sharedSleepArray, 0, 0, boundedMs);
      return;
    }
  } catch {
    // 受限环境不支持 Atomics.wait 时回退有界忙等。
  }
  const deadline = Date.now() + Math.min(boundedMs, 50);
  while (Date.now() < deadline) {
    // 有界同步等待，避免无限阻塞事件循环。
  }
}

export interface WriteTextAtomicOptions {
  /** 可选 POSIX 文件权限（例如敏感配置传 `0o600`）。 */
  mode?: number;
  /** 瞬时文件锁（EBUSY/EPERM/EACCES）最大重试次数，默认 5。 */
  retryAttempts?: number;
  /** 瞬时文件锁线性退避基准毫秒数，默认 10ms。 */
  retryDelayMs?: number;
}

export interface WriteJsonAtomicOptions extends WriteTextAtomicOptions {
  /** 是否格式化缩进（`true` 使用 2 空格缩进；`false` 输出紧凑 JSON）。默认 `true`。 */
  pretty?: boolean;
  /** 是否追加末尾换行符。默认 `true`。 */
  trailingNewline?: boolean;
}

/** 原子写入 UTF-8 文本文件。 */
export function writeTextAtomicSync(
  target: string,
  contents: string,
  options: WriteTextAtomicOptions = {},
): void {
  const mode = options.mode;
  const maxAttempts =
    typeof options.retryAttempts === 'number' &&
    Number.isInteger(options.retryAttempts) &&
    options.retryAttempts >= 1
      ? options.retryAttempts
      : DEFAULT_LOCK_RETRY_ATTEMPTS;
  const baseDelayMs =
    typeof options.retryDelayMs === 'number' &&
    Number.isFinite(options.retryDelayMs) &&
    options.retryDelayMs >= 0
      ? Math.min(Math.trunc(options.retryDelayMs), 200)
      : DEFAULT_LOCK_RETRY_BASE_MS;

  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tempPath =
    target +
    '.' +
    String(process.pid) +
    '.' +
    String(Date.now()) +
    '.' +
    crypto.randomBytes(6).toString('hex') +
    '.tmp';
  fs.writeFileSync(
    tempPath,
    contents,
    mode !== undefined ? { encoding: 'utf8', mode } : 'utf8',
  );
  try {
    let renamed = false;
    let lastRenameError: unknown = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        fs.renameSync(tempPath, target);
        renamed = true;
        break;
      } catch (error) {
        lastRenameError = error;
        const code = (error as NodeJS.ErrnoException).code ?? '';
        if (!TRANSIENT_FS_LOCK_CODES.has(code) || attempt === maxAttempts) {
          break;
        }
        sleepSyncMs(baseDelayMs * attempt);
      }
    }
    if (!renamed) {
      const code = (lastRenameError as NodeJS.ErrnoException)?.code ?? '';
      if (!ATOMIC_OVERWRITE_CODES.has(code)) throw lastRenameError;
      // 就地覆盖：目标文件要么被完整替换，要么保持原样，绝不出现删除空窗。
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
          fs.copyFileSync(tempPath, target);
          break;
        } catch (copyError) {
          const copyCode = (copyError as NodeJS.ErrnoException).code ?? '';
          if (!TRANSIENT_FS_LOCK_CODES.has(copyCode) || attempt === maxAttempts) {
            throw copyError;
          }
          sleepSyncMs(baseDelayMs * attempt);
        }
      }
    }
    if (mode !== undefined) {
      try {
        fs.chmodSync(target, mode);
      } catch {
        // Windows 或受限文件系统上 chmod 失败绝不阻断写入成功。
      }
    }
  } finally {
    try {
      fs.rmSync(tempPath, { force: true });
    } catch {
      // 临时文件清理失败绝不影响主流程（绝不覆盖真实错误）。
    }
  }
}

/** 原子写入 JSON 文件。 */
export function writeJsonAtomicSync(
  target: string,
  data: unknown,
  options: WriteJsonAtomicOptions = {},
): void {
  const pretty = options.pretty !== false;
  const trailingNewline = options.trailingNewline !== false;
  const serialized =
    (pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data)) +
    (trailingNewline ? '\n' : '');
  writeTextAtomicSync(target, serialized, {
    mode: options.mode,
    retryAttempts: options.retryAttempts,
    retryDelayMs: options.retryDelayMs,
  });
}
