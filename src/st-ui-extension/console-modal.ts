import { createConsoleModal as createSharedConsoleModal, type ConsoleModalOptions } from '../shared/ui/console-modal.js';

export * from '../shared/ui/console-modal.js';

/** ST 默认只读上下文由宿主注入。 */
export function createConsoleModal(options: ConsoleModalOptions = {}) {
  return createSharedConsoleModal({
    ...options,
    getActivePresetContext: options.getActivePresetContext ?? (() =>
      (globalThis as { SillyTavern?: { getContext?: () => unknown } }).SillyTavern?.getContext?.()),
  });
}
