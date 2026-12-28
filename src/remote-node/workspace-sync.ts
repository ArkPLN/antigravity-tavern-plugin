import fs from 'node:fs';
import path from 'node:path';
import {
  ACP_AGENTS_MD_MAX_BYTES,
  ACP_MANAGED_SKILL_PREFIX,
  ACP_PROMPT_LIBRARY_DIR_NAME,
  ACP_SKILLS_DIR_NAME,
  ACP_AGENTS_DIR_NAME,
  clearTailDispatch,
  ensureAcpNarrativeWorkspace,
  writeTailDispatch,
} from '../acp-driver/index.js';
import { writeTextAtomicSync } from '../shared/atomic-fs.js';
import {
  canonicalizeAgentsMdForRemoteSync,
  materializeAgentsMdOnRemoteNode,
  normalizeClientInstanceId,
  validateManagedWorkspaceRelPath,
} from '../shared/remote-node-protocol.js';
import type {
  RemoteWorkspaceManifestEntry,
  RemoteWorkspaceSyncFile,
  RemoteWorkspaceSyncResponse,
} from '../shared/remote-node-protocol.js';
import { computeSha256Hex } from './auth-rate-limit.js';

export const DEFAULT_MAX_SYNC_PAYLOAD_BYTES = 8 * 1024 * 1024;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;

export class WorkspaceSyncError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  public constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.name = 'WorkspaceSyncError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface ClientWorkspacePaths {
  clientId: string;
  clientBaseDir: string;
  workspaceDir: string;
}

export interface SyncClientWorkspaceOptions {
  nodeDataDir: string;
  clientInstanceId: string;
  manifest: RemoteWorkspaceManifestEntry[];
  files: RemoteWorkspaceSyncFile[];
  maxTotalBytes?: number;
}

export function resolveClientWorkspacePaths(
  nodeDataDir: string,
  clientInstanceId: string,
): ClientWorkspacePaths {
  const clientId = clientInstanceId === 'default' ? 'default' : normalizeClientInstanceId(clientInstanceId);
  if (!clientId) {
    throw new WorkspaceSyncError(
      'REMOTE_NODE_INVALID_CLIENT_ID',
      'Invalid clientInstanceId.',
      400,
    );
  }
  const rootDir = path.resolve(nodeDataDir);
  const workspacesRoot = path.join(rootDir, 'workspaces');
  const clientBaseDir = path.join(workspacesRoot, clientId);
  const workspaceDir = path.join(clientBaseDir, 'acp-workspace');
  return { clientId, clientBaseDir, workspaceDir };
}

export function ensureClientWorkspace(
  nodeDataDir: string,
  clientInstanceId: string,
): ClientWorkspacePaths {
  const paths = resolveClientWorkspacePaths(nodeDataDir, clientInstanceId);
  const ensuredWorkspaceDir = ensureAcpNarrativeWorkspace(paths.clientBaseDir);
  return {
    ...paths,
    workspaceDir: ensuredWorkspaceDir,
  };
}

function isInsideRealRoot(realRoot: string, candidateReal: string): boolean {
  const rel = path.relative(realRoot, candidateReal);
  if (rel === '') {
    return true;
  }
  if (path.isAbsolute(rel)) {
    return false;
  }
  return rel !== '..' && !rel.startsWith('..' + path.sep);
}

function assertNoSymlinkEscape(realWorkspaceDir: string, relPosixPath: string): string {
  const segments = relPosixPath.split('/');
  let current = realWorkspaceDir;

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (!seg || seg === '.' || seg === '..') {
      throw new WorkspaceSyncError(
        'WORKSPACE_SYNC_INVALID_PATH',
        'Invalid managed workspace path.',
        400,
      );
    }
    const next = path.join(current, seg);
    if (fs.existsSync(next)) {
      const stat = fs.lstatSync(next);
      if (stat.isSymbolicLink()) {
        throw new WorkspaceSyncError(
          'WORKSPACE_SYNC_SYMLINK_ESCAPE',
          'Symbolic links are forbidden inside managed workspace paths.',
          400,
        );
      }
      const realNext = fs.realpathSync(next);
      if (!isInsideRealRoot(realWorkspaceDir, realNext)) {
        throw new WorkspaceSyncError(
          'WORKSPACE_SYNC_SYMLINK_ESCAPE',
          'Resolved path escapes isolated workspace directory.',
          400,
        );
      }
    }
    current = next;
  }

  return current;
}

