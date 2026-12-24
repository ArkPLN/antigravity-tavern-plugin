import { AGY_PLUGIN_VERSION } from '../shared/version';
import type { EndpointSecurityCategory } from '../shared/remote-node-protocol';
import type {
  HealthResult,
  ModelsResult,
  NodePairingInputErrorCode,
} from './external-client';
import type { BindingStage, TtNodeRecord } from './external-binding';

export type ExternalRoute = 'bridge' | 'external' | 'unknown';
export type CredentialState =
  | 'valid'
  | 'missing'
  | 'unauthorized'
  | 'instance_mismatch'
  | 'acp_auth_required'
  | 'legacy_node';

export interface NodeTestHealth {
  reachable: boolean;
  online?: boolean;
  status: 'ok' | 'unreachable' | 'legacy_node' | 'instance_mismatch';
  latencyMs: number | null;
  detail?: string;
  instanceId?: string;
  pluginVersion?: string;
  agyVersion?: string;
}

export interface NodeTestAuth {
  ok?: boolean;
  status: 'valid' | 'acp_auth_required' | 'token_invalid' | 'token_missing' | 'unreachable' | 'skipped';
  detail?: string;
}

export interface NodeTestBackend {
  ok?: boolean;
  status: 'ok' | 'failed' | 'skipped';
  reason?: string;
  detail?: string;
}

export interface NodeTestResult {
  testedAt: number;
  online?: boolean;
  latencyMs?: number | null;
  authStatus?: NodeTestAuth['status'];
  backendStatus?: NodeTestBackend['status'];
  health: NodeTestHealth;
  auth: NodeTestAuth;
  backend: NodeTestBackend;
}

export interface ExternalView {
  route: ExternalRoute;
  credentialState: CredentialState;
  nodes: TtNodeRecord[];
  activeNodeId: string | null;
  stage: BindingStage;
  recoveryReason?: string;
  offline: boolean;
  working: boolean;
  busy: boolean;
  authorized: boolean;
  owned: boolean;
  loading: boolean;
  collapsed: boolean;
  externalMode: boolean;
  switchingToBridge: boolean;
  chatKey: string;
  selectedModel: string;
  models: ModelsResult['models'];
  error: string;
  errorScope?: 'global' | 'dialog';
  nodeTests: Record<string, NodeTestResult>;
  nodeTestPending: Record<string, boolean>;
  health?: HealthResult;
}

export type PairingPreview =
  | {
      ok: true;
      name: string;
      endpoint: string;
      v1Url: string;
      hasCaPem: boolean;
      requiresInsecureConfirm: boolean;
      securityCategory: EndpointSecurityCategory;
      updatesExistingName?: string;
    }
  | { ok: false; code: NodePairingInputErrorCode; error: string; message: string };

export interface ExternalPanelActions {
  openConsole(): void;
  setCollapsed(collapsed: boolean): void;
  reattachActiveNode(): Promise<boolean>;
  retryRecovery(): Promise<void>;
}

export const EXTERNAL_BLOCK_HINT = '当前正在使用外部 API，请先点「切回 ACP」';
export const EXTERNAL_CAPSULE_TOOLTIP = '当前正在使用外部 API，ACP 未接管；点击展开可一键切回 ACP';
export const CA_PEM_NOTICE_TEXT =
  '检测到配对串包含自签名证书（caPem）。TauriTavern 受 WebView 限制无法自动信任自签名证书：本机/局域网/WireGuard/Tailscale 可直接使用内网 HTTP；公网连接请使用正规 HTTPS 域名反代，或手动将证书加入系统受信任根证书后再尝试连接。';
export const DELETE_ARMED_TEXT = '确认删除？';
export const DELETE_CONFIRM_WINDOW_MS = 4_000;
export const FRESH_CONFIRM_WINDOW_MS = 5_000;

