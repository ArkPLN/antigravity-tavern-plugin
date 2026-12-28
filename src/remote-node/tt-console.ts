import { resolveUsageAccounting } from '../shared/usage-accounting.js';
import { randomUUID } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import type { AcpUsageLedgerRecord } from '../shared/protocol.js';
import { estimatePromptTextTokens, type AcpResponseLike } from '../st-server-plugin/acp-handler.js';
import {
  validateAcpPreferencesPatch, type AcpModeController, type AcpModeRequestLike,
} from '../st-server-plugin/acp-mode-controller.js';
import {
  buildAcpPromptsResponse, enrichPromptsResponseWithLedger, isValidAcpSessionId,
  resolveAcpAppDataDir, resolveAcpTranscriptPath,
} from '../st-server-plugin/acp-prompt-inspector.js';
import { createAcpUsageLedger, type AcpUsageLedger } from '../st-server-plugin/acp-usage-ledger.js';
import { rejectTt, sendTtJson } from './tt-auth.js';
import type { TtBridgeHost } from './tt-bridge.js';

export interface ConsoleRuntime {
  clientId: string;
  controller: AcpModeController;
  ledgerEpoch: string;
  runtimeGeneration: string;
  appliedConfigRevision: string | number | null;
  activeTurns: number;
  configApplying: boolean;
}

export function createTtLedger(dir: string, logger: (message: string) => void) {
  const ledger = createAcpUsageLedger({ dataDir: dir, logger, initializeEmptyLedger: true });
  let highWatermark = ledger.getRecords().reduce((max, row) => Math.max(max, row.id), 0);
  const usageLedger: AcpUsageLedger = {
    ...ledger,
    append(input) {
      const record = ledger.append(input);
      highWatermark = Math.max(highWatermark, record.id);
      return record;
    },
    clear() {
      ledger.clear();
      highWatermark = 0;
    },
  };
  return { usageLedger, get epoch() { return ledger.getLedgerEpoch(); }, get highWatermark() { return highWatermark; } };
}

// Cache detached rows only until the next committed ledger mutation.
const snapshots = new WeakMap<ConsoleRuntime, {
  revision: number;
  rows: AcpUsageLedgerRecord[];
  owners?: readonly string[];
  byRecord?: Map<number, string | null>;
}>();

function snapshot(rt: ConsoleRuntime) {
  const ledger = rt.controller.usageLedger;
  const revision = ledger.getLedgerRevision();
  let view = snapshots.get(rt);
  if (!view || view.revision !== revision) {
    view = { revision, rows: ledger.getRecords().sort((a, b) => a.id - b.id) };
    snapshots.set(rt, view);
  }
  return view;
}

function sessionLookup(host: TtBridgeHost, rt: ConsoleRuntime) {
  const view = snapshot(rt);
  const ids = host.ownedSessions(rt.clientId);
  if (view.owners === ids && view.byRecord) return view.byRecord;
  const byRecord = new Map<number, string | null>();
  const ledger = rt.controller.usageLedger;
  for (const id of ids) {
    for (const row of ledger.getSessionRecords('local', id)) {
      byRecord.set(row.id, byRecord.has(row.id) ? null : id);
    }
  }
  view.owners = ids;
  view.byRecord = byRecord;
  return byRecord;
}

function publicRecord(row: AcpUsageLedgerRecord, sessionId: string | null) {
  return {
    id: row.id, ts: row.ts, model: row.modelId, inputTokens: row.inputTokens,
    cachedInputTokens: row.cachedReadTokens, cachedWriteTokens: row.cachedWriteTokens,
    outputTokens: row.outputTokens, visibleOutputTokens: resolveUsageAccounting(row).visibleOutputTokens,
    outcome: row.outcome ?? 'completed', turnId: row.turnId, usageMissing: row.usageMissing,
    thoughtTokens: row.thoughtTokens, totalTokens: row.totalTokens, cacheHitRate: row.cacheHitRate,
    contextUsed: row.contextUsed ?? null, contextSize: row.contextSize ?? null,
    ttftMs: row.ttftMs, generationMs: row.generationMs, durationMs: row.elapsedMs,
    tokensPerSecond: row.tokensPerSec, chatRef: row.chatRef, chatLabel: row.chatLabel,
    sessionId, sessionShortId: row.shortSessionId, turnNumber: row.sourceTurnNumber ?? null,
    nodeId: row.nodeId ?? 'local', status: 'ok', errorCode: null,
  };
}