function collectFilesRecursively(
  baseDir: string,
  relPrefix: string,
  out: Array<{ relPath: string; absPath: string }>,
): void {
  if (!fs.existsSync(baseDir)) {
    return;
  }
  const entries = fs.readdirSync(baseDir, { withFileTypes: true });
  for (const entry of entries) {
    const absPath = path.join(baseDir, entry.name);
    const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isSymbolicLink()) {
      continue;
    }
    if (entry.isDirectory()) {
      collectFilesRecursively(absPath, relPath, out);
    } else if (entry.isFile()) {
      out.push({ relPath, absPath });
    }
  }
}

function pruneEmptyDirs(dirPath: string, stopAtDir: string): void {
  if (!fs.existsSync(dirPath)) {
    return;
  }
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory() && !entry.isSymbolicLink()) {
      pruneEmptyDirs(path.join(dirPath, entry.name), stopAtDir);
    }
  }
  if (path.resolve(dirPath) === path.resolve(stopAtDir)) {
    return;
  }
  try {
    if (fs.readdirSync(dirPath).length === 0) {
      fs.rmdirSync(dirPath);
    }
  } catch {
    // Ignore concurrent or non-empty dir errors
  }
}

function collectExistingManagedFiles(
  workspaceDir: string,
): Array<{ relPath: string; absPath: string }> {
  const found: Array<{ relPath: string; absPath: string }> = [];

  const agentsMdPath = path.join(workspaceDir, 'AGENTS.md');
  if (fs.existsSync(agentsMdPath)) {
    const st = fs.lstatSync(agentsMdPath);
    if (st.isFile() && !st.isSymbolicLink()) {
      found.push({ relPath: 'AGENTS.md', absPath: agentsMdPath });
    }
  }

  const promptLibraryDir = path.join(workspaceDir, ACP_PROMPT_LIBRARY_DIR_NAME);
  collectFilesRecursively(promptLibraryDir, ACP_PROMPT_LIBRARY_DIR_NAME, found);

  const skillsDir = path.join(workspaceDir, ACP_AGENTS_DIR_NAME, ACP_SKILLS_DIR_NAME);
  if (fs.existsSync(skillsDir)) {
    const entries = fs.readdirSync(skillsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (
        entry.isDirectory() &&
        !entry.isSymbolicLink() &&
        entry.name.startsWith(ACP_MANAGED_SKILL_PREFIX)
      ) {
        collectFilesRecursively(
          path.join(skillsDir, entry.name),
          `${ACP_AGENTS_DIR_NAME}/${ACP_SKILLS_DIR_NAME}/${entry.name}`,
          found,
        );
      }
    }
  }

  return found;
}

