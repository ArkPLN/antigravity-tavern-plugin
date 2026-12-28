import { resolveUsageAccounting } from '../shared/usage-accounting.js';
import type {
  AcpContextUsage,
  AcpUsageDashboardResponse,
  AcpUsageLedgerRecord,
  AcpUsageOverview,
  AcpUsagePeriod,
  OfficialQuotaSnapshot,
} from '../shared/protocol';
import {
  buildUsageDashboard,
  buildUsageOverview,
  computeCacheHitRate,
  computeTokensPerSec,
  dayKey,
  emptyLifetime,
  foldRecordIntoDailyArchive,
  indexUsageRecords,
  nonNegativeInt,
  normalizeModelId,
  nullablePositiveNumber,
  pruneDailyArchive,
  sanitizeChatLabel,
  sanitizeLedgerNodeId,
  sanitizeLedgerNodeName,
  sanitizeShortSessionId,
  type AcpUsageDailyArchiveBucket,
  type AcpUsageNodeFilterOptions,
} from '../shared/usage-dashboard';
import type { ArchiveResult } from '../shared/ui/acp-types';

export const TT_USAGE_DB_NAME = 'agy-tavern-bridge-tt-usage';
export const TT_USAGE_DB_VERSION = 1;
export const TT_USAGE_MEMORY_FALLBACK_LIMIT = 5_000;
export const TT_USAGE_FALLBACK_NOTICE =
  '本地用量存储不可用（隐私模式或存储受限），当前使用会话内存缓存，刷新页面后将重置。';

const STORE_RECORDS = 'records';
const STORE_SYNC_STATE = 'syncState';
const STORE_ARCHIVES = 'archives';
const STORE_NODE_HISTORY = 'nodeHistory';

/** Public delta record shape returned by `GET /tt/ui/usage/delta`. */
export interface TtRemoteUsageDeltaRecord {
  turnId?: string;
  outcome?: 'completed' | 'cancelled' | 'disconnected';
  usageMissing?: boolean;
  visibleOutputTokens?: number;
  id: number;
  ts: number;
  model?: string;
  modelId?: string;
  inputTokens?: number;
  cachedInputTokens?: number;
  cachedReadTokens?: number;
  cachedWriteTokens?: number;
  outputTokens?: number;
  thoughtTokens?: number;
  totalTokens?: number;
  cacheHitRate?: number | null;
  ttftMs?: number | null;
  generationMs?: number | null;
  durationMs?: number;
  elapsedMs?: number;
  tokensPerSecond?: number | null;
  tokensPerSec?: number | null;
  contextUsed?: number | null;
  contextSize?: number | null;
  chatRef?: string;
  chatLabel?: string;
  sessionId?: string | null;
  sessionShortId?: string;
  shortSessionId?: string;
  turnNumber?: number | null;
  sourceTurnNumber?: number | null;
  nodeId?: string;
  status?: string;
  errorCode?: string | null;
}

export type TtUsageLedgerRecord = AcpUsageLedgerRecord & { sessionId?: string };

export interface TtStoredUsageRecord {
  localId: number;
  dedupeKey: string;
  ttClientId: string;
  instanceId: string;
  ledgerEpoch: string;
  remoteRecordId: number;
  sessionId?: string;
  record: TtUsageLedgerRecord;
}

export interface TtUsageSyncState {
  syncKey: string;
  ttClientId: string;
  instanceId: string;
  ledgerEpoch: string;
  nodeId: string;
  lastSyncedId: number;
  clearGeneration: number;
  clearedThroughRemoteId: number;
  gap: boolean;
  updatedAt: number;
}

export interface TtNodeHistoryEntry {
  nodeId: string;
  instanceId: string;
  name: string;
  lastSeenAt: number;
  deleted?: boolean;
}

interface ArchiveStoreRow {
  key: string;
  kind: 'daily' | 'lifetime';
  bucket: AcpUsageDailyArchiveBucket;
}

export interface TtInspectorTarget {
  nodeId: string;
  instanceId: string;
  ledgerEpoch: string;
  remoteRecordId: number;
  sessionId?: string;
  chatLabel?: string;
}

export interface TtUsageStoreOptions {
  indexedDB?: IDBFactory | null;
  dbName?: string;
  memoryLimit?: number;
  now?: () => number;
}

export interface TtIngestDeltaInput {
  ttClientId: string;
  nodeId: string;
  nodeName?: string;
  instanceId: string;
  ledgerEpoch: string;
  records: readonly TtRemoteUsageDeltaRecord[];
  nextAfterId?: number;
  gap?: boolean;
}

export interface TtPersistenceResult {
  persisted: boolean;
  fallbackNotice?: string;
}