function integer(raw: string | null, fallback: number) {
  if (raw === null) return fallback;
  return /^\d+$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : -1;
}

function delta(host: TtBridgeHost, rt: ConsoleRuntime, instanceId: string,
  params: URLSearchParams, res: ServerResponse) {
  const after = integer(params.get('afterId'), 0);
  const limit = integer(params.get('limit'), 100);
  if (after < 0 || limit < 1 || limit > 200) return rejectTt(res, 400, 'invalid_cursor');
  const all = snapshot(rt).rows;
  const highWatermark = all.at(-1)?.id ?? 0;
  const oldestAvailableId = all[0]?.id ?? 0;
  let start = 0, end = all.length;
  while (start < end) {
    const mid = Math.floor((start + end) / 2);
    if (all[mid]!.id <= after) start = mid + 1;
    else end = mid;
  }
  const page = all.slice(start, start + limit);
  const nextAfterId = page.at(-1)?.id ?? after;
  const byRecord = page.length ? sessionLookup(host, rt) : new Map<number, string>();
  sendTtJson(res, 200, {
    ok: true, instanceId, clientId: rt.clientId, ledgerEpoch: rt.ledgerEpoch,
    oldestAvailableId, highWatermark, nextAfterId, hasMore: nextAfterId < highWatermark,
    gap: (params.has('epoch') && params.get('epoch') !== rt.ledgerEpoch) ||
      (after > 0 && oldestAvailableId > after + 1) ||
      after > highWatermark ||
      (after > 0 && oldestAvailableId === 0),
    records: page.map(row => publicRecord(row, byRecord.get(row.id) ?? null)),
  });
}

function prompts(host: TtBridgeHost, rt: ConsoleRuntime, params: URLSearchParams, res: ServerResponse) {
  const c = rt.controller;
  const chatKey = params.get('chatKey') || c.getActiveChatKey();
  const recordId = integer(params.get('recordId'), 0);
  let id: string | undefined;
  try {
    if (params.has('recordId')) {
      if (params.get('ledgerEpoch') === rt.ledgerEpoch) {
        id = sessionLookup(host, rt).get(recordId) ?? undefined;
      }
    } else {
      const raw = params.get('sessionId') ?? c.buildStatusPayload(chatKey).acpSessionId;
      const key = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
      if (isValidAcpSessionId(key)) id = host.resolveSession(key);
    }
    if (!id || !isValidAcpSessionId(id)) throw new Error('Unknown session');
    host.assertSessionOwner(id, { kind: 'tt', clientId: rt.clientId });
  } catch { return rejectTt(res, 404, 'session_not_found'); }

  const focus = {
    focusRecordId: recordId || Number(params.get('focusRecordId')) || undefined,
    focusTurnNumber: Number(params.get('focusTurnNumber')) || undefined,
  };
  // ST pins an exact bound ID and resolves context from the matching chat/session.
  if (c.buildStatusPayload(chatKey).acpSessionId === id) {
    const live = c.engine.handleGetPrompts({ sessionId: id, chatKey, ...focus }, c.usageLedger);
    if (live.sessionId === id) return sendTtJson(res, 200, live);
  }

  // Pin both path and exact RAM binding. Never let a second prefix lookup
  // expand an authorized short ID to a different client's transcript.
  const dir = resolveAcpAppDataDir({ acpAppDataDir: host.acpAppDataDir });
  const transcriptPath = resolveAcpTranscriptPath(dir, id);
  if (!transcriptPath) return rejectTt(res, 404, 'session_not_found');
  const response = buildAcpPromptsResponse({
    engineMode: 'acp', sessionId: id, boundSessionId: id, chatKey, transcriptPath,
    traceStore: c.engine.promptTraceStore, tokenEstimator: estimatePromptTextTokens,
  });
  sendTtJson(res, 200, enrichPromptsResponseWithLedger(response,
    c.usageLedger.getSessionRecords('local', id), focus));
}

