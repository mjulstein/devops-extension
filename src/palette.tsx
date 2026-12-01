// The favorites palette as a window of its own.
//
// The in-page overlay only reaches Azure DevOps pages, because that is where the
// content script runs. A window reaches everywhere, and it takes focus by being
// a window rather than by asking — which was the whole difficulty with putting
// the search in the side panel.
//
// What it costs is immediacy: a window is perceptibly slower to appear than a
// div, and it can only be centred on the browser window rather than on whatever
// the eye was last resting on. That is the trade this surface exists to test.

import './theme.css';
import { openExtensionPagePalette } from './favoritesPalette/extensionPagePalette';
import { applyTheme, loadLastKnownTheme } from './sidepanel/theme';
import { shouldIdleClose } from './favoritesPalette/idleClose';

/**
 * How long the window may sit untouched before it closes itself.
 *
 * The window can be left behind in a way the overlay could not: it survives
 * switching to another application and comes back with it. Long enough to read
 * a list of favorites, short enough that one is never found hours later.
 */
const IDLE_CLOSE_MS = 15_000;

async function main(): Promise<void> {
  applyTheme(await loadLastKnownTheme());

  let pinned = false;
  let idleTimer: number | undefined;

  function armIdleClose(): void {
    window.clearTimeout(idleTimer);
    if (!shouldIdleClose({ pinned, focused: document.hasFocus() })) {
      return;
    }
    idleTimer = window.setTimeout(() => {
      window.close();
    }, IDLE_CLOSE_MS);
  }

  // Gaining focus stops the clock and losing it starts it, which is the whole
  // rule: see shouldIdleClose.
  window.addEventListener('focus', armIdleClose);
  window.addEventListener('blur', armIdleClose);

  // Any sign of life restarts the clock. Pointer movement counts: reading a
  // list is not idleness, and the mouse moves while it happens.
  //
  // In the capture phase, because the palette stops key events at its own host
  // so that the page underneath cannot act on them — a listener here in the
  // bubble phase never saw a keystroke, which is how a window being typed into
  // managed to close itself.
  for (const type of [
    'keydown',
    'keypress',
    'input',
    'pointermove',
    'pointerdown',
    'wheel'
  ]) {
    window.addEventListener(type, armIdleClose, {
      capture: true,
      passive: true
    });
  }

  await openExtensionPagePalette({
    isPinned: pinned,
    onTogglePin: (next) => {
      pinned = next;
      // The worker closes this window when another one takes focus, so it is
      // the one that has to know.
      void chrome.runtime.sendMessage({
        type: 'SET_PALETTE_PINNED',
        payload: { pinned: next }
      });
      armIdleClose();
    },
    // The palette is the only thing in this window, so dismissing it — by
    // Escape, by the backdrop, or by opening a row — is dismissing the window.
    onClose: () => {
      window.close();
    }
  });

  armIdleClose();
}

void main();
