import {
  ExternalBridgeError,
  type TtNodeClient,
  type TtUsageDeltaResponse,
} from './external-client';
import type { TtSyncHealth, TtUsageStore } from './tt-usage-store';

export interface TtUsageSyncTarget {
  nodeId: string;
  nodeName?: string;
  instanceId: string;
  ttClientId: string;
  client: Pick<TtNodeClient, 'getUsageDelta'>;
}

export interface TtUsageSyncResult {
  ok: boolean;
  insertedCount: number;
  pagesFetched: number;
  ledgerEpoch?: string;
  gap?: boolean;
  error?: ExternalBridgeError | Error;
}

export interface TtLastSyncStatus extends TtSyncHealth {
  nodeId: string | null;
  lastSyncAt: number | null;
  lastError: string | null;
}

export interface TtUsageSyncOptions {
  store: TtUsageStore;
  pageLimit?: number;
  maxPagesPerSync?: number;
  postTurnRetryDelayMs?: number;
  onUpdated?: (result: TtUsageSyncResult, target: TtUsageSyncTarget) => void;
}

const DEFAULT_PAGE_LIMIT = 100;
const DEFAULT_MAX_PAGES = 50;
const DEFAULT_POST_TURN_RETRY_MS = 800;

/**
 * Incremental usage delta synchronizer (`GET /tt/ui/usage/delta`) with:
 * - Per-node in-flight coalescing (concurrent requests share a single flight);
 * - Automatic `ledgerEpoch` change detection & clean re-cursor from `afterId=0`;
 * - At most 1 bounded `setTimeout` delayed retry after a turn ends if ledger append lags;
 * - ZERO `setInterval` background polling.
 */
export class TtUsageSync {
  private readonly store: TtUsageStore;
  private readonly pageLimit: number;
  private readonly maxPagesPerSync: number;
  private readonly postTurnRetryDelayMs: number;
  private readonly onUpdated?: (result: TtUsageSyncResult, target: TtUsageSyncTarget) => void;

  private readonly inFlightByNode = new Map<string, Promise<TtUsageSyncResult>>();
  private readonly postTurnRetryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private disposed = false;
  private lastNodeId: string | null = null;
  private readonly attempts = new Map<string, { lastSyncAt: number; lastError: string | null }>();

  getLastSyncStatus(nodeId: string | null = this.lastNodeId): TtLastSyncStatus {
    const attempt = nodeId ? this.attempts.get(nodeId) : undefined;
    return { ...this.store.getSyncHealth(), nodeId, lastSyncAt: attempt?.lastSyncAt ?? null,
      lastError: attempt?.lastError ?? null };
  }

  constructor(options: TtUsageSyncOptions) {
    this.store = options.store;
    this.pageLimit = Math.min(200, Math.max(1, Math.trunc(options.pageLimit ?? DEFAULT_PAGE_LIMIT)));
    this.maxPagesPerSync = Math.max(1, Math.trunc(options.maxPagesPerSync ?? DEFAULT_MAX_PAGES));
    this.postTurnRetryDelayMs = Math.max(
      0,
      Math.trunc(options.postTurnRetryDelayMs ?? DEFAULT_POST_TURN_RETRY_MS),
    );
    this.onUpdated = options.onUpdated;
  }

  cancelDelayedRetry(nodeId?: string): void {
    if (nodeId) {
      const timer = this.postTurnRetryTimers.get(nodeId);
      if (timer !== undefined) {
        clearTimeout(timer);
        this.postTurnRetryTimers.delete(nodeId);
      }
      return;
    }
    for (const timer of this.postTurnRetryTimers.values()) clearTimeout(timer);
    this.postTurnRetryTimers.clear();
  }

  syncNode(target: TtUsageSyncTarget, signal?: AbortSignal): Promise<TtUsageSyncResult> {
    if (this.disposed) {
      return Promise.resolve({ ok: false, insertedCount: 0, pagesFetched: 0 });
    }
    const existing = this.inFlightByNode.get(target.nodeId);
    if (existing) return existing;

    const task = this.runSync(target, signal).then(result => {
      this.lastNodeId = target.nodeId;
      this.attempts.set(target.nodeId, {
        lastSyncAt: Date.now(), lastError: result.ok ? null : result.error?.message ?? '同步已中断',
      });
      return result;
    }).finally(() => {
      if (this.inFlightByNode.get(target.nodeId) === task) {
        this.inFlightByNode.delete(target.nodeId);
      }
    });
    this.inFlightByNode.set(target.nodeId, task);
    return task;
  }