export type TtArchiveResult = ArchiveResult & TtPersistenceResult;

export interface TtSyncHealth {
  storageMode: 'indexeddb' | 'memory';
  fallbackNotice: string | null;
  nodes: TtUsageSyncState[];
}

export interface TtIngestDeltaResult {
  insertedCount: number;
  skippedCount: number;
  lastSyncedId: number;
}

export interface TtUsageDashboardQuery {
  period?: AcpUsagePeriod | string;
  filterOptions?: AcpUsageNodeFilterOptions;
  contextUsage?: AcpContextUsage | null;
  quota?: OfficialQuotaSnapshot;
  accountLabel?: string;
  authenticated?: boolean;
  accountCooldownRemainingSec?: number;
}

const EMPTY_QUOTA: OfficialQuotaSnapshot = {
  available: false,
  pools: [],
  fetchedAt: null,
  cooldownRemainingSec: 0,
};

function makeDedupeKey(
  ttClientId: string,
  instanceId: string,
  ledgerEpoch: string,
  remoteRecordId: number,
): string {
  return JSON.stringify([ttClientId, instanceId, ledgerEpoch, remoteRecordId]);
}

function makeSyncKey(ttClientId: string, instanceId: string, ledgerEpoch: string): string {
  return JSON.stringify([ttClientId, instanceId, ledgerEpoch]);
}

function clonePlain<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction error'));
  });
}

function openUsageDatabase(factory: IDBFactory, dbName: string): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    let req: IDBOpenDBRequest;
    try {
      req = factory.open(dbName, TT_USAGE_DB_VERSION);
    } catch (error) {
      reject(error);
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_RECORDS)) {
        const recordsStore = db.createObjectStore(STORE_RECORDS, {
          keyPath: 'localId',
          autoIncrement: true,
        });
        recordsStore.createIndex('by_dedupe', 'dedupeKey', { unique: true });
        recordsStore.createIndex('by_node', 'record.nodeId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SYNC_STATE)) {
        db.createObjectStore(STORE_SYNC_STATE, { keyPath: 'syncKey' });
      }
      if (!db.objectStoreNames.contains(STORE_ARCHIVES)) {
        db.createObjectStore(STORE_ARCHIVES, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_NODE_HISTORY)) {
        db.createObjectStore(STORE_NODE_HISTORY, { keyPath: 'nodeId' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      try {
        db.onversionchange = () => {
          try { db.close(); } catch { /* Best-effort close on version upgrade. */ }
        };
      } catch {
        // Fake/restricted IDBDatabase may not expose onversionchange setter.
      }
      resolve(db);
    };
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
    req.onblocked = () => reject(new Error('IndexedDB open blocked'));
  });
}

/**
 * Map a single `GET /tt/ui/usage/delta` public record into `AcpUsageLedgerRecord`
 * with `id = localId` and `nodeId` mapped from remote `'local'` to TT's real `nodeId`.
 */
