import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { resolveAcpCliDirConfig } from '../acp-driver/index.js';
import { readAcpSessionStoreSync } from '../acp-driver/session-manager.js';
import { resolvePluginDataDir } from '../shared/plugin-data-dir.js';
import { LOCAL_NODE_ID } from '../shared/remote-node-protocol.js';
import { probeLocalAgyAvailable } from '../st-server-plugin/acp-node-registry.js';
import { readAcpRuntimeConfig } from '../st-server-plugin/acp-mode-controller.js';
import { EmbeddedLocalNodeManager, type EmbeddedLocalNodeOptions } from '../st-server-plugin/embedded-local-node.js';
import {
  acquireServiceLock, HOST_LOCK_FILENAME, isPidAlive, readLockInfo, SERVICE_LOCK_FILENAME, type InstanceLockInfo,
} from './instance-lock.js';
import {
  createLocalNodeControlServer, readLocalNodeInternalSecret, readServiceRuntime,
  removeServiceRuntimeIfOwned, writeServiceRuntimeAtomic, SERVICE_RUNTIME_FILENAME,
} from './control-server.js';

interface StandaloneOptions {
  pluginDataDir?: string;
  runtimeOptions?: EmbeddedLocalNodeOptions['runtimeOptions'];
}

export async function startStandaloneLocalNode(options: StandaloneOptions = {}) {
  const dataDir = path.resolve(options.pluginDataDir ?? resolvePluginDataDir());
  const dir = path.join(dataDir, 'embedded-node');
  const acquired = await acquireServiceLock(dir, { ownerKind: 'standalone' });
  if (!acquired.ok) return acquired;
  const lock = acquired.handle;
  let manager: EmbeddedLocalNodeManager | undefined;
  let controlServer: ReturnType<typeof createLocalNodeControlServer> | undefined;
  let closing: Promise<void> | undefined;
  const close = () => closing ??= cleanup();
  async function cleanup() {
    try {
      try { await controlServer?.close(); }
      finally { removeServiceRuntimeIfOwned(dir, lock.info.instanceToken); }
    } finally {
      try {
        await manager?.close();
      } catch (error) {
        console.error('Local node shutdown unconfirmed. Service lock retained.');
        throw error;
      }
      lock.release();
    }
  }
  try {
    const { acpAppDataDir, acpCommand, acpArgs } = readAcpRuntimeConfig(dataDir);
    const cli = resolveAcpCliDirConfig({ appDataDir: acpAppDataDir });
    // Preserve legacy-root absolute paths when the runtime resolves the directory again.
    const appDataDir = cli.geminiDir ? acpAppDataDir || process.env.AGY_TAVERN_ACP_APP_DATA_DIR : cli.appDataDir;
    manager = new EmbeddedLocalNodeManager({
      pluginDataDir: dataDir, hostKind: 'standalone',
      runtimeOptions: {
        appDataDir, acpCommand, acpArgs, probeAgyAvailable: () => probeLocalAgyAvailable({ acpCommand }),
        ...options.runtimeOptions,
      },
    });
    const store = readAcpSessionStoreSync(path.join(dataDir, 'acp-sessions.json'));
    if (!store.corrupted && !store.readErrorCode) {
      manager.registerHostSessions(Object.values(store.sessionsByNode[LOCAL_NODE_ID] ?? {}).map(r => r.sessionId));
    } else {
      console.error('无法读取本地会话记录。');
    }
    const internal = await manager.startInternal();
    const sharing = await manager.syncSharingListener();
    if (!sharing.ok) console.error(sharing.error);
    const { pid, instanceToken, protocolVersion, startedAt, pluginVersion } = lock.info;
    const info = { pid, instanceToken, protocolVersion, dataDir, startedAt, pluginVersion, internalPort: internal.port };
    controlServer = createLocalNodeControlServer({
      manager, runtime: info, internalSecret: internal.secret, onShutdown: close,
    });
    const runtime = { ...info, controlPort: (await controlServer.start()).port };
    writeServiceRuntimeAtomic(dir, runtime);
    return { ok: true as const, runtime, manager, controlServer, lock, close };
  } catch (error) {
    await close();
    throw error;
  }
}

const scriptPath = fileURLToPath(import.meta.url);

function liveOwner(dir: string) {
  const owner = readLockInfo(path.join(dir, SERVICE_LOCK_FILENAME));
  return owner && isPidAlive(owner.pid) ? owner : null;
}

function describeOwner(owner: InstanceLockInfo) {
  return owner.ownerKind === 'st'
    ? `本机节点已由 SillyTavern 托管（PID ${owner.pid}）；如需关闭酒馆后手机仍在线，请先关闭酒馆，再启动「启动本机节点.bat」，之后重新打开酒馆即可自动复用。`
    : `独立本机节点已在运行（PID ${owner.pid}）。`;
}

