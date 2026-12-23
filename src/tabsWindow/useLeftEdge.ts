import { useEffect } from 'react';
import { frameWidth, isInPlace, leftEdgeBounds, type Bounds } from './leftEdge';

/** Lets a move settle, so the screen read is the one it ended on. */
const SETTLE_MS = 100;

/** How long the same correction is not repeated, if the browser refused it. */
const RETRY_MS = 1000;

/**
 * Keeps this window at the left edge of the screen it is on.
 *
 * Done by the page rather than the service worker because a page can read its
 * own screen, where the worker would need another permission. Moving or
 * resizing the window puts it back; dragging it to another screen puts it at
 * that screen's left edge.
 */
export function useLeftEdge(): void {
  useEffect(() => {
    let timer: number | undefined;
    let ownId: number | undefined;
    let last: { target: Bounds; at: number } | null = null;

    const snap = async () => {
      const current = await chrome.windows.getCurrent();
      ownId = current.id;
      if (current.id === undefined || current.state === 'minimized') {
        return;
      }
      const zoom = await chrome.tabs.getZoom();
      // Every Chromium browser has these two; the DOM types leave them out.
      const area = window.screen as Screen & {
        availLeft: number;
        availTop: number;
      };
      const target = leftEdgeBounds(
        {
          left: area.availLeft,
          top: area.availTop,
          height: area.availHeight
        },
        frameWidth(window.outerWidth, window.innerWidth, zoom)
      );
      if (current.state === 'normal' && isInPlace(current, target)) {
        return;
      }
      // A window manager may refuse these bounds. Its answer is another bounds
      // event, and correcting that at once would never end.
      if (
        last !== null &&
        isInPlace(last.target, target) &&
        Date.now() - last.at < RETRY_MS
      ) {
        return;
      }
      last = { target, at: Date.now() };
      await chrome.windows.update(current.id, { state: 'normal', ...target });
    };

    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void snap().catch((error: unknown) => {
          console.warn('[tabs window] could not be placed', error);
        });
      }, SETTLE_MS);
    };

    const onBoundsChanged = (changed: chrome.windows.Window) => {
      if (ownId === undefined || changed.id === ownId) {
        schedule();
      }
    };

    schedule();
    chrome.windows.onBoundsChanged.addListener(onBoundsChanged);
    // Being raised is also when a change of resolution is caught up with.
    window.addEventListener('focus', schedule);
    return () => {
      window.clearTimeout(timer);
      chrome.windows.onBoundsChanged.removeListener(onBoundsChanged);
      window.removeEventListener('focus', schedule);
    };
  }, []);
}
