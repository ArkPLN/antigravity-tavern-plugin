import {
  createEmptyPromptLayersConfig,
  normalizePromptLayersConfig,
  type AcpPromptLayersConfig,
} from '../shared/prompt-layers';
import {
  USAGE_NODE_SCOPE_ACTIVE,
  USAGE_NODE_SCOPE_ALL,
} from '../shared/remote-node-protocol';
import {
  createDefaultAcpAutoRefreshConfig,
  createDefaultAcpKeepAliveConfig,
  normalizeAcpAutoRefreshConfig,
  normalizeAcpKeepAliveConfig,
  normalizeAcpSessionPolicy,
} from '../shared/ui/acp-normalizers';
import type {
  AcpAutoRefreshConfig,
  AcpKeepAliveConfig,
  AcpPreferencesPatch,
  AcpSessionPolicy,
} from '../shared/ui/acp-types';
import { cloneJson } from './tt-host-adapter';

/**
 * Independent TT preferences storage key in `extensionSettings`.
 *
 * Kept strictly separate from `agy-tavern-bridge-tt` so `ExternalBinding`
 * commits/rollbacks never overwrite user preferences or `ttClientId`.
 */
export const TT_PREFERENCES_EXTENSION_KEY = 'agy-tavern-bridge-tt-preferences';
export const TT_PREFERENCES_SCHEMA_VERSION = 1 as const;

const TT_CLIENT_ID_RE = /^[a-f0-9]{32}$/;
const SAFE_NODE_SCOPE_RE = /^[A-Za-z0-9._-]{1,64}$/;

export interface TtPreferencesValues {
  acpSessionPolicy: AcpSessionPolicy;
  acpAutoCleanOnDirty: boolean;
  acpAutoRefresh: AcpAutoRefreshConfig;
  acpKeepAlive: AcpKeepAliveConfig;
  compatAssistantPrefill: boolean;
}

export interface TtPromptLayersRecord {
  initialized: boolean;
  config: AcpPromptLayersConfig;
}

export interface TtPreferencesStoreV1 {
  schemaVersion: 1;
  ttClientId: string;
  revision: number;
  preferences: TtPreferencesValues;
  promptLayers: TtPromptLayersRecord;
  usageNodeScope: string;
}

export interface TtPreferencesHostLike {
  extensionSettings: Record<string, unknown>;
  saveSettings(): Promise<boolean>;
}

export interface TtPreferencesStoreOptions {
  generateClientId?: () => string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Strict 32-char lowercase hex validation matching remote-node `isTtClientId`. */
export function isValidTtClientId(value: unknown): value is string {
  return typeof value === 'string' && TT_CLIENT_ID_RE.test(value);
}

/**
 * Generate a 128-bit lowercase hex `ttClientId` via Web Crypto CSPRNG.
 *
 * Uses `crypto.getRandomValues` with `crypto.randomUUID` fallback.
 * Throws explicitly if CSPRNG is unavailable — NEVER silently falls back to legacy.
 */
export function generateTtClientId(): string {
  const cryptoObj = globalThis.crypto as
    | { getRandomValues?: (arr: Uint8Array) => Uint8Array; randomUUID?: () => string }
    | undefined;
  if (typeof cryptoObj?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    const id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    if (isValidTtClientId(id)) return id;
  }
  if (typeof cryptoObj?.randomUUID === 'function') {
    const id = cryptoObj.randomUUID().replace(/-/g, '').toLowerCase();
    if (isValidTtClientId(id)) return id;
  }
  throw new Error('Unable to generate ttClientId: Web Crypto random generator unavailable');
}

export function createDefaultTtPreferencesValues(): TtPreferencesValues {
  return {
    acpSessionPolicy: 'sticky',
    acpAutoCleanOnDirty: false,
    acpAutoRefresh: createDefaultAcpAutoRefreshConfig(),
    acpKeepAlive: createDefaultAcpKeepAliveConfig(),
    compatAssistantPrefill: false,
  };
}

export function normalizeTtUsageNodeScope(raw: unknown): string {
  if (typeof raw !== 'string') return USAGE_NODE_SCOPE_ALL;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === USAGE_NODE_SCOPE_ALL || trimmed === 'all') {
    return USAGE_NODE_SCOPE_ALL;
  }
  if (trimmed === USAGE_NODE_SCOPE_ACTIVE || trimmed === 'active') {
    return USAGE_NODE_SCOPE_ACTIVE;
  }
  if (trimmed === 'local') return USAGE_NODE_SCOPE_ACTIVE;
  return SAFE_NODE_SCOPE_RE.test(trimmed) ? trimmed : USAGE_NODE_SCOPE_ALL;
}