async function connect(dir: string, owner: InstanceLockInfo) {
  const runtime = readServiceRuntime(dir);
  const secret = readLocalNodeInternalSecret(dir);
  if (!runtime || !secret) return null;
  if (runtime.pid !== owner.pid || runtime.instanceToken !== owner.instanceToken ||
      runtime.protocolVersion !== owner.protocolVersion || runtime.dataDir !== path.dirname(dir)) {
    throw new Error('本机节点运行信息与锁不匹配。');
  }
  const base = `http://127.0.0.1:${runtime.controlPort}/control/v1/`;
  async function request(route: string, body?: object) {
    const response = await fetch(base + route, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(1200),
      headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok && result.errorCode !== 'NODE_BUSY') throw new Error('本机节点控制请求失败。');
    return result;
  }
  const hello = await request('hello');
  if (!hello.ok || hello.ownership !== 'standalone' || hello.pid !== owner.pid ||
      hello.instanceToken !== owner.instanceToken || hello.protocolVersion !== owner.protocolVersion ||
      hello.controlPort !== runtime.controlPort || hello.dataDir !== runtime.dataDir) {
    throw new Error('本机节点身份不匹配。');
  }
  return { runtime, request };
}

// A stale PID alone is never sufficient authority to terminate a process.
function verifyRunProcess(pid: number, dataDir: string) {
  const opts = { encoding: 'utf8', windowsHide: true, timeout: 3000 } as const;
  if (process.platform === 'linux') {
    const args = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0');
    const index = args.indexOf('--data-dir');
    return args[1] === scriptPath && args[2] === 'run' && (index < 0 || args[index + 1] === dataDir);
  }
  const command = process.platform === 'win32'
    ? execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      `[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`], opts)
    : execFileSync('ps', ['-p', String(pid), '-o', 'command='], opts);
  const line = command.replaceAll('"', '').trim() + ' ';
  return line.startsWith(process.execPath + ' ' + scriptPath + ' run ') &&
    (!line.includes(' --data-dir ') || line.includes(' --data-dir ' + dataDir + ' '));
}

async function stopStandalone(dir: string, owner: InstanceLockInfo, force: boolean) {
  let accepted = false;
  try {
    const client = await connect(dir, owner);
    if (client) {
      const result = await client.request('shutdown', { force });
      if (!result.ok) return result;
      accepted = true;
    }
  } catch (error) {
    // Never escalate an authentication failure, busy response or identity mismatch.
    if (!(error instanceof TypeError || (error instanceof Error && error.name === 'TimeoutError'))) throw error;
  }
  if (!accepted && isPidAlive(owner.pid)) {
    const verified = verifyRunProcess(owner.pid, path.dirname(dir));
    const current = liveOwner(dir);
    if (!verified || current?.ownerKind !== 'standalone' || current.instanceToken !== owner.instanceToken ||
        current.pid !== owner.pid) throw new Error('无法确认独立进程身份，已取消停止。');
    process.kill(owner.pid, 'SIGTERM');
  }
  const deadline = Date.now() + 10_000;
  while (isPidAlive(owner.pid)) {
    if (Date.now() >= deadline) throw new Error('等待本机节点停止超时。');
    await delay(100);
  }
  // Windows SIGTERM may have bypassed the service's cleanup handlers.
  if (readLockInfo(path.join(dir, SERVICE_LOCK_FILENAME))?.instanceToken === owner.instanceToken) {
    const recovery = await acquireServiceLock(dir, { ownerKind: 'standalone' });
    if (recovery.ok) {
      try { removeServiceRuntimeIfOwned(dir, owner.instanceToken); }
      finally { recovery.handle.release(); }
    }
  }
  return { ok: true };
}

