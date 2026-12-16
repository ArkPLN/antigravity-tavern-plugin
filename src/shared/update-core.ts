/** Backend only. Options are local configuration, never HTTP request bodies. */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import { randomUUID } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import {
  PLUGIN_VERSION, PLUGIN_COMMIT, OFFICIAL_PLUGIN_REPO_URL,
  OFFICIAL_AGY_INSTALL_SH_URL, OFFICIAL_AGY_INSTALL_PS1_URL,
  MIN_RECOMMENDED_AGY_VERSION, compareSemver, parseAgyVersionOutput, isAgyVersionOutdated,
} from './version.js';
import type {
  RemoteNodeAgyUpgradeResponse, RemoteNodeUpdateCheckResponse, RemoteNodeUpdateResponse,
  RuntimePlatform, UpdateMode,
} from './remote-node-protocol.js';

type Target = 'plugin' | 'remote-node';
type BuildMeta = { version: string; commit: string; updatedAt: string };
type FileDeps = { fs?: typeof fs };
const execute = promisify(execFile);

export interface UpdateDeps extends FileDeps {
  env?: NodeJS.ProcessEnv;
  platform?: string;
  cwd?: string;
  tmpDir?: string;
  agyBinPath?: string;
  execFileFn?: (file: string, args: string[], opts: {
    cwd?: string; env: NodeJS.ProcessEnv; timeout: number; windowsHide: true; encoding: 'utf8';
  }) => Promise<string | { stdout: string | Buffer; code?: number }>;
  downloadText?: (url: string) => Promise<string>;
}

export interface UpdateOptions extends UpdateDeps {
  target?: Target;
  repoRoot?: string;
  pluginDir?: string;
  launcherManaged?: boolean;
  manualCommand?: string;
  uiDir?: string;
  runtimeDistDir?: string;
  mode?: UpdateMode;
  updateMode?: UpdateMode;
  currentVersion?: string;
  currentCommit?: string;
  canRestart?: boolean;
  isBusy?: () => boolean;
}

export function normalizeRuntimePlatform(p: string = process.platform): RuntimePlatform {
  return p === 'linux' || p === 'darwin' || p === 'win32' ? p : 'other';
}

const tokenPattern = /(?:github_pat_|gh[pousr]_|glpat-|ya29\.)[\w.-]+/gi;

export function sanitizeUrlCredentials(raw: string): string {
  try {
    const url = new URL(raw);
    if (!['https:', 'http:', 'ssh:'].includes(url.protocol)) return '';
    url.username = url.password = url.search = url.hash = '';
    if (decodeURIComponent(url.href).match(tokenPattern)) return '';
    return url.href;
  } catch {
    return '';
  }
}

