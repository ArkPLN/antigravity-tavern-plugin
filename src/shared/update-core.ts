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
import { buildWindowsCmdInvocation } from './windows-cmd.js';
import {
  PLUGIN_VERSION, PLUGIN_COMMIT, OFFICIAL_PLUGIN_REPO_URL,
  OFFICIAL_AGY_INSTALL_SH_URL, OFFICIAL_AGY_INSTALL_PS1_URL,
  MIN_RECOMMENDED_AGY_VERSION, compareSemver, parseAgyVersionOutput, isAgyVersionOutdated,
} from './version.js';
import type {
  RemoteNodeAgyUpgradeResponse, RemoteNodeUpdateCheckResponse, RemoteNodeUpdateResponse,
  RuntimePlatform, UpdateMode,
} from './remote-node-protocol.js';
import {
  RELEASE_BUNDLE_BUILD_META,
  RELEASE_BUNDLE_SERVER_INDEX,
  RELEASE_BUNDLE_UI_INDEX,
  RELEASE_BUNDLE_UI_MANIFEST,
  RELEASE_BUNDLE_UI_STYLE,
  ReleaseBundleError,
  STRICT_RELEASE_VERSION_RE,
  verifyAndExtractReleaseBundle,
} from './release-bundle.js';

type Target = 'plugin' | 'remote-node';
type BuildMeta = {
  version: string; commit: string; updatedAt: string; channel?: string; schemaVersion?: number;
};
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
    windowsVerbatimArguments?: boolean;
  }) => Promise<string | { stdout: string | Buffer; code?: number }>;
  downloadText?: (url: string) => Promise<string>;
  downloadBuffer?: (url: string) => Promise<Buffer>;
}

export interface UpdateOptions extends UpdateDeps {
  target?: Target;
  repoRoot?: string;
  pluginDir?: string;
  launcherManaged?: boolean;
  inContainer?: boolean;
  stDataDir?: string;
  manualCommand?: string;
  uiDir?: string;
  runtimeDistDir?: string;
  mode?: UpdateMode;
  updateMode?: UpdateMode;
  currentVersion?: string;
  currentCommit?: string;
  installedVersion?: string;
  installedCommit?: string;
  canRestart?: boolean;
  skipAgyProbe?: boolean;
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
  return (await runRaw(d, file, args, cwd, timeout)).trim();
}

