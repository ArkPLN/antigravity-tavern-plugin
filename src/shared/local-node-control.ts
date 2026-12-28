import type { AcpQuotaRefreshResponse, OfficialQuotaSnapshot } from './protocol.js';

export type LocalNodeOwnership = 'embedded' | 'attached';
export type LocalNodeHostKind = 'st' | 'standalone';

export interface EmbeddedLocalNodeConfig {
  version: 1;
  name: string;
  note: string;
  sharingEnabled: boolean;
  bindMode: 'loopback' | 'all' | 'interface';
  bindHost: string;
  port: number;
  publicEndpoint: string;
  updatedAt: number;
}

export type EmbeddedLocalNodePatch = Partial<Omit<EmbeddedLocalNodeConfig, 'version' | 'updatedAt'>>;

export interface LocalNodeAddressCandidate {
  address: string;
  kind: 'lan' | 'vpn' | 'private' | 'docker';
  label: string;
  recommended: boolean;
}

export interface LocalNodePublicState {
  config: EmbeddedLocalNodeConfig;
  sharingActive: boolean;
  listeningHost: string;
  listeningPort: number;
  effectiveEndpoint: string;
  lastError: string;
  candidates: LocalNodeAddressCandidate[];
  isDocker: boolean;
  ownership?: LocalNodeOwnership;
  serviceAvailable?: boolean;
}

export interface LocalNodeActivity {
  activeTurns: number;
  activeTtTurns: number;
  activeOperations: number;
  maintenance: boolean;
  busy: boolean;
}

/** Host credentials. Never include this target in a UI response. */
export interface LocalNodeInternalTarget {
  url: string;
  host: string;
  port: number;
  secret: string;
}

interface LocalNodeFailure {
  ok: false;
  statusCode: number;
  errorCode: string;
  error: string;
}

export type LocalNodeUpdateConfigResult = LocalNodeFailure | { ok: true; state: LocalNodePublicState };
export type LocalNodeRotateSecretResult = LocalNodeUpdateConfigResult;
export type LocalNodePairingExportResult = LocalNodeFailure | {
  ok: true;
  pairingUri: string;
  hasCaPem: boolean;
  endpoint: string;
  name: string;
  loopbackOnly: boolean;
};

export interface LocalNodeControl {
  readonly ownership: LocalNodeOwnership;
  getLocalDisplayName(): string;
  getCachedState(): LocalNodePublicState;
  getPublicState(): Promise<LocalNodePublicState>;
  getActivity(): LocalNodeActivity;
  refreshActivity?(): Promise<LocalNodeActivity>;
  updateConfig(patch: EmbeddedLocalNodePatch): Promise<LocalNodeUpdateConfigResult>;
  exportPairing(): Promise<LocalNodePairingExportResult>;
  rotateSharingSecret(requestId?: string): Promise<LocalNodeRotateSecretResult>;
  getInternalTarget(): Promise<LocalNodeInternalTarget>;
  registerHostSessions(ids: readonly string[]): Promise<void>;
  refreshOfficialQuota(options?: { force?: boolean; reason?: string; bypassCooldown?: boolean; minIntervalMs?: number }): Promise<AcpQuotaRefreshResponse>;
  getQuotaSnapshot(): OfficialQuotaSnapshot | null;
  resetAccount(): Promise<void>;
  pauseInternal(): Promise<void>;
  stopInternal(): Promise<void>;
  close(): Promise<void>;
}