export async function runCli(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv, allowPositionals: true,
    options: { 'data-dir': { type: 'string' }, json: { type: 'boolean' }, force: { type: 'boolean' } },
  });
  const command = positionals[0] ?? 'run';
  const dataDir = path.resolve(values['data-dir'] ?? resolvePluginDataDir());
  const dir = path.join(dataDir, 'embedded-node');
  function report(message: string, fields: object, code = 0) {
    console.log(values.json ? JSON.stringify({ ok: code === 0, ...fields }) : message);
    return code;
  }
  function occupied(owner: InstanceLockInfo, message = describeOwner(owner)) {
    const st = owner.ownerKind === 'st';
    return report(message, { status: st ? 'st-managed' : 'running', ownership: st ? 'embedded' : 'standalone', pid: owner.pid });
  }
  function running(runtime: NonNullable<ReturnType<typeof readServiceRuntime>>,
    state: ReturnType<EmbeddedLocalNodeManager['getPublicState']>, activity: ReturnType<EmbeddedLocalNodeManager['getActivity']>) {
    const sharing = state.sharingActive ? state.effectiveEndpoint : state.lastError || '未开启';
    return report(`独立本机节点运行中（PID ${runtime.pid}），目录 ${runtime.dataDir}，控制端口 ${runtime.controlPort}，共享 ${sharing}，${activity.busy ? '忙碌' : '空闲'}。`,
      { status: 'running', ownership: 'standalone', pid: runtime.pid, dataDir, controlPort: runtime.controlPort, state, activity });
  }
  if (positionals.length > 1) throw new Error('请指定一个命令。');
  switch (command) {
    case 'run': {
      const handle = await startStandaloneLocalNode({ pluginDataDir: dataDir });
      if (!handle.ok) return occupied(handle.owner);
      const shutdown = () => void handle.close().catch(() => { process.exitCode = 1; });
      process.once('SIGINT', shutdown);
      process.once('SIGTERM', shutdown);
      return running(handle.runtime, handle.manager.getPublicState(), handle.manager.getActivity());
    }
    case 'start': {
      const existing = liveOwner(dir);
      if (existing) return occupied(existing);
      const args = [scriptPath, 'run'];
      if (values['data-dir']) args.push('--data-dir', dataDir);
      const child = spawn(process.execPath, args, { detached: true, stdio: 'ignore', windowsHide: true });
      await once(child, 'spawn');
      child.unref();
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline) {
        const owner = liveOwner(dir);
        if (owner?.ownerKind === 'st') return occupied(owner);
        if (owner) {
          const client = await connect(dir, owner).catch(() => null);
          if (client) {
            if (owner.pid !== child.pid) return occupied(owner);
            const { state, activity } = await client.request('state');
            return running(client.runtime, state, activity);
          }
        } else if (child.exitCode !== null || child.signalCode) break;
        await delay(100);
      }
      throw new Error('本机节点启动失败或超时，请使用 run 查看详细信息。');
    }
    case 'status': {
      const owner = liveOwner(dir);
      if (!owner) return report('本机节点未在运行。', { status: 'stopped' });
      if (owner.ownerKind === 'st') return occupied(owner);
      const client = await connect(dir, owner);
      if (!client) throw new Error('本机节点控制服务尚未就绪。');
      const { state, activity } = await client.request('state');
      return running(client.runtime, state, activity);
    }
    case 'stop': {
      let owner = liveOwner(dir);
      if (!owner) {
        // Serialize stale metadata cleanup with a concurrent start.
        const guard = await acquireServiceLock(dir, { ownerKind: 'standalone' });
        if (guard.ok) {
          try { fs.rmSync(path.join(dir, SERVICE_RUNTIME_FILENAME), { force: true }); }
          finally { guard.handle.release(); }
          return report('本机节点未在运行。', { status: 'stopped' });
        }
        owner = guard.owner;
      }
      if (owner.ownerKind === 'st') {
        return occupied(owner, `本机节点当前由 SillyTavern 进程内托管（PID ${owner.pid}），停止本机节点不会关闭酒馆。`);
      }
      if (!values.force) {
        const hostOwner = readLockInfo(path.join(dataDir, HOST_LOCK_FILENAME));
        if (hostOwner && isPidAlive(hostOwner.pid)) {
          const error = `检测到 SillyTavern（PID ${hostOwner.pid}）正在复用独立本机节点；为避免中断酒馆对话，已取消停止。请先关闭酒馆，或使用 --force 强制停止。`;
          return report(error, {
            status: 'st-attached', errorCode: 'ST_ATTACHED', pid: owner.pid, stPid: hostOwner.pid, error,
          }, 2);
        }
      }
      const result = await stopStandalone(dir, owner, !!values.force);
      if (!result.ok) return report(result.error, result, 1);
      return report('本机节点已停止。', { status: 'stopped' });
    }
    default: throw new Error('可用命令为 run、start、status、stop。');
  }
}

// esbuild also bundles this module into the test runner's main .test.mjs file.
if (process.argv[1] && path.resolve(process.argv[1]) === scriptPath && !scriptPath.endsWith('.test.mjs')) {
  runCli(process.argv.slice(2)).then(code => { process.exitCode = code; }).catch(error => {
    const message = error instanceof Error ? error.message : '本机节点操作失败。';
    console.error(process.argv.includes('--json') ? JSON.stringify({ ok: false, error: message }) : message);
    process.exitCode = 1;
  });
}
