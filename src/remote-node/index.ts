import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDefaultAcpLogger } from '../acp-driver/index.js';
import type { AcpLogger } from '../acp-driver/index.js';
import { writeJsonAtomicSync } from '../shared/atomic-fs.js';
import {
  REMOTE_NODE_DEFAULT_HOST,
  REMOTE_NODE_DEFAULT_PORT,
  encodeRemoteNodePairingUri,
} from '../shared/remote-node-protocol.js';
import { createRemoteNodeServer } from './server.js';
import type { RemoteNodeServerHandle } from './server.js';
import { readTtInstanceMetadata, rotateTtBridgeCredentials } from './tt-bridge.js';

export const REMOTE_NODE_CONFIG_FILE_NAME = 'node-config.json';
export const REMOTE_NODE_PAIR_META_FILE_NAME = 'node-pair-meta.json';

export interface RemoteNodeCliOptions {
  host: string;
  port: number;
  dataDir: string;
  appDataDir?: string;
  tlsCertPath?: string;
  tlsKeyPath?: string;
  printConfigPath: boolean;
  printPairing: boolean;
  savePairMeta: boolean;
  rotateTtTokens: boolean;
  publicEndpoint?: string;
  nodeName?: string;
  envSecret?: string;
}

export interface RemoteNodeConfigFile {
  version: 1;
  secret: string;
  createdAt: number;
}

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

export interface EnsureRemoteNodeConfigResult {
  configPath: string;
  secret: string;
  created: boolean;
}

function parsePort(raw: string | undefined, fallback: number): number {
  if (!raw) {
    return fallback;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`Invalid port value: "${raw}"`);
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    throw new Error(`Port out of range (0..65535): ${parsed}`);
  }
  return parsed;
}

