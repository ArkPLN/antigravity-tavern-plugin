// Silent companion launcher for local TauriTavern + remote-node (Windows / cross-platform).
// Reads dynamic port & paths from %APPDATA%/agy-tavern-plugin/tt-launcher.json (or XDG_CONFIG_HOME),
// starts remote-node hidden if not already listening, launches TauriTavern,
// and cleanly shuts down the owned remote-node process (and its ACP tree) when TauriTavern exits.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MAX_HEALTH_BODY_BYTES = 64 * 1024;

export function resolveTtLauncherProfilePath(env = process.env, platform = process.platform) {
  if (platform === 'win32') {
    const base = env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(base, 'agy-tavern-plugin', 'tt-launcher.json');
  }
  const xdgConfig = env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(xdgConfig, 'agy-tavern-plugin', 'tt-launcher.json');
}

export function resolveLauncherErrorLogPath(env = process.env, platform = process.platform) {
  return path.join(path.dirname(resolveTtLauncherProfilePath(env, platform)), 'tt-launcher-error.log');
}

export function redactSensitiveText(text) {
  return String(text ?? '')
    .replace(/agy-node:\/\/\S+/gi, 'agy-node://[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/(["']?(?:secret|token|password|apiKey|v1ApiKey|uiToken)["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1[REDACTED]');
}

export function writeLauncherErrorLog(message, env = process.env, platform = process.platform) {
  try {
    const logPath = resolveLauncherErrorLogPath(env, platform);
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    const entry = `[${new Date().toISOString()}] ${redactSensitiveText(message)}\n`;
    fs.writeFileSync(logPath, entry, 'utf8');
    return logPath;
  } catch {
    return '';
  }
}

export function shouldSkipLocalNode(cfg) {
  return cfg?.clientMode === 'remote-only' || cfg?.nodePort === 0;
}

export function readTtLauncherProfile(profilePath = resolveTtLauncherProfilePath()) {
  if (!fs.existsSync(profilePath)) {
    throw new Error('Missing TauriTavern launcher profile: ' + profilePath);
  }
  const parsed = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
  const clientMode = parsed.clientMode === 'remote-only' ? 'remote-only' : 'full';
  const ttExe = typeof parsed.ttExe === 'string' ? parsed.ttExe.trim() : '';
  const repoDir = typeof parsed.repoDir === 'string' ? parsed.repoDir.trim() : '';
  const bindHost = typeof parsed.bindHost === 'string' && parsed.bindHost.trim() ? parsed.bindHost.trim() : '127.0.0.1';
  const hasExplicitZeroPort =
    parsed.nodePort === 0 || (typeof parsed.nodePort === 'string' && parsed.nodePort.trim() === '0');
  const rawPort = Number(parsed.nodePort);
  const nodePort = hasExplicitZeroPort
    ? 0
    : Number.isInteger(rawPort) && rawPort >= 1024 && rawPort <= 65535
      ? rawPort
      : clientMode === 'remote-only'
        ? 0
        : 18767;
  const nodeDataDir =
    typeof parsed.nodeDataDir === 'string' && parsed.nodeDataDir.trim()
      ? parsed.nodeDataDir.trim()
      : path.join(os.homedir(), '.agy-tavern-node');
  if (!ttExe || !fs.existsSync(ttExe)) {
    throw new Error('TauriTavern executable not found: ' + ttExe);
  }
  if (!repoDir && clientMode !== 'remote-only' && nodePort > 0) {
    throw new Error('Missing repoDir in launcher profile');
  }
  return { clientMode, ttExe, repoDir, bindHost, nodePort, nodeDataDir };
}

export function readExpectedInstanceId(nodeDataDir) {
  if (!nodeDataDir) return '';
  const bridgeDir = path.join(nodeDataDir, 'tt-bridge');
  // Ignore stale instance-meta.json if the authoritative credentials file is absent.
  if (!fs.existsSync(path.join(bridgeDir, 'tt-credentials.json'))) return '';
  for (const name of ['tt-credentials.json', 'instance-meta.json']) {
    try {
      const { instanceId } = JSON.parse(fs.readFileSync(path.join(bridgeDir, name), 'utf8'));
      if (typeof instanceId === 'string' && instanceId.trim()) return instanceId.trim();
    } catch {
      // Fall back to public metadata if credentials are temporarily unreadable.
    }
  }
  return '';
}

export function validateHealthPayload(payload, expectedInstanceId = '') {
  if (!payload || typeof payload !== 'object') return false;
  if (payload.ok !== true) return false;
  if (payload.mode !== 'remote-node') return false;
  if (payload.protocolVersion !== 1) return false;
  const instanceId = typeof payload.instanceId === 'string' ? payload.instanceId.trim() : '';
  if (!instanceId) return false;
  if (expectedInstanceId && instanceId !== expectedInstanceId) return false;
  return true;
}

export function probeNodeHealth(port, timeoutMsOrOptions = 1000) {
  const opts =
    typeof timeoutMsOrOptions === 'number'
      ? { timeoutMs: timeoutMsOrOptions }
      : (timeoutMsOrOptions && typeof timeoutMsOrOptions === 'object' ? timeoutMsOrOptions : {});
  const timeoutMs = typeof opts.timeoutMs === 'number' && opts.timeoutMs > 0 ? opts.timeoutMs : 1000;
  const expectedInstanceId = typeof opts.expectedInstanceId === 'string' ? opts.expectedInstanceId.trim() : '';
  const probeHost =
    typeof opts.probeHost === 'string' && opts.probeHost.trim() && opts.probeHost !== '0.0.0.0' && opts.probeHost !== '::'
      ? opts.probeHost.trim()
      : '127.0.0.1';

  return new Promise((resolve) => {
    const { signal } = opts;
    if (signal?.aborted) return resolve(false);
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', fail);
      if (!ok) req.destroy();
      resolve(ok);
    };
    const fail = () => finish(false);
    const req = http.get({ host: probeHost, port, path: '/tt/health', agent: false }, (res) => {
      res.on('error', fail);
      res.once('aborted', fail);
      res.once('close', fail);
      if (res.statusCode !== 200) return fail();
      const chunks = [];
      let total = 0;
      res.on('data', (chunk) => {
        total += chunk.length;
        if (total > MAX_HEALTH_BODY_BYTES) {
          res.destroy();
          return finish(false);
        }
        chunks.push(chunk);
      });
      res.once('end', () => {
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          finish(validateHealthPayload(parsed, expectedInstanceId || opts.readInstanceId?.()));
        } catch {
          fail();
        }
      });
    });
    const timer = setTimeout(fail, timeoutMs);
    signal?.addEventListener('abort', fail, { once: true });
    req.on('error', fail);
    req.once('close', fail);
  });
}

