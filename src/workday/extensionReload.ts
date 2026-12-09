// Reloading the whole extension from the dashboard (its status bar, or
// Ctrl+Shift+R), so a fresh build is picked up. The service worker closes the
// dashboard, reloads, and reopens it on its next start from a note in storage.

export const REOPEN_AFTER_RELOAD_KEY = 'reopenAfterReload';
/** Session storage, which the browser clears whenever the extension loads. */
export const LOADED_AT_KEY = 'extensionLoadedAt';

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

/**
 * Asks the worker to close this window, reload the extension and reopen it; the
 * page cannot do it itself, since its code stops when its window closes.
 */
export function reloadExtension(reopen: string): void {
  void chrome.runtime
    .sendMessage({ type: 'RELOAD_AND_REOPEN', payload: { name: reopen } })
    .catch(() => undefined);
}

/** Reloads the extension on the shortcut; returns the listener's remover. */
export function listenForReloadShortcut(reopen: string): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (isReloadShortcut(event)) {
      event.preventDefault();
      reloadExtension(reopen);
    }
  };
  window.addEventListener('keydown', onKeyDown, true);
  return () => {
    window.removeEventListener('keydown', onKeyDown, true);
  };
}

function clock(at: Date): string {
  return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
}

/** "today 13:42", "yesterday 09:05" or "28 Nov 09:05". */
export function describeLoadedAt(at: number, now: number): string {
  const loaded = new Date(at);
  const startOf = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round(
    (startOf(new Date(now)) - startOf(loaded)) / 86_400_000
  );
  if (days === 0) {
    return `today ${clock(loaded)}`;
  }
  if (days === 1) {
    return `yesterday ${clock(loaded)}`;
  }
  const date = loaded.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short'
  });
  return `${date} ${clock(loaded)}`;
}