export function parseRemoteNodeCliArgs(
  argv: string[],
  env: NodeJS.ProcessEnv = process.env,
): RemoteNodeCliOptions {
  let host = (env['AGY_REMOTE_NODE_HOST'] ?? '').trim() || REMOTE_NODE_DEFAULT_HOST;
  let port = parsePort(env['AGY_REMOTE_NODE_PORT'], REMOTE_NODE_DEFAULT_PORT);
  let dataDir =
    (env['AGY_REMOTE_NODE_DATA_DIR'] ?? '').trim() ||
    path.join(os.homedir(), '.agy-tavern-node');
  let appDataDir = (env['AGY_REMOTE_NODE_APP_DATA_DIR'] ?? '').trim() || undefined;
  let tlsCertPath = (env['AGY_REMOTE_NODE_TLS_CERT'] ?? '').trim() || undefined;
  let tlsKeyPath = (env['AGY_REMOTE_NODE_TLS_KEY'] ?? '').trim() || undefined;
  let printConfigPath = false;
  let printPairing = false;
  let savePairMeta = false;
  let rotateTtTokens = false;
  let publicEndpoint: string | undefined;
  let nodeName: string | undefined;
  const envSecret = (env['AGY_REMOTE_NODE_SECRET'] ?? '').trim() || undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--print-config-path') {
      printConfigPath = true;
      continue;
    }
    if (arg === '--print-pairing') {
      printPairing = true;
      continue;
    }
    if (arg === '--save-pair-meta') {
      savePairMeta = true;
      continue;
    }
    if (arg === '--rotate-tt-tokens') {
      rotateTtTokens = true;
      continue;
    }
    if (arg === '--tls-cert' && i + 1 < argv.length) {
      const next = argv[i + 1]?.trim();
      if (next) tlsCertPath = next;
      i += 1;
      continue;
    }
    if (arg?.startsWith('--tls-cert=')) {
      const val = arg.slice('--tls-cert='.length).trim();
      if (val) tlsCertPath = val;
      continue;
    }
    if (arg === '--tls-key' && i + 1 < argv.length) {
      const next = argv[i + 1]?.trim();
      if (next) tlsKeyPath = next;
      i += 1;
      continue;
    }
    if (arg?.startsWith('--tls-key=')) {
      const val = arg.slice('--tls-key='.length).trim();
      if (val) tlsKeyPath = val;
      continue;
    }
    if (arg === '--public-endpoint' && i + 1 < argv.length) {
      const next = argv[i + 1]?.trim();
      if (next) publicEndpoint = next;
      i += 1;
      continue;
    }
    if (arg?.startsWith('--public-endpoint=')) {
      const val = arg.slice('--public-endpoint='.length).trim();
      if (val) publicEndpoint = val;
      continue;
    }
    if ((arg === '--node-name' || arg === '--name') && i + 1 < argv.length) {
      const next = argv[i + 1]?.trim();
      if (next) nodeName = next;
      i += 1;
      continue;
    }
    if (arg?.startsWith('--node-name=')) {
      const val = arg.slice('--node-name='.length).trim();
      if (val) nodeName = val;
      continue;
    }
    if (arg?.startsWith('--name=')) {
      const val = arg.slice('--name='.length).trim();
      if (val) nodeName = val;
      continue;
    }
    if (arg === '--host' && i + 1 < argv.length) {
      const next = argv[i + 1]?.trim();
      if (next) host = next;
      i += 1;
      continue;
    }
    if (arg?.startsWith('--host=')) {
      const val = arg.slice('--host='.length).trim();
      if (val) host = val;
      continue;
    }
    if (arg === '--port' && i + 1 < argv.length) {
      port = parsePort(argv[i + 1], port);
      i += 1;
      continue;
    }
    if (arg?.startsWith('--port=')) {
      port = parsePort(arg.slice('--port='.length), port);
      continue;
    }
    if (arg === '--data-dir' && i + 1 < argv.length) {
      const next = argv[i + 1]?.trim();
      if (next) dataDir = next;
      i += 1;
      continue;
    }
    if (arg?.startsWith('--data-dir=')) {
      const val = arg.slice('--data-dir='.length).trim();
      if (val) dataDir = val;
      continue;
    }
    if (arg === '--app-data-dir' && i + 1 < argv.length) {
      const next = argv[i + 1]?.trim();
      if (next) appDataDir = next;
      i += 1;
      continue;
    }
    if (arg?.startsWith('--app-data-dir=')) {
      const val = arg.slice('--app-data-dir='.length).trim();
      if (val) appDataDir = val;
      continue;
    }
  }

  return {
    host,
    port,
    dataDir: path.resolve(dataDir),
    ...(appDataDir ? { appDataDir } : {}),
    ...(tlsCertPath ? { tlsCertPath } : {}),
    ...(tlsKeyPath ? { tlsKeyPath } : {}),
    printConfigPath,
    printPairing,
    savePairMeta,
    rotateTtTokens,
    ...(publicEndpoint ? { publicEndpoint } : {}),
    ...(nodeName ? { nodeName } : {}),
    ...(envSecret ? { envSecret } : {}),
  };
}