function parseLinuxHexIpv4(hexIp) {
  if (!/^[0-9A-Fa-f]{8}$/.test(hexIp)) return '';
  const bytes = [];
  for (let i = 6; i >= 0; i -= 2) {
    bytes.push(Number.parseInt(hexIp.slice(i, i + 2), 16));
  }
  return bytes.join('.');
}

export function getPortListenAddresses(port, platform = process.platform, run = spawnSync) {
  const addrs = new Set();
  if (platform === 'win32') {
    try {
      const res = run('netstat.exe', ['-ano'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 4000,
      });
      if (res.status === 0 && res.stdout) {
        for (const line of res.stdout.split(/\r?\n/)) {
          const m = line.match(/^\s*TCP\s+(\S+):(\d+)\s+\S+\s+LISTENING\s+\d+/i);
          if (m && Number(m[2]) === port) {
            addrs.add(m[1].replace(/^\[|\]$/g, ''));
          }
        }
      }
    } catch {
      // Ignore probe error.
    }
    return [...addrs];
  }
  if (platform === 'darwin') {
    if (!Number.isInteger(port) || port < 1 || port > 65535) return [];
    for (const bin of ['lsof', '/usr/sbin/lsof']) {
      try {
        const res = run(bin, ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fn'], {
          encoding: 'utf8',
          timeout: 4000,
        });
        if (res?.error?.code === 'ENOENT') continue;
        if (res?.status === 0 && res.stdout) {
          for (const rawLine of res.stdout.split(/\r?\n/)) {
            const line = rawLine.trim();
            if (!line.startsWith('n')) continue;
            const name = line.slice(1).trim();
            const m = name.match(/^(\[[^\]]+\]|[^:\s]+):(\d+)$/);
            if (!m || Number(m[2]) !== port) continue;
            const rawHost = m[1].replace(/^\[|\]$/g, '');
            addrs.add(rawHost === '*' ? '0.0.0.0' : rawHost);
          }
        }
        break;
      } catch {
        break;
      }
    }
    return [...addrs];
  }
  if (platform === 'linux') {
    const portHex = port.toString(16).toUpperCase().padStart(4, '0');
    for (const procFile of ['/proc/net/tcp', '/proc/net/tcp6']) {
      try {
        if (!fs.existsSync(procFile)) continue;
        const lines = fs.readFileSync(procFile, 'utf8').split(/\r?\n/).slice(1);
        for (const line of lines) {
          const cols = line.trim().split(/\s+/);
          if (cols.length < 4 || cols[3] !== '0A') continue; // 0A = TCP_LISTEN
          const [ipHex, pHex] = (cols[1] ?? '').split(':');
          if ((pHex ?? '').toUpperCase() !== portHex) continue;
          if (procFile.endsWith('tcp6')) {
            if (ipHex === '00000000000000000000000000000000') addrs.add('::');
            else if (ipHex === '00000000000000000000000001000000') addrs.add('::1');
            else if (ipHex && ipHex.startsWith('0000000000000000FFFF0000')) {
              const v4 = parseLinuxHexIpv4(ipHex.slice(24));
              addrs.add(v4 || 'unknown');
            } else addrs.add('unknown');
          } else {
            const v4 = parseLinuxHexIpv4(ipHex ?? '');
            if (v4) addrs.add(v4);
          }
        }
      } catch {
        return [];
      }
    }
    return [...addrs];
  }
  return [];
}

