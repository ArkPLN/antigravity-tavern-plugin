import { timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { normalizeAcpSessionId } from '../acp-driver/types.js';
import { writeJsonAtomicSync } from '../shared/atomic-fs.js';
import type { EmbeddedLocalNodeManager } from '../st-server-plugin/embedded-local-node.js';

export const SERVICE_RUNTIME_FILENAME = 'service-runtime.json';
export interface LocalNodeServiceRuntime {
  pid: number;
  instanceToken: string;
  protocolVersion: number;
  controlPort: number;
  internalPort: number;
  dataDir: string;
  startedAt: number;
  pluginVersion: string;
}

function readFile(dir: string, name: string) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); }
  catch { return null; }
}

// Only serialize the eight primitive discovery fields, even for untyped callers.
function validated(value: LocalNodeServiceRuntime): LocalNodeServiceRuntime | null {
  if (!value || typeof value !== 'object') return null;
  const { pid, instanceToken, protocolVersion, controlPort, internalPort, dataDir, startedAt, pluginVersion } = value;
  const fields = { pid, instanceToken, protocolVersion, controlPort, internalPort, dataDir, startedAt, pluginVersion };
  if (Object.keys(value).some(key => !Object.hasOwn(fields, key)) ||
      !Number.isInteger(pid) || pid <= 0 || !Number.isInteger(protocolVersion) || protocolVersion <= 0 ||
      ![controlPort, internalPort].every(p => Number.isInteger(p) && p > 0 && p <= 65535) ||
      !Number.isFinite(startedAt) || typeof instanceToken !== 'string' || !instanceToken ||
      typeof dataDir !== 'string' || !dataDir || typeof pluginVersion !== 'string') return null;
  return fields;
}

export function readServiceRuntime(dir: string): LocalNodeServiceRuntime | null {
  return validated(readFile(dir, SERVICE_RUNTIME_FILENAME));
}

export function writeServiceRuntimeAtomic(dir: string, runtime: LocalNodeServiceRuntime): void {
  const fields = validated(runtime);
  if (!fields) throw new Error('Invalid local node runtime metadata');
  writeJsonAtomicSync(path.join(dir, SERVICE_RUNTIME_FILENAME), fields, { mode: 0o600 });
}

export function removeServiceRuntimeIfOwned(dir: string, instanceToken: string): void {
  if (readServiceRuntime(dir)?.instanceToken === instanceToken) {
    fs.rmSync(path.join(dir, SERVICE_RUNTIME_FILENAME), { force: true });
  }
}

export function readLocalNodeInternalSecret(dir: string): string | null {
  const secret = readFile(dir, 'credentials.json')?.internalSecret;
  return typeof secret === 'string' && /^[a-f0-9]{64}$/.test(secret) ? secret : null;
}

interface ControlOptions {
  manager: EmbeddedLocalNodeManager;
  runtime: Omit<LocalNodeServiceRuntime, 'controlPort'>;
  internalSecret: string;
  onShutdown(): void | Promise<void>;
}

async function readBody(req: http.IncomingMessage): Promise<Record<string, unknown> | 400 | 413> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 256 * 1024) {
      req.resume();
      return 413;
    }
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString());
    return body && typeof body === 'object' && !Array.isArray(body) ? body : 400;
  } catch { return 400; }
}

