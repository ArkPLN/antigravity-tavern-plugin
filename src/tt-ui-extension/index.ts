import { bootExternalAcpMode, detectTauriTavernHost, type BootOptions, type ExternalRuntime } from './external-bootstrap';

interface InitOptions extends BootOptions {
  consoleLike?: Pick<Console, 'info'>;
  bootFn?: typeof bootExternalAcpMode;
}

function defaultToast(win: object, doc?: Document) {
  type ToastHost = { toastr?: { info?(message: string, title?: string, options?: object): void }; toast?(message: string): void };
  const host = win as ToastHost & { SillyTavern?: ToastHost; document?: Document };
  return (message: string) => {
    try {
      const toastr = host.toastr ?? host.SillyTavern?.toastr;
      if (toastr?.info) return toastr.info(message, undefined, { escapeHtml: true });
      if (host.SillyTavern?.toast) return host.SillyTavern.toast(message);
    } catch { /* Fall back to plain text. */ }
    const page = doc ?? host.document;
    if (!page?.body) return;
    const bar = page.createElement('div');
    bar.setAttribute('role', 'status');
    bar.textContent = message;
    bar.style.cssText = 'position:fixed;bottom:12%;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:90vw;padding:10px 16px;background:#222;color:white;border-radius:8px;pointer-events:none';
    page.body.append(bar);
    setTimeout(() => bar.remove(), 4500);
  };
}

const started = new WeakMap<object, Promise<ExternalRuntime>>();
const skipped = new WeakSet<object>();

export async function initTauriTavernExtension(options: InitOptions = {}): Promise<
  { active: true; runtime: ExternalRuntime } | { active: false; reason: 'non_tt_host' | 'host_unavailable' }
> {
  const win = options.windowLike ?? globalThis.window;
  const log = options.consoleLike ?? console;
  if (!detectTauriTavernHost(win)) {
    const key = win ?? globalThis;
    if (!skipped.has(key)) {
      skipped.add(key);
      log.info('[AGY TT] 未检测到 TauriTavern 环境，扩展已静默跳过。');
    }
    return { active: false, reason: 'non_tt_host' } as const;
  }
  const task = started.get(win) ?? Promise.resolve().then(() =>
    (options.bootFn ?? bootExternalAcpMode)({
      ...options, windowLike: win, toast: options.toast ?? defaultToast(win, options.documentLike),
    }));
  started.set(win, task);
  try {
    const runtime = await task;
    if (runtime?.disposed) {
      if (started.get(win) === task) started.delete(win);
      return initTauriTavernExtension(options);
    }
    return { active: true, runtime } as const;
  } catch {
    if (started.get(win) === task) started.delete(win);
    log.info('[AGY TT] 酒馆接口暂不可用，请检查扩展兼容性。');
    return { active: false, reason: 'host_unavailable' } as const;
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const init = () => { void initTauriTavernExtension(); };
  if (detectTauriTavernHost(window) && document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else init();
}