export function isListenAddressesCompatible(listenAddrs, bindHost) {
  if (!listenAddrs?.length) return false;
  const wanted = (bindHost || '127.0.0.1').trim().toLowerCase();
  if (wanted === '127.0.0.1' || wanted === 'localhost' || wanted === '::1') {
    return listenAddrs.every((a) => a === '127.0.0.1' || a === '::1');
  }
  if (wanted === '0.0.0.0' || wanted === '::') {
    return listenAddrs.some((a) => a === '0.0.0.0' || a === '::');
  }
  return listenAddrs.some((a) => a === wanted || a === '0.0.0.0' || a === '::');
}

export function checkPortBindCompatible(port, bindHost, platform = process.platform) {
  const addrs = getPortListenAddresses(port, platform);
  return isListenAddressesCompatible(addrs, bindHost);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isMountedTt(exeLink, comm) {
  return exeLink.includes('/.mount_') && /tauritavern/i.test(path.posix.basename(exeLink) + ' ' + comm);
}

export function matchLinuxProcToTtExe(ttExe, targetReal, procInfo) {
  const { exeLink = '', environ = '', comm = '' } = procInfo ?? {};
  const appImage = /\.appimage$/i.test(ttExe) || /\.appimage$/i.test(targetReal);
  if (appImage) {
    const entry = environ.split('\0').find((item) => item.startsWith('APPIMAGE='));
    if (entry !== undefined) {
      const value = entry.slice('APPIMAGE='.length);
      if (!path.posix.isAbsolute(value)) return false;
      try {
        return fs.realpathSync(value) === targetReal;
      } catch {
        return [targetReal, ttExe].includes(path.posix.normalize(value));
      }
    }
  }
  return exeLink === targetReal || exeLink === ttExe || (appImage && isMountedTt(exeLink, comm));
}

function readBoundedProcText(proc, filePath, maxBytes = 4096) {
  if (typeof proc.openSync === 'function' && typeof proc.readSync === 'function' && typeof proc.closeSync === 'function') {
    let fd = null;
    try {
      fd = proc.openSync(filePath, 'r');
      const buf = Buffer.alloc(maxBytes);
      const n = proc.readSync(fd, buf, 0, maxBytes, 0);
      return buf.subarray(0, Math.max(0, n)).toString('utf8');
    } finally {
      if (fd !== null) {
        try {
          proc.closeSync(fd);
        } catch {
          // Ignore close error.
        }
      }
    }
  }
  return proc.readFileSync(filePath, 'utf8').slice(0, maxBytes);
}

export function hasRunningPeerExecutable(ttExe, platform = process.platform, run = spawnSync, proc = fs) {
  if (platform === 'win32') {
    try {
      const cmd = [
        "$ErrorActionPreference = 'Stop';",
        'if (Get-CimInstance Win32_Process | Where-Object {',
        '$_.Name -eq $env:AGY_TT_CHECK_NAME -and $_.ExecutablePath -eq $env:AGY_TT_CHECK_PATH',
        '} | Select-Object -First 1) { exit 0 }; exit 1',
      ].join(' ');
      const res = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], {
        env: { ...process.env, AGY_TT_CHECK_NAME: path.win32.basename(ttExe), AGY_TT_CHECK_PATH: path.win32.resolve(ttExe) },
        windowsHide: true,
        timeout: 5000,
      });
      return res.status === 0;
    } catch {
      return false;
    }
  }
  if (platform === 'linux') {
    let targetReal;
    let entries;
    try {
      targetReal = proc.realpathSync(ttExe);
      entries = proc.readdirSync('/proc');
    } catch {
      return false;
    }
    const appImage = /\.appimage$/i.test(ttExe) || /\.appimage$/i.test(targetReal);
    const uid = process.getuid?.();
    for (const entry of entries) {
      if (!/^\d+$/.test(entry)) continue;
      const dir = '/proc/' + entry;
      try {
        if (proc.statSync(dir).uid !== uid) continue;
        const exeLink = proc.readlinkSync(dir + '/exe');
        const direct = exeLink === targetReal || exeLink === ttExe;
        if (!appImage) {
          if (direct) return true;
          continue;
        }
        const comm = readBoundedProcText(proc, dir + '/comm', 256);
        const mountedCandidate = exeLink.includes('/.mount_');
        const nameCandidate = isMountedTt(exeLink, comm) || /tauritavern/i.test(comm);
        if (!direct && !mountedCandidate && !nameCandidate) {
          continue;
        }
        if (!direct && !nameCandidate) {
          const argv0 = readBoundedProcText(proc, dir + '/cmdline', 4096).split('\0', 1)[0];
          if (argv0 !== ttExe && argv0 !== targetReal && !/tauritavern/i.test(path.posix.basename(argv0))) continue;
        }
        let environ = '';
        if (direct || mountedCandidate || nameCandidate) {
          try {
            environ = proc.readFileSync(dir + '/environ', 'utf8');
          } catch {
            // Fall back to the executable if /proc restricts environment access.
          }
        }
        if (matchLinuxProcToTtExe(ttExe, targetReal, { exeLink, environ, comm })) return true;
      } catch {
        // Process exited or access was denied.
      }
    }
  }
  if (platform === 'darwin') {
    if (!ttExe) return false;
    let targetReal = path.posix.resolve(ttExe);
    try {
      targetReal = proc.realpathSync(ttExe);
    } catch {
      // Fall back to resolved path when target is not locally present (e.g. unit tests).
    }
    const targetNorm = path.posix.normalize(ttExe);
    const uid = typeof process.getuid === 'function' ? process.getuid() : undefined;
    const psArgs = uid !== undefined ? ['-u', String(uid), '-o', 'comm='] : ['-axo', 'comm='];
    try {
      const res = run('ps', psArgs, {
        encoding: 'utf8',
        timeout: 4000,
      });
      if (!res?.error && res?.status === 0 && typeof res.stdout === 'string') {
        for (const rawLine of res.stdout.split(/\r?\n/)) {
          const candidate = rawLine.trim();
          if (!candidate) continue;
          if (candidate === ttExe || candidate === targetReal || path.posix.normalize(candidate) === targetNorm) {
            return true;
          }
          try {
            if (proc.realpathSync(candidate) === targetReal) return true;
          } catch {
            // Ignore unresolvable candidate paths.
          }
        }
        return false;
      }
    } catch {
      // Fall through to pgrep fallback below.
    }
    try {
      const name = path.posix.basename(targetReal);
      if (!name) return false;
      const pgrepArgs = uid !== undefined ? ['-u', String(uid), '-x', name] : ['-x', name];
      const res = run('pgrep', pgrepArgs, {
        encoding: 'utf8',
        timeout: 4000,
      });
      return !res?.error && res?.status === 0;
    } catch {
      return false;
    }
  }
  return false;
}