async function runRaw(d: UpdateDeps, file: string, args: string[], cwd = d.cwd, timeout = 120_000) {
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
  const shim = normalizeRuntimePlatform(d.platform) === 'win32' && /\.(cmd|bat)$/i.test(file)
    ? buildWindowsCmdInvocation(file, args, env) : undefined;
  const result = await (d.execFileFn ?? execute)(shim?.command ?? file, shim?.args ?? args, {
    cwd, env, timeout, windowsHide: true, encoding: 'utf8',
    ...(shim && { windowsVerbatimArguments: true }),
  });
  if (typeof result === 'string') return result;
  if ('code' in result && result.code) throw new Error('命令执行失败');
  return result.stdout.toString();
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
    if (typeof data.channel === 'string' && /^[a-z0-9._-]{1,64}$/i.test(data.channel)) meta.channel = data.channel;
    if (Number.isSafeInteger(data.schemaVersion) && data.schemaVersion > 0) meta.schemaVersion = data.schemaVersion;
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
    renameSyncWithRetry(io, tmp, file);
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

function isWritableDir(io: typeof fs, dir: string): boolean {
  try {
    io.accessSync(dir, fs.constants.W_OK);
    return io.statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

function isStrictlyInside(rootReal: string, candidateReal: string): boolean {
  const rel = path.relative(rootReal, candidateReal);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function checkNoSymlinkChain(io: typeof fs, stRoot: string, stRootReal: string, targetDir: string): boolean {
  const rel = path.relative(stRoot, targetDir);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return false;
  let current = stRoot;
  for (const segment of rel.split(path.sep)) {
    current = path.join(current, segment);
    const stat = io.lstatSync(current, { throwIfNoEntry: false });
    if (!stat || stat.isSymbolicLink() || !stat.isDirectory()) return false;
  }
  return isStrictlyInside(stRootReal, io.realpathSync(targetDir));
}

function checkSafeRegularFile(
  io: typeof fs,
  stRootReal: string,
  filePath: string,
  optional = false,
): boolean {
  const stat = io.lstatSync(filePath, { throwIfNoEntry: false });
  if (!stat) return optional;
  if (stat.isSymbolicLink() || !stat.isFile()) return false;
  return isStrictlyInside(stRootReal, io.realpathSync(filePath));
}

export interface ReleaseBundleDeployment {
  stRoot: string;
  pluginDir: string;
  uiDir: string;
}

export function resolveReleaseBundleDeployment(o: UpdateOptions): ReleaseBundleDeployment | null {
  const io = o.fs ?? fs;
  const env = o.env ?? process.env;
  const rawPluginDir = o.pluginDir?.trim();
  if (!rawPluginDir || !path.isAbsolute(rawPluginDir)) return null;

  const pluginDir = path.resolve(rawPluginDir);
  if (path.basename(pluginDir) !== 'agy-tavern-bridge') return null;
  const pluginsParent = path.dirname(pluginDir);
  if (path.basename(pluginsParent) !== 'plugins') return null;

  const stRoot = path.resolve(pluginDir, '..', '..');
  let stRootReal: string;
  try {
    const stRootStat = io.statSync(stRoot);
    if (!stRootStat.isDirectory()) return null;
    stRootReal = io.realpathSync(stRoot);
  } catch {
    return null;
  }

  try {
    if (!checkSafeRegularFile(io, stRootReal, path.join(stRoot, 'server.js'), false)) return null;
    if (!checkNoSymlinkChain(io, stRoot, stRootReal, pluginDir)) return null;
    if (!checkSafeRegularFile(io, stRootReal, path.join(pluginDir, 'index.mjs'), false)) return null;
    if (!checkSafeRegularFile(io, stRootReal, path.join(pluginDir, 'build-meta.json'), true)) return null;

    for (const conflict of ['package.json', 'index.js', 'index.cjs']) {
      if (io.lstatSync(path.join(pluginDir, conflict), { throwIfNoEntry: false })) return null;
    }

    const uiDir = path.join(stRoot, 'public', 'scripts', 'extensions', 'third-party', 'agy-tavern-bridge-ui');
    if (o.uiDir?.trim() && path.resolve(o.uiDir.trim()) !== uiDir) return null;
    if (!checkNoSymlinkChain(io, stRoot, stRootReal, uiDir)) return null;

    for (const uiFile of ['index.js', 'style.css', 'manifest.json']) {
      if (!checkSafeRegularFile(io, stRootReal, path.join(uiDir, uiFile), false)) return null;
    }

    const manifestRaw = JSON.parse(io.readFileSync(path.join(uiDir, 'manifest.json'), 'utf8'));
    if (
      !manifestRaw ||
      typeof manifestRaw !== 'object' ||
      Array.isArray(manifestRaw) ||
      manifestRaw.js !== 'index.js' ||
      manifestRaw.css !== 'style.css'
    ) {
      return null;
    }

    const candidateDataRoots: string[] = [];
    if (o.stDataDir?.trim()) candidateDataRoots.push(path.resolve(o.stDataDir.trim()));
    else if (env.AGY_TAVERN_ST_DATA_DIR?.trim()) candidateDataRoots.push(path.resolve(env.AGY_TAVERN_ST_DATA_DIR.trim()));
    else candidateDataRoots.push(path.join(stRoot, 'data'));

    for (const dataRoot of candidateDataRoots) {
      const userUiCopy = path.join(dataRoot, 'default-user', 'extensions', 'agy-tavern-bridge-ui');
      if (io.lstatSync(userUiCopy, { throwIfNoEntry: false })) return null;
    }

    if (!isWritableDir(io, pluginDir) || !isWritableDir(io, uiDir)) return null;

    return { stRoot, pluginDir, uiDir };
  } catch {
    return null;
  }
}

export function detectUpdateMode(o: UpdateOptions & { target: Target }): {
  mode: UpdateMode; repoRoot?: string; manualCommand?: string;
} {
  const io = o.fs ?? fs;
  const env = o.env ?? process.env;
  const { target, repoRoot } = o;
  const plugin = target === 'plugin';

  if (plugin && env.AGY_TAVERN_DOCKER_REMOTE_ONLY === '1') {
    return { mode: 'docker-readonly', manualCommand: manual(target) };
  }
  if ((plugin ? env.AGY_TAVERN_DOCKER : env.AGY_REMOTE_NODE_DOCKER) === '1') {
    const dirs = directories(o);
    const hot = plugin ? isWritableDir(io, dirs.plugin) && isWritableDir(io, dirs.ui)
      : isWritableDir(io, io.existsSync(dirs.runtime) ? dirs.runtime : path.dirname(dirs.runtime));
    return hot ? { mode: 'docker-hot' } : { mode: 'docker-readonly', manualCommand: manual(target) };
  }
  if (plugin && (o.inContainer ?? io.existsSync('/.dockerenv'))) {
    return { mode: 'readonly' };
  }
  const runningInsideRepoDist = !!(
    repoRoot &&
    o.pluginDir &&
    path.relative(path.join(repoRoot, 'dist/st-server-plugin'), o.pluginDir) === ''
  );
  if (plugin && o.pluginDir && !o.launcherManaged && !runningInsideRepoDist) {
    if (resolveReleaseBundleDeployment(o)) {
      return { mode: 'release-bundle' };
    }
    if (!repoRoot) {
      return { mode: 'readonly' };
    }
    // External copies can use custom ST data roots. Never guess a deployment destination.
    return { mode: 'readonly', manualCommand: 'git pull --ff-only && npm ci --ignore-scripts && npm run build && node scripts/export-st-bundle.mjs --st-root "<SillyTavern>"' };
  }
  if (repoRoot && io.existsSync(path.join(repoRoot, '.git')) && isWritableDir(io, repoRoot)) {
    return { mode: 'git', repoRoot };
  }
  return { mode: 'readonly' };
}

const versions = new Map<string, Promise<string>>();
export function invalidateAgyVersionCache() { versions.clear(); }

function persistentBin(env: NodeJS.ProcessEnv, platform = normalizeRuntimePlatform()) {
  const dir = env.AGY_TAVERN_AGY_BIN_DIR || env.AGY_REMOTE_NODE_AGY_BIN_DIR;
  return dir ? path.join(dir, platform === 'win32' ? 'agy.exe' : 'agy') : '';
}

function agyInstallPaths(env: NodeJS.ProcessEnv, windows: boolean) {
  const home = (windows && env.USERPROFILE) || env.HOME || os.homedir();
  const name = windows ? 'agy.exe' : 'agy';
  const local = (env.LOCALAPPDATA ?? env.LocalAppData)?.trim();
  return [
    ...(windows && local ? [path.join(local, 'agy', 'bin', name)] : []),
    path.join(home, '.local', 'bin', name), path.join(home, '.agy', 'bin', name),
  ];
}

function configuredAgy(d: UpdateDeps, windows: boolean, persistent: string) {
  const io = d.fs ?? fs;
  if (persistent && io.existsSync(persistent)) return persistent;
  if (d.agyBinPath && d.agyBinPath !== 'agy') return d.agyBinPath;
  if (!windows) return 'agy';
  // Match resolveAcpSpawnSpec: search each PATH directory before user installs.
  const env = d.env ?? process.env;
  for (const entry of (env.PATH ?? env.Path ?? env.path ?? '').split(';')) {
    const dir = entry.trim().replace(/^"(.*)"$/, '$1');
    if (!dir) continue;
    for (const name of ['agy.exe', 'agy.cmd', 'agy.bat', 'agy']) {
      const file = path.resolve(d.cwd ?? process.cwd(), dir, name);
      try {
        if (io.statSync(file).isFile()) return file;
      } catch { /* Missing or inaccessible PATH entry. */ }
    }
  }
  return agyInstallPaths(env, true).find(file => io.existsSync(file)) || 'agy';
}

export async function probeAgyVersion(d: UpdateDeps & { timeoutMs?: number; forceRefresh?: boolean } = {}) {
  const env = d.env ?? process.env;
  const platform = normalizeRuntimePlatform(d.platform);
  const persistent = persistentBin(env, platform);
  const bin = configuredAgy(d, platform === 'win32', persistent);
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

export const OFFICIAL_RELEASE_LATEST_API_URL =
  'https://api.github.com/repos/Stalker457/antigravity-tavern-plugin/releases/latest';
export const OFFICIAL_RELEASE_DOWNLOAD_BASE_URL =
  'https://github.com/Stalker457/antigravity-tavern-plugin/releases/download/';
export const RELEASE_ASSET_ALLOWED_HOSTS: ReadonlySet<string> = new Set([
  'github.com',
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com',
]);

const RELEASE_API_ALLOWED_HOSTS: ReadonlySet<string> = new Set(['api.github.com']);
const STRICT_RELEASE_TAG_RE = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const RELEASE_CACHE_TTL_MS = 5 * 60 * 1000;
const RELEASE_MIN_BACKOFF_MS = 15 * 1000;
const RELEASE_MAX_BACKOFF_MS = 15 * 60 * 1000;

export interface DownloadPolicy {
  maxBytes: number;
  timeoutMs: number;
  maxRedirects?: number;
  allowedRedirectHosts?: ReadonlySet<string>;
  allowGoogleAgyRedirects?: boolean;
  headers?: Record<string, string>;
}

class HttpStatusError extends Error {
  constructor(
    readonly statusCode: number,
    readonly headers: http.IncomingHttpHeaders,
  ) {
    super('下载请求失败（HTTP ' + statusCode + '）');
  }
}

export function isTrustedDownloadHop(
  url: URL,
  origin: string,
  policy: Pick<DownloadPolicy, 'allowedRedirectHosts' | 'allowGoogleAgyRedirects'>,
): boolean {
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  if (policy.allowedRedirectHosts) {
    return url.hostname === origin || policy.allowedRedirectHosts.has(url.hostname);
  }
  if (policy.allowGoogleAgyRedirects) {
    const google = origin === 'antigravity.google' && /\.(google|googleapis|gstatic)\.com$/.test(url.hostname);
    return url.hostname === origin || google;
  }
  return url.hostname === origin;
}

export async function downloadBuffer(
  d: UpdateDeps,
  initial: string,
  policy: DownloadPolicy,
): Promise<Buffer> {
  if (d.downloadBuffer) return d.downloadBuffer(initial);
  const env = d.env ?? process.env;
  const proxy = env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy;
  const signal = AbortSignal.timeout(policy.timeoutMs);
  const maxRedirects = policy.maxRedirects ?? 4;
  let url = new URL(initial);
  const origin = url.hostname;
  for (let redirects = 0; redirects <= maxRedirects; redirects++) {
    if (!isTrustedDownloadHop(url, origin, policy)) {
      throw new Error('下载重定向地址不受信任');
    }
    const agent = proxy ? await proxyAgent(new URL(proxy), url.hostname, signal) : false;
    try {
      const res = await new Promise<http.IncomingMessage>((resolve, reject) => {
        https.get(url, {
          signal, agent, rejectUnauthorized: true,
          headers: { 'User-Agent': 'agy-tavern-updater', ...(policy.headers ?? {}) },
        }, resolve).once('error', reject);
      });
      if ([301, 302, 303, 307, 308].includes(res.statusCode ?? 0) && res.headers.location) {
        res.destroy();
        url = new URL(res.headers.location, url);
        continue;
      }
      if (res.statusCode !== 200) {
        const statusCode = res.statusCode ?? 0;
        const headers = res.headers;
        res.destroy();
        throw new HttpStatusError(statusCode, headers);
      }
      const rawContentLength = res.headers['content-length'];
      if (typeof rawContentLength === 'string' && rawContentLength.trim()) {
        const declared = Number(rawContentLength.trim());
        if (Number.isFinite(declared) && declared > policy.maxBytes) {
          res.destroy();
          throw new Error('下载文件过大');
        }
      }
      const chunks: Buffer[] = [];
      let bytes = 0;
      for await (const chunk of res) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytes += buf.length;
        if (bytes > policy.maxBytes) {
          res.destroy();
          throw new Error('下载文件过大');
        }
        chunks.push(buf);
      }
      if (!res.complete || !bytes) throw new Error('下载文件不完整');
      return Buffer.concat(chunks, bytes);
    } finally {
      if (agent) agent.destroy();
    }
  }
  throw new Error('下载重定向次数过多');
}

async function download(d: UpdateDeps, initial: string, timeoutMs = 30_000) {
  if (d.downloadText) return d.downloadText(initial);
  const buf = await downloadBuffer(d, initial, {
    maxBytes: 2 * 1024 * 1024,
    timeoutMs,
    allowGoogleAgyRedirects: true,
  });
  return buf.toString('utf8');
}

interface OfficialReleaseMetadata {
  tag: string;
  version: string;
  archiveFileName: string;
  sumsFileName: string;
  archiveUrl: string;
  sumsUrl: string;
  fetchedAt: number;
}

let releaseCache: OfficialReleaseMetadata | null = null;
let inFlightReleaseFetch: Promise<OfficialReleaseMetadata> | null = null;
let rateLimitUntilMs = 0;

export function resetReleaseMetadataCache(): void {
  releaseCache = null;
  inFlightReleaseFetch = null;
  rateLimitUntilMs = 0;
}

function parseRateLimitBackoffMs(headers: http.IncomingHttpHeaders | undefined, nowMs: number): number {
  const retryAfter = headers?.['retry-after'];
  if (typeof retryAfter === 'string' && retryAfter.trim()) {
    const secs = Number(retryAfter.trim());
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(RELEASE_MAX_BACKOFF_MS, Math.max(RELEASE_MIN_BACKOFF_MS, secs * 1000));
    }
    const parsedDate = Date.parse(retryAfter.trim());
    if (Number.isFinite(parsedDate) && parsedDate > nowMs) {
      return Math.min(RELEASE_MAX_BACKOFF_MS, Math.max(RELEASE_MIN_BACKOFF_MS, parsedDate - nowMs));
    }
  }
  const reset = headers?.['x-ratelimit-reset'];
  if (typeof reset === 'string' && reset.trim()) {
    const resetEpochMs = Number(reset.trim()) * 1000;
    if (Number.isFinite(resetEpochMs) && resetEpochMs > nowMs) {
      return Math.min(RELEASE_MAX_BACKOFF_MS, Math.max(RELEASE_MIN_BACKOFF_MS, resetEpochMs - nowMs));
    }
  }
  return 60 * 1000;
}

function extractHttpStatus(err: unknown): { statusCode: number; headers?: http.IncomingHttpHeaders } | null {
  if (err instanceof HttpStatusError) return { statusCode: err.statusCode, headers: err.headers };
  if (err && typeof err === 'object') {
    const rec = err as { statusCode?: unknown; status?: unknown; headers?: unknown };
    const code = typeof rec.statusCode === 'number' ? rec.statusCode
      : typeof rec.status === 'number' ? rec.status : 0;
    if (code > 0) {
      return {
        statusCode: code,
        headers: rec.headers && typeof rec.headers === 'object' ? rec.headers as http.IncomingHttpHeaders : undefined,
      };
    }
  }
  return null;
}

async function fetchLatestReleaseMetadata(d: UpdateDeps): Promise<OfficialReleaseMetadata> {
  const nowMs = Date.now();
  if (nowMs < rateLimitUntilMs) {
    throw new UpdateError(429, 'RELEASE_RATE_LIMITED', 'GitHub API 请求频率受限，请稍后再试。');
  }
  if (releaseCache && nowMs - releaseCache.fetchedAt < RELEASE_CACHE_TTL_MS) {
    return releaseCache;
  }
  if (inFlightReleaseFetch) {
    return inFlightReleaseFetch;
  }
  const runFetch = (async (): Promise<OfficialReleaseMetadata> => {
    let rawText: string;
    try {
      if (d.downloadBuffer) {
        rawText = (await d.downloadBuffer(OFFICIAL_RELEASE_LATEST_API_URL)).toString('utf8');
      } else if (d.downloadText) {
        rawText = await d.downloadText(OFFICIAL_RELEASE_LATEST_API_URL);
      } else {
        const buf = await downloadBuffer(d, OFFICIAL_RELEASE_LATEST_API_URL, {
          maxBytes: 1 * 1024 * 1024,
          timeoutMs: 10_000,
          allowedRedirectHosts: RELEASE_API_ALLOWED_HOSTS,
          headers: { Accept: 'application/vnd.github+json' },
        });
        rawText = buf.toString('utf8');
      }
    } catch (err) {
      const httpErr = extractHttpStatus(err);
      if (httpErr?.statusCode === 404) {
        throw new UpdateError(409, 'RELEASE_NOT_AVAILABLE', '官方仓库暂无可用的正式 Release 版本。');
      }
      if (
        httpErr?.statusCode === 429 ||
        (httpErr?.statusCode === 403 &&
          (httpErr.headers?.['x-ratelimit-remaining'] === '0' || !!httpErr.headers?.['retry-after']))
      ) {
        rateLimitUntilMs = Date.now() + parseRateLimitBackoffMs(httpErr.headers, Date.now());
        throw new UpdateError(429, 'RELEASE_RATE_LIMITED', 'GitHub API 请求频率受限，请稍后再试。');
      }
      throw new UpdateError(502, 'RELEASE_DOWNLOAD_FAILED', '获取官方最新 Release 信息失败，请检查网络连接或代理设置。');
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawText);
    } catch {
      throw new UpdateError(502, 'RELEASE_DOWNLOAD_FAILED', '官方 Release 响应内容格式无效。');
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new UpdateError(409, 'RELEASE_NOT_AVAILABLE', '官方仓库暂无可用的正式 Release 版本。');
    }
    const rec = payload as Record<string, unknown>;
    if (rec.draft === true || rec.prerelease === true) {
      throw new UpdateError(409, 'RELEASE_NOT_AVAILABLE', '官方仓库暂无可用的正式 Release 版本。');
    }
    const tag = typeof rec.tag_name === 'string' ? rec.tag_name.trim() : '';
    const tagMatch = STRICT_RELEASE_TAG_RE.exec(tag);
    if (!tagMatch) {
      throw new UpdateError(409, 'RELEASE_NOT_AVAILABLE', '官方最新 Release 标签格式不受支持。');
    }
    const latestVersion = tagMatch[1]! + '.' + tagMatch[2]! + '.' + tagMatch[3]!;
    const archiveFileName = 'agy-tavern-st-plugin-bundle-v' + latestVersion + '.tar.gz';
    const sumsFileName = 'SHA256SUMS.txt';
    const assets = Array.isArray(rec.assets) ? rec.assets : [];
    const assetNames = new Set(
      assets
        .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
        .map(item => (typeof item.name === 'string' ? item.name.trim() : '')),
    );
    if (!assetNames.has(archiveFileName) || !assetNames.has(sumsFileName)) {
      throw new UpdateError(409, 'RELEASE_ASSET_MISSING', '官方最新 Release 缺少插件包或校验文件，请稍后再试。');
    }
    const meta: OfficialReleaseMetadata = {
      tag,
      version: latestVersion,
      archiveFileName,
      sumsFileName,
      archiveUrl: OFFICIAL_RELEASE_DOWNLOAD_BASE_URL + tag + '/' + archiveFileName,
      sumsUrl: OFFICIAL_RELEASE_DOWNLOAD_BASE_URL + tag + '/' + sumsFileName,
      fetchedAt: Date.now(),
    };
    releaseCache = meta;
    return meta;
  })();

  inFlightReleaseFetch = runFetch;
  try {
    return await runFetch;
  } finally {
    if (inFlightReleaseFetch === runFetch) {
      inFlightReleaseFetch = null;
    }
  }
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

function resolveReleaseRestartState(o: UpdateOptions, runningVersion: string): {
  installedVersion?: string;
  installedCommit?: string;
  restartRequired: boolean;
  effectiveInstalledVersion: string;
} {
  const diskMeta = o.pluginDir ? readBuildMeta(o.pluginDir, o) : null;
  const candidateVersion = version(o.installedVersion ?? diskMeta?.version ?? '');
  const candidateCommit = commit(o.installedCommit ?? diskMeta?.commit ?? '');
  if (
    candidateVersion &&
    STRICT_RELEASE_VERSION_RE.test(candidateVersion) &&
    STRICT_RELEASE_VERSION_RE.test(runningVersion) &&
    compareSemver(candidateVersion, runningVersion) > 0
  ) {
    return {
      installedVersion: candidateVersion,
      ...(candidateCommit ? { installedCommit: candidateCommit } : {}),
      restartRequired: true,
      effectiveInstalledVersion: candidateVersion,
    };
  }
  return {
    restartRequired: false,
    effectiveInstalledVersion: runningVersion,
  };
}

export async function checkRemoteRepoLatest(o: UpdateOptions): Promise<RemoteNodeUpdateCheckResponse> {
  const target = o.target ?? 'plugin';
  const detected = detectUpdateMode({ ...o, target });
  const updateMode = o.updateMode ?? o.mode ?? detected.mode;
  const resolvedManualCommand =
    o.manualCommand ?? detected.manualCommand ?? (updateMode === 'docker-readonly' || target === 'remote-node' ? manual(target) : undefined);
  const currentVersion = version(o.currentVersion ?? PLUGIN_VERSION);
  const currentCommit = commit(o.currentCommit ?? PLUGIN_COMMIT);
  try {
    const skipProbe = o.skipAgyProbe ||
      (target === 'plugin' && (o.env ?? process.env).AGY_TAVERN_DOCKER_REMOTE_ONLY === '1');
    const agyVersionPromise = skipProbe ? '' : probeAgyVersion(o);
    if (updateMode === 'release-bundle') {
      if (!STRICT_RELEASE_VERSION_RE.test(currentVersion)) {
        throw new UpdateError(409, 'RELEASE_DEPLOYMENT_INVALID', '当前运行版本号格式无效，无法检查纯插件包更新。');
      }
      const restartState = resolveReleaseRestartState(o, currentVersion);
      const release = await fetchLatestReleaseMetadata(o);
      const agyVersion = await agyVersionPromise;
      return {
        ok: true,
        currentVersion,
        currentCommit,
        ...(restartState.restartRequired
          ? {
              installedVersion: restartState.installedVersion,
              ...(restartState.installedCommit ? { installedCommit: restartState.installedCommit } : {}),
              restartRequired: true,
            }
          : {}),
        latestVersion: release.version,
        latestCommit: '',
        updateMode,
        updateAvailable: compareSemver(release.version, restartState.effectiveInstalledVersion) > 0,
        agyVersion,
        agyOutdated: isAgyVersionOutdated(agyVersion),
        minRecommendedAgyVersion: MIN_RECOMMENDED_AGY_VERSION,
        platform: normalizeRuntimePlatform(o.platform),
        checkedAt: Date.now(),
      };
    }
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
      ...(updateMode.endsWith('readonly') && resolvedManualCommand ? { manualCommand: resolvedManualCommand } : {}),
    };
  } catch (error) {
    if (error instanceof UpdateError) throw error;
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
  '启动本机节点.bat', '停止本机节点.bat',
  '启动酒馆.bat', '启动酒馆-浏览器模式.bat', '启动远端节点.bat', '停止远端节点.bat',
  '查看AGY配对串.bat', '启动TauriTavern(含AGY).bat',
  'start-tavern.sh', 'start-tauritavern.sh', 'show-agy-pair.sh', '.agy-preserve-tt', '.agy-node-data-path',
]);

function dirtyEntries(status: string) {
  const rows = status.split('\0');
  const entries: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    if (!row || (row.startsWith('?? ') && rootLaunchers.has(row.slice(3)))) continue;
    entries.push(row);
    // Porcelain -z emits the original path separately for renames and copies.
    if (/[RC]/.test(row.slice(0, 2))) i++;
  }
  return entries;
}

function onlyRootLicenseAdded(head: string, worktree: Buffer): boolean {
  const root = JSON.parse(head).packages[''];
  if ('license' in root || head.includes('\uFFFD')) return false;
  const prefix = '  "packages": {\n    "": {\n      "name": ' + JSON.stringify(root.name) +
    ',\n      "version": ' + JSON.stringify(root.version) + ',\n';
  const start = head.indexOf(prefix);
  if (start < 0) return false;
  const offset = start + prefix.length;
  const expected = head.slice(0, offset) + '      "license": "Apache-2.0",\n' + head.slice(offset);
  return worktree.equals(Buffer.from(expected));
}

// Keep in sync with Write-LocalNodeLaunchers in scripts/setup-windows.ps1.
function writeLocalNodeLaunchers(io: typeof fs, root: string) {
  const marker = ':: AGY-TAVERN-MANAGED-LAUNCHER';
  const common = [
    '@echo off',
    marker,
    'chcp 65001 >nul',
    'setlocal DisableDelayedExpansion',
    'set "PATH=%LOCALAPPDATA%\\agy\\bin;%ProgramFiles%\\nodejs;%ProgramFiles%\\Git\\cmd;%PATH%"',
    'set "AGY_NODE=' + process.execPath.replaceAll('%', '%%') + '"',
    'if not exist "%AGY_NODE%" set "AGY_NODE=node.exe"',
    'set "ENTRY=%~dp0dist\\local-node\\index.mjs"',
    'if exist "%ENTRY%" goto run',
    'echo 找不到 dist\\local-node\\index.mjs，请先运行 npm run build 或重新安装。',
    'set "rc=1"',
    'goto done',
    ':run',
  ];
  const finish = [
    ':done',
    'if not "%AGY_LOCAL_NODE_BAT_NONINTERACTIVE%"=="1" pause',
    'exit /b %rc%',
  ];
  function write(name: string, commands: string[]) {
    const file = path.join(root, name);
    try {
      const stat = io.lstatSync(file, { throwIfNoEntry: false });
      if (stat && (!stat.isFile() || !io.readFileSync(file, 'utf8').split(/\r?\n/).includes(marker))) return;
      atomicWrite(io, file, [...common, ...commands, ...finish, ''].join('\r\n'));
    } catch {
      // Launchers are optional. Keep the published build and try the other file.
    }
  }
  write('启动本机节点.bat', [
    '"%AGY_NODE%" "%ENTRY%" start',
    'set "rc=%errorlevel%"',
  ]);
  write('停止本机节点.bat', [
    '"%AGY_NODE%" "%ENTRY%" stop',
    'set "rc=%errorlevel%"',
    'if not "%rc%"=="2" goto done',
    'if "%AGY_LOCAL_NODE_BAT_NONINTERACTIVE%"=="1" goto done',
    'set "rc=0"',
    'set "AGY_CONFIRM="',
    'set /p "AGY_CONFIRM=仍要强制停止本机节点吗？[y/N] "',
    "powershell.exe -NoProfile -Command \"if ($env:AGY_CONFIRM -notin 'y','yes') { exit 1 }\"",
    'if errorlevel 1 goto done',
    '"%AGY_NODE%" "%ENTRY%" stop --force',
    'set "rc=%errorlevel%"',
  ]);
}

async function gitUpdate(o: UpdateOptions, target: Target) {
  const root = o.repoRoot;
  if (!root) throw new Error('缺少仓库目录');
  const io = o.fs ?? fs;
  const git = (...args: string[]) => run(o, 'git', args, root);
  const checkClean = async (allowRepair = false): Promise<void> => {
    const status = await runRaw(o, 'git', ['status', '--porcelain', '-z', '--untracked-files=all'], root);
    const dirty = dirtyEntries(status);
    if (!dirty.length) return;
    if (allowRepair && dirty.length === 1 && dirty[0] === ' M package-lock.json') {
      try {
        const head = await runRaw(o, 'git', ['show', 'HEAD:package-lock.json'], root);
        if (onlyRootLicenseAdded(head, io.readFileSync(path.join(root, 'package-lock.json')))) {
          await git('checkout', '--', 'package-lock.json');
          return checkClean();
        }
      } catch { /* If verification or checkout fails, report the dirty file. */ }
    }
    const names = dirty.slice(0, 5).map(row => row.slice(3)).join(', ');
    const count = dirty.length > 5 ? ' 等 ' + dirty.length + ' 项' : '';
    throw new UpdateError(409, 'UPDATE_DIRTY',
      '存在未提交的本地修改，为避免覆盖已取消自动更新。请先提交或保存修改。（涉及：' + names + count + '）');
  };
  await checkClean(true);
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
  if (target === 'plugin') entries.push('local-node/index.mjs', 'launcher/index.mjs', 'st-server-plugin/index.mjs',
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
  const tmp = path.join(root, '.tmp');
  const stage = path.join(tmp, 'update-' + randomUUID());
  const modules = path.join(root, 'node_modules');
  const stagedModules = path.join(stage, 'node_modules');
  const backup = temporary(path.join(tmp, 'node_modules-backup'));
  let linked = false;
  let saved = false;
  let installed = false;
  let advanced = false;
  try {
    await git('worktree', 'add', '--detach', stage, next);
    if (lock !== await git('rev-parse', next + ':package-lock.json') || !io.existsSync(modules)) {
      const args = ['ci', '--include=dev', '--no-audit', '--no-fund', '--ignore-scripts'];
      const nodeDir = path.dirname(process.execPath);
      const configured = (o.env ?? process.env).npm_execpath;
      const npmCli = [
        configured && /\.c?js$/i.test(configured) ? configured : '',
        path.join(nodeDir, 'node_modules/npm/bin/npm-cli.js'),
        path.join(nodeDir, '../lib/node_modules/npm/bin/npm-cli.js'),
      ].find(file => file && io.existsSync(file));
      const npm = normalizeRuntimePlatform(o.platform) === 'win32' ? 'npm.cmd' : 'npm';
      await run(o, npmCli ? process.execPath : npm, npmCli ? [npmCli, ...args] : args, stage, 300_000);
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
        io.mkdirSync(tmp, { recursive: true });
        renameSyncWithRetry(io, modules, backup);
        saved = true;
      }
      renameSyncWithRetry(io, stagedModules, modules);
      installed = true;
    }
    for (const file of files.keys()) io.mkdirSync(path.dirname(file), { recursive: true });
    publish(io, files);
    if (target === 'plugin' && normalizeRuntimePlatform(o.platform) === 'win32') {
      writeLocalNodeLaunchers(io, root);
    }
    if (saved) cleanup(() => io.rmSync(backup, { recursive: true, force: true }));
    return result;
  } catch (error) {
    let restoreFailed = false;
    try {
      if (installed) renameSyncWithRetry(io, modules, stagedModules);
    } catch { restoreFailed = true; }
    try {
      if (saved) renameSyncWithRetry(io, backup, modules);
    } catch { restoreFailed = true; }
    try {
      if (advanced) await git('reset', '--keep', previous);
    } catch { restoreFailed = true; }
    if (restoreFailed) {
      throw new UpdateError(500, 'UPDATE_RESTORE_FAILED', '恢复失败，请检查仓库和依赖目录。');
    }
    if (error instanceof UpdateError) throw error;
    throw new UpdateError(500, 'UPDATE_BUILD_FAILED', '依赖安装或构建失败，服务未重启。');
  } finally {
    if (linked) cleanup(() => io.unlinkSync(stagedModules));
    await git('worktree', 'remove', '--force', stage).catch(() => undefined);
  }
}

function sleepSyncMs(ms: number): void {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {
    const end = Date.now() + ms;
    while (Date.now() < end) { /* fallback spin */ }
  }
}

function renameSyncWithRetry(io: typeof fs, from: string, to: string, maxAttempts = 5): void {
  let delayMs = 30;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      io.renameSync(from, to);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException | undefined)?.code;
      if ((code === 'EBUSY' || code === 'EPERM' || code === 'EACCES') && attempt < maxAttempts) {
        sleepSyncMs(delayMs);
        delayMs = Math.min(250, delayMs * 2);
        continue;
      }
      throw err;
    }
  }
}

