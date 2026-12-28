import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { LocalNodeHostKind } from '../shared/local-node-control.js';
import { AGY_PLUGIN_VERSION } from '../shared/version.js';

export const LOCAL_NODE_PROTOCOL_VERSION = 1;
export const SERVICE_LOCK_FILENAME = 'service.lock';
export const HOST_LOCK_FILENAME = 'host.lock';

export interface InstanceLockInfo {
  pid: number;
  startedAt: number;
  instanceToken: string;
  protocolVersion: number;
  pluginVersion: string;
  ownerKind: LocalNodeHostKind;
}

export interface InstanceLockOptions {
  ownerKind: LocalNodeHostKind;
  pluginVersion?: string;
  isPidAlive?: (pid: number) => boolean;
}

export interface ExclusiveLockHandle {
  readonly lockPath: string;
  readonly info: InstanceLockInfo;
  release(): void;
}

export type LockResult =
  | { ok: true; handle: ExclusiveLockHandle }
  | { ok: false; code: 'LOCK_HELD'; owner: InstanceLockInfo };

export function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0 || pid > 0x7fffffff) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ESRCH') return false;
    if (code === 'EPERM') return true;
    throw error;
  }
}

function parse(raw: string): InstanceLockInfo | null {
  try {
    const x = JSON.parse(raw);
    if (Number.isInteger(x?.pid) && x.pid > 0 && Number.isFinite(x.startedAt) &&
        typeof x.instanceToken === 'string' && x.instanceToken &&
        Number.isInteger(x.protocolVersion) && typeof x.pluginVersion === 'string' &&
        (x.ownerKind === 'st' || x.ownerKind === 'standalone')) return x;
  } catch { /* The creator may still be writing. */ }
  return null;
}

function snapshot(file: string) {
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const { ino, mtimeMs } = fs.fstatSync(fd);
      const raw = fs.readFileSync(fd, 'utf8');
      return { ino, mtimeMs, raw, info: parse(raw) };
    } finally {
      fs.closeSync(fd);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

export function readLockInfo(lockPath: string): InstanceLockInfo | null {
  return snapshot(lockPath)?.info ?? null;
}

function tryCreate(lockPath: string, options: InstanceLockOptions): ExclusiveLockHandle | null {
  const info: InstanceLockInfo = {
    pid: process.pid, startedAt: Date.now(), instanceToken: randomUUID(),
    protocolVersion: LOCAL_NODE_PROTOCOL_VERSION,
    pluginVersion: options.pluginVersion ?? AGY_PLUGIN_VERSION, ownerKind: options.ownerKind,
  };
  let fd: number;
  try {
    fd = fs.openSync(lockPath, 'wx', 0o600);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return null;
    throw error;
  }
  try {
    fs.writeFileSync(fd, JSON.stringify(info));
  } finally {
    fs.closeSync(fd);
  }
  let released = false;
  return {
    lockPath, info,
    release() {
      if (released) return;
      if (readLockInfo(lockPath)?.instanceToken === info.instanceToken) fs.unlinkSync(lockPath);
      released = true;
    },
  };
}

type Snapshot = NonNullable<ReturnType<typeof snapshot>>;

function stale(state: Snapshot, options: InstanceLockOptions) {
  return state.info
    ? !(options.isPidAlive ?? isPidAlive)(state.info.pid)
    : Date.now() - state.mtimeMs >= 200;
}

// A crashed recovery owner must itself be reclaimed under mutual exclusion.
// Bound nesting so a directory full of abandoned mutexes fails closed.
function recover(file: string, observed: Snapshot, options: InstanceLockOptions, depth = 0): void {
  const mutex = file + '.recover';
  const guard = tryCreate(mutex, options);
  if (!guard) {
    const other = snapshot(mutex);
    if (depth < 4 && other && stale(other, options)) recover(mutex, other, options, depth + 1);
    return;
  }
  try {
    const current = snapshot(file);
    if (current && current.ino === observed.ino && current.mtimeMs === observed.mtimeMs &&
        current.raw === observed.raw && stale(current, options)) fs.unlinkSync(file);
  } finally {
    guard.release();
  }
}

export async function acquireExclusiveLock(lockPath: string, options: InstanceLockOptions): Promise<LockResult> {
  fs.mkdirSync(path.dirname(lockPath), { recursive: true, mode: 0o700 });
  for (let attempt = 0; attempt < 50; attempt++) {
    const handle = tryCreate(lockPath, options);
    if (handle) return { ok: true, handle };
    const existing = snapshot(lockPath);
    if (!existing) continue;
    if (stale(existing, options)) {
      recover(lockPath, existing, options);
    } else if (existing.info) {
      return { ok: false, code: 'LOCK_HELD', owner: existing.info };
    }
    await delay(10);
  }
  throw new Error('Timed out acquiring instance lock: ' + lockPath);
}

export function acquireServiceLock(embeddedNodeDir: string, options: InstanceLockOptions) {
  return acquireExclusiveLock(path.join(embeddedNodeDir, SERVICE_LOCK_FILENAME), options);
}

export function acquireHostWorkspaceLock(pluginDataDir: string, options: InstanceLockOptions = { ownerKind: 'st' }) {
  return acquireExclusiveLock(path.join(pluginDataDir, HOST_LOCK_FILENAME), options);
}
