import path from 'node:path';
import { acquireServiceLock, type ExclusiveLockHandle, type InstanceLockInfo } from '../local-node/instance-lock.js';
import type { EmbeddedLocalNodePatch, LocalNodeControl, LocalNodePublicState } from '../shared/local-node-control.js';
import type { AcpQuotaRefreshResponse, OfficialQuotaSnapshot } from '../shared/protocol.js';
import { createEmbeddedLocalNodeManager, type EmbeddedLocalNodeOptions, type EmbeddedLocalNodeManager } from './embedded-local-node.js';

interface Options extends Omit<EmbeddedLocalNodeOptions, 'hostKind'> {
  getHostAuth?: () => NonNullable<EmbeddedLocalNodeOptions['runtimeOptions']>['hostAuth'];
  getQuotaSnapshot?: () => OfficialQuotaSnapshot | null;
}

export class LocalNodeLockError extends Error {
  readonly code = 'LOCK_HELD';
  constructor(readonly owner: InstanceLockInfo) {
    super('Local node service.lock held by PID ' + owner.pid);
  }
}

export class InProcessLocalNodeControl implements LocalNodeControl {
  readonly ownership = 'embedded';
  private closing?: Promise<void>;

  private constructor(
    private readonly manager: EmbeddedLocalNodeManager,
    private readonly lock: ExclusiveLockHandle,
    private readonly options: Options,
  ) {}

  static async create(options: Options) {
    const result = await acquireServiceLock(path.resolve(options.pluginDataDir, 'embedded-node'), { ownerKind: 'st' });
    if (!result.ok) throw new LocalNodeLockError(result.owner);
    try {
      const manager = createEmbeddedLocalNodeManager({
        ...options,
        hostKind: 'st',
        runtimeOptions: { ...options.runtimeOptions, hostAuth: options.getHostAuth?.() ?? options.runtimeOptions?.hostAuth },
      });
      return new InProcessLocalNodeControl(manager, result.handle, options);
    } catch (error) {
      result.handle.release();
      throw error;
    }
  }

  getLocalDisplayName() { return this.manager.getDisplayName(); }
  getCachedState(): LocalNodePublicState {
    return { ...this.manager.getPublicState(), ownership: this.ownership, serviceAvailable: true };
  }
  async getPublicState() { return this.getCachedState(); }
  getActivity() { return this.manager.getActivity(); }
  updateConfig(patch: EmbeddedLocalNodePatch) { return this.manager.updateConfig(patch); }
  async exportPairing() { return this.manager.exportPairing(); }
  rotateSharingSecret(_requestId?: string) { return this.manager.rotateSharingSecret(); }
  getInternalTarget() { return this.manager.startInternal(); }
  async registerHostSessions(ids: readonly string[]) { this.manager.registerHostSessions(ids); }
  syncSharingListener() { return this.manager.syncSharingListener(); }
  resetAccount() { return this.manager.resetAccount(); }
  pauseInternal() { return this.manager.pauseInternal(); }
  stopInternal() { return this.manager.stopInternal(); }

  async refreshOfficialQuota(options?: Parameters<LocalNodeControl['refreshOfficialQuota']>[0]): Promise<AcpQuotaRefreshResponse> {
    const refresh = this.options.runtimeOptions?.refreshHostQuota;
    if (refresh) return refresh({ bypassCooldown: options?.force ?? options?.bypassCooldown, minIntervalMs: options?.minIntervalMs });
    return {
      ok: false, refreshed: false, cooldown: false,
      quota: { available: false, pools: [], fetchedAt: null, cooldownRemainingSec: 0 },
    };
  }

  getQuotaSnapshot() { return this.options.getQuotaSnapshot?.() ?? null; }

  close() {
    return this.closing ??= this.closeManager();
  }

  private async closeManager() {
    await this.manager.close();
    this.lock.release();
  }
}

export const createInProcessLocalNodeControl = InProcessLocalNodeControl.create;