export function createLocalNodeControlServer({ manager, runtime, internalSecret, onShutdown }: ControlOptions) {
  const host = '127.0.0.1';
  const expected = Buffer.from('Bearer ' + internalSecret);
  let port = 0;
  type Rotation = ReturnType<EmbeddedLocalNodeManager['rotateSharingSecret']>;
  const rotations = new Map<string, { expires: number; result: Rotation }>();
  function rotate(id?: string) {
    if (!id) return manager.rotateSharingSecret();
    const now = Date.now();
    for (const [key, entry] of rotations) if (entry.expires <= now) rotations.delete(key);
    const previous = rotations.get(id);
    if (previous) return previous.result;
    if (rotations.size >= 32) rotations.delete(rotations.keys().next().value!);
    const result = manager.rotateSharingSecret();
    rotations.set(id, { expires: now + 300_000, result });
    return result;
  }

  const server = http.createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    function send(status: number, value: unknown) {
      res.statusCode = status;
      res.end(JSON.stringify(value));
    }
    const token = Buffer.from(req.headers.authorization ?? '');
    if (token.length !== expected.length || !timingSafeEqual(token, expected)) {
      req.resume();
      return send(401, { ok: false, error: 'Unauthorized' });
    }
    async function dispatch() {
      const body = await readBody(req);
      if (typeof body === 'number') return send(body, { ok: false, error: 'Invalid request body' });
      const invalid = () => send(400, { ok: false, error: 'Invalid parameters' });
      switch (req.method + ' ' + req.url) {
        case 'GET /control/v1/hello':
          return send(200, { ok: true, ...runtime, controlPort: port, ownership: 'standalone' });
        case 'GET /control/v1/state':
          return send(200, { ok: true, displayName: manager.getDisplayName(),
            state: manager.getPublicState(), activity: manager.getActivity() });
        case 'GET /control/v1/activity':
          return send(200, { ok: true, activity: manager.getActivity() });
        case 'PUT /control/v1/config':
        case 'POST /control/v1/pairing/export':
        case 'POST /control/v1/pairing/rotate': {
          const id = body.requestId;
          if (id !== undefined && (typeof id !== 'string' || !id.trim() || id.length > 256)) return invalid();
          const result = req.method === 'PUT' ? await manager.updateConfig(body)
            : req.url === '/control/v1/pairing/export' ? manager.exportPairing() : await rotate(id);
          return send(result.ok ? 200 : result.statusCode, result);
        }
        case 'POST /control/v1/sessions/register': {
          const ids = body.sessionIds;
          if (!Array.isArray(ids) || !ids.every(id => normalizeAcpSessionId(id))) return invalid();
          try { manager.registerHostSessions(ids); }
          catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'REMOTE_NODE_SESSION_OWNERSHIP_CONFLICT') throw error;
            return send(409, { ok: false, errorCode: 'HOST_SESSION_CONFLICT', error: '会话归属冲突。' });
          }
          return send(200, { ok: true });
        }
        case 'GET /control/v1/quota':
          return send(200, { ok: true, quota: manager.getQuotaSnapshot() });
        case 'POST /control/v1/quota/refresh': {
          const { minIntervalMs } = body;
          if (minIntervalMs !== undefined && (typeof minIntervalMs !== 'number' || !Number.isFinite(minIntervalMs))) return invalid();
          return send(200, await manager.refreshOfficialQuota({
            bypassCooldown: Boolean(body.force ?? body.bypassCooldown), minIntervalMs,
          }));
        }
        case 'POST /control/v1/account/reset':
          await manager.resetAccount();
          return send(200, { ok: true });
        case 'POST /control/v1/internal/pause':
          return send(200, { ok: true, preserved: true });
        case 'POST /control/v1/shutdown': {
          const activity = manager.getActivity();
          if (body.force !== true && activity.busy) {
            return send(409, { ok: false, errorCode: 'NODE_BUSY',
              error: '本机节点当前有进行中的任务，请等待完成或使用强制停止。', activity });
          }
          res.once('finish', () => setImmediate(() => {
            Promise.resolve().then(onShutdown).catch(() => console.error('本机节点关闭失败。'));
          }));
          return send(200, { ok: true, stopping: true });
        }
        default: return send(404, { ok: false, error: 'Not found' });
      }
    }
    void dispatch().catch(() => send(500, { ok: false, error: 'Control request failed' }));
  });
  return {
    start(): Promise<{ host: string; port: number }> {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, host, () => {
          server.off('error', reject);
          port = (server.address() as import('node:net').AddressInfo).port;
          resolve({ host, port });
        });
      });
    },
    close(): Promise<void> {
      return new Promise(resolve => {
        server.close(() => { port = 0; resolve(); });
        server.closeAllConnections();
      });
    },
    getPort: () => port,
  };
}
