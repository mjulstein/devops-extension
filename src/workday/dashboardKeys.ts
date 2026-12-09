// Keys that mean something only on the dashboard: Ctrl+P docks or closes the
// side panel, Ctrl+. shows the favorites over the dashboard itself.

type Key = Pick<
  KeyboardEvent,
  'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'
>;

function withCtrlOnly(event: Key): boolean {
  return (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey;
}

export function isPanelShortcut(event: Key): boolean {
  return withCtrlOnly(event) && event.key.toLowerCase() === 'p';
}

export function isFavoritesShortcut(event: Key): boolean {
  return withCtrlOnly(event) && event.key === '.';
}

/** The message the service worker sends when Ctrl+. is pressed on the dashboard. */
export const SHOW_FAVORITES_HERE = 'SHOW_FAVORITES_HERE';

/** Sent when the dashboard is asked for while already open: refetch today. */
export const REFRESH_WORK_DAY_TODAY = 'REFRESH_WORK_DAY_TODAY';