/**
 * 回滚删除文件时对 Windows 瞬时占用做有限次短重试。
 *
 * 与 {@link cleanup} 不同：最终失败必须向上抛出，绝不允许静默忽略损坏残留。
 */
function rmSyncWithRetry(io: typeof fs, file: string, maxAttempts = 5): void {
  let delayMs = 30;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      io.rmSync(file, { force: true });
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException | undefined)?.code;
      if ((code === 'EBUSY' || code === 'EPERM' || code === 'EACCES') && attempt < maxAttempts) {
        sleepSyncMs(delayMs);
        delayMs = Math.min(250, delayMs * 2);
        continue;
      }
      throw err;
    }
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
      const targetStat = io.lstatSync(item.file, { throwIfNoEntry: false });
      if (targetStat) {
        if (!targetStat.isFile()) {
          throw new Error('目标路径不是普通文件');
        }
        item.existed = true;
        io.copyFileSync(item.file, item.backup, fs.constants.COPYFILE_EXCL);
      }
    }
    for (const item of staged) {
      renameSyncWithRetry(io, item.tmp, item.file);
      item.installed = true;
    }
  } catch (error) {
    let failed = false;
    for (const item of staged.reverse()) {
      if (!item.installed) continue;
      try {
        if (item.existed) renameSyncWithRetry(io, item.backup, item.file);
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

function writePreflightProbe(io: typeof fs, dir: string): void {
  const probeA = path.join(dir, '.agy-preflight-' + process.pid + '-' + randomUUID());
  const probeB = probeA + '.renamed';
  try {
    io.writeFileSync(probeA, 'ok', { flag: 'wx' });
    renameSyncWithRetry(io, probeA, probeB);
    io.unlinkSync(probeB);
  } catch {
    throw new UpdateError(409, 'RELEASE_DEPLOYMENT_INVALID', '目标插件目录写入预检失败，请检查目录权限。');
  } finally {
    cleanup(() => io.rmSync(probeA, { force: true }));
    cleanup(() => io.rmSync(probeB, { force: true }));
  }
}

async function releaseBundleUpdate(o: UpdateOptions) {
  const io = o.fs ?? fs;
  const deployment = resolveReleaseBundleDeployment(o);
  if (!deployment) {
    throw new UpdateError(409, 'RELEASE_DEPLOYMENT_INVALID', '当前安装目录不符合标准纯插件包结构或不可写，无法执行在线更新。');
  }
  const runningVersion = version(o.currentVersion ?? PLUGIN_VERSION);
  const runningCommit = commit(o.currentCommit ?? PLUGIN_COMMIT);
  if (!STRICT_RELEASE_VERSION_RE.test(runningVersion)) {
    throw new UpdateError(409, 'RELEASE_DEPLOYMENT_INVALID', '当前运行版本号格式无效，无法执行纯插件包更新。');
  }
  const restartState = resolveReleaseRestartState({ ...o, pluginDir: deployment.pluginDir }, runningVersion);
  const release = await fetchLatestReleaseMetadata(o);
  if (compareSemver(release.version, restartState.effectiveInstalledVersion) <= 0) {
    if (restartState.restartRequired && restartState.installedVersion) {
      return {
        updated: false as const,
        newVersion: restartState.installedVersion,
        newCommit: restartState.installedCommit || runningCommit,
        installedVersion: restartState.installedVersion,
        ...(restartState.installedCommit ? { installedCommit: restartState.installedCommit } : {}),
        restartRequired: true,
        message: '已安装 v' + restartState.installedVersion + '，请重启 SillyTavern 并刷新浏览器生效。',
      };
    }
    return {
      updated: false as const,
      newVersion: runningVersion,
      newCommit: runningCommit,
      message: '当前已是最新版本，无需更新。',
    };
  }

  writePreflightProbe(io, deployment.pluginDir);
  writePreflightProbe(io, deployment.uiDir);

  let sha256SumsText: string;
  let tarGzBuffer: Buffer;
  try {
    const sumsBuf = await downloadBuffer(o, release.sumsUrl, {
      maxBytes: 64 * 1024,
      timeoutMs: 15_000,
      allowedRedirectHosts: RELEASE_ASSET_ALLOWED_HOSTS,
    });
    sha256SumsText = sumsBuf.toString('utf8');
    tarGzBuffer = await downloadBuffer(o, release.archiveUrl, {
      maxBytes: 20 * 1024 * 1024,
      timeoutMs: 120_000,
      allowedRedirectHosts: RELEASE_ASSET_ALLOWED_HOSTS,
    });
  } catch (err) {
    if (err instanceof UpdateError) throw err;
    throw new UpdateError(502, 'RELEASE_DOWNLOAD_FAILED', '下载官方发布包或校验文件失败，请检查网络连接或代理设置。');
  }

  let bundle;
  try {
    bundle = await verifyAndExtractReleaseBundle({
      tarGzBuffer,
      sha256SumsText,
      archiveFileName: release.archiveFileName,
      expectedVersion: release.version,
    });
  } catch (err) {
    if (err instanceof ReleaseBundleError) {
      throw new UpdateError(502, err.code, err.message);
    }
    throw new UpdateError(502, 'RELEASE_ARCHIVE_INVALID', '官方发布包解包或校验失败。');
  }

  // Fixed commit order: style.css -> index.js -> manifest.json -> index.mjs -> build-meta.json (last)
  const files = new Map<string, Buffer>([
    [path.join(deployment.uiDir, 'style.css'), bundle.files.get(RELEASE_BUNDLE_UI_STYLE)!],
    [path.join(deployment.uiDir, 'index.js'), bundle.files.get(RELEASE_BUNDLE_UI_INDEX)!],
    [path.join(deployment.uiDir, 'manifest.json'), bundle.files.get(RELEASE_BUNDLE_UI_MANIFEST)!],
    [path.join(deployment.pluginDir, 'index.mjs'), bundle.files.get(RELEASE_BUNDLE_SERVER_INDEX)!],
    [path.join(deployment.pluginDir, 'build-meta.json'), bundle.files.get(RELEASE_BUNDLE_BUILD_META)!],
  ]);

  try {
    publish(io, files);
  } catch (err) {
    if (err instanceof UpdateError) throw err;
    throw new UpdateError(500, 'RELEASE_PUBLISH_FAILED', '写入更新文件失败，已回滚至原版本。', undefined, true);
  }

  return {
    updated: true as const,
    newVersion: bundle.version,
    newCommit: bundle.commit,
    installedVersion: bundle.version,
    installedCommit: bundle.commit,
    restartRequired: true,
    message: '已更新至 v' + bundle.version + '，请重启 SillyTavern 并刷新浏览器生效。',
  };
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
    const detected = detectUpdateMode({ ...o, target });
    const updateMode = o.updateMode ?? o.mode ?? detected.mode;
    if (
      updateMode !== 'git' &&
      updateMode !== 'docker-hot' &&
      !(target === 'plugin' && updateMode === 'release-bundle')
    ) {
      const resolvedManualCommand =
        o.manualCommand ?? detected.manualCommand ?? (updateMode === 'docker-readonly' || target === 'remote-node' ? manual(target) : undefined);
      throw new UpdateError(
        409,
        operation + '_UNSUPPORTED',
        resolvedManualCommand
          ? '当前安装目录不支持在线更新，请在宿主机执行更新命令。'
          : '当前安装目录不支持在线更新，请下载最新 Release 插件包解压覆盖后重启服务。',
        resolvedManualCommand,
      );
    }
    const result =
      updateMode === 'git'
        ? await gitUpdate(o, target)
        : updateMode === 'release-bundle'
          ? await releaseBundleUpdate(o)
          : await dockerUpdate(o, target);
    if ('updated' in result && result.updated === false) {
      return {
        ok: true, updated: false, restarting: false, updateMode,
        previousVersion: version(o.currentVersion ?? PLUGIN_VERSION),
        previousCommit: commit(o.currentCommit ?? PLUGIN_COMMIT),
        newVersion: result.newVersion,
        newCommit: result.newCommit,
        ...('installedVersion' in result && typeof result.installedVersion === 'string' && result.installedVersion
          ? { installedVersion: result.installedVersion } : {}),
        ...('installedCommit' in result && typeof result.installedCommit === 'string' && result.installedCommit
          ? { installedCommit: result.installedCommit } : {}),
        ...('restartRequired' in result && result.restartRequired === true ? { restartRequired: true } : {}),
        message: ('message' in result && typeof result.message === 'string' && result.message) || '当前已是最新版本，无需更新。',
      };
    }
    const env = o.env ?? process.env;
    const restartDisabled = target === 'plugin' && env.AGY_TAVERN_DOCKER === '1' &&
      env.AGY_TAVERN_DOCKER_RESTARTABLE === '0';
    const restarting = updateMode === 'release-bundle'
      ? false
      : !restartDisabled && (updateMode === 'docker-hot' ||
          (o.canRestart ?? (target === 'remote-node' || !!env.INVOCATION_ID)));
    const resultMessage = 'message' in result && typeof result.message === 'string' && result.message
      ? result.message
      : undefined;
    return {
      ok: true, updated: true, restarting, updateMode, ...result,
      previousVersion: version(o.currentVersion ?? PLUGIN_VERSION),
      previousCommit: commit(o.currentCommit ?? PLUGIN_COMMIT),
      ...(!restarting ? { message: resultMessage || '更新完成，请手动重启酒馆并刷新页面。' } : {}),
    };
  });
}

export function runRemoteNodeUpdate(options: UpdateOptions) { return update(options, 'remote-node'); }
export function runLocalPluginUpdate(options: UpdateOptions) { return update(options, 'plugin'); }

export interface AgyUpgradeOptions extends UpdateOptions {
  onBeforeReplaceAcp?: () => void | Promise<void>;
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
    const platform = normalizeRuntimePlatform(o.platform);
    const windows = platform === 'win32';
    const persistent = persistentBin(env, platform);
    const installPaths = agyInstallPaths(env, windows);
    const current = configuredAgy(o, windows, persistent);
    const original = path.isAbsolute(current) ? current
      : /[\\/]/.test(current) ? path.resolve(o.cwd ?? process.cwd(), current) : await locateAgy(o, windows);
    const bin = io.realpathSync(original);
    // A batch launcher is text. Install the executable beside it, never over it.
    const shim = windows && /\.(cmd|bat)$/i.test(bin);
    const target = persistent || (shim ? path.join(path.dirname(bin), 'agy.exe') : bin);
    const targetDir = path.dirname(target);
    const installerTarget = path.join(targetDir, windows ? 'agy.exe' : 'agy');
    const candidates = [installerTarget, ...installPaths,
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
    const movedToBackup = io.existsSync(target);
    const backup = target + suffix;
    const initial = fingerprint(bin);
    let newVersion = '';
    let phase = '官方安装器执行失败';
    let backupReady = false;
    let upgraded = false;
    let stopped = false;
    try {
      io.writeFileSync(script, installer, { flag: 'wx', mode: 0o600 });
      io.mkdirSync(targetDir, { recursive: true });
      if (o.onBeforeReplaceAcp) {
        await o.onBeforeReplaceAcp();
        stopped = true;
      }
      const saved = io.readFileSync(movedToBackup ? target : bin);
      if (movedToBackup) {
        renameSyncWithRetry(io, target, backup);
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
          // 回滚删除目标绝不能吞错：特别是首次安装（目标原本不存在）时，安装器可能
          // 已写入损坏二进制；静默忽略删除失败会残留坏文件却报告 rolledBack: true
          // 并重启 ACP。瞬时锁码有限重试，仍失败或删除后文件仍存在必须抛给外层
          // catch（置 stopped=false 并返回 AGY_ROLLBACK_FAILED，绝不重载 ACP）。
          for (const file of [target, ...candidates.filter(file => file !== bin && before.get(file) === '')]) {
            if (file !== target && !io.existsSync(file)) continue;
            rmSyncWithRetry(io, file);
            if (io.existsSync(file)) {
              throw new Error('回滚删除后目标文件仍然存在');
            }
          }
          if (movedToBackup) {
            renameSyncWithRetry(io, backup, target);
          } else {
            // Never rename across mounts or replace an unchanged image binary.
            if (initial !== fingerprint(bin)) atomicWrite(io, bin, saved, !windows);
            cleanup(() => io.unlinkSync(backup));
          }
        } catch {
          stopped = false; // Do not restart ACP with a potentially broken binary.
          throw new UpdateError(500, 'AGY_ROLLBACK_FAILED', phase + '，自动回滚失败，请检查二进制文件和备份。', undefined, false);
        }
        throw new UpdateError(500, 'AGY_UPGRADE_FAILED', phase + '，已自动回滚至原版本，服务未受影响。', undefined, true);
      }
    } finally {
      invalidateAgyVersionCache();
      cleanup(() => io.rmSync(temp, { force: true, recursive: true }));
      if (stopped && !upgraded) {
        try { await o.onReloadAcp?.(); } catch { /* Preserve the original upgrade error. */ }
      }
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