function applyConfig(rt: ConsoleRuntime, body: Record<string, unknown>, res: ServerResponse) {
  if (rt.activeTurns || rt.configApplying) return rejectTt(res, 409, 'tt_runtime_busy');
  const { preferences, promptLayers, revision = randomUUID() } = body;
  if (!(typeof revision === 'string' && revision.trim() && revision.length <= 256) && !Number.isSafeInteger(revision))
    return rejectTt(res, 400, 'invalid_revision');
  const c = rt.controller;
  const store = c.getPromptLayersStore();
  const effective = () => ({
    ok: true, revision, runtimeGeneration: rt.runtimeGeneration,
    promptLayers: { ...c.getPromptLayersPayload(), ...(store ? { config: store.getConfig() } : {}), ok: true },
    preferences: {
      ok: true, engineMode: 'acp', compatAssistantPrefill: c.getCompatAssistantPrefill(),
      acpSessionPolicy: c.getSessionPolicy(), acpAutoCleanOnDirty: c.getAutoCleanOnDirty(),
      acpAutoRefresh: c.getAutoRefreshConfig(), acpKeepAlive: c.getKeepAliveConfig(),
    },
  });
  const applied = rt.appliedConfigRevision;
  if (typeof revision === 'number' && typeof applied === 'number') {
    if (revision < applied) return sendTtJson(res, 409, {
      ok: false, error: 'stale_config_revision', appliedConfigRevision: applied, runtimeGeneration: rt.runtimeGeneration,
    });
    if (revision === applied) return sendTtJson(res, 200, { ...effective(), idempotent: true });
  }
  const validated = validateAcpPreferencesPatch(preferences);
  if (!validated.ok || (promptLayers !== undefined &&
      (!promptLayers || typeof promptLayers !== 'object' || Array.isArray(promptLayers)))) {
    return rejectTt(res, 400, 'invalid_config');
  }
  rt.configApplying = true;
  try {
    // These handlers are synchronous. Capture their normal JSON acknowledgments
    // so validation, persistence and live setters stay identical to ST.
    let status = 500;
    let result: unknown;
    const capture: AcpResponseLike = {
      writableEnded: false, status(code) { status = code; return this; },
      json(value) { result = value; }, writeHead() {}, write() { return false; }, end() {},
    };
    const previous = promptLayers ? store?.getConfig() : undefined;
    if (promptLayers) {
      const config = 'config' in promptLayers ? promptLayers.config : promptLayers;
      c.handleSetPromptLayers({ body: { config } }, capture);
      if (status !== 200) return sendTtJson(res, status, result);
    }
    status = 500;
    try {
      c.handleSetPreferences({ body: validated.patch }, capture, { skipLegacyKeepAliveSync: true });
    } finally {
      if (status !== 200 && previous && store) {
        store.save(previous);
        c.applyPromptLayersConfig();
      }
    }
    if (status !== 200) return sendTtJson(res, status, result);
    const response = effective();
    rt.appliedConfigRevision = revision as string | number;
    sendTtJson(res, 200, response);
  } finally { rt.configApplying = false; }
}

export function handleConsole(host: TtBridgeHost, rt: ConsoleRuntime, instanceId: string,
  route: string, method: string, body: Record<string, unknown>, req: AcpModeRequestLike, res: ServerResponse) {
  const params = new URL(req.url ?? '/', 'http://localhost').searchParams;
  const c = rt.controller;
  switch (route) {
    case 'usage/delta': return delta(host, rt, instanceId, params, res);
    case 'prompts': return prompts(host, rt, params, res);
    case 'config/apply': return applyConfig(rt, body, res);
    case 'preferences': return c.handleSetPreferences(req, res);
    case 'keepalive-now': return c.handleKeepAliveNow(req, res);
    case 'prompt-layers': return method === 'GET' ? c.handleGetPromptLayers(req, res) : c.handleSetPromptLayers(req, res);
    case 'prompt-layers/chat-override': return c.handlePromptLayersChatOverride(req, res);
    case 'prompt-layers/trigger-tail': return c.handleTriggerTail(req, res);
    case 'prompt-layers/tool-prompts/sync': return c.handleSyncToolPrompts(req, res);
    case 'logs': return sendTtJson(res, 200, { ok: true, ...c.diagnosticLog.list({
      level: params.get('level') || 'all', limit: integer(params.get('limit'), 200),
    }) });
    case 'logs/clear': return sendTtJson(res, 200, {
      ok: true, cleared: c.diagnosticLog.clear(), debugEnabled: c.getDebugLogEnabled(),
    });
    case 'logs/debug':
      if (typeof body.enabled !== 'boolean') return sendTtJson(res, 400, {
        ok: false, error: 'invalid_debug', debugEnabled: c.getDebugLogEnabled(),
      });
      return sendTtJson(res, 200, { ok: true, debugEnabled: c.setDebugLogEnabled(body.enabled) });
    default: return rejectTt(res, 404, 'not_found');
  }
}