async function stopChildProcessTree(child, options) {
  const { platform, forceKillImpl, useRealTaskkill, killGroup, pgid, leaderExited } = options;
  const targetPgid =
    platform !== 'win32' && killGroup && Number.isInteger(pgid) && pgid > 1 && pgid !== process.pid
      ? pgid
      : null;
  const leaderAlive = !leaderExited && Boolean(child && child.exitCode == null && child.signalCode == null);

  let exited = !leaderAlive;
  if (leaderAlive) {
    let timer;
    let onExit;
    const waitExit = new Promise((resolve) => {
      onExit = () => {
        exited = true;
        resolve();
      };
      child.once('exit', onExit);
      timer = setTimeout(resolve, options.shutdownTimeoutMs);
    });

    try {
      if (child.connected && typeof child.send === 'function') {
        child.send({ type: 'agy:shutdown' });
        await waitExit;
      } else if (platform !== 'win32') {
        child.kill('SIGTERM');
        if (child.pid) await waitExit;
      }
    } catch {
      // The IPC channel or child may already have closed.
    } finally {
      clearTimeout(timer);
      child.off('exit', onExit);
    }
  }

  if (exited || !child || child.exitCode != null || child.signalCode != null) {
    // Leader exited, but stubborn grandchildren (e.g. ACP subprocesses) may still hold the PGID.
    if (targetPgid) {
      let groupAlive = false;
      try {
        killGroup(-targetPgid, 0);
        groupAlive = true;
      } catch {
        groupAlive = false;
      }
      if (groupAlive) {
        try {
          killGroup(-targetPgid, 'SIGKILL');
        } catch {
          // Best-effort process group cleanup.
        }
      }
    }
    return;
  }

  // Force terminate remaining process / tree.
  if (typeof forceKillImpl === 'function') {
    await forceKillImpl(child);
    return;
  }
  if (targetPgid) {
    try {
      killGroup(-targetPgid, 'SIGKILL');
      return;
    } catch {
      // Fall back to the child if its process group no longer exists.
    }
  }
  if (platform === 'win32' && useRealTaskkill && typeof child.pid === 'number' && child.pid > 0) {
    try {
      spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
        windowsHide: true,
        timeout: 5000,
      });
    } catch {
      // Fall back to child.kill().
    }
  }
  try {
    if (!exited && child.exitCode == null && child.signalCode == null) {
      child.kill(platform === 'win32' ? undefined : 'SIGKILL');
    }
  } catch {
    // Best-effort cleanup.
  }
}

