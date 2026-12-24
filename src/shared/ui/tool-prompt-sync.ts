import {
  type ToolPromptSyncClient,
} from './acp-types.js';
import {
  getEnabledToolPrompts,
  type AcpPromptLayersApiPayload,
  type PromptLayersScope,
  type ToolPromptItem,
} from '../prompt-layers.js';

/** 纯 JS 双 32 位 FNV-1a 哈希（对宏展开后的精确正文去重，保留空白与换行）。 */
export function hashToolPromptExpandedContent(content: string): string {
  const text = typeof content === 'string' ? content : '';
  const prime = 0x01000193;
  let h1 = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h1 ^= text.charCodeAt(i);
    h1 = Math.imul(h1, prime) >>> 0;
  }
  let h2 = 0x9e3779b9;
  for (let i = text.length - 1; i >= 0; i -= 1) {
    h2 ^= text.charCodeAt(i);
    h2 = Math.imul(h2, prime) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

/** 临发包宏展开同步的内存状态（按会话缓存模板 + 哈希去重）。 */
export interface ToolPromptMacroSyncState {
  hydratedChatKey: string | null;
  effectiveScope: PromptLayersScope;
  effectiveChatKey: string;
  enabledItems: ToolPromptItem[];
  lastSyncedHashes: Map<string, string>;
}

/** 创建空的临发包宏同步状态。 */
export function createToolPromptMacroSyncState(): ToolPromptMacroSyncState {
  return {
    hydratedChatKey: null,
    effectiveScope: 'global',
    effectiveChatKey: '',
    enabledItems: [],
    lastSyncedHashes: new Map<string, string>(),
  };
}

/** 控制台加载 / 保存 / 切换覆盖后刷新本地工具提示词模板缓存。 */
export function updateToolPromptMacroSyncCache(
  state: ToolPromptMacroSyncState,
  payload: AcpPromptLayersApiPayload | null | undefined,
): void {
  if (!payload || !payload.config) return;
  const isChatOverride =
    payload.scope === 'chat' &&
    payload.hasOverride === true &&
    typeof payload.chatKey === 'string' &&
    payload.chatKey.trim().length > 0;
  const nextScope: PromptLayersScope = isChatOverride ? 'chat' : 'global';
  const nextChatKey = isChatOverride ? payload.chatKey!.trim() : '';
  const nextEnabled = getEnabledToolPrompts(payload.config.toolPrompts);

  // 保存或切换后，重置本作用域哈希缓存中已变化/不存在的条目，确保下次发消息能重新核对。
  const scopePrefix = nextScope === 'chat' ? 'chat:' + nextChatKey + ':' : 'global:';
  for (const key of Array.from(state.lastSyncedHashes.keys())) {
    if (key.startsWith(scopePrefix)) {
      state.lastSyncedHashes.delete(key);
    }
  }
  state.hydratedChatKey =
    payload.scope === 'chat' && typeof payload.chatKey === 'string'
      ? payload.chatKey.trim()
      : '';
  state.effectiveScope = nextScope;
  state.effectiveChatKey = nextChatKey;
  state.enabledItems = nextEnabled.map((item) => ({ ...item }));
}


/**
 * 在 `CHAT_COMPLETION_SETTINGS_READY` 中按需展开工具提示词宏并哈希去重同步到服务端。
 *
 * 红线：
 * - 无启用条目时 0 网络请求；
 * - 展开结果哈希未变时 0 网络请求、0 磁盘写入；
 * - 任何失败一律静默降级，绝不阻塞正常发言，绝不输出提示词正文。
 */
export async function syncToolPromptsBeforeSend(options: {
  chatKey: string;
  client: ToolPromptSyncClient;
  substituteParams?: (text: string) => string;
  state: ToolPromptMacroSyncState;
}): Promise<{ syncedCount: number; skipped: boolean }> {
  const { client, state } = options;
  const hashes = state.lastSyncedHashes;
  const chatKey = typeof options.chatKey === 'string' ? options.chatKey.trim() : '';
  try {
    if (state.hydratedChatKey !== chatKey) {
      const payload = await client.fetchPromptLayers(
        chatKey ? { scope: 'chat', chatKey } : undefined,
      );
      if (hashes !== state.lastSyncedHashes) return { syncedCount: 0, skipped: true };
      const isChatOverride =
        payload.scope === 'chat' &&
        payload.hasOverride === true &&
        typeof payload.chatKey === 'string' &&
        payload.chatKey.trim().length > 0;
      state.hydratedChatKey = chatKey;
      state.effectiveScope = isChatOverride ? 'chat' : 'global';
      state.effectiveChatKey = isChatOverride ? payload.chatKey!.trim() : '';
      state.enabledItems = getEnabledToolPrompts(payload.config.toolPrompts).map((item) => ({
        ...item,
      }));
    }

    if (state.enabledItems.length === 0) {
      return { syncedCount: 0, skipped: true };
    }

    const effectiveSyncChatKey = state.effectiveChatKey || chatKey;
    const scopePrefix =
      state.effectiveScope === 'chat' && effectiveSyncChatKey
        ? 'chat:' + effectiveSyncChatKey + ':'
        : effectiveSyncChatKey
          ? 'global:' + effectiveSyncChatKey + ':'
          : 'global:';

    const changedItems: Array<{ id: string; content: string }> = [];
    const pendingHashes: Array<[string, string]> = [];

    for (const item of state.enabledItems) {
      let expanded = item.content;
      if (typeof options.substituteParams === 'function') {
        try {
          expanded = options.substituteParams(item.content);
        } catch {
          expanded = item.content;
        }
      }
      if (typeof expanded !== 'string' || expanded.trim().length === 0) {
        expanded = item.content;
      }
      const hashKey = scopePrefix + item.id;
      const nextHash = hashToolPromptExpandedContent(expanded);
      if (state.lastSyncedHashes.get(hashKey) === nextHash) {
        continue;
      }
      changedItems.push({ id: item.id, content: expanded });
      pendingHashes.push([hashKey, nextHash]);
    }

    if (changedItems.length === 0) {
      return { syncedCount: 0, skipped: true };
    }

    const syncRes = await client.syncAcpToolPrompts({
      scope: state.effectiveScope,
      ...(effectiveSyncChatKey ? { chatKey: effectiveSyncChatKey } : {}),
      items: changedItems,
    });
    if (
      syncRes &&
      typeof syncRes === 'object' &&
      'ok' in syncRes &&
      (syncRes as { ok?: unknown }).ok === false
    ) {
      return { syncedCount: 0, skipped: true };
    }

    for (const [hashKey, nextHash] of pendingHashes) {
      hashes.set(hashKey, nextHash);
    }
    return { syncedCount: changedItems.length, skipped: false };
  } catch {
    return { syncedCount: 0, skipped: true };
  }
}

/** 切换节点时丢弃模板与同步记录，隔离重置前仍在途的响应。 */
export function resetToolPromptMacroSyncState(state: ToolPromptMacroSyncState): void {
  Object.assign(state, createToolPromptMacroSyncState());
}