export function ensureRemoteNodeConfig(
  dataDir: string,
  envSecret?: string,
): EnsureRemoteNodeConfigResult {
  const resolvedDir = path.resolve(dataDir);
  const configPath = path.join(resolvedDir, REMOTE_NODE_CONFIG_FILE_NAME);

  const trimmedEnvSecret = typeof envSecret === 'string' ? envSecret.trim() : '';
  if (trimmedEnvSecret) {
    return {
      configPath,
      secret: trimmedEnvSecret,
      created: false,
    };
  }

  if (fs.existsSync(configPath)) {
    try {
      const raw = fs.readFileSync(configPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<RemoteNodeConfigFile>;
      if (typeof parsed.secret === 'string' && parsed.secret.trim().length >= 32) {
        return {
          configPath,
          secret: parsed.secret.trim(),
          created: false,
        };
      }
    } catch {
      // Fall through to regenerate clean config file
    }
  }

  const secret = crypto.randomBytes(32).toString('hex');
  const config: RemoteNodeConfigFile = {
    version: 1,
    secret,
    createdAt: Date.now(),
  };
  writeJsonAtomicSync(configPath, config, { mode: 0o600 });
  return {
    configPath,
    secret,
    created: true,
  };
}

export interface StartRemoteNodeCliResult {
  configPath: string;
  created: boolean;
  handle: RemoteNodeServerHandle | null;
}

function deriveFallbackPairingEndpoint(host: string, port: number, useTls: boolean): string {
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

function findNodeRepoRoot(): string | undefined {
  for (const start of [path.dirname(fileURLToPath(import.meta.url)), process.cwd()]) {
    for (let dir = start; ; dir = path.dirname(dir)) {
      if (fs.existsSync(path.join(dir, '.git'))) {
        if (fs.existsSync(path.join(dir, 'scripts', 'build.mjs')) &&
            fs.existsSync(path.join(dir, 'src', 'remote-node', 'index.ts'))) return dir;
        break;
      }
      if (dir === path.dirname(dir)) break;
    }
  }
  return undefined;
}

function readExistingRemoteNodeSecret(dataDir: string): string {
  const configPath = path.join(path.resolve(dataDir), REMOTE_NODE_CONFIG_FILE_NAME);
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Partial<RemoteNodeConfigFile>;
    if (typeof parsed.secret === 'string' && parsed.secret.trim().length >= 32) {
      return parsed.secret.trim();
    }
  } catch {
    // Missing or invalid config: rotation must not create or modify node-config.json.
  }
  return '';
}

export async function startRemoteNodeCli(
  argv: string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
  logger: AcpLogger = createDefaultAcpLogger(),
  options: { registerSignals?: boolean; stdoutWrite?: (line: string) => void } = {},
): Promise<StartRemoteNodeCliResult> {
  const cli = parseRemoteNodeCliArgs(argv, env);
  let config: EnsureRemoteNodeConfigResult | null = cli.rotateTtTokens
    ? null
    : ensureRemoteNodeConfig(cli.dataDir, cli.envSecret);
  const getConfig = (): EnsureRemoteNodeConfigResult =>
    (config ??= ensureRemoteNodeConfig(cli.dataDir, cli.envSecret));

  if (cli.savePairMeta) {
    const useTls = Boolean(cli.tlsCertPath || cli.tlsKeyPath);
    const savedEndpoint =
      cli.publicEndpoint || deriveFallbackPairingEndpoint(cli.host, cli.port, useTls);
    writeRemoteNodePairMeta(cli.dataDir, {
      publicEndpoint: savedEndpoint,
      ...(cli.nodeName && cli.nodeName.trim() ? { nodeName: cli.nodeName.trim() } : {}),
      bindHost: cli.host,
      port: cli.port,
      useTls,
      ...(cli.tlsCertPath ? { tlsCertPath: cli.tlsCertPath } : {}),
    });
    if (!cli.printPairing && !cli.printConfigPath && !cli.rotateTtTokens) {
      const resolved = getConfig();
      return {
        configPath: resolved.configPath,
        created: resolved.created,
        handle: null,
      };
    }
  }

  if (cli.rotateTtTokens) {
    const secretForRotation =
      (cli.envSecret ?? '').trim() || readExistingRemoteNodeSecret(cli.dataDir);
    const rotated = rotateTtBridgeCredentials(cli.dataDir, secretForRotation);
    const message = `tt-bridge credentials rotated (instanceId=${rotated.instanceId})`;
    if (cli.printPairing) {
      // Keep stdout pristine for the single pairing URI line; route the rotation
      // notice to stderr instead of stdoutWrite/console.log.
      process.stderr.write(`${message}\n`);
    } else {
      logger('info', message);
      if (options.stdoutWrite) {
        options.stdoutWrite(`${message}\n`);
      }
    }
    if (!cli.printPairing && !cli.printConfigPath) {
      return {
        configPath: path.join(path.resolve(cli.dataDir), REMOTE_NODE_CONFIG_FILE_NAME),
        created: false,
        handle: null,
      };
    }
  }

  if (cli.printPairing) {
    const resolved = getConfig();
    const pairMeta = readRemoteNodePairMeta(cli.dataDir);
    let effectiveCertPath = cli.tlsCertPath;
    if (!effectiveCertPath && pairMeta?.useTls === true) {
      if (pairMeta.tlsCertPath && fs.existsSync(pairMeta.tlsCertPath)) {
        effectiveCertPath = pairMeta.tlsCertPath;
      } else {
        const defaultCert = path.join(cli.dataDir, 'tls', 'cert.pem');
        if (fs.existsSync(defaultCert)) {
          effectiveCertPath = defaultCert;
        }
      }
    }
    let caPem: string | undefined;
    if (effectiveCertPath) {
      caPem = fs.readFileSync(effectiveCertPath, 'utf8');
    }
    const useTls = Boolean(effectiveCertPath || cli.tlsKeyPath || pairMeta?.useTls === true);
    const effectivePort =
      pairMeta?.port && cli.port === REMOTE_NODE_DEFAULT_PORT && !argv.some((a) => a === '--port' || a.startsWith('--port='))
        ? pairMeta.port
        : cli.port;
    const endpoint =
      cli.publicEndpoint ||
      pairMeta?.publicEndpoint ||
      deriveFallbackPairingEndpoint(cli.host, effectivePort, useTls);
    const name =
      (cli.nodeName && cli.nodeName.trim()) ||
      (pairMeta?.nodeName && pairMeta.nodeName.trim()) ||
      os.hostname().trim().slice(0, 48) ||
      'remote-node';
    const encoded = encodeRemoteNodePairingUri({
      name,
      endpoint,
      secret: resolved.secret,
      ...(caPem ? { caPem } : {}),
    });
    if (!encoded.ok) {
      throw new Error(encoded.message);
    }
    const writeOut = options.stdoutWrite ?? ((text: string) => process.stdout.write(text));
    writeOut(`${encoded.uri}\n`);
    return {
      configPath: resolved.configPath,
      created: resolved.created,
      handle: null,
    };
  }

  if (cli.printConfigPath) {
    const resolved = getConfig();
    logger('info', `configPath=${resolved.configPath}`);
    return {
      configPath: resolved.configPath,
      created: resolved.created,
      handle: null,
    };
  }

  const resolvedConfig = getConfig();
  const handle = createRemoteNodeServer({
    repoRoot: findNodeRepoRoot(),
    runtimeDistDir: env.AGY_REMOTE_NODE_RUNTIME_DIST_DIR?.trim(),
    updateDeps: { env },
    host: cli.host,
    port: cli.port,
    secret: resolvedConfig.secret,
    dataDir: cli.dataDir,
    ...(cli.appDataDir ? { appDataDir: cli.appDataDir } : {}),
    ...(cli.tlsCertPath ? { tlsCertPath: cli.tlsCertPath } : {}),
    ...(cli.tlsKeyPath ? { tlsKeyPath: cli.tlsKeyPath } : {}),
    logger,
  });

  const address = await handle.start();
  // Redaction red line: NEVER print or log config.secret!
  logger(
    'info',
    `agy-tavern-node listening on ${address.url} (config: ${resolvedConfig.configPath})`,
  );

  if (options.registerSignals !== false) {
    let shuttingDown = false;
    const shutdown = (): void => {
      if (shuttingDown) {
        return;
      }
      shuttingDown = true;
      logger('info', 'shutting down agy-tavern-node...');
      void handle.close().finally(() => {
        process.exit(0);
      });
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    if (typeof process.send === 'function') {
      process.on('message', (msg: unknown) => {
        if (msg && typeof msg === 'object' && (msg as { type?: unknown }).type === 'agy:shutdown') {
          shutdown();
        }
      });
    }
  }

  if (process.send && process.connected) {
    // The private channel identifies the listener before the first /tt/health
    // request lazily initializes the bridge credentials and instance ID.
    process.send({
      type: 'agy-node-ready',
      pid: process.pid,
      host: address.host,
      port: address.port,
      instanceId: readTtInstanceMetadata(cli.dataDir),
    });
  }

  return {
    configPath: resolvedConfig.configPath,
    created: resolvedConfig.created,
    handle,
  };
}

function isDirectMainEntry(): boolean {
  if (process.env['NODE_TEST_CONTEXT']) {
    return false;
  }
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  try {
    const selfPath = fs.realpathSync(fileURLToPath(import.meta.url));
    if (/\.test\.[cm]?[jt]s$/i.test(selfPath)) {
      return false;
    }
    const argvPath = fs.realpathSync(path.resolve(entry));
    return selfPath === argvPath;
  } catch {
    return false;
  }
}

if (isDirectMainEntry()) {
  void startRemoteNodeCli()
    .then((res) => {
      if (res.handle === null) {
        process.exit(0);
      }
    })
    .catch((err) => {
      const message = err instanceof Error ? err.message : 'Startup error';
      console.error(`[remote-node] ${message}`);
      process.exit(1);
    });
}
