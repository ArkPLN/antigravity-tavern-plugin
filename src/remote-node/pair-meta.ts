import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeJsonAtomicSync } from '../shared/atomic-fs.js';
import {
  REMOTE_NODE_DEFAULT_HOST,
  classifyEndpointSecurity,
  encodeRemoteNodePairingUri,
} from '../shared/remote-node-protocol.js';

export { isPublicHttpEndpoint as isPublicPlaintextHttpEndpoint } from '../shared/remote-node-protocol.js';

export function normalizePairingEndpoint(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const sec = classifyEndpointSecurity(trimmed);
  if (!sec.ok || sec.category === 'public_http') return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return null;
    const pathname = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.protocol}//${parsed.host}${pathname}`;
  } catch {
    return null;
  }
}

export const REMOTE_NODE_PAIR_META_FILE_NAME = 'node-pair-meta.json';

export interface RemoteNodePairMeta {
  version: 1;
  publicEndpoint?: string;
  nodeName?: string;
  bindHost?: string;
  port?: number;
  useTls?: boolean;
  tlsCertPath?: string;
  updatedAt?: number;
}

export function isLoopbackBindHost(host: string): boolean {
  const normalized = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return (
    normalized === '127.0.0.1' ||
    normalized === 'localhost' ||
    normalized === '::1' ||
    normalized.startsWith('127.')
  );
}

export function deriveFallbackPairingEndpoint(host: string, port: number, useTls: boolean): string {
  const scheme = useTls ? 'https' : 'http';
  const trimmedHost = host.trim() || REMOTE_NODE_DEFAULT_HOST;
  const connectHost =
    trimmedHost === '0.0.0.0' || trimmedHost === '::' ? '127.0.0.1' : trimmedHost;
  const formattedHost =
    connectHost.includes(':') && !connectHost.startsWith('[')
      ? `[${connectHost}]`
      : connectHost;
  return `${scheme}://${formattedHost}:${port}`;
}