export function isWindowsConsoleSubsystemExe(exePath) {
  if (!exePath) return false;
  let fd = null;
  try {
    fd = fs.openSync(exePath, 'r');
    const dos = Buffer.alloc(64);
    if (fs.readSync(fd, dos, 0, 64, 0) < 64) return false;
    if (dos[0] !== 0x4d || dos[1] !== 0x5a) return false; // 'MZ'
    const peOffset = dos.readUInt32LE(0x3c);
    const peBuf = Buffer.alloc(128);
    if (fs.readSync(fd, peBuf, 0, 128, peOffset) < 96) return false;
    if (peBuf[0] !== 0x50 || peBuf[1] !== 0x45 || peBuf[2] !== 0 || peBuf[3] !== 0) return false; // 'PE\0\0'
    const magic = peBuf.readUInt16LE(24);
    if (magic !== 0x10b && magic !== 0x20b) return false;
    const subsystem = peBuf.readUInt16LE(24 + 68);
    return subsystem === 3; // IMAGE_SUBSYSTEM_WINDOWS_CUI
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close errors.
      }
    }
  }
}

export async function runCompanionLauncher(options = {}) {
  const profilePath = options.profilePath ?? resolveTtLauncherProfilePath(options.env ?? process.env);
  const cfg = options.profile ?? readTtLauncherProfile(profilePath);
  const probeFn = options.probeHealth ?? probeNodeHealth;
  const spawnFn = options.spawnImpl ?? spawn;
  const hasPeersFn = options.hasRunningPeers ?? hasRunningPeerExecutable;
  const sleepFn = options.sleepImpl ?? sleep;
  const checkBindScopeFn = options.checkBindScope ?? checkPortBindCompatible;
  const maxHealthAttempts = typeof options.maxHealthAttempts === 'number' ? options.maxHealthAttempts : 40;
  const platform = options.platform ?? process.platform;
  const skipLocalNode = shouldSkipLocalNode(cfg);
  const dataDir = cfg.repoDir ? path.resolve(cfg.repoDir, cfg.nodeDataDir) : path.resolve(cfg.nodeDataDir);
  const readInstanceId = () => options.expectedInstanceId ?? readExpectedInstanceId(dataDir);
  const expectedInstanceId = skipLocalNode ? '' : readInstanceId();
  let startup = new AbortController();

  const nodeEntry = cfg.repoDir ? path.join(cfg.repoDir, 'dist', 'remote-node', 'index.mjs') : '';
  let ownedNode = null;
  let ownedPgid = null;
  let ownedExited = false;
  let ownedExitReason = null;
  let ownedReadyMsg = null;
  let ownedReadyListeners = [];
  let reusedExistingNode = false;
  let stopPromise = null;

  const stopOwnedNode = () => {
    if (!ownedNode && !ownedPgid) return Promise.resolve();
    if (ownedExited && !ownedPgid) return Promise.resolve();
    if (!stopPromise) {
      stopPromise = stopChildProcessTree(ownedNode, {
        shutdownTimeoutMs: options.shutdownTimeoutMs ?? 4000,
        platform,
        pgid: ownedPgid,
        leaderExited: ownedExited,
        useRealTaskkill: spawnFn === spawn,
        killGroup: options.killGroup ?? (spawnFn === spawn ? process.kill : undefined),
        forceKillImpl: options.forceKillImpl,
      });
    }
    return stopPromise;
  };

  const onSignal = () => {
    startup.abort();
    void stopOwnedNode().finally(() => {
      process.exit(130);
    });
  };

  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);

  let startedOwnedNode = false;
  try {
    if (!skipLocalNode && (!nodeEntry || !fs.existsSync(nodeEntry))) {
      throw new Error(`Missing remote-node entry: ${nodeEntry}`);
    }

    // Launch TauriTavern immediately so the user sees the app open with zero delay,
    // while remote-node starts and warms up in parallel in the background.
    const isWinConsoleExe =
      typeof options.isConsoleExe === 'boolean'
        ? options.isConsoleExe
        : platform === 'win32' && isWindowsConsoleSubsystemExe(cfg.ttExe);
    const ttChild = isWinConsoleExe
      ? spawnFn(
          'powershell.exe',
          [
            '-NoProfile',
            '-Command',
            "$ErrorActionPreference = 'Stop'; try { $p = Start-Process -FilePath $env:AGY_TT_EXE_PATH -WorkingDirectory $env:AGY_TT_WORK_DIR -Wait -PassThru; if ($null -eq $p) { exit 1 }; exit $p.ExitCode } catch { exit 1 }",
          ],
          {
            cwd: path.dirname(cfg.ttExe),
            env: {
              ...process.env,
              AGY_TT_EXE_PATH: cfg.ttExe,
              AGY_TT_WORK_DIR: path.dirname(cfg.ttExe),
            },
            windowsHide: true,
            stdio: 'ignore',
          },
        )
      : spawnFn(cfg.ttExe, [], {
          cwd: path.dirname(cfg.ttExe),
          stdio: 'ignore',
        });

    const ttController = startup;
    const failLaunch = (reason) => {
      ttController.abort(new Error(`Failed to launch TauriTavern (${cfg.ttExe}): ${reason}`));
    };
    ttChild.once('exit', (code) => {
      if (isWinConsoleExe && code !== 0) return failLaunch(`PowerShell exit=${code}`);
      ttController.abort();
    });
    ttChild.once('error', (err) => failLaunch(err.message));

    if (skipLocalNode) {
      await new Promise((resolve, reject) => {
        const { signal } = ttController;
        const settle = () => {
          if (signal.reason?.name === 'AbortError') resolve();
          else reject(signal.reason);
        };
        if (signal.aborted) {
          settle();
          return;
        }
        signal.addEventListener('abort', settle, { once: true });
      });
      return {
        reusedExistingNode: false,
        startedOwnedNode: false,
        skippedLocalNode: true,
        nodePort: cfg.nodePort,
      };
    }

    const timeout = () => new Error(`Timed out waiting for remote-node health check on port ${cfg.nodePort}`);
    const premature = (code) => new Error(
      `remote-node exited prematurely (exit=${code}, port=${cfg.nodePort})`,
    );
    const alive = () => Boolean(ownedNode) && !ownedExited && ownedNode.exitCode == null && ownedNode.signalCode == null;
    let activeController = startup;

    const startNode = async (controller) => {
      activeController = controller;
      const { signal } = controller;
      if (!ownedNode) {
        // External node reuse requires a trusted local instanceId; never blindly reuse an unknown listener.
        const alreadyUp = expectedInstanceId
          ? await probeFn(cfg.nodePort, {
              timeoutMs: options.initialProbeTimeoutMs ?? 3000,
              expectedInstanceId,
              probeHost: cfg.bindHost,
              signal,
            })
          : false;
        if (signal.aborted) return;
        if (alreadyUp) {
          if (!checkBindScopeFn(cfg.nodePort, cfg.bindHost)) {
            throw new Error(
              `Existing remote-node on port ${cfg.nodePort} does not match configured bindHost (${cfg.bindHost}). Please stop the existing node or switch network mode.`,
            );
          }
          reusedExistingNode = true;
          return;
        }

        const nodeArgs = [
          nodeEntry,
          '--host',
          cfg.bindHost,
          '--port',
          String(cfg.nodePort),
          '--data-dir',
          dataDir,
        ];
        ownedNode = spawnFn(process.execPath, nodeArgs, {
          cwd: cfg.repoDir,
          windowsHide: true,
          detached: platform !== 'win32',
          stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        });
        if (platform !== 'win32' && Number.isInteger(ownedNode?.pid) && ownedNode.pid > 1 && ownedNode.pid !== process.pid) {
          ownedPgid = ownedNode.pid;
        }
        ownedNode.on('error', (err) => {
          ownedExitReason = new Error(`Failed to spawn remote-node: ${err.message}`);
          activeController.abort(ownedExitReason);
        });
        ownedNode.once('exit', (code, sig) => {
          ownedExited = true;
          ownedExitReason = premature(code ?? sig);
          activeController.abort(ownedExitReason);
        });
        ownedNode.on('message', (msg) => {
          if (ownedReadyMsg) return;
          if (msg?.type !== 'agy-node-ready' || !ownedNode.pid || msg.pid !== ownedNode.pid ||
              msg.port !== cfg.nodePort || !isListenAddressesCompatible([msg.host], cfg.bindHost)) return;
          if (msg.instanceId && expectedInstanceId && msg.instanceId !== expectedInstanceId) return;
          ownedReadyMsg = msg;
          for (const listener of ownedReadyListeners.splice(0)) listener(msg);
        });
      }

      if (ownedExitReason) throw ownedExitReason;
      if (!alive()) throw premature(ownedNode.exitCode ?? ownedNode.signalCode);

      // An HTTP 200 on a contested port cannot establish ownership; require private IPC ready first.
      const ready = ownedReadyMsg ?? await new Promise((resolve) => {
        const onReady = (msg) => {
          signal.removeEventListener('abort', onAbort);
          resolve(msg);
        };
        const onAbort = () => {
          ownedReadyListeners = ownedReadyListeners.filter((fn) => fn !== onReady);
          resolve(null);
        };
        ownedReadyListeners.push(onReady);
        signal.addEventListener('abort', onAbort, { once: true });
      });
      if (!ready || signal.aborted) return;
      for (let attempt = 0; attempt < maxHealthAttempts; attempt += 1) {
        // Trust our own IPC-reported instanceId (or freshly initialized credentials via readInstanceId).
        const ownedExpectedId = ready.instanceId || '';
        const healthy = await probeFn(cfg.nodePort, {
          timeoutMs: options.startupProbeTimeoutMs ?? 5000,
          expectedInstanceId: ownedExpectedId || readInstanceId(),
          readInstanceId,
          probeHost: ready.host,
          signal,
        });
        if (signal.aborted) return;
        if (!alive()) throw premature(ownedNode.exitCode ?? ownedNode.signalCode);
        if (healthy) {
          startedOwnedNode = true;
          return;
        }
        if (attempt + 1 < maxHealthAttempts) await sleepFn(200);
        if (signal.aborted) return;
      }
      throw timeout();
    };

    const waitForStartup = async (controller) => {
      const { signal } = controller;
      const deadline = setTimeout(() => controller.abort(timeout()), options.startupTimeoutMs ?? 30_000);
      let onAbort = null;
      const cancelled = new Promise((resolve, reject) => {
        const settle = () => {
          if (signal.reason?.name === 'AbortError') resolve();
          else reject(signal.reason);
        };
        if (signal.aborted) {
          settle();
          return;
        }
        onAbort = settle;
        signal.addEventListener('abort', onAbort, { once: true });
      });
      const detachCancelled = () => {
        if (onAbort) {
          signal.removeEventListener('abort', onAbort);
          onAbort = null;
        }
        cancelled.catch(() => {});
      };
      try {
        await Promise.race([startNode(controller), cancelled]);
      } catch (err) {
        detachCancelled();
        throw err;
      } finally {
        clearTimeout(deadline);
      }
      // Once healthy, monitor TT and unexpected node exits without a startup deadline.
      if (controller === ttController) {
        await cancelled;
      } else {
        detachCancelled();
      }
    };
    await waitForStartup(startup);

    // If a short-lived TT wrapper handed off before the node finished starting, resume
    // startup/readiness verification once a running TT peer is confirmed.
    for (;;) {
      await sleepFn(options.peerPollMs ?? 1200);
      if (!hasPeersFn(cfg.ttExe)) break;
      if (!startedOwnedNode && !reusedExistingNode) {
        startup = new AbortController();
        await waitForStartup(startup);
      }
      if (startedOwnedNode && !reusedExistingNode && (ownedExitReason || !alive())) {
        throw ownedExitReason ?? premature(ownedNode?.exitCode ?? ownedNode?.signalCode);
      }
    }

    return {
      reusedExistingNode,
      startedOwnedNode,
      nodePort: cfg.nodePort,
    };
  } finally {
    startup.abort();
    await stopOwnedNode();
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
  }
}

