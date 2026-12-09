import './theme.css';
import { createRoot } from 'react-dom/client';
import { WorkDayApp } from './workday/WorkDayApp';
import { keepLinksOutOf } from './workday/browsingWindowLinks';
import { listenForReloadShortcut } from './workday/extensionReload';
import {
  isFavoritesShortcut,
  SHOW_FAVORITES_HERE
} from './workday/dashboardKeys';
import { openExtensionPagePalette } from './favoritesPalette/extensionPagePalette';
import { closeFavoritesPalette } from './favoritesPalette/favoritesPalette';

const container = document.getElementById('app');

if (!container) {
  throw new Error('Missing #app root element in work day HTML.');
}

function showFavorites(): Promise<void> {
  return openExtensionPagePalette({
    // Nothing on the dashboard asked to leave the page being browsed.
    alwaysNewTab: true,
    onClose: () => {
      closeFavoritesPalette();
    }
  });
}

listenForReloadShortcut('workDay');
keepLinksOutOf(document);
// Ctrl+. is the extension's own command, which the browser takes before the
// page; the worker passes it on when this window is in front. The key listener
// covers the command being unbound.
window.addEventListener(
  'keydown',
  (event) => {
    if (isFavoritesShortcut(event)) {
      event.preventDefault();
      void showFavorites();
    }
  },
  true
);
chrome.runtime.onMessage.addListener(
  (message: { type?: string }, _sender, sendResponse) => {
    if (message.type !== SHOW_FAVORITES_HERE) {
      return false;
    }
    showFavorites().then(
      () => sendResponse({ ok: true }),
      () => sendResponse({ ok: false })
    );
    return true;
  }
);
createRoot(container).render(<WorkDayApp />);
