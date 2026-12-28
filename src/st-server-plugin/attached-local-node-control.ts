import { randomUUID } from 'node:crypto';
import path from 'node:path';
import {
  isPidAlive, LOCAL_NODE_PROTOCOL_VERSION, readLockInfo, SERVICE_LOCK_FILENAME,
} from '../local-node/instance-lock.js';
import {
  readLocalNodeInternalSecret, readServiceRuntime, type LocalNodeServiceRuntime,
} from '../local-node/control-server.js';
import type {
  EmbeddedLocalNodePatch, LocalNodeActivity, LocalNodeControl, LocalNodeInternalTarget,
  LocalNodePairingExportResult, LocalNodePublicState, LocalNodeUpdateConfigResult,
} from '../shared/local-node-control.js';
import type { AcpQuotaRefreshResponse, OfficialQuotaSnapshot } from '../shared/protocol.js';

interface Options {
  pluginDataDir: string;
  onTargetChanged?: (next: LocalNodeInternalTarget) => void;
}
interface Service {
  runtime: LocalNodeServiceRuntime;
  internalSecret: string;
}
interface StateResponse {
  ok: true;
  displayName: string;
  state: LocalNodePublicState;
  activity: LocalNodeActivity;
}

function samePath(a: string, b: string) {
  const normalize = (value: string) => process.platform === 'win32'
    ? path.resolve(value).toLowerCase() : path.resolve(value);
  return !!a && typeof a === 'string' && normalize(a) === normalize(b);
}