export function mapRemoteDeltaRecordToLedgerRecord(
  raw: TtRemoteUsageDeltaRecord,
  localId: number,
  targetNodeId: string,
  nodeName?: string,
): TtUsageLedgerRecord {
  const inputTokens = nonNegativeInt(raw.inputTokens);
  const cachedReadTokens = nonNegativeInt(raw.cachedInputTokens ?? raw.cachedReadTokens);
  const cachedWriteTokens = nonNegativeInt(raw.cachedWriteTokens);
  const outputTokens = nonNegativeInt(raw.outputTokens);
  const thoughtTokens = nonNegativeInt(raw.thoughtTokens);
  const { accountedTotalTokens: totalTokens, outputWithThoughtTokens, visibleOutputTokens } =
    resolveUsageAccounting({ ...raw, cachedReadTokens });
  const ttftMs = nullablePositiveNumber(raw.ttftMs);
  const generationMs = nullablePositiveNumber(raw.generationMs);
  const elapsedMs = nonNegativeInt(raw.durationMs ?? raw.elapsedMs);
  const rawRate = raw.tokensPerSecond ?? raw.tokensPerSec;
  const tokensPerSec =
    typeof rawRate === 'number' && Number.isFinite(rawRate) && rawRate >= 0
      ? Math.round(rawRate * 10) / 10
      : computeTokensPerSec(outputWithThoughtTokens, 0, generationMs, elapsedMs);
  const cacheHitRate =
    typeof raw.cacheHitRate === 'number' && Number.isFinite(raw.cacheHitRate)
      ? Math.round(Math.min(100, Math.max(0, raw.cacheHitRate)) * 10) / 10
      : computeCacheHitRate(inputTokens, cachedReadTokens);
  const contextUsed = nullablePositiveNumber(raw.contextUsed);
  const contextSize = nullablePositiveNumber(raw.contextSize);
  const sessionId =
    typeof raw.sessionId === 'string' && raw.sessionId.trim() ? raw.sessionId.trim() : undefined;
  const shortSessionId = sanitizeShortSessionId(
    raw.sessionShortId ?? raw.shortSessionId ?? sessionId,
  );
  const turnRaw = raw.turnNumber ?? raw.sourceTurnNumber;
  const sourceTurnNumber =
    typeof turnRaw === 'number' && Number.isSafeInteger(turnRaw) && turnRaw > 0
      ? turnRaw
      : undefined;
  const chatRef =
    typeof raw.chatRef === 'string' && raw.chatRef.trim() ? raw.chatRef.trim() : undefined;
  const safeNodeId = sanitizeLedgerNodeId(targetNodeId);
  const safeNodeName = sanitizeLedgerNodeName(nodeName);
  const tsRaw = Number(raw.ts);
  const ts = Number.isFinite(tsRaw) && tsRaw > 0 ? Math.trunc(tsRaw) : Date.now();

  return {
    id: localId,
    visibleOutputTokens,
    outcome: raw.outcome === 'cancelled' || raw.outcome === 'disconnected' ? raw.outcome : 'completed',
    ...(raw.usageMissing === true ? { usageMissing: true } : {}),
    ...(typeof raw.turnId === 'string' ? { turnId: raw.turnId } : {}),
    ts,
    modelId: normalizeModelId(raw.model ?? raw.modelId) || 'unknown',
    shortSessionId,
    ...(sessionId ? { sessionId } : {}),
    ...(chatRef ? { chatRef } : {}),
    chatLabel: sanitizeChatLabel(raw.chatLabel),
    ...(sourceTurnNumber !== undefined ? { sourceTurnNumber } : {}),
    inputTokens,
    cachedReadTokens,
    cachedWriteTokens,
    outputTokens,
    thoughtTokens,
    totalTokens,
    ttftMs,
    generationMs,
    elapsedMs,
    tokensPerSec,
    contextUsed,
    contextSize,
    cacheHitRate,
    nodeId: safeNodeId,
    ...(safeNodeName ? { nodeName: safeNodeName } : {}),
  };
}

/**
 * Local IndexedDB usage store for TauriTavern with automatic bounded in-memory fallback.
 *
 * - Never writes usage records to `localStorage` or `extensionSettings`;
 * - Delegates ALL dashboard stats, trends, rankings, and pagination to `src/shared/usage-dashboard.ts`;
 * - Tracks `clearGeneration` + `clearedThroughRemoteId` so cleared records never resurrect;
 * - Keeps historical `records`, `archives`, and `nodeHistory` intact when a node is deleted.
 */
export class TtUsageStore {
  private readonly idbFactory: IDBFactory | null;
  private readonly dbName: string;
  private readonly memoryLimit: number;
  private readonly now: () => number;