  /**
   * Pull incremental delta immediately after a signed main turn ends.
   * If 0 new records were ingested (ledger write lagged), schedule at most ONE
   * bounded `setTimeout` retry — never a loop or `setInterval`.
   */
  async syncAfterTurn(
    target: TtUsageSyncTarget,
    signal?: AbortSignal,
  ): Promise<TtUsageSyncResult> {
    this.cancelDelayedRetry(target.nodeId);
    const first = await this.syncNode(target, signal);
    if (
      this.disposed ||
      signal?.aborted ||
      !first.ok ||
      first.insertedCount > 0 ||
      this.postTurnRetryDelayMs <= 0
    ) {
      return first;
    }
    const timer = setTimeout(() => {
      if (this.postTurnRetryTimers.get(target.nodeId) === timer) {
        this.postTurnRetryTimers.delete(target.nodeId);
      }
      if (this.disposed || signal?.aborted) return;
      void this.syncNode(target, signal);
    }, this.postTurnRetryDelayMs);
    this.postTurnRetryTimers.set(target.nodeId, timer);
    return first;
  }

  private async runSync(
    target: TtUsageSyncTarget,
    signal?: AbortSignal,
  ): Promise<TtUsageSyncResult> {
    try {
      await this.store.init();
      if (this.disposed || signal?.aborted) {
        return { ok: false, insertedCount: 0, pagesFetched: 0 };
      }

      const prevState = this.store.getLatestSyncStateForInstance(
        target.ttClientId,
        target.instanceId,
      );
      let afterId = prevState?.lastSyncedId ?? 0;
      let epoch = prevState?.ledgerEpoch;
      let totalInserted = 0;
      let pagesFetched = 0;
      let lastEpoch: string | undefined = epoch;
      let sawGap = false;
      let epochResetRetried = false;

      for (let page = 0; page < this.maxPagesPerSync; page += 1) {
        if (this.disposed || signal?.aborted) break;
        const delta: TtUsageDeltaResponse = await target.client.getUsageDelta({
          afterId,
          limit: this.pageLimit,
          ...(epoch ? { epoch } : {}),
          signal,
        });
        pagesFetched += 1;

        // Protect against instance mismatch on delta responses.
        if (delta.instanceId !== target.instanceId) {
          throw new ExternalBridgeError(
            'instance_mismatch',
            200,
            null,
            'Usage delta instanceId mismatch',
          );
        }

        const epochChanged = Boolean(epoch && delta.ledgerEpoch !== epoch);
        lastEpoch = delta.ledgerEpoch;
        if (delta.gap) sawGap = true;

        // If the remote ledger epoch rotated while we requested with an old high cursor,
        // re-fetch once from afterId = 0 under the new epoch so new-epoch records are not missed.
        if (epochChanged && afterId > 0 && !epochResetRetried) {
          epochResetRetried = true;
          const knownNewEpoch = this.store.getSyncState(
            target.ttClientId,
            target.instanceId,
            delta.ledgerEpoch,
          );
          epoch = delta.ledgerEpoch;
          afterId = knownNewEpoch?.lastSyncedId ?? 0;
          await this.store.ingestDelta({
            ttClientId: target.ttClientId,
            nodeId: target.nodeId,
            nodeName: target.nodeName,
            instanceId: target.instanceId,
            ledgerEpoch: delta.ledgerEpoch,
            records: [],
            nextAfterId: afterId,
            gap: true,
          });
          continue;
        }

        epoch = delta.ledgerEpoch;
        const ingested = await this.store.ingestDelta({
          ttClientId: target.ttClientId,
          nodeId: target.nodeId,
          nodeName: target.nodeName,
          instanceId: target.instanceId,
          ledgerEpoch: delta.ledgerEpoch,
          records: delta.records,
          nextAfterId: delta.nextAfterId,
          gap: delta.gap,
        });
        totalInserted += ingested.insertedCount;

        if (!delta.hasMore || delta.nextAfterId <= afterId) {
          break;
        }
        afterId = delta.nextAfterId;
      }

      const result: TtUsageSyncResult = {
        ok: true,
        insertedCount: totalInserted,
        pagesFetched,
        ...(lastEpoch ? { ledgerEpoch: lastEpoch } : {}),
        gap: sawGap,
      };
      if (totalInserted > 0) {
        try {
          this.onUpdated?.(result, target);
        } catch {
          // Callback errors must never fail usage sync.
        }
      }
      return result;
    } catch (error) {
      return {
        ok: false,
        insertedCount: 0,
        pagesFetched: 0,
        error: error instanceof Error ? error : new Error(String(error)),
      };
    }
  }

  dispose(): void {
    this.disposed = true;
    this.cancelDelayedRetry();
    this.inFlightByNode.clear();
  }
}