export function launchDetachedCompanion(options = {}) {
  const profilePath = options.profilePath ?? resolveTtLauncherProfilePath();
  const cfg = options.profile ?? readTtLauncherProfile(profilePath);
  const skipLocalNode = shouldSkipLocalNode(cfg);
  const nodeEntry = cfg.repoDir ? path.join(cfg.repoDir, 'dist', 'remote-node', 'index.mjs') : '';
  if (!skipLocalNode && (!nodeEntry || !fs.existsSync(nodeEntry))) {
    throw new Error(`Missing remote-node entry: ${nodeEntry}`);
  }
  const scriptPath = options.scriptPath ?? fileURLToPath(import.meta.url);
  const spawnFn = options.spawn ?? spawn;
  const child = spawnFn(process.execPath, [scriptPath], {
    cwd: cfg.repoDir || path.dirname(cfg.ttExe),
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.once('error', (err) => {
    writeLauncherErrorLog(err.message, options.env ?? process.env);
    if (isMain) process.exitCode = 1;
  });
  if (typeof child?.unref === 'function') {
    child.unref();
  }
  return { pid: child?.pid ?? null, scriptPath };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  if (process.argv.includes('--detach')) {
    try {
      launchDetachedCompanion();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const logPath = writeLauncherErrorLog(msg);
      console.error('[agy-tt-launcher]', redactSensitiveText(msg));
      if (logPath) {
        console.error('[agy-tt-launcher] Error log:', logPath);
      }
      process.exit(1);
    }
  } else {
    runCompanionLauncher().catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      const logPath = writeLauncherErrorLog(msg);
      console.error('[agy-tt-launcher]', redactSensitiveText(msg));
      if (logPath) {
        console.error('[agy-tt-launcher] Error log:', logPath);
      }
      process.exit(1);
    });
  }
}
