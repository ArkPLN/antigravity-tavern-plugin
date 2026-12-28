import type {
  EmbeddedLocalNodeConfig, EmbeddedLocalNodePatch, LocalNodeAddressCandidate, LocalNodeHostKind,
} from '../shared/local-node-control.js';
export type {
  EmbeddedLocalNodeConfig, EmbeddedLocalNodePatch, LocalNodeAddressCandidate,
} from '../shared/local-node-control.js';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeJsonAtomicSync } from '../shared/atomic-fs.js';
import {
  buildRemoteNodePairingExport, deriveFallbackPairingEndpoint,
  isPublicPlaintextHttpEndpoint, normalizePairingEndpoint,
} from '../remote-node/pair-meta.js';
import {
  createRemoteNodeRuntime, type RemoteNodeRuntimeHandle, type RemoteNodeRuntimeOptions,
  type RemoteNodeServerHandle,
} from '../remote-node/server.js';

interface Credentials {
  version: 1;
  internalSecret: string;
  sharingSecret: string;
  createdAt: number;
  rotatedAt?: number;
}

export function listLocalNodeAddressCandidates(
  interfaces?: ReturnType<typeof os.networkInterfaces>,
): LocalNodeAddressCandidate[] {
  // A failed OS enumeration must not interrupt local use or a committed rebind.
  try { interfaces ??= os.networkInterfaces(); } catch { return []; }
  const found = new Map<string, LocalNodeAddressCandidate>();
  for (const [name, entries] of Object.entries(interfaces)) {
    for (const { address, internal } of entries ?? []) {
      if (internal || found.has(address)) continue;
      const [a, b] = address.split('.').map(Number);
      const cgnat = a === 100 && b !== undefined && b >= 64 && b <= 127;
      const ula = /^f[cd][0-9a-f]{2}:/i.test(address);
      if (!cgnat && !ula && a !== 10 && !(a === 192 && b === 168) &&
          !(a === 172 && b !== undefined && b >= 16 && b <= 31)) continue;
      const docker = /^(docker|br-|veth)/i.test(name) || address.startsWith('172.17.0.');
      const vpn = cgnat || /tailscale|wireguard|zerotier|^(wg|zt|utun|tun)/i.test(name);
      const kind = docker ? 'docker' : vpn ? 'vpn' : ula ? 'private' : 'lan';
      const label = { docker: 'Docker', vpn: 'VPN', private: '私有网络', lan: '局域网' }[kind];
      found.set(address, { address, kind, label: `${label} · ${address}`, recommended: !docker });
    }
  }
  return [...found.values()].sort((a, b) => Number(b.recommended) - Number(a.recommended));
}

export interface EmbeddedLocalNodeOptions {
  pluginDataDir: string;
  hostKind?: LocalNodeHostKind;
  runtimeOptions?: Omit<RemoteNodeRuntimeOptions, 'hostMode' | 'dataDir' | 'secret'>;
}

function failure(statusCode: number, errorCode: string, error: string) {
  return { ok: false as const, statusCode, errorCode, error };
}
const busy = () => failure(409, 'NODE_BUSY', '节点正在处理请求，请稍后重试。');
function newSecret(...excluded: string[]) {
  let secret: string;
  do { secret = randomBytes(32).toString('hex'); } while (excluded.includes(secret));
  return secret;
}
const save = (file: string, value: unknown) => writeJsonAtomicSync(file, value, { mode: 0o600 });

function readCredentials(file: string): Credentials {
  if (!fs.existsSync(file)) {
    const internalSecret = newSecret();
    const value: Credentials = {
      version: 1, internalSecret, sharingSecret: newSecret(internalSecret), createdAt: Date.now(),
    };
    save(file, value);
    return value;
  }
  const value: Credentials = JSON.parse(fs.readFileSync(file, 'utf8'));
  const valid = (s: unknown) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
  if (value?.version !== 1 || !valid(value.internalSecret) || !valid(value.sharingSecret) ||
      value.internalSecret === value.sharingSecret || !Number.isFinite(value.createdAt) ||
      (value.rotatedAt !== undefined && !Number.isFinite(value.rotatedAt))) {
    throw new Error('本地节点凭据文件无效。');
  }
  return value;
}