async function request<T>({ runtime, internalSecret }: Service, route: string, body?: object): Promise<T> {
  const response = await fetch(`http://127.0.0.1:${runtime.controlPort}/control/v1/${route}`, {
    method: body === undefined ? 'GET' : route === 'config' ? 'PUT' : 'POST',
    headers: { Authorization: 'Bearer ' + internalSecret, 'Content-Type': 'application/json' },
    redirect: 'error', signal: AbortSignal.timeout(body === undefined ? 1500 : 45_000),
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (response.status === 401 || response.status === 403) throw new Error('本机节点凭据失效。');
  if (!response.ok) {
    if (['config', 'pairing/export', 'pairing/rotate'].includes(route)) {
      return { ok: false, statusCode: response.status, errorCode: result.errorCode ?? 'LOCAL_NODE_REQUEST_FAILED',
        error: result.error ?? '本机节点请求失败。' } as T;
    }
    throw new ControlError(result.errorCode || '本机节点请求失败。');
  }
  return result;
}

class ControlError extends Error {}

export async function discoverStandaloneLocalNode(pluginDataDir: string): Promise<Service | null> {
  const dir = path.resolve(pluginDataDir, 'embedded-node');
  try {
    const owner = readLockInfo(path.join(dir, SERVICE_LOCK_FILENAME));
    if (owner?.ownerKind !== 'standalone' || !isPidAlive(owner.pid)) return null;
    const runtime = readServiceRuntime(dir);
    const internalSecret = readLocalNodeInternalSecret(dir);
    if (!runtime || !internalSecret || runtime.pid !== owner.pid ||
        runtime.instanceToken !== owner.instanceToken || runtime.protocolVersion !== owner.protocolVersion ||
        runtime.protocolVersion !== LOCAL_NODE_PROTOCOL_VERSION || !samePath(runtime.dataDir, pluginDataDir)) return null;
    const service = { runtime, internalSecret };
    const hello = await request<LocalNodeServiceRuntime & { ok: boolean; ownership: string }>(service, 'hello');
    if (hello.ok !== true || hello.ownership !== 'standalone' || hello.pid !== runtime.pid ||
        hello.instanceToken !== runtime.instanceToken || hello.protocolVersion !== runtime.protocolVersion ||
        !samePath(hello.dataDir, pluginDataDir) || hello.controlPort !== runtime.controlPort ||
        hello.internalPort !== runtime.internalPort) return null;
    return service;
  } catch {
    return null;
  }
}

function target({ runtime: { internalPort: port }, internalSecret: secret }: Service): LocalNodeInternalTarget {
  return { host: '127.0.0.1', port, url: 'http://127.0.0.1:' + port, secret };
}

export class AttachedLocalNodeControl implements LocalNodeControl {
  readonly ownership = 'attached';
  private available = true;
  private quota: OfficialQuotaSnapshot | null = null;
  private checking?: Promise<Service>;

  private constructor(
    private readonly options: Options,
    private service: Service | null,
    private cached: StateResponse,
  ) {}

  static async create(options: Options) {
    const service = await discoverStandaloneLocalNode(options.pluginDataDir);
    if (!service) return null;
    try {
      const [state, snapshot] = await Promise.all([
        request<StateResponse>(service, 'state'),
        request<{ ok: true; quota: OfficialQuotaSnapshot | null }>(service, 'quota'),
      ]);
      if (!state.ok || !state.state?.config || !state.activity || !snapshot.ok) return null;
      const control = new AttachedLocalNodeControl(options, service, state);
      control.quota = snapshot.quota;
      return control;
    } catch {
      return null;
    }
  }

  get pid() { return this.service?.runtime.pid; }
  getLocalDisplayName() { return this.cached.displayName || '本地节点'; }
  getActivity() { return this.cached.activity; }
  getQuotaSnapshot() { return this.quota; }
  getCachedState(): LocalNodePublicState {
    return { ...this.cached.state, ownership: this.ownership, serviceAvailable: this.available,
      ...(!this.available ? { lastError: '独立本机节点不可用，请确认服务已启动。' } : {}) };
  }

  // Share one authenticated health check across simultaneous control and node calls.
  private async verify() {
    if (!this.service) throw new Error('本机节点已断开。');
    const next = await discoverStandaloneLocalNode(this.options.pluginDataDir);
    const previous = this.service;
    if (!next || !previous) {
      this.available = false;
      throw new Error('独立本机节点不可用。');
    }
    this.service = next;
    this.available = true;
    if (previous.runtime.instanceToken !== next.runtime.instanceToken ||
        previous.runtime.internalPort !== next.runtime.internalPort ||
        previous.internalSecret !== next.internalSecret) {
      this.quota = null;
      this.options.onTargetChanged?.(target(next));
    }
    return next;
  }

  private live() {
    return this.checking ??= this.verify().finally(() => { this.checking = undefined; });
  }

  private async call<T>(route: string, body?: object): Promise<T> {
    return this.withRecovery(service => request<T>(service, route, body));
  }

  private async withRecovery<T>(run: (service: Service) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        const service = await this.live();
        const result = await run(service);
        if (!this.service || service.runtime.instanceToken !== this.service.runtime.instanceToken) {
          throw new ControlError('本机节点已切换。');
        }
        return result;
      } catch (error) {
        if (error instanceof ControlError) throw error;
        if (attempt || !this.service) {
          this.available = false;
          throw new Error('无法连接独立本机节点。');
        }
      }
    }
  }

  async getPublicState() {
    try { this.cached = await this.call<StateResponse>('state'); }
    catch { this.available = false; }
    return this.getCachedState();
  }

  async refreshActivity() {
    this.cached.activity = (await this.call<{ activity: LocalNodeActivity }>('activity')).activity;
    return this.cached.activity;
  }

  private async change(route: string, body: object): Promise<LocalNodeUpdateConfigResult> {
    const result = await this.call<LocalNodeUpdateConfigResult>(route, body).catch(() => ({
      ok: false as const, statusCode: 503, errorCode: 'LOCAL_NODE_UNAVAILABLE', error: '无法连接独立本机节点。',
    }));
    if (!result.ok) return result;
    this.cached.state = result.state;
    this.cached.displayName = result.state.config.name;
    return { ...result, state: this.getCachedState() };
  }

  updateConfig(patch: EmbeddedLocalNodePatch) { return this.change('config', patch); }
  exportPairing() { return this.call<LocalNodePairingExportResult>('pairing/export', {}); }
  rotateSharingSecret(requestId?: string) { return this.change('pairing/rotate', { requestId: requestId ?? randomUUID() }); }
  getInternalTarget() { return this.withRecovery(async service => target(service)); }
  async registerHostSessions(ids: readonly string[]) { await this.call('sessions/register', { sessionIds: [...ids] }); }

  async refreshOfficialQuota(options?: Parameters<LocalNodeControl['refreshOfficialQuota']>[0]) {
    const { force, bypassCooldown, minIntervalMs, reason } = options ?? {};
    const result = await this.call<AcpQuotaRefreshResponse>('quota/refresh', {
      force, bypassCooldown, minIntervalMs, reason,
    });
    this.quota = result.quota;
    return result;
  }

  async resetAccount() {
    await this.call('account/reset', {});
    this.quota = null;
  }
  async pauseInternal() { await this.call('internal/pause', {}).catch(() => {}); }
  async stopInternal() { /* X owns the listener across ST mode switches. */ }
  async close() {
    this.service = null;
    this.available = false;
    this.quota = null;
  }
}

export const tryCreateAttachedLocalNodeControl = AttachedLocalNodeControl.create;