export function scrubErrorText(text: string): string {
  return text.replace(/(?:https?|ssh):\/\/[^\s]+/gi, raw => sanitizeUrlCredentials(raw) || '[redacted]')
    .replace(/(bearer\s+|(?:token|password|nodeSecret|authorization)["']?\s*[:=]\s*["']?(?:bearer\s+)?)[^\s,;]+/gi, '$1[redacted]')
    .replace(tokenPattern, '[redacted]');
}

// Only emit locally authored errors. Child stderr may contain credentials or private data.
export class UpdateError extends Error {
  constructor(readonly statusCode: number, readonly code: string, message: string,
    readonly manualCommand?: string, readonly rolledBack?: boolean) {
    super(scrubErrorText(message));
  }
}

/**
 * 禁用官方 `agy` CLI 后台自更新的环境变量键与值。
 * 严格区分大小写：官方仅识别小写 `'true'`（`'1'` / `'TRUE'` 均无效）。
 */
export const AGY_DISABLE_AUTO_UPDATE_ENV_KEY = 'AGY_CLI_DISABLE_AUTO_UPDATE';
export const AGY_DISABLE_AUTO_UPDATE_ENV_VALUE = 'true';
export const UPDATE_CHECK_GIT_TIMEOUT_MS = 10_000;
export const UPDATE_CHECK_HTTP_TIMEOUT_MS = 8_000;

async function run(d: UpdateDeps, file: string, args: string[], cwd = d.cwd, timeout = 120_000) {
  const env = { ...(d.env ?? process.env) };
  delete env.AGY_PLUGIN_UPDATE_REPO_URL;
  env[AGY_DISABLE_AUTO_UPDATE_ENV_KEY] = AGY_DISABLE_AUTO_UPDATE_ENV_VALUE;
  if (file === 'git') {
    env.GIT_TERMINAL_PROMPT = '0';
    if (!env.GIT_HTTP_LOW_SPEED_LIMIT) env.GIT_HTTP_LOW_SPEED_LIMIT = '1000';
    if (!env.GIT_HTTP_LOW_SPEED_TIME) {
      env.GIT_HTTP_LOW_SPEED_TIME = String(Math.max(5, Math.min(20, Math.floor(timeout / 1000) - 2)));
    }
  }
  const result = await (d.execFileFn ?? execute)(file, args, {
    cwd, env, timeout, windowsHide: true, encoding: 'utf8',
  });
  if (typeof result === 'string') return result.trim();
  if ('code' in result && result.code) throw new Error('命令执行失败');
  return result.stdout.toString().trim();
}

function version(value: unknown): string {
  if (typeof value !== 'string' || value.length > 128 || value.match(tokenPattern)) return '';
  return parseAgyVersionOutput(value) === value ? value : '';
}

function commit(value: unknown): string {
  return typeof value === 'string' && /^[a-f0-9]{4,64}$/i.test(value) ? value : '';
}

export function readBuildMeta(dir: string, d: FileDeps = {}): Partial<BuildMeta> | null {
  try {
    const data = JSON.parse((d.fs ?? fs).readFileSync(path.join(dir, 'build-meta.json'), 'utf8'));
    const meta: Partial<BuildMeta> = {};
    if (version(data.version)) meta.version = data.version;
    if (commit(data.commit)) meta.commit = data.commit;
    if (typeof data.updatedAt === 'string' && /^\d{4}-\d\d-\d\dT[\d:.+-]+Z?$/.test(data.updatedAt)) {
      meta.updatedAt = data.updatedAt;
    }
    return Object.keys(meta).length ? meta : null;
  } catch {
    return null;
  }
}

function serializeMeta(meta: BuildMeta) {
  const { updatedAt } = meta;
  if (!/^\d{4}-\d\d-\d\dT[\d:.+-]+Z?$/.test(updatedAt) || !Number.isFinite(Date.parse(updatedAt))) {
    throw new Error('构建时间无效');
  }
  return JSON.stringify({
    version: version(meta.version), commit: commit(meta.commit),
    updatedAt,
  }) + '\n';
}

function temporary(file: string) {
  return file + '.tmp.' + process.pid + '.' + randomUUID();
}

function cleanup(action: () => void) {
  try { action(); } catch { /* Cleanup must not mask a failed operation or undo a successful one. */ }
}

function atomicWrite(io: typeof fs, file: string, data: string | Buffer, executable = false) {
  const tmp = temporary(file);
  try {
    io.writeFileSync(tmp, data, { flag: 'wx' });
    if (executable) io.chmodSync(tmp, 0o755);
    io.renameSync(tmp, file);
  } finally {
    cleanup(() => io.rmSync(tmp, { force: true }));
  }
}

export function writeBuildMetaAtomic(dir: string, meta: BuildMeta, d: FileDeps = {}): void {
  const io = d.fs ?? fs;
  io.mkdirSync(dir, { recursive: true });
  atomicWrite(io, path.join(dir, 'build-meta.json'), serializeMeta(meta));
}

function directories(o: UpdateOptions) {
  const env = o.env ?? process.env;
  return {
    plugin: o.pluginDir || env.AGY_TAVERN_PLUGIN_DIR || '/home/node/app/plugins/agy-tavern-bridge',
    ui: o.uiDir || env.AGY_TAVERN_UI_DIR || '/home/node/app/public/scripts/extensions/third-party/agy-tavern-bridge-ui',
    runtime: o.runtimeDistDir || env.AGY_REMOTE_NODE_RUNTIME_DIST_DIR || '/data/runtime-dist',
  };
}

function manual(target: Target) {
  return target === 'plugin' ? 'bash agy-bridge/docker-setup.sh update'
    : 'bash ~/.agy-tavern-node-docker/docker-setup.sh node-update';
}

export function detectUpdateMode(o: UpdateOptions & { target: Target }): {
  mode: UpdateMode; repoRoot?: string; manualCommand?: string;
} {
  const io = o.fs ?? fs;
  const env = o.env ?? process.env;
  const { target, repoRoot } = o;
  function writable(dir: string) {
    try {
      io.accessSync(dir, fs.constants.W_OK);
      return io.statSync(dir).isDirectory();
    } catch { return false; }
  }
  const plugin = target === 'plugin';
  if ((plugin ? env.AGY_TAVERN_DOCKER : env.AGY_REMOTE_NODE_DOCKER) === '1') {
    const dirs = directories(o);
    const hot = plugin ? writable(dirs.plugin) && writable(dirs.ui)
      : writable(io.existsSync(dirs.runtime) ? dirs.runtime : path.dirname(dirs.runtime));
    return hot ? { mode: 'docker-hot' } : { mode: 'docker-readonly', manualCommand: manual(target) };
  }
  if (plugin && o.pluginDir && !o.launcherManaged &&
      (!repoRoot || path.relative(path.join(repoRoot, 'dist/st-server-plugin'), o.pluginDir))) {
    // External copies can use custom ST data roots. Never guess a deployment destination.
    return { mode: 'readonly', manualCommand: 'git pull --ff-only && npm ci --ignore-scripts && npm run build && node scripts/export-st-bundle.mjs --st-root "<SillyTavern>"' };
  }
  if (repoRoot && io.existsSync(path.join(repoRoot, '.git')) && writable(repoRoot)) {
    return { mode: 'git', repoRoot };
  }
  return { mode: 'readonly' };
}

const versions = new Map<string, Promise<string>>();
export function invalidateAgyVersionCache() { versions.clear(); }

function persistentBin(env: NodeJS.ProcessEnv) {
  const dir = env.AGY_TAVERN_AGY_BIN_DIR || env.AGY_REMOTE_NODE_AGY_BIN_DIR;
  return dir ? path.join(dir, 'agy') : '';
}

export async function probeAgyVersion(d: UpdateDeps & { timeoutMs?: number; forceRefresh?: boolean } = {}) {
  const env = d.env ?? process.env;
  const persistent = persistentBin(env);
  const bin = d.agyBinPath || (persistent && (d.fs ?? fs).existsSync(persistent) ? persistent : 'agy');
  const key = path.isAbsolute(bin) ? bin : JSON.stringify([bin, d.cwd ?? process.cwd(), env.PATH]);
  const cached = versions.get(key);
  if (cached && !d.forceRefresh) return cached;
  const probe = run(d, bin, ['--version'], d.cwd, d.timeoutMs ?? 4000)
    .then(parseAgyVersionOutput, () => '');
  versions.set(key, probe);
  const result = await probe;
  if (!result && versions.get(key) === probe) versions.delete(key);
  return result;
}

export async function resolveTrustedRepoUrl(o: UpdateOptions = {}): Promise<string> {
  const { repoRoot } = o;
  if (repoRoot && (o.fs ?? fs).existsSync(path.join(repoRoot, '.git'))) {
    const raw = await run(o, 'git', ['remote', 'get-url', 'origin'], repoRoot)
      .catch(() => '');
    const url = sanitizeUrlCredentials(raw.replace(/^git@github\.com:/, 'https://github.com/'));
    if (url.startsWith('https://')) return url;
  }
  const configured = (o.env ?? process.env).AGY_PLUGIN_UPDATE_REPO_URL?.trim();
  if (configured && /^https:\/\/[^@\\\s?#]+$/i.test(configured)) {
    const url = sanitizeUrlCredentials(configured);
    if (url) return url;
  }
  return OFFICIAL_PLUGIN_REPO_URL;
}

// CONNECT first, then authenticate the destination independently with TLS.
async function proxyAgent(proxy: URL, host: string, signal: AbortSignal) {
  if (proxy.protocol !== 'http:' && proxy.protocol !== 'https:') throw new Error('代理协议不受支持');
  const transport = proxy.protocol === 'http:' ? http : https;
  const headers: Record<string, string> = { Host: host + ':443' };
  if (proxy.username || proxy.password) {
    const auth = decodeURIComponent(proxy.username) + ':' + decodeURIComponent(proxy.password);
    headers['Proxy-Authorization'] = 'Basic ' + Buffer.from(auth).toString('base64');
  }
  const socket = await new Promise<import('node:stream').Duplex>((resolve, reject) => {
    const req = transport.request({
      hostname: proxy.hostname, port: proxy.port || undefined, method: 'CONNECT',
      path: headers.Host, headers, signal, agent: false,
    });
    req.once('error', reject);
    req.once('connect', (response, tunnel, head) => {
      if (response.statusCode !== 200 || head.length) {
        tunnel.destroy();
        reject(new Error('代理连接失败'));
      } else resolve(tunnel);
    });
    req.end();
  });
  const onAbort = () => socket.destroy();
  if (signal.aborted) socket.destroy();
  else {
    signal.addEventListener('abort', onAbort, { once: true });
    socket.once('close', () => signal.removeEventListener('abort', onAbort));
  }
  const agent = new https.Agent({ keepAlive: false });
  agent.createConnection = () => tls.connect({ socket, servername: host, rejectUnauthorized: true });
  return agent;
}

async function download(d: UpdateDeps, initial: string, timeoutMs = 30_000) {
  if (d.downloadText) return d.downloadText(initial);
  const env = d.env ?? process.env;
  const proxy = env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy;
  const signal = AbortSignal.timeout(timeoutMs);
  let url = new URL(initial);
  const origin = url.hostname;
  for (let redirects = 0; redirects <= 4; redirects++) {
    const google = origin === 'antigravity.google' && /\.(google|googleapis|gstatic)\.com$/.test(url.hostname);
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        (url.hostname !== origin && !google)) throw new Error('下载重定向地址不受信任');
    const agent = proxy ? await proxyAgent(new URL(proxy), url.hostname, signal) : false;
    try {
      const res = await new Promise<http.IncomingMessage>((resolve, reject) => {
        https.get(url, {
          signal, agent, rejectUnauthorized: true, headers: { 'User-Agent': 'agy-tavern-updater' },
        }, resolve).once('error', reject);
      });
      if ([301, 302, 303, 307, 308].includes(res.statusCode ?? 0) && res.headers.location) {
        res.destroy();
        url = new URL(res.headers.location, url);
        continue;
      }
      if (res.statusCode !== 200) {
        res.destroy();
        throw new Error('下载请求失败');
      }
      const chunks: Buffer[] = [];
      let bytes = 0;
      for await (const chunk of res) {
        bytes += chunk.length;
        if (bytes > 2 * 1024 * 1024) throw new Error('下载文件过大');
        chunks.push(chunk);
      }
      if (!res.complete || !bytes) throw new Error('下载文件不完整');
      return Buffer.concat(chunks).toString('utf8');
    } finally {
      if (agent) agent.destroy();
    }
  }
  throw new Error('下载重定向次数过多');
}

function packageVersion(json: string) {
  const result = version(JSON.parse(json).version);
  if (!result) throw new Error('版本号无效');
  return result;
}

async function upstream(o: UpdateOptions) {
  if (!o.repoRoot) throw new Error('缺少仓库目录');
  const git = (...args: string[]) => run(o, 'git', args, o.repoRoot, UPDATE_CHECK_GIT_TIMEOUT_MS);
  await git('fetch', '--quiet');
  for (const ref of ['@{u}', 'origin/main', 'origin/master']) {
    const latestCommit = commit(await git('rev-parse', '--short', ref).catch(() => ''));
    if (!latestCommit) continue;
    const latestVersion = packageVersion(await git('show', ref + ':package.json'));
    const behindCount = Number(await git('rev-list', '--count', 'HEAD..' + ref));
    if (!Number.isSafeInteger(behindCount) || behindCount < 0) throw new Error('提交数无效');
    return { latestVersion, latestCommit, behindCount };
  }
  throw new Error('找不到上游分支');
}

async function remoteHead(o: UpdateOptions) {
  const repo = await resolveTrustedRepoUrl(o);
  const slug = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)\/?$/i.exec(repo)?.[1]?.replace(/\.git$/, '');
  const output = await run(o, 'git', ['ls-remote', repo, 'HEAD'], o.cwd, UPDATE_CHECK_GIT_TIMEOUT_MS).catch(() => '');
  let sha = commit(output.split(/\s/)[0]);
  let latestVersion = '';
  if (slug && !slug.split('/').some(part => part === '..' || part === '.')) {
    if (!sha) {
      const data = await download(o, 'https://api.github.com/repos/' + slug + '/commits/HEAD', UPDATE_CHECK_HTTP_TIMEOUT_MS);
      sha = commit(JSON.parse(data).sha);
    }
    if (sha) {
      const raw = 'https://raw.githubusercontent.com/' + slug + '/' + sha + '/package.json';
      latestVersion = packageVersion(await download(o, raw, UPDATE_CHECK_HTTP_TIMEOUT_MS));
    }
  }
  if (!sha) throw new Error('无法获取远端提交');
  return { latestVersion, latestCommit: sha.slice(0, 7) };
}

export async function checkRemoteRepoLatest(o: UpdateOptions): Promise<RemoteNodeUpdateCheckResponse> {
  const target = o.target ?? 'plugin';
  const updateMode = o.updateMode ?? o.mode ?? detectUpdateMode({ ...o, target }).mode;
  const currentVersion = version(o.currentVersion ?? PLUGIN_VERSION);
  const currentCommit = commit(o.currentCommit ?? PLUGIN_COMMIT);
  try {
    const agyVersionPromise = probeAgyVersion(o);
    const latest = updateMode === 'git' ? await upstream(o) : await remoteHead(o);
    const { latestCommit, latestVersion } = latest;
    const differentCommit = !!currentCommit && !!latestCommit
      && !currentCommit.startsWith(latestCommit) && !latestCommit.startsWith(currentCommit);
    // A checkout already at upstream may still be serving an older bundle.
    const staleRuntime = differentCommit && updateMode === 'git' && 'behindCount' in latest &&
      latest.behindCount === 0 && latestCommit === await run(o, 'git', ['rev-parse', '--short', 'HEAD'], o.repoRoot, UPDATE_CHECK_GIT_TIMEOUT_MS);
    const agyVersion = await agyVersionPromise;
    return {
      ok: true, currentVersion, currentCommit, ...latest, updateMode,
      updateAvailable: staleRuntime || compareSemver(latestVersion, currentVersion) > 0 ||
        ('behindCount' in latest && typeof latest.behindCount === 'number' ? latest.behindCount > 0 : differentCommit),
      agyVersion, agyOutdated: isAgyVersionOutdated(agyVersion),
      minRecommendedAgyVersion: MIN_RECOMMENDED_AGY_VERSION,
      platform: normalizeRuntimePlatform(o.platform), checkedAt: Date.now(),
      ...(updateMode.endsWith('readonly') ? { manualCommand: o.manualCommand || manual(target) } : {}),
    };
  } catch {
    throw new UpdateError(502, 'UPDATE_CHECK_FAILED', '检查更新失败，请检查仓库、上游分支和网络代理设置。');
  }
}

type Operation = 'REMOTE_NODE_UPDATE' | 'SYSTEM_UPDATE' | 'AGY_UPGRADE';
let active: Operation | undefined;

export function getUpdateState() {
  return {
    updateInProgress: !!active && active !== 'AGY_UPGRADE',
    agyUpgradeInProgress: active === 'AGY_UPGRADE',
  };
}

async function exclusive<T>(operation: Operation, o: UpdateOptions, work: () => Promise<T>): Promise<T> {
  if (active) throw new UpdateError(409, operation + '_IN_PROGRESS', '已有更新或升级正在进行。');
  if (o.isBusy?.()) throw new UpdateError(409, operation + '_BUSY', '正在生成回复，请稍后再试。');
  active = operation;
  try {
    return await work();
  } catch (error) {
    if (error instanceof UpdateError) throw error;
    throw new UpdateError(500, operation + '_FAILED', '更新失败，请检查目录权限、依赖和网络连接。');
  } finally {
    active = undefined;
  }
}

async function build(o: UpdateOptions, target: Target, root: string, docker: boolean) {
  const args = [path.join(root, 'scripts', 'build.mjs')];
  if (target === 'remote-node') args.push('--only-remote-node');
  if (docker || target === 'remote-node') args.push('--skip-typecheck');
  try {
    await run(o, process.execPath, args, root, 300_000);
  } catch {
    throw new UpdateError(500, 'UPDATE_BUILD_FAILED', '构建或依赖纯度检查失败，服务未重启。');
  }
  const newVersion = packageVersion((o.fs ?? fs).readFileSync(path.join(root, 'package.json'), 'utf8'));
  const newCommit = commit(await run(o, 'git', ['rev-parse', '--short', 'HEAD'], root));
  if (!newCommit) throw new Error('缺少构建提交号');
  return { newVersion, newCommit };
}

const rootLaunchers = new Set([
  '启动酒馆.bat', '启动酒馆-浏览器模式.bat', '启动远端节点.bat', '停止远端节点.bat', 'start-tavern.sh'
]);

async function gitUpdate(o: UpdateOptions, target: Target) {
  const root = o.repoRoot;
  if (!root) throw new Error('缺少仓库目录');
  const io = o.fs ?? fs;
  const git = (...args: string[]) => run(o, 'git', args, root);
  const checkClean = async () => {
    // -z returns literal UTF-8 even under core.quotepath=true.
    const status = await git('status', '--porcelain', '-z', '--untracked-files=all');
    if (status.split('\0').some(row => row && !(row.startsWith('?? ') && rootLaunchers.has(row.slice(3))))) {
      throw new UpdateError(409, 'UPDATE_DIRTY', '存在未提交的本地修改，为避免覆盖已取消自动更新。请先提交或保存修改。');
    }
  };
  await checkClean();
  const previous = commit(await git('rev-parse', 'HEAD'));
  const lock = commit(await git('rev-parse', 'HEAD:package-lock.json'));
  const pullError = () => new UpdateError(502, 'UPDATE_PULL_FAILED', '拉取失败，请检查网络和分支能否快进合并。服务未重启。');
  let next: string;
  try {
    await git('fetch', '--quiet');
    next = commit(await git('rev-parse', '@{u}'));
    if (!previous || !next || !lock) throw pullError();
    await git('merge-base', '--is-ancestor', previous, next);
  } catch { throw pullError(); }

  const entries = ['remote-node/index.mjs'];
  if (target === 'plugin') entries.push('launcher/index.mjs', 'st-server-plugin/index.mjs',
    'st-ui-extension/index.js', 'st-ui-extension/manifest.json', 'st-ui-extension/style.css',
    'hooks/pre-invocation.mjs', 'hooks/pre-tool-use.mjs', 'hooks/stop.mjs');
  const valid = (dir: string, file: string) => {
    const stat = io.lstatSync(path.join(dir, 'dist', file), { throwIfNoEntry: false });
    return stat?.isFile() && stat.size > 0;
  };
  const current = commit(o.currentCommit ?? PLUGIN_COMMIT);
  if (previous === next && current && next.startsWith(current) && entries.every(file => valid(root, file))) {
    return { updated: false as const, newVersion: version(o.currentVersion ?? PLUGIN_VERSION),
      newCommit: current, message: '当前已是最新版本，无需更新。' };
  }

  // Build the exact fetched revision before fast-forwarding. Never run a destructive
  // build against live dist (which may also contain user data).
  const stage = path.join(root, '.tmp', 'update-' + randomUUID());
  const modules = path.join(root, 'node_modules');
  const stagedModules = path.join(stage, 'node_modules');
  const backup = temporary(modules);
  let linked = false;
  let saved = false;
  let installed = false;
  let advanced = false;
  try {
    await git('worktree', 'add', '--detach', stage, next);
    if (lock !== await git('rev-parse', next + ':package-lock.json') || !io.existsSync(modules)) {
      const args = ['ci', '--include=dev', '--no-audit', '--no-fund', '--ignore-scripts'];
      if (process.platform === 'win32') {
        await run(o, process.execPath, [path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js'), ...args], stage, 300_000);
      } else {
        await run(o, 'npm', args, stage, 300_000);
      }
    } else {
      io.symlinkSync(modules, stagedModules, 'junction');
      linked = true;
    }
    const result = await build(o, target, stage, false);
    const files = new Map<string, Buffer>();
    for (const file of entries) {
      if (!valid(stage, file)) throw new UpdateError(500, 'UPDATE_BUILD_FAILED', '构建产物缺失或为空，服务未重启。');
      files.set(path.join(root, 'dist', file), io.readFileSync(path.join(stage, 'dist', file)));
    }
    await checkClean();
    if (await git('rev-parse', 'HEAD') !== previous) throw pullError();
    if (previous !== next) {
      await git('merge', '--ff-only', next).catch(() => { throw pullError(); });
      advanced = true;
    }
    if (!linked) {
      if (io.existsSync(modules)) {
        io.renameSync(modules, backup);
        saved = true;
      }
      io.renameSync(stagedModules, modules);
      installed = true;
    }
    for (const file of files.keys()) io.mkdirSync(path.dirname(file), { recursive: true });
    publish(io, files);
    if (saved) cleanup(() => io.rmSync(backup, { recursive: true, force: true }));
    return result;
  } catch (error) {
    try {
      if (installed) io.renameSync(modules, stagedModules);
      if (saved) io.renameSync(backup, modules);
      if (advanced) await git('reset', '--keep', previous);
    } catch {
      throw new UpdateError(500, 'UPDATE_RESTORE_FAILED', '恢复失败，请检查仓库和依赖目录。');
    }
    if (error instanceof UpdateError) throw error;
    throw new UpdateError(500, 'UPDATE_BUILD_FAILED', '依赖安装或构建失败，服务未重启。');
  } finally {
    if (linked) cleanup(() => io.unlinkSync(stagedModules));
    await git('worktree', 'remove', '--force', stage).catch(() => undefined);
  }
}

// Stage all files on their destination volumes before the first rename.
// Keep rollback copies until the entire set, including metadata, is live.
function publish(io: typeof fs, files: Map<string, Buffer | string>) {
  const staged = Array.from(files, ([file, data]) => ({
    file, data, tmp: temporary(file), backup: temporary(file), existed: false, installed: false,
  }));
  try {
    for (const item of staged) {
      io.writeFileSync(item.tmp, item.data, { flag: 'wx' });
      item.existed = io.existsSync(item.file);
      if (item.existed) io.copyFileSync(item.file, item.backup, fs.constants.COPYFILE_EXCL);
    }
    for (const item of staged) {
      io.renameSync(item.tmp, item.file);
      item.installed = true;
    }
  } catch (error) {
    let failed = false;
    for (const item of staged.reverse()) {
      if (!item.installed) continue;
      try {
        if (item.existed) io.renameSync(item.backup, item.file);
        else io.unlinkSync(item.file);
        item.installed = false;
      } catch { failed = true; }
    }
    if (failed) throw new UpdateError(500, 'UPDATE_RESTORE_FAILED', '文件恢复不完整，已保留备份，请检查挂载卷权限。');
    throw error;
  } finally {
    for (const item of staged) {
      cleanup(() => io.rmSync(item.tmp, { force: true }));
      if (!item.installed) cleanup(() => io.rmSync(item.backup, { force: true }));
    }
  }
  for (const item of staged) cleanup(() => io.rmSync(item.backup, { force: true }));
}

async function dockerUpdate(o: UpdateOptions, target: Target) {
  const io = o.fs ?? fs;
  const env = o.env ?? process.env;
  const remote = target === 'remote-node';
  const dirs = directories(o);
  const destination = remote ? dirs.runtime : dirs.plugin;
  const repo = await resolveTrustedRepoUrl(o);
  const currentCommit = commit(o.currentCommit ?? PLUGIN_COMMIT);
  if (currentCommit) {
    const headOut = await run(o, 'git', ['ls-remote', repo, 'HEAD'], o.cwd, UPDATE_CHECK_GIT_TIMEOUT_MS).catch(() => '');
    const headSha = commit(headOut.split(/\s/)[0]);
    if (headSha && (headSha.startsWith(currentCommit) || currentCommit.startsWith(headSha))) {
      const currentVersion = version(o.currentVersion ?? PLUGIN_VERSION);
      return {
        updated: false as const,
        newVersion: currentVersion,
        newCommit: currentCommit,
        message: '当前已是最新版本，无需更新。',
      };
    }
  }
  const root = io.mkdtempSync(path.join(o.tmpDir ?? os.tmpdir(), remote ? 'agy-node-update-' : 'agy-plugin-update-'));
  try {
    await run(o, 'git', ['clone', '--depth', '1', repo, root]);
    const modules = path.join(root, 'node_modules');
    const caches = remote ? ['/app/node_modules', env.AGY_BUILD_NODE_MODULES_DIR]
      : [env.AGY_BUILD_NODE_MODULES_DIR, '/opt/agy-build/node_modules', '/app/node_modules'];
    const cached = caches.find(dir => dir && io.existsSync(path.join(dir, 'esbuild')) &&
      (remote || io.existsSync(path.join(dir, 'yaml'))));
    if (!io.existsSync(modules) && cached) io.symlinkSync(cached, modules, 'dir');
    if (!io.existsSync(path.join(modules, 'esbuild')) || (!remote && !io.existsSync(path.join(modules, 'yaml')))) {
      const npmArgs = io.existsSync(path.join(root, 'package-lock.json'))
        ? ['ci', '--include=dev', '--no-audit', '--no-fund', '--ignore-scripts']
        : ['install', '--include=dev', '--no-audit', '--no-fund', '--ignore-scripts'];
      await run(o, 'npm', npmArgs, root, 300_000);
    }
    const result = await build(o, target, root, true);
    const files = new Map<string, string | Buffer>();
    function artifact(source: string, dir: string, name: string) {
      const file = path.join(root, 'dist', source, name);
      if (!io.existsSync(file) || !io.lstatSync(file).isFile()) {
        throw new UpdateError(500, 'UPDATE_BUILD_FAILED', '构建产物缺失或无效，服务未重启。');
      }
      const data = io.readFileSync(file);
      if (!data.length) {
        throw new UpdateError(500, 'UPDATE_BUILD_FAILED', '构建产物为空，服务未重启。');
      }
      files.set(path.join(dir, name), data);
    }
    artifact(remote ? 'remote-node' : 'st-server-plugin', destination, 'index.mjs');
    if (!remote) {
      for (const name of ['index.js', 'style.css', 'manifest.json']) artifact('st-ui-extension', dirs.ui, name);
    }
    files.set(path.join(destination, 'build-meta.json'), serializeMeta({
      version: result.newVersion, commit: result.newCommit, updatedAt: new Date().toISOString(),
    }));
    if (remote) io.mkdirSync(destination, { recursive: true });
    publish(io, files);
    return result;
  } finally {
    cleanup(() => io.rmSync(root, { force: true, recursive: true }));
  }
}

function update(o: UpdateOptions, target: Target): Promise<RemoteNodeUpdateResponse> {
  const operation = target === 'remote-node' ? 'REMOTE_NODE_UPDATE' : 'SYSTEM_UPDATE';
  return exclusive(operation, o, async () => {
    const updateMode = o.updateMode ?? o.mode ?? detectUpdateMode({ ...o, target }).mode;
    if (updateMode !== 'git' && updateMode !== 'docker-hot') {
      throw new UpdateError(409, operation + '_UNSUPPORTED', '当前安装目录不支持在线更新，请在宿主机执行更新命令。', o.manualCommand || manual(target));
    }
    const result = updateMode === 'git' ? await gitUpdate(o, target) : await dockerUpdate(o, target);
    if ('updated' in result && result.updated === false) {
      return {
        ok: true, updated: false, restarting: false, updateMode,
        previousVersion: version(o.currentVersion ?? PLUGIN_VERSION),
        previousCommit: commit(o.currentCommit ?? PLUGIN_COMMIT),
        newVersion: result.newVersion,
        newCommit: result.newCommit,
        message: ('message' in result && typeof result.message === 'string' && result.message) || '当前已是最新版本，无需更新。',
      };
    }
    const restarting = updateMode === 'docker-hot' || (o.canRestart ?? (target === 'remote-node' ||
      !!(o.env ?? process.env).INVOCATION_ID));
    return {
      ok: true, updated: true, restarting, updateMode, ...result,
      previousVersion: version(o.currentVersion ?? PLUGIN_VERSION),
      previousCommit: commit(o.currentCommit ?? PLUGIN_COMMIT),
      ...(!restarting ? { message: '更新完成，请手动重启酒馆并刷新页面。' } : {}),
    };
  });
}

export function runRemoteNodeUpdate(options: UpdateOptions) { return update(options, 'remote-node'); }
export function runLocalPluginUpdate(options: UpdateOptions) { return update(options, 'plugin'); }

export interface AgyUpgradeOptions extends UpdateOptions {
  onReloadAcp?: () => void | Promise<void>;
}

async function locateAgy(o: UpdateDeps, windows: boolean) {
  const output = await run(o, windows ? 'where.exe' : 'which', [o.agyBinPath || 'agy'], o.cwd, 5000);
  return output.split(/\r?\n/)[0]!;
}

export function runAgyCliUpgrade(o: AgyUpgradeOptions): Promise<RemoteNodeAgyUpgradeResponse> {
  return exclusive('AGY_UPGRADE', o, async () => {
    const io = o.fs ?? fs;
    const env = o.env ?? process.env;
    const windows = normalizeRuntimePlatform(o.platform) === 'win32';
    const persistent = persistentBin(env);
    const hadPersistent = !!persistent && io.existsSync(persistent);
    const current = hadPersistent ? persistent : o.agyBinPath || 'agy';
    const original = path.isAbsolute(current) ? current
      : /[\\/]/.test(current) ? path.resolve(o.cwd ?? process.cwd(), current) : await locateAgy(o, windows);
    const bin = io.realpathSync(original);
    const target = persistent || bin;
    const targetDir = path.dirname(target);
    const installerTarget = path.join(targetDir, windows ? 'agy.exe' : 'agy');
    const home = env.HOME || os.homedir();
    const candidates = [installerTarget, path.join(home, '.local/bin/agy'), path.join(home, '.agy/bin/agy'),
      o.agyBinPath, original].filter((file, i, arr): file is string => !!file && file !== target && arr.indexOf(file) === i);
    function fingerprint(file: string) {
      if (!io.existsSync(file)) return '';
      const stat = io.statSync(file);
      return [stat.ino, stat.size, stat.ctimeMs, stat.mtimeMs].join('/');
    }
    const before = new Map(candidates.map(file => [file, fingerprint(file)]));
    const previousVersion = await probeAgyVersion({ ...o, agyBinPath: bin, forceRefresh: true });
    const url = windows ? OFFICIAL_AGY_INSTALL_PS1_URL : OFFICIAL_AGY_INSTALL_SH_URL;
    const installer = await download(o, url).catch(() => '');
    if (!installer.trim()) throw new UpdateError(502, 'AGY_DOWNLOAD_FAILED', '无法下载官方安装器，请检查网络、证书和代理设置。');
    const temp = io.mkdtempSync(path.join(o.tmpDir ?? os.tmpdir(), 'agy-cli-upgrade-'));
    const script = path.join(temp, windows ? 'install.ps1' : 'install.sh');
    const suffix = '.bak.' + randomUUID();
    const movedToBackup = !(persistent && !hadPersistent);
    const backup = target + suffix;
    const initial = fingerprint(bin);
    let newVersion = '';
    let phase = '官方安装器执行失败';
    let backupReady = false;
    let upgraded = false;
    try {
      io.writeFileSync(script, installer, { flag: 'wx', mode: 0o600 });
      io.mkdirSync(targetDir, { recursive: true });
      const saved = io.readFileSync(movedToBackup ? target : bin);
      if (movedToBackup) {
        io.renameSync(target, backup);
      } else {
        atomicWrite(io, backup, saved, !windows);
      }
      backupReady = true;
      try {
        if (windows) {
          await run(o, 'powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '--dir', targetDir]);
        } else {
          await run(o, 'bash', [script, '--dir', targetDir]);
        }
        phase = persistent ? '持久化新版 agy 失败' : '新版 agy 未安装到位';
        if (io.existsSync(target)) {
          if (!windows) cleanup(() => io.chmodSync(target, 0o755));
        } else {
          const installed = candidates.find(file => io.existsSync(file) && before.get(file) !== fingerprint(file));
          if (!installed) throw new Error(phase);
          atomicWrite(io, target, io.readFileSync(installed), !windows);
          if (installed !== bin && before.get(installed) === '') {
            cleanup(() => io.rmSync(installed, { force: true }));
          }
        }
        phase = '新版 agy 版本自检失败';
        newVersion = parseAgyVersionOutput(await run(o, target, ['--version'], o.cwd, 5000));
        if (!newVersion) throw new Error(phase);
        upgraded = true;
      } catch {
        try {
          cleanup(() => io.rmSync(target, { force: true }));
          for (const file of candidates) {
            if (file !== bin && before.get(file) === '' && io.existsSync(file)) {
              cleanup(() => io.rmSync(file, { force: true }));
            }
          }
          if (movedToBackup) {
            io.renameSync(backup, target);
          } else {
            // Never rename across mounts or replace an unchanged image binary.
            if (initial !== fingerprint(bin)) atomicWrite(io, bin, saved, !windows);
            cleanup(() => io.unlinkSync(backup));
          }
        } catch {
          throw new UpdateError(500, 'AGY_ROLLBACK_FAILED', phase + '，自动回滚失败，请检查二进制文件和备份。', undefined, false);
        }
        throw new UpdateError(500, 'AGY_UPGRADE_FAILED', phase + '，已自动回滚至原版本，服务未受影响。', undefined, true);
      }
    } finally {
      invalidateAgyVersionCache();
      cleanup(() => io.rmSync(temp, { force: true, recursive: true }));
    }
    try {
      await o.onReloadAcp?.();
    } catch {
      throw new UpdateError(500, 'AGY_RELOAD_FAILED', 'agy 已升级，ACP 重载失败，请手动重连。');
    } finally {
      if (upgraded && backupReady) cleanup(() => io.unlinkSync(backup));
    }
    return { ok: true, previousVersion, newVersion, reloaded: true };
  });
}

export interface RestartOptions extends UpdateDeps {
  closeServer?: () => void | Promise<void>;
  delayMs?: number;
  docker?: boolean;
  spawnFn?: typeof spawn;
  exitFn?: (code: number) => void;
  onError?: (error: Error) => void;
}

/** Schedule only after the HTTP success response has been sent. */
export function scheduleSelfRestart(o: RestartOptions = {}) {
  const env = o.env ?? process.env;
  const platform = normalizeRuntimePlatform(o.platform);
  const docker = o.docker ?? (env.AGY_TAVERN_DOCKER === '1' || env.AGY_REMOTE_NODE_DOCKER === '1');
  const systemd = !docker && platform === 'linux' && !!env.INVOCATION_ID;
  const spawnChild = o.spawnFn ?? spawn;
  const opts = { detached: true, stdio: 'ignore', windowsHide: true, cwd: o.cwd, env } as const;
  async function restart() {
    if (docker || systemd) {
      await o.closeServer?.();
    } else {
      const args = process.argv.slice(1);
      if (!args.length) throw new Error('缺少启动入口');
      await o.closeServer?.();
      const child = spawnChild(process.execPath, args, opts);
      await new Promise<void>((resolve, reject) => {
        child.once('error', reject);
        child.once('spawn', resolve);
      });
      child.unref();
    }
    (o.exitFn ?? process.exit)(systemd ? 75 : 0);
  }
  return setTimeout(() => {
    void restart().catch(() => o.onError?.(new Error('自动重启失败，请手动重启服务。')));
  }, o.delayMs ?? 350);
}