function validate(input: EmbeddedLocalNodeConfig): EmbeddedLocalNodeConfig {
  const { bindMode, port, sharingEnabled, updatedAt } = input;
  const name = input.name.trim();
  const note = input.note.trim();
  if (input.version !== 1 || !Number.isFinite(updatedAt) || typeof sharingEnabled !== 'boolean' ||
      !name || name.length > 48 || note.length > 120 ||
      !['loopback', 'all', 'interface'].includes(bindMode) ||
      !Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid settings');
  const bindHost = bindMode === 'all' ? '0.0.0.0' : bindMode === 'loopback' ? '127.0.0.1' : input.bindHost;
  if (input.bindHost !== bindHost || (bindMode === 'interface' &&
      !listLocalNodeAddressCandidates().some(c => c.address === bindHost))) throw new Error('Invalid interface');
  const raw = input.publicEndpoint.trim();
  const publicEndpoint = raw ? normalizePairingEndpoint(raw) : '';
  if (publicEndpoint === null || /[?#\\]/.test(raw) || (raw && !/^https?:\/\/[^/@\s]+(?:\/|$)/i.test(raw)) ||
      isPublicPlaintextHttpEndpoint(publicEndpoint)) throw new Error('Invalid endpoint');
  return { version: 1, name, note, sharingEnabled, bindMode, bindHost, port, publicEndpoint, updatedAt };
}

function endpoint(config: EmbeddedLocalNodeConfig, candidates: LocalNodeAddressCandidate[]) {
  if (config.bindMode !== 'loopback' && config.publicEndpoint) return config.publicEndpoint;
  const host = config.bindMode === 'all'
    ? candidates.find(c => c.recommended)?.address ?? '127.0.0.1' : config.bindHost;
  return deriveFallbackPairingEndpoint(host, config.port, false);
}

export class EmbeddedLocalNodeManager {
  readonly #dir: string;
  readonly #configFile: string;
  readonly #credentialsFile: string;
  readonly #runtime: RemoteNodeRuntimeHandle;
  #config: EmbeddedLocalNodeConfig;
  #credentials: Credentials;
  #internal?: RemoteNodeServerHandle;
  #sharing?: RemoteNodeServerHandle;
  #lastError = '';
  #closed = false;
  #queue = Promise.resolve();

  constructor(options: EmbeddedLocalNodeOptions) {
    this.#dir = path.resolve(options.pluginDataDir, 'embedded-node');
    fs.mkdirSync(this.#dir, { recursive: true, mode: 0o700 });
    this.#configFile = path.join(this.#dir, 'config.json');
    this.#credentialsFile = path.join(this.#dir, 'credentials.json');
    this.#credentials = readCredentials(this.#credentialsFile);
    this.#config = {
      version: 1, name: '本地节点', note: '', sharingEnabled: false, bindMode: 'loopback',
      bindHost: '127.0.0.1', port: 18767, publicEndpoint: '', updatedAt: Date.now(),
    };
    if (fs.existsSync(this.#configFile)) {
      try {
        const saved = JSON.parse(fs.readFileSync(this.#configFile, 'utf8'));
        // Keep a valid user name even if a previously selected network interface disappeared.
        if (typeof saved?.name === 'string' && saved.name.trim() && saved.name.length <= 48) this.#config.name = saved.name;
        this.#config = { ...validate(saved), name: this.#config.name };
      } catch {
        this.#lastError = '本地节点配置或网卡无效，已停用共享。';
      }
    } else {
      try { this.#config.name = os.hostname().trim().slice(0, 48) || '本地节点'; }
      catch { /* Keep the default when the OS cannot report a hostname. */ }
      save(this.#configFile, this.#config);
    }
    this.#runtime = createRemoteNodeRuntime({
      hostWorkspaceDir: path.join(options.pluginDataDir, 'acp-workspace'),
      ...options.runtimeOptions,
      hostLanAccess: options.hostKind === 'standalone' ? undefined : options.runtimeOptions?.hostLanAccess,
      nextSharingSecret: () => newSecret(this.#credentials.internalSecret, this.#credentials.sharingSecret),
      persistSharingSecret: sharingSecret => {
        if (sharingSecret === this.#credentials.internalSecret) throw new Error('Invalid sharing secret');
        const next = { ...this.#credentials, sharingSecret, rotatedAt: Date.now() };
        save(this.#credentialsFile, next);
        this.#credentials = next;
      },
      hostMode: 'embedded-st', dataDir: this.#dir, secret: this.#credentials.sharingSecret,
    });
  }

  #serialize<T>(action: () => Promise<T>) {
    const result = this.#queue.then(action);
    this.#queue = result.then(() => undefined, () => undefined);
    return result;
  }

  registerHostSessions(ids: readonly string[]) { this.#runtime.registerHostSessions(ids); }
  getActivity() { return this.#runtime.getActivity(); }
  refreshOfficialQuota(options?: { bypassCooldown?: boolean; minIntervalMs?: number }) {
    return this.#runtime.refreshOfficialQuota(options);
  }
  getQuotaSnapshot() { return this.#runtime.getQuotaSnapshot(); }
  resetAccount() { return this.#runtime.resetAccount(); }

  // Pause keeps the listener address valid for the existing protocol client.
  pauseInternal() {
    return this.#serialize(async () => {
      if (!this.#closed && !this.#sharing) await this.#runtime.releaseTransport();
    });
  }

  stopInternal() {
    return this.#serialize(async () => {
      if (!this.#internal || this.#closed) return;
      await this.#internal.close();
      this.#internal = undefined;
      if (!this.#sharing) await this.#runtime.releaseTransport();
    });
  }

  /** Host-only connection details. Never serialize this result into a UI response. */
  startInternal() {
    return this.#serialize(async () => {
      if (this.#closed) throw new Error('Node closed');
      const secret = this.#credentials.internalSecret;
      this.#internal ??= this.#runtime.createListener({ role: 'internal', host: '127.0.0.1', port: 0, secret });
      return { ...await this.#internal.start(), secret };
    });
  }

  getDisplayName() { return this.#config.name; }

  getPublicState() {
    const candidates = listLocalNodeAddressCandidates();
    const live = this.#sharing?.getAddress();
    return {
      config: { ...this.#config }, sharingActive: !!live,
      listeningHost: live?.host ?? '', listeningPort: live?.port ?? 0,
      effectiveEndpoint: live ? endpoint(this.#config, candidates) : '',
      lastError: this.#lastError, candidates, isDocker: fs.existsSync('/.dockerenv'),
    };
  }

  exportPairing() {
    if (!this.#config.sharingEnabled || !this.#sharing?.getAddress()) {
      return failure(409, 'SHARING_DISABLED', '请先在编辑面板中开启「允许其他设备连接」并保存，再导出配对串。');
    }
    const { bindHost, port, name } = this.#config;
    return { ok: true as const, ...buildRemoteNodePairingExport({
      dataDir: this.#dir, secret: this.#credentials.sharingSecret, bindHost, port, useTls: false,
      overrideName: name, overrideEndpoint: endpoint(this.#config, listLocalNodeAddressCandidates()),
    }) };
  }

  syncSharingListener() { return this.#serialize(() => this.#apply(this.#config, false)); }
  rotateSharingSecret() { return this.#serialize(() => this.#apply(this.#config, true)); }

  updateConfig(patch: EmbeddedLocalNodePatch) {
    return this.#serialize(async () => {
      let next: EmbeddedLocalNodeConfig;
      try {
        if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Invalid patch');
        const input = { ...this.#config, ...patch, updatedAt: Date.now() };
        if (patch.bindMode && patch.bindHost === undefined) {
          if (patch.bindMode === 'loopback') input.bindHost = '127.0.0.1';
          if (patch.bindMode === 'all') input.bindHost = '0.0.0.0';
        }
        next = validate(input);
      } catch {
        return failure(400, 'INVALID_CONFIG', '请检查节点名称、备注、绑定地址、端口及访问地址。公网地址必须使用 HTTPS。');
      }
      return this.#apply(next, false);
    });
  }

  async #bind(config: EmbeddedLocalNodeConfig, secret: string) {
    const listener = this.#runtime.createListener({
      role: 'sharing', host: config.bindHost, port: config.port, secret,
      isEnabled: () => this.#sharing === listener,
      pairingDefaults: () => ({
        name: this.#config.name,
        endpoint: endpoint(this.#config, listLocalNodeAddressCandidates()),
      }),
    });
    try {
      await listener.start();
      return listener;
    } catch (error) {
      await listener.close();
      throw error;
    }
  }

  async #apply(next: EmbeddedLocalNodeConfig, rotate: boolean) {
    if (this.#closed) return failure(409, 'NODE_CLOSED', '节点已关闭。');
    const old = this.#sharing;
    const previous = this.#config;
    const replace = next.port !== previous.port || next.bindHost !== previous.bindHost;
    const stop = !!old && (replace || !next.sharingEnabled);
    if (stop && this.#runtime.isBusy()) return busy();
    const closeFirst = stop && next.sharingEnabled && previous.port === next.port;
    const { internalSecret, sharingSecret } = this.#credentials;
    const secret = rotate ? newSecret(internalSecret, sharingSecret) : sharingSecret;
    let candidate: RemoteNodeServerHandle | undefined;
    try {
      if (closeFirst) {
        this.#sharing = undefined;
        await old.close();
      }
      if (next.sharingEnabled && (!old || replace)) {
        candidate = await this.#bind(next, secret);
        // A turn may have arrived while the candidate was binding.
        if (stop && !closeFirst && this.#runtime.isBusy()) {
          await candidate.close();
          return busy();
        }
      }
      if (rotate) await this.#runtime.rotateTtCredentials(secret);
      if (next !== previous) save(this.#configFile, next);
    } catch (error) {
      await candidate?.close();
      if (rotate && error instanceof Error) {
        if (error.message === 'NODE_BUSY') return busy();
        if (error.message === 'ROTATION_IN_PROGRESS') return failure(409, error.message, '已有重置操作正在进行。');
        return failure(500, 'PAIRING_RESET_FAILED', '无法保存新凭据，请检查数据目录权限。');
      }
      if (closeFirst) {
        try {
          this.#sharing = await this.#bind(previous, this.#credentials.sharingSecret);
        } catch {
          this.#config = { ...previous, sharingEnabled: false, updatedAt: Date.now() };
          this.#lastError = '新旧地址均无法监听，共享已关闭。';
          try { save(this.#configFile, this.#config); }
          catch { this.#lastError += '无法保存停用状态。'; }
          return failure(500, 'ROLLBACK_FAILED', this.#lastError);
        }
      }
      const conflict = (error as NodeJS.ErrnoException).code === 'EADDRINUSE';
      this.#lastError = conflict ? `端口 ${next.port} 已被占用，请更换端口。` : '无法应用共享配置，请检查监听地址与数据目录权限。';
      return failure(conflict ? 409 : 500, conflict ? 'PORT_IN_USE' : 'SHARING_FAILED', this.#lastError);
    }
    // Publish only after the candidate is listening and all writes succeeded.
    this.#config = next;
    this.#sharing = next.sharingEnabled ? candidate ?? old : undefined;
    if (stop && !closeFirst) await old.close();
    if (stop && !this.#sharing && !this.#internal) await this.#runtime.releaseTransport();
    this.#lastError = '';
    return { ok: true as const, state: this.getPublicState() };
  }

  close() {
    return this.#serialize(async () => {
      this.#closed = true;
      this.#sharing = undefined;
      await this.#runtime.close();
    });
  }
}

export function createEmbeddedLocalNodeManager(options: EmbeddedLocalNodeOptions) {
  return new EmbeddedLocalNodeManager(options);
}