  private db: IDBDatabase | null = null;
  private mode: 'indexeddb' | 'memory' = 'memory';
  private fallbackNotice: string | null = null;
  private readyPromise: Promise<void> | null = null;
  private disposed = false;
  private channel?: BroadcastChannel;
  private pending: Promise<void> = Promise.resolve();

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = this.pending.then(work);
    this.pending = result.then(() => {}, () => {});
    return result;
  }

  private notify(): void {
    try { this.channel?.postMessage('changed'); } catch { /* optional */ }
  }

  // Stage changes separately. A request succeeding does not imply a durable commit.
  private async write<T>(stores: string[], stage: (tx?: IDBTransaction) => Promise<() => T>): Promise<T> {
    if (!this.db) return (await stage())();
    const tx = this.db.transaction(stores, 'readwrite');
    const done = transactionDone(tx);
    let apply: () => T;
    try {
      [apply] = await Promise.all([stage(tx), done]);
    } catch (error) {
      try { tx.abort(); } catch { /* already aborted */ }
      throw error;
    }
    this.fallbackNotice = null;
    const result = apply();
    this.notify();
    return result;
  }

  getSyncHealth(): TtSyncHealth {
    return { storageMode: this.mode, fallbackNotice: this.fallbackNotice,
      nodes: Array.from(this.syncStates.values(), state => ({ ...state })) };
  }

  private persistence(): TtPersistenceResult {
    return this.db ? { persisted: true } :
      { persisted: false, fallbackNotice: this.fallbackNotice ?? TT_USAGE_FALLBACK_NOTICE };
  }

  private nextLocalId = 1;
  private readonly recordsByLocalId = new Map<number, TtStoredUsageRecord>();
  private readonly localIdByDedupeKey = new Map<string, number>();
  private readonly syncStates = new Map<string, TtUsageSyncState>();
  private readonly dailyArchive = new Map<string, AcpUsageDailyArchiveBucket>();
  private lifetimeArchive: AcpUsageDailyArchiveBucket = emptyLifetime();
  private readonly nodeHistory = new Map<string, TtNodeHistoryEntry>();

  private revision = 0;
  private cachedIndexRevision = -1;
  private cachedIndex: ReturnType<typeof indexUsageRecords> | undefined;

  constructor(options: TtUsageStoreOptions = {}) {
    if (options.indexedDB === null) {
      this.idbFactory = null;
    } else if (options.indexedDB !== undefined) {
      this.idbFactory = options.indexedDB;
    } else {
      let factory: IDBFactory | null = null;
      try {
        factory = (globalThis as { indexedDB?: IDBFactory }).indexedDB ?? null;
      } catch {
        factory = null;
      }
      this.idbFactory = factory;
    }
    this.dbName = options.dbName ?? TT_USAGE_DB_NAME;
    this.memoryLimit =
      typeof options.memoryLimit === 'number' && options.memoryLimit > 0
        ? Math.trunc(options.memoryLimit)
        : TT_USAGE_MEMORY_FALLBACK_LIMIT;
    this.now = options.now ?? (() => Date.now());
  }

  async init(): Promise<void> {
    if (!this.readyPromise) {
      this.readyPromise = this.openAndHydrate();
    }
    return this.readyPromise;
  }

  private switchToMemoryFallback(): void {
    if (this.db) {
      try {
        this.db.close();
      } catch {
        // Best-effort DB close on fallback.
      }
      this.db = null;
    }
    this.channel?.close();
    this.channel = undefined;
    this.mode = 'memory';
    this.fallbackNotice = TT_USAGE_FALLBACK_NOTICE;
    this.enforceMemoryBound();
  }

  private async openAndHydrate(): Promise<void> {
    if (!this.idbFactory) {
      this.switchToMemoryFallback();
      return;
    }
    try {
      const db = await openUsageDatabase(this.idbFactory, this.dbName);
      if (this.disposed) {
        db.close();
        return;
      }
      this.db = db;
      this.mode = 'indexeddb';
      this.fallbackNotice = null;

      try {
        if (typeof BroadcastChannel === 'function') {
          this.channel = new BroadcastChannel('tt-usage:' + this.dbName);
          this.channel.onmessage = () => {
            void this.enqueue(async () => {
              await this.init();
              if (this.db && !this.disposed) await this.hydrate(this.db);
            }).catch(() => { this.fallbackNotice = '跨标签页刷新失败，请重新加载页面。'; });
          };
        }
      } catch { /* Restricted contexts can still use IndexedDB. */ }
      await this.hydrate(db);
    } catch {
      this.switchToMemoryFallback();
    }
  }

  private async hydrate(db: IDBDatabase): Promise<void> {
    const tx = db.transaction(
      [STORE_RECORDS, STORE_SYNC_STATE, STORE_ARCHIVES, STORE_NODE_HISTORY], 'readonly');
    const [rows, states, archives, history] = await Promise.all([
      requestToPromise(tx.objectStore(STORE_RECORDS).getAll() as IDBRequest<TtStoredUsageRecord[]>),
      requestToPromise(tx.objectStore(STORE_SYNC_STATE).getAll() as IDBRequest<TtUsageSyncState[]>),
      requestToPromise(tx.objectStore(STORE_ARCHIVES).getAll() as IDBRequest<ArchiveStoreRow[]>),
      requestToPromise(tx.objectStore(STORE_NODE_HISTORY).getAll() as IDBRequest<TtNodeHistoryEntry[]>),
      transactionDone(tx),
    ]);
    this.recordsByLocalId.clear();
    this.localIdByDedupeKey.clear();
    this.syncStates.clear();
    this.nodeHistory.clear();
    this.dailyArchive.clear();
    this.lifetimeArchive = emptyLifetime();
    let maxId = 0;
    for (const row of rows ?? []) {
      if (!row || typeof row.localId !== 'number' || !row.record) continue;
      this.recordsByLocalId.set(row.localId, row);
      this.localIdByDedupeKey.set(row.dedupeKey, row.localId);
      if (row.localId > maxId) maxId = row.localId;
    }
    this.nextLocalId = Math.max(this.nextLocalId, maxId + 1);

    for (const st of states ?? []) {
      if (st && typeof st.syncKey === 'string') this.syncStates.set(st.syncKey, st);
    }
    for (const ar of archives ?? []) {
      if (!ar || !ar.bucket) continue;
      if (ar.kind === 'lifetime') this.lifetimeArchive = ar.bucket;
      else if (ar.kind === 'daily' && ar.bucket.date) {
        this.dailyArchive.set(ar.bucket.date, ar.bucket);
      }
    }
    for (const entry of history ?? []) {
      if (entry && typeof entry.nodeId === 'string') {
        this.nodeHistory.set(entry.nodeId, entry);
      }
    }
    for (const row of this.recordsByLocalId.values()) {
      const entry = this.nodeHistory.get(row.record.nodeId ?? '');
      if (entry) row.record.nodeName = entry.name;
    }
    this.revision += 1;
  }

  getStorageMode(): 'indexeddb' | 'memory' {
    return this.mode;
  }

  getFallbackNotice(): string | null {
    return this.fallbackNotice;
  }

  private getIndexedRecords() {
    if (this.cachedIndexRevision !== this.revision || !this.cachedIndex) {
      const list = Array.from(this.recordsByLocalId.values(), (row) => row.record);
      this.cachedIndex = indexUsageRecords(list);
      this.cachedIndexRevision = this.revision;
    }
    return this.cachedIndex;
  }

  private enforceMemoryBound(): void {
    if (this.mode !== 'memory' || this.recordsByLocalId.size <= this.memoryLimit) return;
    const ordered = Array.from(this.recordsByLocalId.values()).sort(
      (a, b) => a.record.ts - b.record.ts || a.localId - b.localId,
    );
    const excess = ordered.length - this.memoryLimit;
    for (let i = 0; i < excess; i += 1) {
      const victim = ordered[i];
      if (!victim) continue;
      foldRecordIntoDailyArchive(this.dailyArchive, victim.record);
      this.recordsByLocalId.delete(victim.localId);
      this.localIdByDedupeKey.delete(victim.dedupeKey);
    }
    pruneDailyArchive(this.dailyArchive, this.lifetimeArchive);
    this.revision += 1;
  }

  async recordNodeMeta(entry: {
    nodeId: string;
    instanceId: string;
    name: string;
    deleted?: boolean;
  }): Promise<void> {
    await this.init();
    return this.enqueue(async () => {
      const safeId = sanitizeLedgerNodeId(entry.nodeId);
      const prev = this.nodeHistory.get(safeId);
      const next: TtNodeHistoryEntry = {
        nodeId: safeId,
        instanceId: entry.instanceId || prev?.instanceId || '',
        name: sanitizeLedgerNodeName(entry.name) ?? prev?.name ?? safeId,
        lastSeenAt: this.now(),
        ...(entry.deleted !== undefined ? { deleted: entry.deleted }
          : prev?.deleted !== undefined ? { deleted: prev.deleted } : {}),
      };
      const apply = () => {
        this.nodeHistory.set(safeId, next);
        for (const stored of this.recordsByLocalId.values()) {
          if (stored.record.nodeId === safeId) stored.record.nodeName = next.name;
        }
        this.revision++;
      };
      try {
        await this.write([STORE_NODE_HISTORY], async tx => {
          tx?.objectStore(STORE_NODE_HISTORY).put(next);
          return apply;
        });
      } catch {
        this.fallbackNotice = '节点历史保存失败，请重试。';
      }
    });
  }

  getNodeHistory(): TtNodeHistoryEntry[] {
    return Array.from(this.nodeHistory.values(), (entry) => ({ ...entry }));
  }

  getSyncState(
    ttClientId: string,
    instanceId: string,
    ledgerEpoch: string,
  ): TtUsageSyncState | null {
    const found = this.syncStates.get(makeSyncKey(ttClientId, instanceId, ledgerEpoch));
    return found ? { ...found } : null;
  }

  /** Return the most recently updated syncState for a given `(ttClientId, instanceId)`. */
  getLatestSyncStateForInstance(
    ttClientId: string,
    instanceId: string,
  ): TtUsageSyncState | null {
    let latest: TtUsageSyncState | null = null;
    for (const st of this.syncStates.values()) {
      if (st.ttClientId !== ttClientId || st.instanceId !== instanceId) continue;
      if (!latest || st.updatedAt >= latest.updatedAt) latest = st;
    }
    return latest ? { ...latest } : null;
  }

  async ingestDelta(input: TtIngestDeltaInput): Promise<TtIngestDeltaResult> {
    await this.init();
    return this.enqueue(async () => {
      const stores = [STORE_RECORDS, STORE_SYNC_STATE, STORE_NODE_HISTORY];
      try {
        return await this.write(stores, tx => this.stageDelta(input, tx));
      } catch (error) {
        this.fallbackNotice = '用量写入失败，游标未推进，请重试同步。';
        throw error;
      }
    });
  }

  private async stageDelta(input: TtIngestDeltaInput, tx?: IDBTransaction) {
    const recStore = tx?.objectStore(STORE_RECORDS);
    const index = recStore?.index('by_dedupe');
    const syncStore = tx?.objectStore(STORE_SYNC_STATE);
    const safeNodeId = sanitizeLedgerNodeId(input.nodeId);
    const resolvedName =
      sanitizeLedgerNodeName(input.nodeName) ??
      this.nodeHistory.get(safeNodeId)?.name ??
      safeNodeId;

    const historyEntry: TtNodeHistoryEntry = {
      nodeId: safeNodeId,
      instanceId: input.instanceId,
      name: resolvedName,
      lastSeenAt: this.now(),
      deleted: false,
    };
    const syncKey = makeSyncKey(input.ttClientId, input.instanceId, input.ledgerEpoch);
    const local = this.syncStates.get(syncKey);
    const disk: TtUsageSyncState | undefined = syncStore
      ? await requestToPromise(syncStore.get(syncKey)) : undefined;
    const missedClear = (disk?.clearGeneration ?? 0) > (local?.clearGeneration ?? 0);
    const clearGeneration = Math.max(local?.clearGeneration ?? 0, disk?.clearGeneration ?? 0);
    const clearedThroughRemoteId = Math.max(local?.clearedThroughRemoteId ?? 0, disk?.clearedThroughRemoteId ?? 0);
    let lastSyncedId = Math.max(local?.lastSyncedId ?? 0, disk?.lastSyncedId ?? 0);
    let nextId = this.nextLocalId;
    const seen = new Set<string>();
    let insertedCount = 0;
    let skippedCount = 0;
    const toInsert: TtStoredUsageRecord[] = [];

    for (const raw of input.records) {
      if (!raw || typeof raw.id !== 'number' || !Number.isSafeInteger(raw.id) || raw.id <= 0) {
        skippedCount += 1;
        continue;
      }
      if (raw.id > lastSyncedId) lastSyncedId = raw.id;
      // Never resurrect records cleared by an earlier local `clearUsage()`.
      if (raw.id <= clearedThroughRemoteId) {
        skippedCount += 1;
        continue;
      }
      const dedupeKey = makeDedupeKey(
        input.ttClientId,
        input.instanceId,
        input.ledgerEpoch,
        raw.id,
      );
      if (seen.has(dedupeKey) || (index ? await requestToPromise(index.getKey(dedupeKey)) !== undefined
        : this.localIdByDedupeKey.has(dedupeKey))) {
        skippedCount += 1;
        continue;
      }
      seen.add(dedupeKey);
      const mapped = mapRemoteDeltaRecordToLedgerRecord(raw, 0, safeNodeId, resolvedName);
      const row = {
        dedupeKey,
        ttClientId: input.ttClientId,
        instanceId: input.instanceId,
        ledgerEpoch: input.ledgerEpoch,
        remoteRecordId: raw.id,
        ...(mapped.sessionId ? { sessionId: mapped.sessionId } : {}),
        record: mapped,
      };
      const localId = recStore ? Number(await requestToPromise(recStore.add(row))) : nextId++;
      mapped.id = localId;
      const stored = { ...row, localId };
      recStore?.put(stored);
      toInsert.push(stored);
      insertedCount += 1;
    }

    if (
      typeof input.nextAfterId === 'number' &&
      Number.isSafeInteger(input.nextAfterId) &&
      input.nextAfterId > lastSyncedId
    ) {
      lastSyncedId = input.nextAfterId;
    }

    const nextSync: TtUsageSyncState = {
      syncKey,
      ttClientId: input.ttClientId,
      instanceId: input.instanceId,
      ledgerEpoch: input.ledgerEpoch,
      nodeId: safeNodeId,
      lastSyncedId,
      clearGeneration,
      clearedThroughRemoteId,
      gap: input.gap === true || local?.gap === true || disk?.gap === true,
      updatedAt: this.now(),
    };
    syncStore?.put(nextSync);
    tx?.objectStore(STORE_NODE_HISTORY).put(historyEntry);
    return () => {
      if (missedClear) {
        // BroadcastChannel may be unavailable. Drop this cursor's stale rows on the next write.
        for (const row of this.recordsByLocalId.values()) {
          if (row.ttClientId === input.ttClientId && row.instanceId === input.instanceId &&
              row.ledgerEpoch === input.ledgerEpoch && row.remoteRecordId <= clearedThroughRemoteId) {
            this.recordsByLocalId.delete(row.localId);
            this.localIdByDedupeKey.delete(row.dedupeKey);
          }
        }
        this.revision++;
      }
      this.nodeHistory.set(safeNodeId, historyEntry);
      this.syncStates.set(syncKey, nextSync);
      for (const row of toInsert) {
        this.recordsByLocalId.set(row.localId, row);
        this.localIdByDedupeKey.set(row.dedupeKey, row.localId);
        this.nextLocalId = Math.max(this.nextLocalId, row.localId + 1);
      }
      if (insertedCount) {
        this.revision += 1;
        this.enforceMemoryBound();
      }
      return { insertedCount, skippedCount, lastSyncedId };
    };
  }

  /**
   * Resolve a local dashboard record ID (`localId`) to the exact remote node,
   * instance, ledgerEpoch, and remoteRecordId for Prompt Inspector routing.
   */
  resolveInspectorTarget(localId: number): TtInspectorTarget | null {
    if (!Number.isSafeInteger(localId) || localId <= 0) return null;
    const stored = this.recordsByLocalId.get(localId);
    if (!stored) return null;
    const sessionId = stored.sessionId ?? stored.record.sessionId;
    return {
      nodeId: stored.record.nodeId ?? 'local',
      instanceId: stored.instanceId,
      ledgerEpoch: stored.ledgerEpoch,
      remoteRecordId: stored.remoteRecordId,
      ...(sessionId ? { sessionId } : {}),
      ...(stored.record.chatLabel ? { chatLabel: stored.record.chatLabel } : {}),
    };
  }

  /** Build the Usage Dashboard via `src/shared/usage-dashboard.ts` (zero duplicated stats logic). */
  getDashboard(query: TtUsageDashboardQuery = {}): AcpUsageDashboardResponse {
    const records = Array.from(this.recordsByLocalId.values(), (row) => row.record);
    const cachedIndex =
      query.filterOptions?.includeRecords !== false ? this.getIndexedRecords() : undefined;
    const base = buildUsageDashboard({
      records,
      current: this.now(),
      periodRaw: query.period ?? 'today',
      contextUsage: query.contextUsage ?? null,
      quota: query.quota ?? EMPTY_QUOTA,
      dailyArchive: this.dailyArchive,
      lifetimeArchive: this.lifetimeArchive,
      filterOptions: query.filterOptions,
      cachedIndex,
    });
    return {
      ...base,
      ...(query.accountLabel !== undefined ? { accountLabel: query.accountLabel } : {}),
      ...(query.authenticated !== undefined ? { authenticated: query.authenticated } : {}),
      ...(query.accountCooldownRemainingSec !== undefined
        ? { accountCooldownRemainingSec: query.accountCooldownRemainingSec }
        : {}),
    };
  }

  /** Build the status bar cache/token popover overview via `src/shared/usage-dashboard.ts`. */
  getUsageOverview(options: {
    sessionId?: string;
    chatLabel?: string;
    nodeScope?: string;
    activeNodeId?: string;
  } = {}): AcpUsageOverview {
    const records = Array.from(this.recordsByLocalId.values(), (row) => row.record);
    return buildUsageOverview(records, {
      sessionId: options.sessionId,
      chatLabel: options.chatLabel,
      nowMs: this.now(),
      archivedDays: Array.from(this.dailyArchive.values()),
      nodeScope: options.nodeScope,
      activeNodeId: options.activeNodeId,
    });
  }

  /**
   * Local clear: wipes local records & archives while advancing `clearGeneration`
   * and `clearedThroughRemoteId` on every known syncState so cleared remote records
   * never resurrect on subsequent incremental syncs.
   */
  async clearUsage(): Promise<TtPersistenceResult> {
    await this.init();
    return this.enqueue(async () => {
      try {
        return await this.write([STORE_RECORDS, STORE_ARCHIVES, STORE_SYNC_STATE], async tx => {
          const sync = tx?.objectStore(STORE_SYNC_STATE);
          const states: TtUsageSyncState[] = sync ? await requestToPromise(sync.getAll())
            : Array.from(this.syncStates.values(), state => ({ ...state }));
          tx?.objectStore(STORE_RECORDS).clear();
          tx?.objectStore(STORE_ARCHIVES).clear();
          for (const state of states) {
            state.clearGeneration++;
            state.clearedThroughRemoteId = Math.max(state.clearedThroughRemoteId, state.lastSyncedId);
            state.updatedAt = this.now();
            sync?.put(state);
          }
          return () => {
            this.recordsByLocalId.clear();
            this.localIdByDedupeKey.clear();
            this.dailyArchive.clear();
            this.lifetimeArchive = emptyLifetime();
            this.syncStates.clear();
            for (const state of states) this.syncStates.set(state.syncKey, state);
            this.revision++;
            return this.persistence();
          };
        });
      } catch {
        this.fallbackNotice = '清空未能持久化，已保留原有记录，请重试。';
        return { persisted: false, fallbackNotice: this.fallbackNotice };
      }
    });
  }

  /**
   * Local archive: folds matching chats' records into `dailyArchive` / `lifetimeArchive`
   * atomically without deleting remote buffer or rewinding `syncState.lastSyncedId`.
   */
  async archiveChats(
    input: string[] | { chatRefs?: string[]; legacyLabels?: string[] },
  ): Promise<TtArchiveResult> {
    await this.init();
    const refs = new Set<string>();
    const legacyLabels = new Set<string>();
    if (Array.isArray(input)) {
      for (const item of input) {
        const trimmed = typeof item === 'string' ? item.trim() : '';
        if (trimmed) refs.add(trimmed);
      }
    } else if (input && typeof input === 'object') {
      for (const item of input.chatRefs ?? []) {
        const trimmed = typeof item === 'string' ? item.trim() : '';
        if (trimmed) refs.add(trimmed);
      }
      for (const item of input.legacyLabels ?? []) {
        const trimmed = typeof item === 'string' ? item.trim() : '';
        if (trimmed) legacyLabels.add(trimmed);
      }
    }
    if (!refs.size && !legacyLabels.size) return { ok: true, archivedCount: 0, ...this.persistence() };
    return this.enqueue(async (): Promise<TtArchiveResult> => {
      try {
        return await this.write([STORE_RECORDS, STORE_ARCHIVES], tx => this.stageArchive(refs, legacyLabels, tx));
      } catch {
        this.fallbackNotice = '归档未能持久化，已保留原有记录，请重试。';
        return { ok: false, code: 'PERSISTENCE_FAILED', persisted: false, fallbackNotice: this.fallbackNotice };
      }
    });
  }

  private async stageArchive(refs: Set<string>, legacyLabels: Set<string>, tx?: IDBTransaction) {
    const records = tx?.objectStore(STORE_RECORDS);
    const archives = tx?.objectStore(STORE_ARCHIVES);
    const rows: TtStoredUsageRecord[] = records ? await requestToPromise(records.getAll())
      : [...this.recordsByLocalId.values()];
    const matched: TtStoredUsageRecord[] = [];
    for (const stored of rows) {
      const rec = stored.record;
      const byRef = Boolean(rec.chatRef && refs.has(rec.chatRef));
      const byDirectLabel = !rec.chatRef && refs.has(rec.chatLabel);
      const byLegacyLabel = !rec.chatRef && legacyLabels.has(rec.chatLabel);
      if (byRef || byDirectLabel || byLegacyLabel) {
        matched.push(stored);
      }
    }
    const daily = new Map<string, AcpUsageDailyArchiveBucket>();
    let lifetime = emptyLifetime();
    if (archives) {
      const buckets: ArchiveStoreRow[] = await requestToPromise(archives.getAll());
      for (const row of buckets) {
        if (row.kind === 'lifetime') lifetime = row.bucket;
        else daily.set(row.bucket.date, row.bucket);
      }
    } else {
      for (const [date, bucket] of this.dailyArchive) daily.set(date, clonePlain(bucket));
      lifetime = clonePlain(this.lifetimeArchive);
    }
    const touched = new Set<string>();
    for (const stored of matched) {
      foldRecordIntoDailyArchive(daily, stored.record);
      touched.add(dayKey(stored.record.ts));
      records?.delete(stored.localId);
    }
    const beforeKeys = [...daily.keys()];
    pruneDailyArchive(daily, lifetime);
    if (archives) {
      for (const date of beforeKeys) {
        if (!daily.has(date)) archives.delete('daily:' + date);
      }
      for (const date of touched) {
        const bucket = daily.get(date);
        if (bucket) archives.put({ key: 'daily:' + date, kind: 'daily', bucket } satisfies ArchiveStoreRow);
      }
      archives.put({ key: 'lifetime', kind: 'lifetime', bucket: lifetime } satisfies ArchiveStoreRow);
    }
    return () => {
      for (const stored of matched) {
        this.recordsByLocalId.delete(stored.localId);
        this.localIdByDedupeKey.delete(stored.dedupeKey);
      }
      this.dailyArchive.clear();
      for (const [date, bucket] of daily) this.dailyArchive.set(date, bucket);
      this.lifetimeArchive = lifetime;
      this.revision++;
      return { ok: true as const, archivedCount: matched.length, ...this.persistence() };
    };
  }

  getRecordCount(): number {
    return this.recordsByLocalId.size;
  }

  dispose(): void {
    this.disposed = true;
    this.channel?.close();
    this.channel = undefined;
    if (this.db) {
      try {
        this.db.close();
      } catch {
        // Ignore close errors during disposal.
      }
      this.db = null;
    }
  }
}