function normalizePreferencesValues(raw: unknown): TtPreferencesValues {
  const defaults = createDefaultTtPreferencesValues();
  if (!isPlainObject(raw)) return defaults;
  return {
    acpSessionPolicy: normalizeAcpSessionPolicy(raw.acpSessionPolicy),
    acpAutoCleanOnDirty:
      typeof raw.acpAutoCleanOnDirty === 'boolean'
        ? raw.acpAutoCleanOnDirty
        : defaults.acpAutoCleanOnDirty,
    acpAutoRefresh: normalizeAcpAutoRefreshConfig(raw.acpAutoRefresh),
    acpKeepAlive: normalizeAcpKeepAliveConfig(raw.acpKeepAlive),
    compatAssistantPrefill:
      typeof raw.compatAssistantPrefill === 'boolean'
        ? raw.compatAssistantPrefill
        : defaults.compatAssistantPrefill,
  };
}

function normalizePromptLayersRecord(raw: unknown): TtPromptLayersRecord {
  if (!isPlainObject(raw)) {
    return { initialized: false, config: createEmptyPromptLayersConfig() };
  }
  return {
    initialized: raw.initialized === true,
    config: normalizePromptLayersConfig(raw.config),
  };
}

function normalizeRevision(raw: unknown): number {
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

/**
 * Independent TT preferences store persisted under `extensionSettings['agy-tavern-bridge-tt-preferences']`.
 *
 * Security invariants:
 * - Never writes inside `agy-tavern-bridge-tt` (binding transactions cannot clobber it);
 * - Never persists secrets (`nodeSecret`, `uiToken`, `v1ApiKey`), usage records, diagnostic logs,
 *   transcript prompt texts, or expanded macro outputs;
 * - Serializes `host.saveSettings()` writes cleanly so concurrent edits never drop revisions.
 */
export class TtPreferencesStore {
  private readonly host: TtPreferencesHostLike;
  private readonly generateId: () => string;
  private state: TtPreferencesStoreV1;
  private needsPersist = false;
  private saveChain: Promise<void> = Promise.resolve();

  constructor(host: TtPreferencesHostLike, options: TtPreferencesStoreOptions = {}) {
    this.host = host;
    this.generateId = options.generateClientId ?? generateTtClientId;
    this.state = this.loadFromHost();
  }

  private allocateValidClientId(exclude?: string): string {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const candidate = this.generateId();
      if (!isValidTtClientId(candidate)) {
        throw new Error('Generated ttClientId is invalid');
      }
      if (!exclude || candidate !== exclude) return candidate;
    }
    throw new Error('Failed to generate a distinct ttClientId');
  }

  private loadFromHost(): TtPreferencesStoreV1 {
    const raw = this.host.extensionSettings[TT_PREFERENCES_EXTENSION_KEY];
    const obj = isPlainObject(raw) ? raw : null;
    let ttClientId: string;
    let mutated = !obj || obj.schemaVersion !== TT_PREFERENCES_SCHEMA_VERSION;
    if (obj && isValidTtClientId(obj.ttClientId)) {
      ttClientId = obj.ttClientId;
    } else {
      ttClientId = this.allocateValidClientId();
      mutated = true;
    }
    const normalized: TtPreferencesStoreV1 = {
      schemaVersion: TT_PREFERENCES_SCHEMA_VERSION,
      ttClientId,
      revision: normalizeRevision(obj?.revision),
      preferences: normalizePreferencesValues(obj?.preferences),
      promptLayers: normalizePromptLayersRecord(obj?.promptLayers),
      usageNodeScope: normalizeTtUsageNodeScope(obj?.usageNodeScope),
    };
    this.needsPersist = mutated;
    this.host.extensionSettings[TT_PREFERENCES_EXTENSION_KEY] = cloneJson(normalized);
    return normalized;
  }

  private enqueueSave(next: TtPreferencesStoreV1): Promise<TtPreferencesStoreV1> {
    const snapshot = cloneJson(next);
    this.state = snapshot;
    this.host.extensionSettings[TT_PREFERENCES_EXTENSION_KEY] = cloneJson(snapshot);
    const run = async (): Promise<void> => {
      // Always publish the latest in-memory state before writing to host storage.
      this.host.extensionSettings[TT_PREFERENCES_EXTENSION_KEY] = cloneJson(this.state);
      const ok = await this.host.saveSettings();
      if (!ok) throw new Error('TT preferences saveSettings failed');
      this.needsPersist = false;
    };
    const task = this.saveChain.then(run, run);
    this.saveChain = task.catch(() => {
      // Keep the serialized queue usable after a transient save failure.
    });
    return task.then(() => cloneJson(this.state));
  }

  /** Persist initial/repaired state if `ttClientId` was newly created or normalized. */
  async ensurePersisted(): Promise<TtPreferencesStoreV1> {
    if (!this.needsPersist) return this.getSnapshot();
    return this.enqueueSave(this.state);
  }

  getSnapshot(): TtPreferencesStoreV1 {
    return cloneJson(this.state);
  }

  getClientId(): string {
    return this.state.ttClientId;
  }

  getRevision(): number {
    return this.state.revision;
  }

  getUsageNodeScope(): string {
    return this.state.usageNodeScope;
  }

  async updatePreferences(patch: AcpPreferencesPatch): Promise<TtPreferencesStoreV1> {
    const current = this.state;
    const merged: TtPreferencesValues = {
      acpSessionPolicy:
        patch.acpSessionPolicy !== undefined
          ? normalizeAcpSessionPolicy(patch.acpSessionPolicy)
          : current.preferences.acpSessionPolicy,
      acpAutoCleanOnDirty:
        typeof patch.acpAutoCleanOnDirty === 'boolean'
          ? patch.acpAutoCleanOnDirty
          : current.preferences.acpAutoCleanOnDirty,
      acpAutoRefresh:
        patch.acpAutoRefresh !== undefined
          ? normalizeAcpAutoRefreshConfig(patch.acpAutoRefresh)
          : cloneJson(current.preferences.acpAutoRefresh),
      acpKeepAlive:
        patch.acpKeepAlive !== undefined
          ? normalizeAcpKeepAliveConfig(patch.acpKeepAlive)
          : cloneJson(current.preferences.acpKeepAlive),
      compatAssistantPrefill:
        typeof patch.compatAssistantPrefill === 'boolean'
          ? patch.compatAssistantPrefill
          : current.preferences.compatAssistantPrefill,
    };
    const next: TtPreferencesStoreV1 = {
      ...cloneJson(current),
      revision: current.revision + 1,
      preferences: merged,
    };
    return this.enqueueSave(next);
  }

  async updatePromptLayers(
    config: AcpPromptLayersConfig,
    options: { markInitialized?: boolean } = {},
  ): Promise<TtPreferencesStoreV1> {
    const current = this.state;
    const normalizedConfig = normalizePromptLayersConfig(config);
    const next: TtPreferencesStoreV1 = {
      ...cloneJson(current),
      revision: current.revision + 1,
      promptLayers: {
        initialized: options.markInitialized !== false ? true : current.promptLayers.initialized,
        config: normalizedConfig,
      },
    };
    return this.enqueueSave(next);
  }

  async setUsageNodeScope(scope: string): Promise<TtPreferencesStoreV1> {
    const normalizedScope = normalizeTtUsageNodeScope(scope);
    if (normalizedScope === this.state.usageNodeScope && !this.needsPersist) {
      return this.getSnapshot();
    }
    const next: TtPreferencesStoreV1 = {
      ...cloneJson(this.state),
      usageNodeScope: normalizedScope,
    };
    return this.enqueueSave(next);
  }

  /**
   * Explicitly rotate `ttClientId` to a fresh 32-char lowercase hex identifier.
   * Callers should clear/re-pair stored node tokens afterwards.
   */
  async regenerateClientId(): Promise<TtPreferencesStoreV1> {
    const nextId = this.allocateValidClientId(this.state.ttClientId);
    const next: TtPreferencesStoreV1 = {
      ...cloneJson(this.state),
      ttClientId: nextId,
      revision: this.state.revision + 1,
    };
    return this.enqueueSave(next);
  }
}