function readCanonicalManagedFileSha256(
  realWorkspaceDir: string,
  relPath: string,
  absPath: string,
): string | null {
  try {
    const stat = fs.lstatSync(absPath);
    if (!stat.isFile() || stat.isSymbolicLink()) {
      return null;
    }
    const realTarget = fs.realpathSync(absPath);
    if (!isInsideRealRoot(realWorkspaceDir, realTarget)) {
      return null;
    }
    const rawContent = fs.readFileSync(realTarget, 'utf8');
    const canonicalContent =
      relPath === 'AGENTS.md'
        ? canonicalizeAgentsMdForRemoteSync(rawContent, realWorkspaceDir)
        : rawContent;
    return computeSha256Hex(canonicalContent).toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Fix 07: Compute the actual on-disk canonical workspace manifest hash for a client.
 * Returns `sha256('')` when the workspace directory or managed files do not exist.
 */
export function computeClientWorkspaceManifestHash(
  nodeDataDir: string,
  clientInstanceId: string,
): string {
  const { workspaceDir } = resolveClientWorkspacePaths(nodeDataDir, clientInstanceId);
  if (!fs.existsSync(workspaceDir)) {
    return computeSha256Hex('');
  }
  let realWorkspaceDir: string;
  try {
    realWorkspaceDir = fs.realpathSync(workspaceDir);
  } catch {
    return computeSha256Hex('');
  }
  const existing = collectExistingManagedFiles(realWorkspaceDir);
  const verifiedEntries: Array<{ path: string; sha256: string }> = [];
  for (const item of existing) {
    const validRel = validateManagedWorkspaceRelPath(item.relPath);
    if (!validRel) continue;
    const sha256 = readCanonicalManagedFileSha256(realWorkspaceDir, validRel, item.absPath);
    if (sha256) {
      verifiedEntries.push({ path: validRel, sha256 });
    }
  }
  verifiedEntries.sort((a, b) => a.path.localeCompare(b.path));
  const lines = verifiedEntries.map((entry) => `${entry.path}:${entry.sha256}`).join('\n');
  return computeSha256Hex(lines);
}

export function syncClientWorkspace(
  options: SyncClientWorkspaceOptions,
): RemoteWorkspaceSyncResponse {
  const maxTotalBytes =
    typeof options.maxTotalBytes === 'number' &&
    Number.isFinite(options.maxTotalBytes) &&
    options.maxTotalBytes > 0
      ? Math.trunc(options.maxTotalBytes)
      : DEFAULT_MAX_SYNC_PAYLOAD_BYTES;

  if (!Array.isArray(options.manifest) || !Array.isArray(options.files)) {
    throw new WorkspaceSyncError(
      'WORKSPACE_SYNC_INVALID_PAYLOAD',
      'manifest and files must be arrays.',
      400,
    );
  }

  const manifestMap = new Map<string, RemoteWorkspaceManifestEntry>();
  for (const entry of options.manifest) {
    if (!entry || typeof entry !== 'object') {
      throw new WorkspaceSyncError(
        'WORKSPACE_SYNC_INVALID_MANIFEST',
        'Invalid manifest entry.',
        400,
      );
    }
    const validPath = validateManagedWorkspaceRelPath(entry.path);
    if (!validPath) {
      throw new WorkspaceSyncError(
        'WORKSPACE_SYNC_INVALID_PATH',
        'Managed workspace path is not allowed.',
        400,
      );
    }
    if (typeof entry.sha256 !== 'string' || !SHA256_HEX_RE.test(entry.sha256)) {
      throw new WorkspaceSyncError(
        'WORKSPACE_SYNC_INVALID_MANIFEST',
        'Invalid manifest sha256 digest.',
        400,
      );
    }
    if (
      typeof entry.bytes !== 'number' ||
      !Number.isInteger(entry.bytes) ||
      entry.bytes < 0
    ) {
      throw new WorkspaceSyncError(
        'WORKSPACE_SYNC_INVALID_MANIFEST',
        'Invalid manifest byte size.',
        400,
      );
    }
    if (validPath === 'AGENTS.md' && entry.bytes > ACP_AGENTS_MD_MAX_BYTES) {
      throw new WorkspaceSyncError(
        'WORKSPACE_SYNC_AGENTS_TOO_LARGE',
        `AGENTS.md exceeds maximum allowed size (${ACP_AGENTS_MD_MAX_BYTES} bytes).`,
        413,
      );
    }
    manifestMap.set(validPath, {
      path: validPath,
      sha256: entry.sha256.toLowerCase(),
      bytes: entry.bytes,
    });
  }

  const normalizedFiles: Array<{ path: string; content: string; bytes: number }> = [];
  let totalPayloadBytes = 0;

  for (const file of options.files) {
    if (!file || typeof file !== 'object' || typeof file.content !== 'string') {
      throw new WorkspaceSyncError(
        'WORKSPACE_SYNC_INVALID_FILE',
        'Invalid sync file entry.',
        400,
      );
    }
    const validPath = validateManagedWorkspaceRelPath(file.path);
    if (!validPath) {
      throw new WorkspaceSyncError(
        'WORKSPACE_SYNC_INVALID_PATH',
        'Managed workspace file path is not allowed.',
        400,
      );
    }
    const bytes = Buffer.byteLength(file.content, 'utf8');
    if (validPath === 'AGENTS.md' && bytes > ACP_AGENTS_MD_MAX_BYTES) {
      throw new WorkspaceSyncError(
        'WORKSPACE_SYNC_AGENTS_TOO_LARGE',
        `AGENTS.md exceeds maximum allowed size (${ACP_AGENTS_MD_MAX_BYTES} bytes).`,
        413,
      );
    }
    totalPayloadBytes += bytes;
    if (totalPayloadBytes > maxTotalBytes) {
      throw new WorkspaceSyncError(
        'WORKSPACE_SYNC_PAYLOAD_TOO_LARGE',
        `Workspace sync payload exceeds maximum allowed size (${maxTotalBytes} bytes).`,
        413,
      );
    }
    const manifestEntry = manifestMap.get(validPath);
    if (!manifestEntry) {
      throw new WorkspaceSyncError(
        'WORKSPACE_SYNC_SHA256_MISMATCH',
        `Managed workspace file "${validPath}" is missing from manifest.`,
        400,
      );
    }
    const actualSha256 = computeSha256Hex(file.content).toLowerCase();
    if (actualSha256 !== manifestEntry.sha256) {
      throw new WorkspaceSyncError(
        'WORKSPACE_SYNC_SHA256_MISMATCH',
        `SHA-256 digest mismatch for managed workspace file "${validPath}".`,
        400,
      );
    }
    normalizedFiles.push({ path: validPath, content: file.content, bytes });
  }

  const { clientBaseDir, workspaceDir } = ensureClientWorkspace(
    options.nodeDataDir,
    options.clientInstanceId,
  );
  const realWorkspaceDir = fs.realpathSync(workspaceDir);

  let writtenCount = 0;
  for (const file of normalizedFiles) {
    const targetPath = assertNoSymlinkEscape(realWorkspaceDir, file.path);
    const contentToWrite =
      file.path === 'AGENTS.md'
        ? materializeAgentsMdOnRemoteNode(file.content, realWorkspaceDir, path.sep)
        : file.content;
    writeTextAtomicSync(targetPath, contentToWrite);
    writtenCount += 1;
  }

  let deletedCount = 0;
  const existingManaged = collectExistingManagedFiles(realWorkspaceDir);
  for (const item of existingManaged) {
    if (!manifestMap.has(item.relPath)) {
      try {
        fs.rmSync(item.absPath, { force: true });
        deletedCount += 1;
      } catch {
        // Ignore removal races
      }
    }
  }

  const promptLibraryDir = path.join(realWorkspaceDir, ACP_PROMPT_LIBRARY_DIR_NAME);
  if (fs.existsSync(promptLibraryDir)) {
    pruneEmptyDirs(promptLibraryDir, promptLibraryDir);
  }
  const skillsDir = path.join(realWorkspaceDir, ACP_AGENTS_DIR_NAME, ACP_SKILLS_DIR_NAME);
  if (fs.existsSync(skillsDir)) {
    const entries = fs.readdirSync(skillsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (
        entry.isDirectory() &&
        !entry.isSymbolicLink() &&
        entry.name.startsWith(ACP_MANAGED_SKILL_PREFIX)
      ) {
        const skillDir = path.join(skillsDir, entry.name);
        pruneEmptyDirs(skillDir, skillsDir);
      }
    }
  }

  // Re-ensure narrative workspace guardrails are fresh and intact.
  ensureAcpNarrativeWorkspace(clientBaseDir);

  // Fix 07: Verify every manifest entry on remote disk (existence, non-symlink, canonical SHA-256).
  // Compute workspaceManifestHash strictly from actual on-disk verified state.
  const sortedEntries = [...manifestMap.values()].sort((a, b) => a.path.localeCompare(b.path));
  const actualDiskLines: string[] = [];
  const missingPaths: string[] = [];
  for (const entry of sortedEntries) {
    let targetPath: string;
    try {
      targetPath = assertNoSymlinkEscape(realWorkspaceDir, entry.path);
    } catch {
      missingPaths.push(entry.path);
      continue;
    }
    const diskSha256 = readCanonicalManagedFileSha256(realWorkspaceDir, entry.path, targetPath);
    if (diskSha256 !== null) {
      actualDiskLines.push(`${entry.path}:${diskSha256}`);
    }
    if (diskSha256 !== entry.sha256) {
      missingPaths.push(entry.path);
    }
  }
  const workspaceManifestHash = computeSha256Hex(actualDiskLines.join('\n'));

  return {
    ok: true,
    workspaceManifestHash,
    writtenCount,
    deletedCount,
    ...(missingPaths.length > 0 ? { incomplete: true, missingPaths } : {}),
  };
}

export async function withClientTailDispatch<T>(
  workspaceDir: string,
  sessionId: string,
  tailDispatchText: string | undefined,
  fn: () => Promise<T>,
): Promise<T> {
  const hasTail =
    typeof tailDispatchText === 'string' && tailDispatchText.trim().length > 0;
  if (hasTail) {
    writeTailDispatch(workspaceDir, sessionId, tailDispatchText);
  }
  try {
    return await fn();
  } finally {
    if (hasTail) {
      try {
        clearTailDispatch(workspaceDir, sessionId);
      } catch {
        // Never mask primary turn outcome
      }
    }
  }
}
