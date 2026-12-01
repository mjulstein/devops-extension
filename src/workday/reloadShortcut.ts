// Ctrl+Shift+R on the dashboard reloads the extension, not just the page, so a
// fresh build is picked up; the dashboard is reopened once the worker is back.

export const REOPEN_AFTER_RELOAD_KEY = 'reopenAfterReload';

type ShortcutKey = Pick<
  KeyboardEvent,
  'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'
>;

export function isReloadShortcut(event: ShortcutKey): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    event.shiftKey &&
    !event.altKey &&
    event.key.toLowerCase() === 'r'
  );
}

/** Reloads the extension on the shortcut; returns the listener's remover. */
export function listenForReloadShortcut(reopen: string): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (!isReloadShortcut(event)) {
      return;
    }
    event.preventDefault();
    void chrome.storage.local
      .set({ [REOPEN_AFTER_RELOAD_KEY]: reopen })
      .finally(() => {
        chrome.runtime.reload();
      });
  };
  window.addEventListener('keydown', onKeyDown, true);
  return () => {
    window.removeEventListener('keydown', onKeyDown, true);
  };
}