/**
 * Thin TT host extension drawer + always-accessible recovery entry.
 *
 * All full node management, usage stats, prompt layers, auth, and diagnostic logs
 * live in the shared 5-Tab `createConsoleModal` (`src/shared/ui/console-modal.ts`),
 * and the input-bar status strip uses the shared `mountAcpStatusBar`.
 */
export function mountExternalPanel(doc: Document, actions: ExternalPanelActions) {
  let disposed = false;
  let lastView: ExternalView | null = null;
  let mounting = false;
  const cleanup: (() => void)[] = [];

  function createEl<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    parent: HTMLElement | null,
    cls = '',
    text?: string,
  ): HTMLElementTagNameMap[K] {
    const el = doc.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    parent?.appendChild(el);
    return el;
  }

  function listen(el: HTMLElement, name: string, handler: (e: Event) => unknown): void {
    const listener = handler as EventListener;
    el.addEventListener(name, listener);
    cleanup.push(() => el.removeEventListener(name, listener));
  }

  function createBtn(parent: HTMLElement, text: string, onClick: () => unknown): HTMLButtonElement {
    const btn = createEl('button', parent, 'agy-tt-btn', text);
    btn.type = 'button';
    listen(btn, 'click', () => {
      if (disposed || btn.disabled) return;
      void onClick();
    });
    return btn;
  }

  function activeNodeOf(v: ExternalView): TtNodeRecord | null {
    if (!v.activeNodeId) return null;
    return (v.nodes ?? []).find((n) => n.id === v.activeNodeId) ?? null;
  }

  function isExternalUi(v: ExternalView): boolean {
    return v.route === 'external' && Boolean(activeNodeOf(v));
  }

  function badgeTextOf(v: ExternalView, activeNode: TtNodeRecord | null): {
    text: string;
    connected: boolean;
    external: boolean;
  } {
    if (v.stage === 'RECOVERY_REQUIRED') return { text: '待恢复', connected: false, external: false };
    if (v.switchingToBridge) return { text: '切回中…', connected: false, external: true };
    if (isExternalUi(v)) return { text: '外部 API', connected: false, external: true };
    if (!v.nodes.length) return { text: '待添加节点', connected: false, external: false };
    if (!activeNode) return { text: '未启用节点', connected: false, external: false };
    if (v.credentialState === 'acp_auth_required') return { text: '需登录 ACP', connected: false, external: false };
    if (v.credentialState === 'unauthorized') return { text: '授权失效', connected: false, external: false };
    if (v.credentialState === 'missing') return { text: '缺少令牌', connected: false, external: false };
    if (v.credentialState === 'instance_mismatch') return { text: '实例不匹配', connected: false, external: false };
    if (v.credentialState === 'legacy_node') return { text: '节点过旧', connected: false, external: false };
    if (v.offline) return { text: '节点离线', connected: false, external: false };
    if (v.busy) return { text: '生成中', connected: true, external: false };
    if (v.authorized && v.owned) return { text: 'ACP 模式', connected: true, external: false };
    return { text: '未连接', connected: false, external: false };
  }

  /* ------------------------------------------------------------------ */
  /* Native .inline-drawer host panel (never intercepts drawer toggle)   */
  /* ------------------------------------------------------------------ */

  const menu = createEl('div', null, 'agy-tt-extension');
  menu.id = 'agy-tt-ext-menu-root';
  const drawer = createEl('div', menu, 'inline-drawer');
  const header = createEl('div', drawer, 'inline-drawer-toggle inline-drawer-header');
  createEl('b', header, '', 'AGY Tavern Bridge (TauriTavern)');
  createEl('div', header, 'inline-drawer-icon fa-solid fa-circle-chevron-down down');
  const body = createEl('div', createEl('div', drawer, 'inline-drawer-content'), 'agy-tt-stack');

  const infoRow = createEl('div', body, 'agy-tt-actions');
  const menuBadge = createEl('span', infoRow, 'agy-tt-badge', '待添加节点');
  const menuVersion = createEl('span', infoRow, 'agy-tt-muted', 'v' + AGY_PLUGIN_VERSION);
  const menuNode = createEl('div', body, 'agy-tt-muted', '当前节点：未启用');

  const controls = createEl('div', body, 'agy-tt-actions');
  const openConsoleBtn = createBtn(controls, '打开控制台', () => actions.openConsole());
  openConsoleBtn.dataset.agyTtAction = 'open-console';
  const toggleBarBtn = createBtn(controls, '收起状态栏', () => {
    if (!lastView) return;
    actions.setCollapsed(!lastView.collapsed);
  });
  toggleBarBtn.dataset.agyTtAction = 'toggle-status-bar';
  const reattachBtn = createBtn(controls, '切回 ACP', () => {
    if (!lastView || !isExternalUi(lastView) || lastView.switchingToBridge || lastView.working) return;
    return actions.reattachActiveNode();
  });
  reattachBtn.dataset.agyTtAction = 'reattach-acp';
  reattachBtn.hidden = true;

  const menuNotice = createEl('div', body, 'agy-tt-notice');
  menuNotice.setAttribute('role', 'status');

  const drawerRecovery = createEl('div', body, 'agy-tt-recovery');
  drawerRecovery.hidden = true;
  const drawerReason = createEl('div', drawerRecovery);
  const drawerRetry = createBtn(drawerRecovery, '一键重试恢复', () => actions.retryRecovery());
  drawerRetry.dataset.agyTtAction = 'retry-recovery';

  function mountSync(): void {
    if (disposed || mounting) return;
    mounting = true;
    try {
      const container =
        doc.getElementById('extensions_settings') ?? doc.getElementById('extensions_settings2');
      if (container && menu.parentElement !== container) {
        container.appendChild(menu);
      }
    } finally {
      mounting = false;
    }
  }

  function render(v: ExternalView): void {
    if (disposed) return;
    lastView = v;
    mountSync();

    const activeNode = activeNodeOf(v);
    const external = isExternalUi(v);
    const status = badgeTextOf(v, activeNode);

    menuBadge.textContent = status.text;
    menuBadge.dataset.agyTtConnected = String(status.connected);
    menuBadge.dataset.agyTtExternal = String(status.external);

    const pluginVer = v.health?.pluginVersion || AGY_PLUGIN_VERSION;
    const agyVer = v.health?.agyVersion ? ' · agy ' + v.health.agyVersion : '';
    menuVersion.textContent = 'v' + pluginVer + agyVer;

    if (activeNode) {
      menuNode.textContent = '当前节点：' + activeNode.name + '（' + activeNode.endpoint + '）';
    } else if (v.nodes.length > 0) {
      menuNode.textContent = '当前节点：未启用（已保存 ' + v.nodes.length + ' 个远端节点）';
    } else {
      menuNode.textContent = '当前节点：尚未添加远端节点';
    }

    const needsRecovery = v.stage === 'RECOVERY_REQUIRED';
    toggleBarBtn.textContent = v.collapsed ? '展开状态栏' : '收起状态栏';
    reattachBtn.hidden = !external || needsRecovery;
    reattachBtn.disabled = v.working || v.switchingToBridge || needsRecovery;
    reattachBtn.textContent = v.switchingToBridge ? '切回中…' : '切回 ACP';

    const showNotice = v.error && v.errorScope !== 'dialog' ? v.error : '';
    menuNotice.textContent = showNotice;

    drawerRecovery.hidden = !needsRecovery;
    drawerReason.textContent = needsRecovery
      ? v.recoveryReason || '存在未完成的绑定事务，请点击下方按钮重试恢复。'
      : '';
    drawerRetry.disabled = v.working;
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    for (const off of cleanup) off();
    cleanup.length = 0;
    try {
      menu.remove();
    } catch {
      // Best-effort cleanup.
    }
  }

  mountSync();
  return {
    root: menu,
    render,
    ensureMounted: () => mountSync(),
    dispose,
  };
}
