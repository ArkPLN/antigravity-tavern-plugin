import fs from 'node:fs';
import path from 'node:path';
import { writeJsonAtomicSync } from '../shared/atomic-fs.js';
import { normalizeAcpSessionId } from '../acp-driver/index.js';
import { isTtClientId } from './tt-auth.js';

export const LEGACY_CLIENT = '__legacy__';
export type TtOwner = { kind: 'tt'; clientId: string };
export type SessionOwner = { kind: 'node'; clientId: string } | TtOwner;

function optional<T>(read: () => T, fallback: T): T {
  try { return read(); } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return fallback;
    throw err;
  }
}

export function clientDirectory(root: string, id: string): string {
  if (id === LEGACY_CLIENT) return root;
  if (!isTtClientId(id)) throw new Error('Invalid client ID');
  const base = path.resolve(root, 'clients');
  const dir = path.resolve(base, id);
  if (path.dirname(dir) !== base) throw new Error('Invalid client path');
  for (const file of [base, dir]) {
    if (optional(() => fs.lstatSync(file).isSymbolicLink(), false)) throw new Error('Client link');
  }
  return dir;
}

const noIds: string[] = [];

function values(value: unknown): unknown[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Bad TT store');
  return Object.values(value);
}

function readIds(file: string, history: boolean): string[] {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (history) {
    if (!Array.isArray(data)) throw new Error('Bad TT history');
    return data;
  }
  values(data);
  const buckets = data.sessionsByNode === undefined ? [] : values(data.sessionsByNode);
  if (data.sessions !== undefined) buckets.push(data.sessions);
  if (!buckets.length && !data.sessionsByNode) throw new Error('Bad TT sessions');
  return buckets.flatMap(values).map(row => (row as {sessionId: string}).sessionId);
}

// The session manager replaces bindings on fresh-session. Keep a separate durable
// history so old transcripts remain private after close, eviction and restart.
export class TtOwnershipIndex {
  readonly corruptedClients = new Set<string>();
  private cache = new Map<string, { signature: string; ids: string[] }>();
  private owners = new Map<string, { id: string; clientId: string }>();
  private sources = new Map<string, string[]>();
  constructor(private root: string) {}

  private ids(dir: string, history: boolean): string[] {
    const file = path.join(dir, history ? 'tt-session-history.json' : 'acp-sessions.json');
    const stat = optional(() => fs.statSync(file, { bigint: true }), null);
    if (!stat) {
      this.cache.delete(file);
      return noIds;
    }
    const signature = [stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join('/');
    const cached = this.cache.get(file);
    if (cached?.signature === signature) return cached.ids;
    const ids = readIds(file, history);
    if (ids.some(id => typeof id !== 'string' || !normalizeAcpSessionId(id))) throw new Error('Bad TT session ID');
    this.cache.set(file, { signature, ids });
    return ids;
  }

  refresh() {
    const base = path.join(this.root, 'clients');
    if (optional(() => fs.lstatSync(base).isSymbolicLink(), false)) throw new Error('Clients link');
    const clients = optional(() => fs.readdirSync(base), []).filter(isTtClientId);
    const sources = new Map<string, string[]>();
    const corrupted = new Set<string>();
    for (const clientId of [LEGACY_CLIENT, ...clients]) {
      for (const history of [false, true]) {
        const name = clientId + (history ? '/history' : '');
        try {
          sources.set(name, this.ids(clientDirectory(this.root, clientId), history));
        } catch {
          // Preserve the last good bindings and still index the sibling file.
          if (!this.corruptedClients.has(clientId) && !corrupted.has(clientId)) {
            console.warn('TT session store unavailable for client', clientId);
          }
          corrupted.add(clientId);
          sources.set(name, this.sources.get(name) ?? noIds);
        }
      }
    }
    this.corruptedClients.clear();
    for (const id of corrupted) this.corruptedClients.add(id);
    if (this.sources.size === sources.size &&
      [...sources].every(([name, ids]) => this.sources.get(name) === ids)) return this.owners;
    const next = new Map<string, { id: string; clientId: string }>();
    for (const [name, ids] of sources) {
      const clientId = name.split('/')[0]!;
      for (const id of ids) {
        const key = id.trim().toLowerCase();
        const existing = next.get(key);
        if (existing && existing.clientId !== clientId) {
          // No client can claim an ambiguous ID.
          next.set(key, { id: existing.id, clientId: '' });
          continue;
        }
        next.set(key, { id: id.trim(), clientId });
      }
    }
    this.sources = sources;
    this.owners = next;
    return this.owners;
  }

  remember(clientId: string, ids: readonly string[]) {
    const dir = clientDirectory(this.root, clientId);
    const history = this.ids(dir, true);
    if (ids.length === 1 && history.includes(ids[0]!)) return;
    const merged = new Set(history);
    for (const id of ids) merged.add(id);
    if (merged.size === history.length) return;
    const file = path.join(dir, 'tt-session-history.json');
    writeJsonAtomicSync(file, [...merged], { mode: 0o600 });
    this.cache.delete(file);
  }
}
