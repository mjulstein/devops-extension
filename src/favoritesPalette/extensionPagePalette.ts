// The favorites palette on one of the extension's own pages: its palette
// window, or drawn over the dashboard. Data and actions go through the service
// worker, as they do for the overlay on an Azure DevOps page.

import { openFavoritesPalette } from './favoritesPalette';
import type { FaviconMap } from './faviconData';
import type {
  EnvContext,
  WidenedSearchData
} from '@/sidepanel/favoritesListing';
import type { StarredPage } from '@/sidepanel/starredPages';
import type { AppEntry } from '@/sidepanel/apps/appDns';
import type { RecentWorkItem } from '@/devops/recentWorkItems';

interface PaletteData {
  favorites: StarredPage[];
  quickTasks: StarredPage[];
  tokens: Record<string, string>;
  icons: FaviconMap;
  apps: AppEntry[];
  envContext: EnvContext;
  recentWorkItems: RecentWorkItem[];
}

async function ask<T>(type: string, payload?: unknown): Promise<T | null> {
  const response: { ok: boolean; result?: T } =
    await chrome.runtime.sendMessage(
      payload === undefined ? { type } : { type, payload }
    );
  return response.ok && response.result !== undefined ? response.result : null;
}

const send = (type: string, payload?: unknown) => {
  void chrome.runtime.sendMessage(
    payload === undefined ? { type } : { type, payload }
  );
};

export interface ExtensionPagePaletteOptions {
  onClose: () => void;
  isPinned?: boolean;
  /** Only where something closes the palette on its own; omit to hide the pin. */
  onTogglePin?: (pinned: boolean) => void;
  /** Opens every page in a new tab rather than in the browsing window's own. */
  alwaysNewTab?: boolean;
}

export async function openExtensionPagePalette({
  onClose,
  isPinned,
  onTogglePin,
  alwaysNewTab = false
}: ExtensionPagePaletteOptions): Promise<void> {
  const data = (await ask<PaletteData>('GET_FAVORITES_PALETTE_DATA')) ?? {
    favorites: [],
    quickTasks: [],
    tokens: {},
    icons: {},
    apps: [],
    envContext: { usage: {}, currentHost: null },
    recentWorkItems: []
  };

  // Fetched now so the click handler has it without awaiting: see the note on
  // onOpenSidePanel below.
  const browsingWindowId = await ask<number>('GET_BROWSING_WINDOW_ID');

  openFavoritesPalette({
    ...data,
    onOpenWorkItem: (id, url) => {
      send('OPEN_WORK_ITEM', { id, url });
    },
    onOpenAppTarget: (app, url) => {
      send('OPEN_APP_TARGET', { app, url });
    },
    onRunCommand: (id, args) => {
      send('RUN_QUICK_COMMAND', { id, args });
    },
    onAddAppEnvironment: (app, env, url) => {
      send('ADD_APP_ENVIRONMENT', { app, env, url });
    },
    isPinned,
    onTogglePin,
    searchAllBookmarks: async (term: string) =>
      (await ask<WidenedSearchData & { icons: FaviconMap }>(
        'SEARCH_BOOKMARKS',
        { term }
      )) ?? { bookmarks: [], folders: [], icons: {} },
    onOpenSettings: () => {
      send('OPEN_SETTINGS_WINDOW');
    },
    onOpenSidePanel: async () => {
      // Called here rather than in the worker because `sidePanel.open` needs a
      // user gesture, and a runtime message does not carry this page's click
      // into the worker — which is why routing it through the worker opened
      // nothing at all. The window id was fetched when the palette loaded, so
      // there is no await between the click and the call to spend the gesture.
      try {
        if (browsingWindowId !== null) {
          await chrome.sidePanel.open({ windowId: browsingWindowId });
          return true;
        }
      } catch {
        // Falls through to asking the worker, which sometimes has a gesture of
        // its own to spend.
      }
      const response: { ok: boolean } = await chrome.runtime.sendMessage({
        type: 'OPEN_SIDE_PANEL'
      });
      return response.ok;
    },
    onOpenBookmarkManager: () => {
      send('OPEN_BOOKMARK_MANAGER');
    },
    onOpenDashboard: () => {
      send('OPEN_WORK_DAY_DASHBOARD');
    },
    onOpenPage: (url, newTab) => {
      send('OPEN_STARRED_PAGE', { url, newTab: newTab || alwaysNewTab });
    },
    onClose
  });
}