export function readRemoteNodePairMeta(dataDir: string): RemoteNodePairMeta | null {
  const resolvedDir = path.resolve(dataDir);
  const metaPath = path.join(resolvedDir, REMOTE_NODE_PAIR_META_FILE_NAME);
  if (!fs.existsSync(metaPath)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(metaPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<RemoteNodePairMeta>;
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    return {
      version: 1,
      ...(typeof parsed.publicEndpoint === 'string' && parsed.publicEndpoint.trim()
        ? { publicEndpoint: parsed.publicEndpoint.trim() }
        : {}),
      ...(typeof parsed.nodeName === 'string' && parsed.nodeName.trim()
        ? { nodeName: parsed.nodeName.trim() }
        : {}),
      ...(typeof parsed.bindHost === 'string' && parsed.bindHost.trim()
        ? { bindHost: parsed.bindHost.trim() }
        : {}),
      ...(typeof parsed.port === 'number' && Number.isInteger(parsed.port) && parsed.port > 0
        ? { port: parsed.port }
        : {}),
      ...(typeof parsed.useTls === 'boolean' ? { useTls: parsed.useTls } : {}),
      ...(typeof parsed.tlsCertPath === 'string' && parsed.tlsCertPath.trim()
        ? { tlsCertPath: parsed.tlsCertPath.trim() }
        : {}),
      ...(typeof parsed.updatedAt === 'number' ? { updatedAt: parsed.updatedAt } : {}),
    };
  } catch {
    return null;
  }
}

export function writeRemoteNodePairMeta(
  dataDir: string,
  meta: Omit<RemoteNodePairMeta, 'version' | 'updatedAt'>,
): string {
  const resolvedDir = path.resolve(dataDir);
  const metaPath = path.join(resolvedDir, REMOTE_NODE_PAIR_META_FILE_NAME);
  const payload: RemoteNodePairMeta = {
    version: 1,
    ...(meta.publicEndpoint ? { publicEndpoint: meta.publicEndpoint } : {}),
    ...(meta.nodeName ? { nodeName: meta.nodeName } : {}),
    ...(meta.bindHost ? { bindHost: meta.bindHost } : {}),
    ...(typeof meta.port === 'number' && meta.port > 0 ? { port: meta.port } : {}),
    ...(typeof meta.useTls === 'boolean' ? { useTls: meta.useTls } : {}),
    ...(meta.tlsCertPath ? { tlsCertPath: meta.tlsCertPath } : {}),
    updatedAt: Date.now(),
  };
  writeJsonAtomicSync(metaPath, payload, { mode: 0o600 });
  return metaPath;
}

export interface BuildRemoteNodePairingExportOptions {
  dataDir: string;
  secret: string;
  bindHost: string;
  port: number;
  useTls: boolean;
  tlsCert?: string;
  tlsCertPath?: string;
  overrideName?: string;
  overrideEndpoint?: string;
}

export interface RemoteNodePairingExportResult {
  pairingUri: string;
  hasCaPem: boolean;
  endpoint: string;
  name: string;
  loopbackOnly: boolean;
}

function isLoopbackEndpoint(endpoint: string): boolean {
  try {
    const parsed = new URL(endpoint);
    return isLoopbackBindHost(parsed.hostname);
  } catch {
    return false;
  }
}

export function buildRemoteNodePairingExport(
  options: BuildRemoteNodePairingExportOptions,
): RemoteNodePairingExportResult {
  const pairMeta = readRemoteNodePairMeta(options.dataDir);
  let caPem: string | undefined;
  if (typeof options.tlsCert === 'string' && options.tlsCert.trim()) {
    caPem = options.tlsCert.trim();
  } else {
    let effectiveCertPath = options.tlsCertPath;
    if (!effectiveCertPath && (options.useTls || pairMeta?.useTls === true)) {
      if (pairMeta?.tlsCertPath && fs.existsSync(pairMeta.tlsCertPath)) {
        effectiveCertPath = pairMeta.tlsCertPath;
      } else {
        const defaultCert = path.join(path.resolve(options.dataDir), 'tls', 'cert.pem');
        if (fs.existsSync(defaultCert)) {
          effectiveCertPath = defaultCert;
        }
      }
    }
    if (effectiveCertPath && fs.existsSync(effectiveCertPath)) {
      caPem = fs.readFileSync(effectiveCertPath, 'utf8');
    }
  }

  const useTls = Boolean(options.useTls || caPem || pairMeta?.useTls === true);
  const rawOverrideEndpoint =
    typeof options.overrideEndpoint === 'string' ? options.overrideEndpoint.trim() : '';
  const override = normalizePairingEndpoint(rawOverrideEndpoint);
  const published = normalizePairingEndpoint(pairMeta?.publicEndpoint);
  const fallback = deriveFallbackPairingEndpoint(options.bindHost, options.port, useTls);
  const endpoint = isLoopbackBindHost(options.bindHost)
    ? [override, published].find(url => url && isLoopbackEndpoint(url)) || fallback
    : override && isLoopbackEndpoint(override) && published && !isLoopbackEndpoint(published)
      ? published
      : override || published || fallback;

  const rawOverrideName =
    typeof options.overrideName === 'string' ? options.overrideName.trim().slice(0, 48) : '';
  const name =
    rawOverrideName ||
    (pairMeta?.nodeName && pairMeta.nodeName.trim().slice(0, 48)) ||
    os.hostname().trim().slice(0, 48) ||
    'remote-node';

  const encoded = encodeRemoteNodePairingUri({
    name,
    endpoint,
    secret: options.secret,
    ...(caPem ? { caPem } : {}),
  });
  if (!encoded.ok) {
    throw new Error(encoded.message);
  }

  const loopbackOnly = isLoopbackBindHost(options.bindHost) || isLoopbackEndpoint(endpoint);
  return {
    pairingUri: encoded.uri,
    hasCaPem: Boolean(caPem),
    endpoint,
    name,
    loopbackOnly,
  };
}
