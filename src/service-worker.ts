import type { FetchWorkItemsRequest, Settings } from '@/types';
import {
  LAST_VISITED_DEVOPS_CONTEXT_KEY,
  LAST_VISITED_WORK_ITEM_REF_KEY,
  parseLastVisitedDevOpsContext,
  parseLastVisitedWorkItemRef,
  tryCreateLastVisitedDevOpsContext,
  tryCreateLastVisitedWorkItemRef
} from './devops/lastVisitedContext';
import {
  SHORTCUT_RUN_KEY,
  type ShortcutRun
} from './sidepanel/shortcutDiagnostics';
import { isAzureDevOpsUrl } from './sidepanel/tabMessaging/isAzureDevOpsUrl';
import { browserPage } from './sidepanel/browserPages';
import {
  loadQuickTaskLinks,
  loadStarredPages
} from './sidepanel/chromeStorage';
import { loadThemeTokens } from './sidepanel/theme';
import {
  addAppEnvironment,
  findAppsFolder,
  loadApps,
  findFavoritesFolder
} from './sidepanel/apps/appsFolder';
import { readAppFolders } from './sidepanel/appGroups';
import { appFolderFor } from './sidepanel/appFiling';
import { groupKeyOf, planGroupedTabOrder } from './sidepanel/tabArrangement';
import { selectStaleTabs } from './sidepanel/staleTabs';
import { hostOf } from './sidepanel/apps/appDns';
import {
  buildWorkItemUrl,
  recordRecentWorkItem,
  RECENT_WORK_ITEMS_KEY,
  type RecentWorkItem
} from './devops/recentWorkItems';
import { getWorkItemIdFromUrl } from './devops/urlContext';
import {
  fetchOrphanCandidates,
  parentWorkItems as parentWorkItemsInDevOps
} from './devops/orphanWorkItemsApi';
import {
  checkBulkParent,
  parentlessByDesign,
  selectOrphans
} from './devops/orphanWorkItems';
import { getWorkItemDetails } from './devops/workItemDetails';
import { fetchInProgressByMe } from './devops/inProgressByMeApi';
import { fetchReplies } from './devops/repliesApi';
import {
  fetchMeetingTasks,
  saveMeetingComment,
  removeMeetingTask,
  updateMeetingTask
} from './devops/meetingTasks';
import {
  fetchQuickTaskDetails,
  saveQuickTaskDescription,
  setQuickTaskState
} from './devops/quickTaskDetails';
import { fetchPullRequestDay } from './devops/pullRequestDay';
import { fetchWindowActivity } from './devops/workDayApi';
import {
  REFRESH_WORK_DAY_TODAY,
  SHOW_FAVORITES_HERE
} from './workday/dashboardKeys';
import {
  LOADED_AT_KEY,
  REOPEN_AFTER_RELOAD_KEY
} from './workday/extensionReload';
import {
  carryPathAcrossEnvironments,
  isSamePage,
  usageFromTabs
} from './sidepanel/apps/envSwitch';
import { TABS_WINDOW_WIDTH } from './tabsWindow/leftEdge';
import { shouldCloseOnFocusChange } from './favoritesPalette/idleClose';
import { loadSettings } from './sidepanel/chromeStorage';
import {
  isUnsaved,
  meetingsOfTasks,
  meetingsStarting,
  noteHtml,
  NOTES_LAST_CHECK_KEY,
  NOTES_SCHEDULE_KEY,
  NOTES_TARGET_KEY,
  OPEN_MEETING_NOTES,
  SAVE_MEETING_NOTES,
  type NotesTarget
} from './workday/meetingNotes';
import {
  readAllNotes,
  readNote,
  storageKeyOf
} from './meetingNotes/noteStorage';
import { MEETING_TAG, type Meeting } from './workday/meetings';
import { DAY_TAG, DAY_TITLE_PREFIX, fetchDayTasks } from './devops/dayTasks';
import { dayEntryHtml } from './workday/dayEntries';
import { searchAllBookmarks } from './sidepanel/bookmarkSync';
import {
  blobToDataUrl,
  loadFaviconsForUrls
} from './favoritesPalette/faviconData';
import { TAB_ICON_STORAGE_KEY, sectionIconForUrl } from './devops/sectionIcons';
import { fetchChildTasksForActiveParent } from './devops/childTasks';
import { fetchPullRequestActivity } from './devops/pullRequestActivity';
import { fetchAdoTheme, setAdoTheme, type AdoTheme } from './devops/theme';
import { resolveActiveWorkItemContext } from './devops/activeParentContext';
import { createChildTaskFromActivePage } from './devops/taskCreation';
import { archiveQuickTask, createQuickTask } from './devops/quickTask';
import {
  fetchAuthoredWorkItems,
  fetchClosedParentRollup,
  fetchQuickTaskItems,
  fetchWorkItems
} from './devops/workItems';
import { setParentForActiveWorkItem } from './devops/parentAssignment';
import { ensurePat } from './devops/auth/ensurePat';
import { revokeAllExtensionPats } from './devops/auth/revokeAllExtensionPats';
import { createDefaultConnectionService } from './devops/auth/connectionService';
import { startBearerObserver } from './devops/auth/bearerObserver';
import { requestBookmarkEdit } from './bookmarks/editRequest';

// Observe Azure DevOps request headers so a Bearer is available for PAT
// minting regardless of which realm issued the call.
startBearerObserver();

// Ctrl+Period (user-configurable on the browser's extensions/shortcuts page): open the
// side panel and put the cursor in the starred-pages search. Opening the panel
// from a command handler is allowed because the command counts as a user
// gesture.
//
// Picking the keys is most of the work here, because a combination that is
// already taken is left unbound with no error anywhere: the command exists, has
// no shortcut, and pressing it does nothing. Two rounds of that:
//   - Ctrl+Shift+K is Duplicate Tab in Edge, and a browser shortcut always wins.
//   - Alt+Shift+* can be swallowed by Windows itself, which uses Alt+Shift to
//     switch keyboard layout, so Edge never sees the keypress to begin with.
// Ctrl and punctuation avoids both: Edge binds nearly every Ctrl+letter and
// Ctrl+digit, but not Ctrl+Period. Report what is actually bound so the next
// collision is diagnosable instead of mysterious — the side panel shows the
// same reading on Settings -> Tools.
void chrome.commands?.getAll().then((commands) => {
  for (const command of commands) {
    if (!command.name) {
      continue;
    }
    if (command.shortcut) {
      console.info(`[commands] "${command.name}" bound to ${command.shortcut}`);
    } else {
      console.warn(
        `[commands] "${command.name}" has NO shortcut — it probably clashes with a ` +
          `browser shortcut. Assign one at ${browserPage('extensions/shortcuts')}.`
      );
    }
  }
});

// Icons the palette cannot fetch for itself, kept for the life of the worker so
// a wide search does not re-read the same pictures on every keystroke.
const faviconCache = new Map<string, string>();

async function loadFavicons(urls: string[]) {
  // The section icons the content script scraped from Azure DevOps's own nav,
  // or the built-in ones when it has not scraped yet. Without these every
  // Azure DevOps favorite draws the same site logo, which tells you nothing
  // about which of them is a board and which is a pipeline.
  const stored = await chrome.storage.local.get(TAB_ICON_STORAGE_KEY);
  const sectionIcons = (stored[TAB_ICON_STORAGE_KEY] ?? {}) as Record<
    string,
    string
  >;

  return await loadFaviconsForUrls(urls, faviconCache, {
    fetchFn: (input: RequestInfo | URL, init?: RequestInit) =>
      fetch(input, init),
    toDataUrl: blobToDataUrl,
    ownIconFor: (url) => sectionIconForUrl(url, sectionIcons)
  });
}

chrome.commands?.onCommand.addListener((command) => {
  if (command !== 'open-starred-search') {
    return;
  }

  void (async () => {
    if (!(await showFavoritesOnDashboard())) {
      await openFavoritesSearch();
    }
  })();
});

/**
 * With the dashboard in front, the favorites are drawn over it rather than in a
 * window of their own; false when it is not in front or did not answer.
 */
async function showFavoritesOnDashboard(): Promise<boolean> {
  try {
    const focused = await chrome.windows.getLastFocused({ populate: true });
    const active = focused.tabs?.find((tab) => tab.active);
    const dashboard = chrome.runtime.getURL(SINGLETON_WINDOWS.workDay.page);
    if (!focused.focused || !(active?.url ?? '').startsWith(dashboard)) {
      return false;
    }
    await raiseTabsWindow();
    if (focused.id != null) {
      await chrome.windows.update(focused.id, { focused: true });
    }
    const response: { ok?: boolean } | undefined =
      await chrome.runtime.sendMessage({ type: SHOW_FAVORITES_HERE });
    if (response?.ok !== true) {
      return false;
    }
    await recordShortcutRun({
      opened: true,
      delivered: true,
      error: null,
      surface: 'overlay'
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Opens the favorites search wherever it belongs: over an Azure DevOps page when
 * one is in front, otherwise in the side panel. Shared by the keyboard command
 * and the panel's own trigger so both land on the same surface.
 */
/**
 * The address of the page being looked at.
 *
 * The commands are run from the palette, which is a window of its own, so "the
 * current page" is the active tab of the window being browsed in rather than
 * anything the palette can see for itself.
 */
async function browsingPageUrl(): Promise<string | null> {
  const windowId = await browsingWindowId();
  if (windowId === null) {
    return null;
  }
  const [tab] = await chrome.tabs.query({ active: true, windowId });
  return tab?.url ?? null;
}

/**
 * Runs a command from the `>` list.
 *
 * All of them act on the tabs that are open, which is the one thing the search
 * box cannot otherwise reach: everything else in the panel is a place to go,
 * and these are things to do with where you already are.
 */
async function runQuickCommand(
  id: string,
  args: string[]
): Promise<{ ok: true; message: string } | { error: string }> {
  if (id === 'sort-tabs') {
    const settings = await loadSettings();
    const folders = await readAppFoldersFromBookmarks(
      settings.bookmarkFolderName
    );
    const tabs = await chrome.tabs.query({});
    const moves = planGroupedTabOrder(tabs, folders);
    // In order, because each move renumbers the tabs after it.
    for (const move of moves) {
      await chrome.tabs.move(move.id, { index: move.index });
    }
    return { ok: true, message: `Arranged ${moves.length} tab(s).` };
  }

  if (id === 'join-windows') {
    const windowId = await browsingWindowId();
    if (windowId === null) {
      return { error: 'No window to join them into.' };
    }
    // Ordinary windows only: a popup is a tool such as the tabs window or the
    // dashboard, and joining it would turn it into a tab.
    const tabs = await chrome.tabs.query({ windowType: 'normal' });
    const strays = tabs
      .filter((tab) => tab.windowId !== windowId && tab.id != null)
      .map((tab) => tab.id!);
    if (strays.length === 0) {
      return { ok: true, message: 'Everything is already in one window.' };
    }
    await chrome.tabs.move(strays, { windowId, index: -1 });
    return { ok: true, message: `Moved ${strays.length} tab(s) here.` };
  }

  if (id === 'tab-to-window') {
    const [active] = await chrome.tabs.query({
      active: true,
      windowId: (await browsingWindowId()) ?? undefined
    });
    if (active?.id == null) {
      return { error: 'No tab to move.' };
    }
    await chrome.windows.create({ tabId: active.id });
    return { ok: true, message: 'Moved it to a window of its own.' };
  }

  if (id === 'group-to-window') {
    const name = args.join(' ').trim().toLowerCase();
    if (name === '') {
      return { error: 'Name the app: group to window <app>' };
    }
    const settings = await loadSettings();
    const folders = await readAppFoldersFromBookmarks(
      settings.bookmarkFolderName
    );
    const tabs = await chrome.tabs.query({});
    const wanted = tabs.filter(
      (tab) =>
        tab.id != null &&
        tab.url !== undefined &&
        groupKeyOf(tab.url, folders) === `app:${name}`
    );
    if (wanted.length === 0) {
      return { error: `Nothing open for ${name}.` };
    }
    const [first, ...rest] = wanted.map((tab) => tab.id!);
    const created = await chrome.windows.create({ tabId: first });
    if (rest.length > 0 && created?.id != null) {
      await chrome.tabs.move(rest, { windowId: created.id, index: -1 });
    }
    return { ok: true, message: `Moved ${wanted.length} tab(s) to a window.` };
  }

  if (id === 'close-older-than') {
    const days = Number(args[0]);
    if (!Number.isFinite(days) || days < 1) {
      return { error: 'How many days? close tabs older than <days>' };
    }
    const tabs = await chrome.tabs.query({});
    const ids = selectStaleTabs(tabs, Date.now(), Math.floor(days));
    if (ids.length === 0) {
      return { ok: true, message: `Nothing has gone ${days} days untouched.` };
    }
    await chrome.tabs.remove(ids);
    return { ok: true, message: `Closed ${ids.length} tab(s).` };
  }

  return { error: `No such command: ${id}` };
}

/**
 * Files a bookmark just made under the app that covers its address.
 *
 * The app folders already say which addresses belong to which app, so a
 * bookmark saved on one of those hosts has a home without anyone choosing one.
 * Only a bookmark the browser put somewhere else is moved: anything created
 * inside the favorites folder is the extension's own doing — the favorites
 * mirror, the quick tasks, an environment being added — and moving those would
 * fight the code that wrote them.
 */
async function fileNewBookmark(
  id: string,
  node: { url?: string; parentId?: string }
): Promise<void> {
  if (node.url === undefined || node.parentId === undefined) {
    return;
  }
  const settings = await loadSettings();
  const favoritesFolderName = settings.bookmarkFolderName.trim();
  if (!favoritesFolderName) {
    return;
  }
  try {
    const tree = await chrome.bookmarks.getTree();
    const favorites = findFavoritesFolder(tree, favoritesFolderName);
    if (favorites !== null && isInside(tree, favorites.id, node.parentId)) {
      return;
    }
    const target = appFolderFor(
      readAppFolders(findAppsFolder(tree, favoritesFolderName)),
      node.url
    );
    if (target !== null && target.id !== node.parentId) {
      await chrome.bookmarks.move(id, { parentId: target.id });
    }
  } catch {
    // A bookmark left where the browser put it is the harmless outcome.
  }
}

/** Whether a folder is the given one or sits under it. */
function isInside(
  tree: chrome.bookmarks.BookmarkTreeNode[],
  ancestorId: string,
  id: string
): boolean {
  const walk = (nodes: chrome.bookmarks.BookmarkTreeNode[]): boolean =>
    nodes.some(
      (node) => node.id === id || (node.children ? walk(node.children) : false)
    );
  const stack = [...tree];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) {
      continue;
    }
    if (node.id === ancestorId) {
      return node.id === id || walk(node.children ?? []);
    }
    stack.push(...(node.children ?? []));
  }
  return false;
}

/** The app folders, read straight from the bookmarks. */
async function readAppFoldersFromBookmarks(favoritesFolderName: string) {
  if (!favoritesFolderName.trim()) {
    return [];
  }
  try {
    const tree = await chrome.bookmarks.getTree();
    return readAppFolders(findAppsFolder(tree, favoritesFolderName));
  } catch {
    return [];
  }
}

/**
 * Opens one of an app's environments.
 *
 * Two things make this different from opening a favorite. The page you are on
 * comes with you: picking another environment while looking at a record is a
 * request for that record over there, not for the front page. And a tab already
 * showing exactly that address is raised rather than a second one opened beside
 * it — otherwise flipping between two environments leaves a row of duplicates
 * behind. Anything not already open gets a new tab, so the page you came from
 * is still there to go back to.
 */
async function openAppTarget(appName: string, url: string): Promise<void> {
  const settings = await loadSettings();
  const apps = await loadApps(settings.bookmarkFolderName);
  const app = apps.find((entry) => entry.name === appName);

  const target =
    app === undefined
      ? url
      : carryPathAcrossEnvironments(app, url, await browsingPageUrl());

  const tabs = await chrome.tabs.query({});
  const open = tabs.find(
    (tab) => tab.url !== undefined && isSamePage(tab.url, target)
  );

  if (open?.id != null) {
    await chrome.tabs.update(open.id, { active: true });
    if (open.windowId != null) {
      await chrome.windows.update(open.windowId, { focused: true });
    }
    return;
  }

  const windowId = await browsingWindowId();
  await chrome.tabs.create({
    url: target,
    ...(windowId === null ? {} : { windowId })
  });
  if (windowId !== null) {
    await chrome.windows.update(windowId, { focused: true });
  }
}

/** Everything the palette needs to draw itself, wherever it is drawn. */
async function loadFavoritesPaletteData() {
  const [favorites, quickTasks, tokens, apps] = await Promise.all([
    loadStarredPages(),
    loadQuickTaskLinks(),
    loadThemeTokens(),
    loadSettings().then((settings) => loadApps(settings.bookmarkFolderName))
  ]);
  const icons = await loadFavicons([
    ...favorites.map((page) => page.url),
    ...quickTasks.map((page) => page.url)
  ]);

  // Which environment you were last in, and which you are in now, so the apps
  // listing can offer the other one first.
  const tabs = await chrome.tabs.query({});
  const currentUrl = await browsingPageUrl();
  const envContext = {
    usage: usageFromTabs(tabs),
    currentHost: currentUrl === null ? null : hostOf(currentUrl)
  };

  const recentWorkItems = await loadRecentWorkItems();

  return {
    favorites,
    quickTasks,
    tokens,
    icons,
    apps,
    envContext,
    recentWorkItems
  };
}

/**
 * Which surface the shortcut opens.
 *
 * The window reaches every page, not only the ones a content script runs on,
 * and takes focus by being a window rather than by asking. The overlay is
 * faster and appears where the eye already is, but only on Azure DevOps. Both
 * are kept while the window is being lived with; this is the switch.
 */
type FavoritesSearchSurface = 'window' | 'overlay';
const FAVORITES_SEARCH_SURFACE: FavoritesSearchSurface = 'window';

async function openFavoritesSearch(): Promise<'overlay' | 'panel' | 'window'> {
  if (FAVORITES_SEARCH_SURFACE === 'window') {
    try {
      // Marked first: a palette already open would otherwise be closed by the
      // tabs window taking focus on its way to the front.
      await markPaletteOpened();
      await raiseTabsWindow();
      await openSingletonWindow('palette');
      await recordShortcutRun({
        opened: true,
        delivered: true,
        error: null,
        surface: 'window'
      });
      return 'window';
    } catch (windowError) {
      // Falls through to the surfaces below rather than leaving the keypress
      // with nothing to show for it.
      await recordShortcutRun({
        opened: false,
        delivered: false,
        error: describeError(windowError),
        surface: 'window'
      });
    }
  }

  return await (async () => {
    let opened = false;
    let delivered = false;
    let error: string | null = null;

    let paletteFailure: string | undefined;

    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true
    });

    // On an Azure DevOps page the palette is drawn over the page itself, which
    // is centred where the user is already looking and — because that document
    // holds focus — can put the cursor in its search field without a fight.
    // Anywhere else, and on a tab whose content script is not there to answer,
    // the side panel's own menu is the fallback rather than nothing at all.
    if (tab?.id != null && isAzureDevOpsUrl(tab.url)) {
      const tabId = tab.id;
      try {
        const [favorites, quickTasks, tokens] = await Promise.all([
          loadStarredPages(),
          loadQuickTaskLinks(),
          loadThemeTokens()
        ]);
        const icons = await loadFavicons([
          ...favorites.map((page) => page.url),
          ...quickTasks.map((page) => page.url)
        ]);
        const message = {
          type: 'OPEN_FAVORITES_PALETTE',
          payload: { favorites, quickTasks, tokens, icons }
        };

        try {
          await chrome.tabs.sendMessage(tabId, message);
        } catch {
          // A tab loaded before the extension was last reloaded has no content
          // script, and refreshing it by hand is not something to ask of anyone
          // — so inject one and ask again. This is the difference between the
          // palette working sometimes and working always.
          await chrome.scripting.executeScript({
            target: { tabId },
            files: ['content-script.js']
          });
          await chrome.tabs.sendMessage(tabId, message);
        }

        await recordShortcutRun({
          opened: true,
          delivered: true,
          error: null,
          surface: 'overlay'
        });
        return 'overlay';
      } catch (paletteError) {
        // Falls through to the side panel, but records why.
        paletteFailure = describeError(paletteError);
      }
    }

    try {
      if (tab?.windowId != null) {
        await chrome.sidePanel.open({ windowId: tab.windowId });
        opened = true;
      }
    } catch (openError) {
      // Opening can be refused — a browser may not count a command as the user
      // gesture the API requires. That must not stop the focus message: when
      // the panel is already open, delivering it is the whole job.
      error = describeError(openError);
    }

    // The panel may have only just started, so retry briefly rather than firing
    // once into a listener that does not exist yet.
    for (let attempt = 0; attempt < 10 && !delivered; attempt += 1) {
      try {
        await chrome.runtime.sendMessage({ type: 'FOCUS_STARRED_SEARCH' });
        delivered = true;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
    }

    if (!delivered && error === null) {
      console.warn('[commands] the panel never took the focus message');
    }

    await recordShortcutRun({
      opened,
      delivered,
      error,
      surface: 'panel',
      paletteError: paletteFailure
    });
    return 'panel';
  })();
}

/**
 * Records what the last keypress achieved, so the panel can say. A shortcut that
 * is bound and still does nothing is otherwise only diagnosable from the service
 * worker console, which is several clicks into a page most people never open.
 */
async function recordShortcutRun(run: Omit<ShortcutRun, 'at'>): Promise<void> {
  await chrome.storage.local.set({
    [SHORTCUT_RUN_KEY]: { ...run, at: Date.now() }
  });
}

/**
 * Reloads the Azure DevOps page in front, if that is what is in front.
 *
 * Azure DevOps reads its theme when the page loads, so changing the setting
 * leaves the open page looking exactly as it did — the switch appears to have
 * done nothing until the next reload. Only the active tab is reloaded: other
 * Azure DevOps tabs may hold half-written comments or work items, and losing
 * those to a theme change would be a poor trade.
 */
async function reloadActiveAzureDevOpsTab(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id != null && isAzureDevOpsUrl(tab.url)) {
    await chrome.tabs.reload(tab.id);
  }
}

/**
 * The extension's own pages that open in a window of their own.
 *
 * Both follow the same rule: exactly one at a time, in a window rather than a
 * tab, remembering where it was left. A second copy of either would be a second
 * view of the same state, free to disagree with the first on screen and to act
 * on things the other has already changed.
 */
const SINGLETON_WINDOWS = {
  bookmarks: {
    page: 'bookmarks.html',
    boundsKey: 'bookmarkManagerWindowBounds',
    defaults: { width: 1280, height: 900 }
  },
  settings: {
    page: 'settings.html',
    boundsKey: 'settingsWindowBounds',
    // Wide enough for the fields to sit in columns rather than in one ribbon.
    defaults: { width: 960, height: 820 }
  },
  palette: {
    page: 'palette.html',
    boundsKey: 'paletteWindowBounds',
    // Roughly the dialog's own size. It is a search box, not a workspace.
    defaults: { width: 620, height: 520 }
  },
  windows: {
    page: 'windows.html',
    boundsKey: 'windowDeckBounds',
    // Narrow and tall: it is meant to be parked down the side of a screen and
    // left there, which is also why nothing ever closes it but its own button.
    defaults: { width: 380, height: 900 }
  },
  workDay: {
    page: 'workday.html',
    boundsKey: 'workDayWindowBounds',
    // A dashboard: two columns, so room for both side by side.
    defaults: { width: 1200, height: 860 }
  },
  meetingNotes: {
    page: 'meetingnotes.html',
    boundsKey: 'meetingNotesWindowBounds',
    // Small, to sit beside the meeting.
    defaults: { width: 420, height: 480 }
  },
  tabs: {
    page: 'tabswindow.html',
    boundsKey: 'tabsWindowBounds',
    // Only until the page has loaded and put itself at the left edge of its
    // screen: see useLeftEdge.
    defaults: { width: TABS_WINDOW_WIDTH, height: 900 }
  },
  panel: {
    page: 'sidepanel.html',
    boundsKey: 'panelWindowBounds',
    // Narrow, because it is the side panel: the layout is built for that width
    // and a wide window only stretches the rows.
    defaults: { width: 460, height: 900 }
  }
} as const;

type SingletonWindowName = keyof typeof SINGLETON_WINDOWS;

interface WindowBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

function isWindowBounds(value: unknown): value is WindowBounds {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const bounds = value as Record<string, unknown>;
  return (['left', 'top', 'width', 'height'] as const).every(
    (key) => typeof bounds[key] === 'number'
  );
}

/** Every tab showing one of these pages, across every window. */
async function findSingletonWindowTabs(
  name: SingletonWindowName
): Promise<chrome.tabs.Tab[]> {
  const url = chrome.runtime.getURL(SINGLETON_WINDOWS[name].page);
  const tabs = await chrome.tabs.query({});
  // Matched by prefix rather than through the query's url filter: a tab still
  // loading carries its address in pendingUrl, and one the page has since given
  // a hash would not match the bare address exactly. The side panel's own
  // instance is not a tab, so it is never caught here.
  return tabs.filter((tab) =>
    (tab.url ?? tab.pendingUrl ?? '').startsWith(url)
  );
}

/**
 * Opens one of these pages in its own window, or raises the one already open.
 *
 * Any extra copy that has appeared regardless is closed, so the rule holds even
 * if a window was restored by the browser on startup. True when one was raised.
 */
async function openSingletonWindow(
  name: SingletonWindowName
): Promise<boolean> {
  if (name === 'palette') {
    await setPalettePinned(false);
    await markPaletteOpened();
  }
  const { page, boundsKey, defaults } = SINGLETON_WINDOWS[name];
  const url = chrome.runtime.getURL(page);
  const [existing, ...extras] = await findSingletonWindowTabs(name);

  if (existing?.id != null) {
    // Closed before focusing, so the one being raised is the survivor.
    const extraIds = extras
      .map((tab) => tab.id)
      .filter((id): id is number => id != null);
    if (extraIds.length > 0) {
      await chrome.tabs.remove(extraIds);
    }
    await chrome.tabs.update(existing.id, { active: true });
    if (existing.windowId != null) {
      // A minimized window takes focus without showing itself, so it is
      // restored first.
      await chrome.windows.update(existing.windowId, {
        focused: true,
        state: 'normal'
      });
    }
    return true;
  }

  const stored = await chrome.storage.local.get(boundsKey);
  const bounds = stored[boundsKey];

  await chrome.windows.create({
    url,
    type: 'popup',
    // Said outright rather than left to the default: this window is opened to
    // be typed into, and it is the one case where taking focus is the point.
    focused: true,
    ...(isWindowBounds(bounds)
      ? bounds
      : { ...defaults, ...(await centredOnCurrentWindow(defaults)) })
  });
  return false;
}

/**
 * Brings the tabs window to the front, opening it if it is not there.
 *
 * It takes focus on the way, since a window cannot be raised without it, so
 * whatever is meant to have focus is opened or focused after this. A failure is
 * only reported: the favorites search must open regardless.
 */
async function raiseTabsWindow(): Promise<void> {
  try {
    await openSingletonWindow('tabs');
  } catch {
    // The remembered place may be on a screen that is no longer attached, which
    // the browser refuses outright.
    try {
      await chrome.storage.local.remove(SINGLETON_WINDOWS.tabs.boundsKey);
      await openSingletonWindow('tabs');
    } catch (error) {
      console.warn('[tabs window] could not be raised', error);
    }
  }
}

/**
 * Where to put a window that has never been placed.
 *
 * Centred on the browser window in front rather than on the screen, since that
 * is the monitor being worked on — an extension cannot ask which display that
 * is without a permission that exists for a bigger purpose than this.
 */
async function centredOnCurrentWindow(size: {
  width: number;
  height: number;
}): Promise<{ left: number; top: number } | Record<string, never>> {
  try {
    // An ordinary window, since the tabs window is raised just before the
    // palette and centring on that would put the palette at the screen's edge.
    const current = await chrome.windows.getLastFocused({
      windowTypes: ['normal']
    });
    if (
      current.left == null ||
      current.top == null ||
      current.width == null ||
      current.height == null
    ) {
      return {};
    }
    return {
      left: Math.round(current.left + (current.width - size.width) / 2),
      top: Math.round(current.top + (current.height - size.height) / 2)
    };
  } catch {
    // Letting the browser place it is a worse position, not a failure.
    return {};
  }
}

/**
 * Opens this extension's bookmark manager.
 *
 * It replaces the browser's own because the browser's cannot show what is
 * duplicated or empty, which is most of what it gets opened for.
 */
async function openBookmarkManager(bookmarkId?: string): Promise<void> {
  // Written before the window is raised, so a manager already open hears it
  // through the change event and a new one finds it when it loads.
  if (bookmarkId !== undefined && bookmarkId !== '') {
    await requestBookmarkEdit(bookmarkId);
  }
  await openSingletonWindow('bookmarks');
}

const PALETTE_PINNED_KEY = 'palettePinned';
const PALETTE_OPENED_AT_KEY = 'paletteOpenedAt';

/**
 * How long after opening the palette a focus change is not a dismissal.
 *
 * A popup does not take focus cleanly. The window the shortcut was pressed in
 * can hold it, or take it back, while the new one is being put on screen — and
 * the close-on-focus-change rule read that as the user clicking away and shut
 * the palette the instant it appeared. Focus has to settle before it can mean
 * anything. Short enough that deliberately clicking away a moment later still
 * closes it, and Escape and the backdrop never wait for it at all.
 */
const PALETTE_FOCUS_GRACE_MS = 1200;

async function markPaletteOpened(): Promise<void> {
  await chrome.storage.session.set({ [PALETTE_OPENED_AT_KEY]: Date.now() });
}

/** Whether the palette has just opened and its focus has yet to settle. */
async function isPaletteSettling(): Promise<boolean> {
  const stored = await chrome.storage.session.get(PALETTE_OPENED_AT_KEY);
  const openedAt = stored[PALETTE_OPENED_AT_KEY];
  return (
    typeof openedAt === 'number' &&
    Date.now() - openedAt < PALETTE_FOCUS_GRACE_MS
  );
}

/**
 * Whether the palette window has been pinned open.
 *
 * In session storage rather than in a variable: this worker is unloaded after a
 * short idle, and the focus change that would close the palette is exactly what
 * wakes it again — so a pin held in memory was reliably forgotten before it was
 * ever read, and the window closed anyway. Session storage is cleared when the
 * browser restarts, which is the lifetime a pin should have.
 */
async function isPalettePinned(): Promise<boolean> {
  const stored = await chrome.storage.session.get(PALETTE_PINNED_KEY);
  return stored[PALETTE_PINNED_KEY] === true;
}

async function setPalettePinned(pinned: boolean): Promise<void> {
  await chrome.storage.session.set({ [PALETTE_PINNED_KEY]: pinned });
}

/**
 * Closes the palette window when another browser window takes focus.
 *
 * `WINDOW_ID_NONE` is deliberately ignored: it means the browser itself went to
 * the background, which happens on every glance at another application, and
 * closing then would make the palette unusable the moment anything is copied
 * from somewhere else.
 */
chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    return;
  }
  void (async () => {
    const [pinned, settling] = await Promise.all([
      isPalettePinned(),
      isPaletteSettling()
    ]);
    const tabs = await findSingletonWindowTabs('palette');
    for (const tab of tabs) {
      if (
        tab.windowId != null &&
        shouldCloseOnFocusChange({
          pinned,
          settling,
          focusedWindowId: windowId,
          paletteWindowId: tab.windowId
        })
      ) {
        await chrome.windows.remove(tab.windowId);
      }
    }
  })();
});

/**
 * Opens the side panel on the window being browsed in.
 *
 * Asked for from the palette, which is a popup of its own — a popup has no side
 * panel, so opening it there would do nothing visible. The most recently focused
 * ordinary window is the one the panel belongs to.
 */
/**
 * The ordinary browser window the side panel belongs to.
 *
 * Fetched before it is needed, because `sidePanel.open` has to be called while
 * a user gesture is still active and any await in between spends it.
 */
async function browsingWindowId(): Promise<number | null> {
  try {
    // The last one used, while a popup such as the dashboard is in front.
    const last = await chrome.windows.getLastFocused({
      windowTypes: ['normal']
    });
    if (last.id != null) {
      return last.id;
    }
  } catch {
    // No normal window has had focus yet; any will do.
  }
  const windows = await chrome.windows.getAll();
  return windows.find((window) => window.type === 'normal')?.id ?? null;
}

async function openSidePanelForCurrentWindow(): Promise<void> {
  const windowId = await browsingWindowId();
  if (windowId === null) {
    throw new Error('No browser window to open the side panel in.');
  }
  // Worth attempting even though the gesture that asked for this happened in
  // another page: when the worker was woken by something the browser does count,
  // it works, and when it is refused the caller has already tried the direct
  // route itself.
  await chrome.sidePanel.open({ windowId });
}

/** Remembers where one of these windows was left, for the next time it opens. */
chrome.windows.onBoundsChanged.addListener((window) => {
  void (async () => {
    const { left, top, width, height } = window;
    if (left == null || top == null || width == null || height == null) {
      return;
    }
    for (const name of Object.keys(
      SINGLETON_WINDOWS
    ) as SingletonWindowName[]) {
      const tabs = await findSingletonWindowTabs(name);
      if (tabs.some((tab) => tab.windowId === window.id)) {
        await chrome.storage.local.set({
          [SINGLETON_WINDOWS[name].boundsKey]: { left, top, width, height }
        });
        return;
      }
    }
  })();
});

/**
 * Navigates to a favorite in the browsing window: in place by default, in a new
 * tab when asked. Never in the window in front when that is a popup (the
 * palette's or the dashboard's), which would replace the popup's own page.
 *
 * Falls back to a new tab when there is no active tab to navigate, which is the
 * only thing left to do rather than silently dropping the request.
 */
async function openStarredPage(url: string, newTab: boolean): Promise<void> {
  const windowId = await browsingWindowId();
  const inWindow = windowId === null ? {} : { windowId };
  const [active] = newTab
    ? []
    : await chrome.tabs.query({ active: true, ...inWindow });
  if (active?.id != null) {
    await chrome.tabs.update(active.id, { url });
  } else {
    await chrome.tabs.create({ url, ...inWindow });
  }
  if (windowId !== null) {
    await chrome.windows.update(windowId, { focused: true });
  }
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type RuntimeMessage =
  | {
      type: 'PING_SERVICE_WORKER';
      payload?: undefined;
    }
  | {
      type: 'OPEN_FAVORITES_SEARCH';
      payload?: undefined;
    }
  | {
      type: 'SEARCH_BOOKMARKS';
      payload: {
        term: string;
      };
    }
  | {
      type: 'OPEN_PANEL_WINDOW';
      payload?: undefined;
    }
  | {
      type: 'GET_FAVORITES_PALETTE_DATA';
      payload?: undefined;
    }
  | {
      type: 'SET_PALETTE_PINNED';
      payload: { pinned: boolean };
    }
  | {
      type: 'OPEN_SETTINGS_WINDOW';
      payload?: undefined;
    }
  | {
      type: 'OPEN_SIDE_PANEL';
      payload?: undefined;
    }
  | {
      type: 'GET_BROWSING_WINDOW_ID';
      payload?: undefined;
    }
  | {
      type: 'ADD_APP_ENVIRONMENT';
      payload: { app: string; env: string; url: string };
    }
  | {
      type: 'RUN_QUICK_COMMAND';
      payload: { id: string; args: string[] };
    }
  | {
      type: 'OPEN_APP_TARGET';
      payload: { app: string; url: string };
    }
  | {
      type: 'OPEN_WORK_ITEM';
      payload: { id: number; url?: string };
    }
  | {
      type: 'OPEN_BOOKMARK_MANAGER';
      /** With a bookmark id, the manager opens that bookmark for editing. */
      payload?: { bookmarkId?: string };
    }
  | {
      type: 'OPEN_WINDOW_DECK';
      payload?: undefined;
    }
  | {
      type: 'OPEN_WORK_DAY_DASHBOARD';
      payload?: undefined;
    }
  | {
      type: 'RELOAD_AND_REOPEN';
      payload: { name: string };
    }
  | {
      type: 'FETCH_WORK_DAY_ACTIVITY';
      payload: { settings: Settings; from: string; to: string };
    }
  | {
      type: 'FETCH_WORK_DAY_PULL_REQUESTS';
      payload: {
        settings: Settings;
        from: number;
        to: number;
        commits: boolean;
      };
    }
  | {
      type: 'FETCH_WORK_DAY_REPLIES';
      payload: { settings: Settings };
    }
  | {
      type: 'OPEN_STARRED_PAGE';
      payload: {
        url: string;
        newTab?: boolean;
      };
    }
  | {
      type: 'FETCH_WORK_ITEMS';
      payload: FetchWorkItemsRequest;
    }
  | {
      type: 'FETCH_AUTHORED_WORK_ITEMS';
      payload: FetchWorkItemsRequest;
    }
  | {
      type: 'FETCH_CLOSED_PARENT_ROLLUP';
      payload: FetchWorkItemsRequest;
    }
  | {
      type: 'FETCH_ORPHAN_WORK_ITEMS';
      payload: { settings: Settings };
    }
  | {
      type: 'FETCH_IN_PROGRESS_BY_ME';
      payload: { settings: Settings; state: string };
    }
  | {
      type: 'PARENT_WORK_ITEMS';
      payload: {
        settings: Settings;
        items: { id: number; workItemType: string }[];
        parentId: number;
      };
    }
  | {
      type: 'FETCH_PULL_REQUEST_ACTIVITY';
      payload: FetchWorkItemsRequest;
    }
  | {
      type: 'GET_ADO_THEME';
      payload: {
        settings: Settings;
      };
    }
  | {
      type: 'SET_ADO_THEME';
      payload: {
        settings: Settings;
        theme: AdoTheme;
      };
    }
  | {
      type: 'CREATE_QUICK_TASK';
      payload: {
        settings: Settings;
        pageTitle: string;
        pageUrl: string;
        title?: string;
        noteUrl?: string;
        /** A whole description, for meetings. */
        description?: string;
        tags?: string;
      };
    }
  | {
      type: 'FETCH_MEETINGS';
      payload: { settings: Settings; tag: string };
    }
  | {
      type: 'UPDATE_MEETING';
      payload: {
        settings: Settings;
        id: number;
        title: string;
        description: string;
      };
    }
  | {
      type: 'FETCH_DAY_TASKS';
      payload: { settings: Settings; dates: string[] };
    }
  | {
      type: 'ADD_DAY_ENTRY';
      payload: { settings: Settings; date: string; text: string };
    }
  | { type: typeof SAVE_MEETING_NOTES }
  | { type: typeof OPEN_MEETING_NOTES; payload: NotesTarget }
  | {
      type: 'REMOVE_MEETING';
      payload: { settings: Settings; id: number };
    }
  | {
      type: 'FETCH_QUICK_TASK_DETAILS';
      payload: { settings: Settings; id: number };
    }
  | {
      type: 'SAVE_QUICK_TASK_DESCRIPTION';
      payload: { settings: Settings; id: number; description: string };
    }
  | {
      type: 'SET_QUICK_TASK_STATE';
      payload: { settings: Settings; id: number; state: string };
    }
  | {
      type: 'FETCH_QUICK_TASKS';
      payload: FetchWorkItemsRequest;
    }
  | {
      type: 'ARCHIVE_QUICK_TASK';
      payload: { settings: Settings; taskId: number };
    }
  | {
      type: 'GET_ACTIVE_WORK_ITEM_CONTEXT';
      payload?: {
        forceResync?: boolean;
      };
    }
  | {
      type: 'FETCH_CHILD_TASKS_FOR_CURRENT_PARENT';
      payload?: {
        preferredParentId?: number;
      };
    }
  | {
      type: 'CREATE_CHILD_TASK';
      payload: {
        title: string;
        preferredParentId?: number;
      };
    }
  | {
      type: 'SET_ACTIVE_WORK_ITEM_PARENT';
      payload: {
        parentId: number;
        targetWorkItemId?: number;
      };
    }
  | {
      type: 'ROTATE_PAT';
      payload: { organization: string };
    }
  | {
      type: 'REVOKE_ALL_EXTENSION_PATS';
      payload: { organization: string };
    }
  | {
      type: 'ENSURE_CONNECTION';
      payload: { organization: string };
    }
  | {
      type: 'RETRY_CONNECTION';
      payload: { organization: string };
    }
  | {
      type: 'DEVOPS_BEARER_CAPTURED';
      payload?: undefined;
    };

function swDebug(message: string): void {
  void chrome.runtime
    .sendMessage({ type: 'SW_DEBUG', payload: { message } })
    .catch(() => undefined);
}

// Lazy ensure / manual retry / auto-recovery on a captured Bearer. Org for the
// auto path comes from the last-visited Azure DevOps context.
const connectionService = createDefaultConnectionService(
  resolveLastVisitedOrg,
  swDebug
);

async function resolveLastVisitedOrg(): Promise<string | null> {
  const stored = await chrome.storage.local.get(
    LAST_VISITED_DEVOPS_CONTEXT_KEY
  );
  const context = parseLastVisitedDevOpsContext(
    stored[LAST_VISITED_DEVOPS_CONTEXT_KEY]
  );
  return context?.organization ?? null;
}

function isSingletonWindowName(name: unknown): name is SingletonWindowName {
  return typeof name === 'string' && name in SINGLETON_WINDOWS;
}

/**
 * Closes the page's window, waits for it to be gone, then reloads; the next
 * worker start reopens it. Done here rather than in the page, whose code stops
 * the moment its window closes.
 */
async function reloadAndReopen(name: SingletonWindowName): Promise<void> {
  await chrome.storage.local.set({ [REOPEN_AFTER_RELOAD_KEY]: name });
  const windowIds = new Set(
    (await findSingletonWindowTabs(name))
      .map((tab) => tab.windowId)
      .filter((id): id is number => id != null)
  );
  console.info(`[reload] closing ${windowIds.size} ${name} window(s)`);
  await Promise.all(
    [...windowIds].map((id) => chrome.windows.remove(id).catch(() => undefined))
  );
  for (let waited = 0; waited < 3000; waited += 100) {
    if ((await findSingletonWindowTabs(name)).length === 0) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  console.info('[reload] reloading the extension');
  chrome.runtime.reload();
}

/** Reopens the page that asked for the extension reload, once. */
const DAY_TASK_CACHE_KEY = 'dayTaskToday';

function quickTaskParents(settings: Settings): number[] {
  return [
    Number(settings.quickTaskParentId.trim()),
    Number(settings.quickTaskArchiveId.trim())
  ];
}

/**
 * Adds an entry to the day's task as a comment. The task's id is kept once per
 * day; on a new day it is looked up by title and created when there is none.
 */
async function addDayEntry(
  settings: Settings,
  date: string,
  text: string
): Promise<void> {
  const context = await resolveWorkItemsContext(settings);
  const cached = (await chrome.storage.local.get(DAY_TASK_CACHE_KEY))[
    DAY_TASK_CACHE_KEY
  ] as { date: string; id: number } | undefined;
  let id = cached?.date === date ? cached.id : null;
  if (id === null) {
    const [found] = await fetchDayTasks(
      context.organization,
      context.project,
      quickTaskParents(settings),
      [date]
    );
    id =
      found?.id ??
      (
        await createQuickTask({
          organization: context.organization,
          project: context.project,
          parentId: Number(settings.quickTaskParentId.trim()),
          title: `${DAY_TITLE_PREFIX}${date}`,
          description: `<div>Daily notes for ${date}</div>`,
          tags: DAY_TAG,
          pageTitle: '',
          pageUrl: '',
          assignedTo: settings.assignedTo
        })
      ).id;
    await chrome.storage.local.set({ [DAY_TASK_CACHE_KEY]: { date, id } });
  }
  await saveMeetingComment(
    context.organization,
    context.project,
    id,
    dayEntryHtml(text, Date.now()),
    null
  );
}

const NOTES_ALARM = 'meetingNotes';
const SCHEDULE_MAX_AGE_MS = 15 * 60_000;
const NOTES_KEEP_MS = 30 * 24 * 3_600_000;

/** Opens the notes window on an occurrence, or brings it to the front on it. */
async function openMeetingNotes(target: NotesTarget): Promise<void> {
  const note = await readNote(target);
  await chrome.storage.local.set({
    [NOTES_TARGET_KEY]: target,
    [storageKeyOf(target)]: { ...note, ...target }
  });
  await openSingletonWindow('meetingNotes');
}

let notesFlush: Promise<void> = Promise.resolve();

/**
 * Writes every note whose text differs from what the task holds, one comment
 * per occurrence, rewritten in place. A failure stays on the note and is tried
 * again on the next run; saved notes older than a month are dropped.
 */
function flushMeetingNotes(): Promise<void> {
  notesFlush = notesFlush.then(async () => {
    const notes = await readAllNotes();
    const stale = notes
      .filter((n) => !isUnsaved(n) && n.end < Date.now() - NOTES_KEEP_MS)
      .map(storageKeyOf);
    if (stale.length > 0) {
      await chrome.storage.local.remove(stale);
    }
    const pending = notes.filter(isUnsaved);
    if (pending.length === 0) {
      return;
    }
    const settings = await loadSettings();
    const context = await resolveWorkItemsContext(settings);
    for (const note of pending) {
      let saved: {
        commentId: number | null;
        savedText: string | null;
        error?: string;
      };
      try {
        const commentId = await saveMeetingComment(
          context.organization,
          context.project,
          note.taskId,
          noteHtml(note),
          note.commentId
        );
        saved = { commentId, savedText: note.text };
      } catch (error) {
        saved = {
          commentId: note.commentId,
          savedText: note.savedText,
          error: (error as Error).message
        };
      }
      // Read again: the window may have been typed in while this was saving.
      const current = await readNote(note);
      await chrome.storage.local.set({
        [storageKeyOf(note)]: { ...current, ...saved }
      });
    }
  });
  return notesFlush;
}

/** The time-box tasks, fetched at most every quarter hour. */
async function scheduledMeetings(): Promise<Meeting[]> {
  const stored = (await chrome.storage.local.get(NOTES_SCHEDULE_KEY))[
    NOTES_SCHEDULE_KEY
  ] as { at: number; meetings: Meeting[] } | undefined;
  if (stored && Date.now() - stored.at < SCHEDULE_MAX_AGE_MS) {
    return stored.meetings;
  }
  const settings = await loadSettings();
  const parents = [
    Number(settings.quickTaskParentId.trim()),
    Number(settings.quickTaskArchiveId.trim())
  ];
  if (!parents.some((id) => Number.isInteger(id) && id > 0)) {
    return [];
  }
  const context = await resolveWorkItemsContext(settings);
  const meetings = meetingsOfTasks(
    await fetchMeetingTasks(
      context.organization,
      context.project,
      parents,
      MEETING_TAG
    )
  );
  await chrome.storage.local.set({
    [NOTES_SCHEDULE_KEY]: { at: Date.now(), meetings }
  });
  return meetings;
}

/** Brings the notes window up on a meeting that has just started. */
async function checkMeetingNotes(): Promise<void> {
  const now = Date.now();
  const last = (await chrome.storage.local.get(NOTES_LAST_CHECK_KEY))[
    NOTES_LAST_CHECK_KEY
  ] as number | undefined;
  await chrome.storage.local.set({ [NOTES_LAST_CHECK_KEY]: now });
  await flushMeetingNotes().catch(() => undefined);
  const from = Math.max(last ?? now - 60_000, now - 30 * 60_000);
  const due = meetingsStarting(await scheduledMeetings(), from, now).filter(
    (target) => target.end > now
  );
  const latest = due.at(-1);
  if (latest) {
    await openMeetingNotes(latest);
  }
}

void chrome.alarms.get(NOTES_ALARM).then((alarm) => {
  if (!alarm) {
    void chrome.alarms.create(NOTES_ALARM, { periodInMinutes: 1 });
  }
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === NOTES_ALARM) {
    void checkMeetingNotes().catch((error: unknown) => {
      console.warn('Meeting notes check failed', error);
    });
  }
});
// The notes window cannot finish a request while it closes, so the worker
// writes what it left behind.
chrome.windows.onRemoved.addListener(() => {
  void flushMeetingNotes().catch(() => undefined);
});

async function reopenAfterReload(): Promise<void> {
  const stored = await chrome.storage.local.get(REOPEN_AFTER_RELOAD_KEY);
  const name: unknown = stored[REOPEN_AFTER_RELOAD_KEY];
  if (name === undefined) {
    return;
  }
  await chrome.storage.local.remove(REOPEN_AFTER_RELOAD_KEY);
  console.info('[reload] reopen note found', name);
  if (isSingletonWindowName(name)) {
    await openSingletonWindow(name);
    console.info(`[reload] reopened ${name}`);
  }
}

/** Notes when the extension loaded; session storage is empty only then. */
async function markLoaded(): Promise<void> {
  const stored = await chrome.storage.session.get(LOADED_AT_KEY);
  if (typeof stored[LOADED_AT_KEY] !== 'number') {
    await chrome.storage.session.set({ [LOADED_AT_KEY]: Date.now() });
  }
}

// Every worker start, not onInstalled: whether that fires for a reload is up
// to the browser, and the reopen note is one-shot anyway.
void markLoaded().catch(() => undefined);
void reopenAfterReload().catch((error: unknown) => {
  console.warn('[reload] could not reopen', error);
});

chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  void seedLastVisitedFromActiveTab();
});

chrome.runtime.onStartup.addListener(() => {
  void seedLastVisitedFromActiveTab();
});

void seedLastVisitedFromActiveTab();

chrome.tabs.onActivated.addListener((activeInfo) => {
  void chrome.tabs
    .get(activeInfo.tabId)
    .then((tab) =>
      Promise.all([
        recordLastVisitedDevOpsContext(tab.url),
        recordLastVisitedWorkItemRef(tab.url),
        recordRecentWorkItemVisit(tab.url, tab.title)
      ])
    )
    .catch(() => undefined);
});

// A bookmark saved on a host an app covers goes under that app. The browser's
// own star is the one place a bookmark is made without this extension being
// asked where it should go.
chrome.bookmarks?.onCreated.addListener((id, node) => {
  void fileNewBookmark(id, node);
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  const candidateUrl = changeInfo.url ?? tab.url;
  void recordLastVisitedDevOpsContext(candidateUrl);
  void recordLastVisitedWorkItemRef(candidateUrl);
  void recordRecentWorkItemVisit(candidateUrl, tab.title);
});

chrome.runtime.onMessage.addListener(
  (message: RuntimeMessage, _sender, sendResponse) => {
    if (message.type === 'PING_SERVICE_WORKER') {
      sendResponse({ ok: true, result: 'pong' });
      return;
    }

    if (message.type === 'OPEN_FAVORITES_SEARCH') {
      // The panel's trigger goes through the worker too, so the button and the
      // shortcut cannot disagree about where the search opens.
      openFavoritesSearch()
        .then((surface) => sendResponse({ ok: true, result: surface }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'SEARCH_BOOKMARKS') {
      // The palette runs in a page, which has no bookmarks API of its own — and
      // cannot load the favicon cache either, so the icons come with the rows.
      searchAllBookmarks(message.payload.term)
        .then(async (result) => ({
          result,
          icons: await loadFavicons(
            result.bookmarks.map((entry) => entry.page.url)
          )
        }))
        .then(({ result, icons }) =>
          sendResponse({ ok: true, result: { ...result, icons } })
        )
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'GET_FAVORITES_PALETTE_DATA') {
      loadFavoritesPaletteData()
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'SET_PALETTE_PINNED') {
      setPalettePinned(message.payload.pinned)
        .then(() => sendResponse({ ok: true, result: null }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'OPEN_SETTINGS_WINDOW') {
      openSingletonWindow('settings')
        .then(() => sendResponse({ ok: true, result: null }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'OPEN_WORK_ITEM') {
      openWorkItem(message.payload.id, message.payload.url)
        .then(() => sendResponse({ ok: true, result: null }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'OPEN_APP_TARGET') {
      openAppTarget(message.payload.app, message.payload.url)
        .then(() => sendResponse({ ok: true, result: null }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'RUN_QUICK_COMMAND') {
      runQuickCommand(message.payload.id, message.payload.args)
        .then((result) =>
          sendResponse(
            'error' in result
              ? { ok: false, error: result.error }
              : { ok: true, result: result.message }
          )
        )
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'ADD_APP_ENVIRONMENT') {
      const { app, env, url } = message.payload;
      loadSettings()
        .then((settings) =>
          addAppEnvironment(settings.bookmarkFolderName, app, env, url)
        )
        .then((result) =>
          sendResponse(
            'error' in result
              ? { ok: false, error: result.error }
              : { ok: true, result: null }
          )
        )
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'GET_BROWSING_WINDOW_ID') {
      browsingWindowId()
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'OPEN_SIDE_PANEL') {
      openSidePanelForCurrentWindow()
        .then(() => sendResponse({ ok: true, result: null }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'OPEN_PANEL_WINDOW') {
      openSingletonWindow('panel')
        .then(() => sendResponse({ ok: true, result: null }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'OPEN_BOOKMARK_MANAGER') {
      openBookmarkManager(message.payload?.bookmarkId)
        .then(() => sendResponse({ ok: true, result: null }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'OPEN_WINDOW_DECK') {
      // One instance, raised rather than reopened: it is meant to be parked
      // somewhere and left, so a second copy would be in the way of the first.
      openSingletonWindow('windows')
        .then(() => sendResponse({ ok: true, result: null }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'RELOAD_AND_REOPEN') {
      const { name } = message.payload;
      if (!isSingletonWindowName(name)) {
        sendResponse({ ok: false, error: `No window named ${name}.` });
        return false;
      }
      // Answered first: the page asking is about to be closed.
      sendResponse({ ok: true, result: null });
      void reloadAndReopen(name).catch((error: unknown) => {
        console.warn('[reload] could not reload', error);
      });
      return false;
    }

    if (message.type === 'OPEN_WORK_DAY_DASHBOARD') {
      openSingletonWindow('workDay')
        .then((raised) => {
          // Asking for the dashboard again means today is wanted fresh.
          if (raised) {
            chrome.runtime
              .sendMessage({ type: REFRESH_WORK_DAY_TODAY })
              .catch(() => undefined);
          }
          sendResponse({ ok: true, result: null });
        })
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'FETCH_WORK_DAY_ACTIVITY') {
      const { settings, from, to } = message.payload;
      resolveWorkItemsContext(settings)
        .then((context) =>
          fetchWindowActivity(
            context.organization,
            context.project,
            settings.assignedTo,
            { from, to }
          )
        )
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'FETCH_WORK_DAY_PULL_REQUESTS') {
      const { settings, from, to, commits } = message.payload;
      resolveWorkItemsContext(settings)
        .then((context) =>
          fetchPullRequestDay(
            context.organization,
            context.project,
            settings.assignedTo,
            { from, to },
            commits
          )
        )
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'FETCH_WORK_DAY_REPLIES') {
      const { settings } = message.payload;
      resolveWorkItemsContext(settings)
        .then((context) =>
          fetchReplies(
            context.organization,
            context.project,
            settings.assignedTo
          )
        )
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'OPEN_STARRED_PAGE') {
      // Sent by the in-page palette, which cannot manage tabs itself.
      openStarredPage(message.payload.url, message.payload.newTab === true)
        .then(() => sendResponse({ ok: true, result: null }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'GET_ACTIVE_WORK_ITEM_CONTEXT') {
      resolveRuntimeActiveWorkItemUrl(Boolean(message.payload?.forceResync))
        .then((url) => resolveActiveWorkItemContext(url))
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'FETCH_CHILD_TASKS_FOR_CURRENT_PARENT') {
      resolveRuntimeActiveWorkItemUrl(false)
        .then((url) =>
          fetchChildTasksForActiveParent(
            url,
            message.payload?.preferredParentId
          )
        )
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'CREATE_CHILD_TASK') {
      resolveRuntimeActiveWorkItemUrl(false)
        .then((url) =>
          createChildTaskFromActivePage(
            message.payload.title,
            url,
            message.payload.preferredParentId
          )
        )
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'SET_ACTIVE_WORK_ITEM_PARENT') {
      resolveRuntimeActiveWorkItemUrl(false)
        .then((url) =>
          setParentForActiveWorkItem(
            url,
            message.payload.parentId,
            message.payload.targetWorkItemId
          )
        )
        .then(() => sendResponse({ ok: true, result: null }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'ROTATE_PAT') {
      const { organization } = message.payload;

      (async () => {
        swDebug(`rotate-pat: org="${organization}"`);

        // Step 1 — find DevOps tabs
        const tabs = await chrome.tabs.query({
          url: 'https://dev.azure.com/*'
        });
        swDebug(`rotate-pat: ${tabs.length} DevOps tab(s)`);

        // Step 2 — check bearer across all tabs in parallel (mirrors readBearerFromTab)
        if (tabs.length > 0) {
          const checks = await Promise.all(
            tabs
              .filter((t) => t.id != null)
              .map((t) =>
                Promise.race([
                  chrome.scripting
                    .executeScript({
                      target: { tabId: t.id! },
                      world: 'MAIN',
                      func: () =>
                        typeof (window as unknown as Record<string, unknown>)
                          .__devopsExtCapturedAuth === 'string'
                          ? 'captured'
                          : 'empty'
                    })
                    .then((r) => r[0]?.result as string)
                    .catch(() => 'err'),
                  new Promise<string>((resolve) =>
                    setTimeout(() => resolve('timeout'), 4_500)
                  )
                ])
              )
          );
          const captured = checks.filter((s) => s === 'captured').length;
          const timedOut = checks.filter((s) => s === 'timeout').length;
          swDebug(
            `rotate-pat: bearer — ${captured} captured, ${timedOut} timeout, ${checks.length - captured - timedOut} empty/err`
          );
        }

        // Step 3 — run ensurePat
        swDebug('rotate-pat: calling ensurePat...');
        const outcome = await ensurePat({ organization, force: true });
        swDebug(
          `rotate-pat: ensurePat=${outcome.status}${outcome.mintError ? ` err="${outcome.mintError}"` : ''}`
        );

        if (outcome.status !== 'connected' || !outcome.record) {
          throw new Error(
            outcome.mintError
              ? `PAT creation failed: ${outcome.mintError}`
              : 'Could not rotate the PAT. Open an Azure DevOps tab, wait for it to load, then try again.'
          );
        }
        sendResponse({ ok: true, result: outcome.record });
        // Sync connectionService so it broadcasts CONNECTION_STATUS:connected —
        // without this the side panel banner stays up until the next full reload.
        void connectionService.ensure(organization).catch(() => undefined);
      })().catch((error: Error) =>
        sendResponse({ ok: false, error: error.message })
      );

      return true;
    }

    if (message.type === 'REVOKE_ALL_EXTENSION_PATS') {
      const { organization } = message.payload;
      revokeAllExtensionPats(organization)
        .then((count) => sendResponse({ ok: true, result: count }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'ENSURE_CONNECTION') {
      connectionService
        .ensure(message.payload.organization)
        .then((status) => sendResponse({ ok: true, result: status }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'RETRY_CONNECTION') {
      connectionService
        .retry(message.payload.organization)
        .then((status) => sendResponse({ ok: true, result: status }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'DEVOPS_BEARER_CAPTURED') {
      void connectionService.handleBearerCaptured();
      return;
    }

    if (message.type === 'ARCHIVE_QUICK_TASK') {
      const { settings, taskId } = message.payload;
      const archiveId = Number(settings.quickTaskArchiveId.trim());

      resolveWorkItemsContext(settings)
        .then((context) =>
          archiveQuickTask({
            organization: context.organization,
            project: context.project,
            taskId,
            archiveId
          })
        )
        .then(() => sendResponse({ ok: true, result: taskId }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'FETCH_QUICK_TASKS') {
      resolveWorkItemsContext(message.payload.settings)
        .then((context) => fetchQuickTaskItems(message.payload, context))
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'FETCH_MEETINGS') {
      const { settings, tag } = message.payload;
      resolveWorkItemsContext(settings)
        .then((context) =>
          fetchMeetingTasks(
            context.organization,
            context.project,
            [
              Number(settings.quickTaskParentId.trim()),
              Number(settings.quickTaskArchiveId.trim())
            ],
            tag
          )
        )
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'FETCH_DAY_TASKS') {
      const { settings, dates } = message.payload;
      resolveWorkItemsContext(settings)
        .then((context) =>
          fetchDayTasks(
            context.organization,
            context.project,
            quickTaskParents(settings),
            dates
          )
        )
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'ADD_DAY_ENTRY') {
      const { settings, date, text } = message.payload;
      addDayEntry(settings, date, text)
        .then(() => sendResponse({ ok: true, result: null }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === SAVE_MEETING_NOTES) {
      flushMeetingNotes()
        .then(readAllNotes)
        .then((notes) => {
          const failed = notes.find((n) => n.error && isUnsaved(n));
          sendResponse(
            failed
              ? { ok: false, error: failed.error }
              : { ok: true, result: null }
          );
        })
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === OPEN_MEETING_NOTES) {
      openMeetingNotes(message.payload)
        .then(() => sendResponse({ ok: true, result: null }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'UPDATE_MEETING') {
      void chrome.storage.local.remove(NOTES_SCHEDULE_KEY);
      const { settings, id, title, description } = message.payload;
      resolveWorkItemsContext(settings)
        .then((context) =>
          updateMeetingTask(
            context.organization,
            context.project,
            id,
            title,
            description
          )
        )
        .then(() => sendResponse({ ok: true, result: null }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'REMOVE_MEETING') {
      void chrome.storage.local.remove(NOTES_SCHEDULE_KEY);
      const { settings, id } = message.payload;
      resolveWorkItemsContext(settings)
        .then((context) =>
          removeMeetingTask(context.organization, context.project, id)
        )
        .then(() => sendResponse({ ok: true, result: null }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'FETCH_QUICK_TASK_DETAILS') {
      const { settings, id } = message.payload;
      resolveWorkItemsContext(settings)
        .then((context) =>
          fetchQuickTaskDetails(context.organization, context.project, id)
        )
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'SAVE_QUICK_TASK_DESCRIPTION') {
      const { settings, id, description } = message.payload;
      resolveWorkItemsContext(settings)
        .then((context) =>
          saveQuickTaskDescription(
            context.organization,
            context.project,
            id,
            description
          )
        )
        .then(() => sendResponse({ ok: true, result: null }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'SET_QUICK_TASK_STATE') {
      const { settings, id, state } = message.payload;
      resolveWorkItemsContext(settings)
        .then((context) =>
          setQuickTaskState(context.organization, context.project, id, state)
        )
        .then(() => sendResponse({ ok: true, result: null }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'CREATE_QUICK_TASK') {
      void chrome.storage.local.remove(NOTES_SCHEDULE_KEY);
      const {
        settings,
        pageTitle,
        pageUrl,
        title,
        noteUrl,
        description,
        tags
      } = message.payload;
      const parentId = Number(settings.quickTaskParentId.trim());

      resolveWorkItemsContext(settings)
        .then((context) =>
          createQuickTask({
            organization: context.organization,
            project: context.project,
            parentId,
            title,
            noteUrl,
            description,
            tags,
            pageTitle,
            pageUrl,
            assignedTo: settings.assignedTo
          })
        )
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'GET_ADO_THEME') {
      resolveWorkItemsContext(message.payload.settings)
        .then((context) => fetchAdoTheme(context.organization))
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'SET_ADO_THEME') {
      const { theme } = message.payload;
      resolveWorkItemsContext(message.payload.settings)
        .then((context) => setAdoTheme(context.organization, theme))
        .then(() => reloadActiveAzureDevOpsTab())
        .then(() => sendResponse({ ok: true, result: theme }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'FETCH_ORPHAN_WORK_ITEMS') {
      resolveWorkItemsContext(message.payload.settings)
        .then((context) =>
          fetchOrphanCandidates(context.organization, context.project)
        )
        .then((candidates) =>
          sendResponse({
            ok: true,
            result: selectOrphans(
              candidates,
              parentlessByDesign(message.payload.settings)
            )
          })
        )
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'FETCH_IN_PROGRESS_BY_ME') {
      resolveWorkItemsContext(message.payload.settings)
        .then((context) =>
          fetchInProgressByMe(
            context.organization,
            context.project,
            message.payload.state,
            message.payload.settings.assignedTo
          )
        )
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'PARENT_WORK_ITEMS') {
      const { items, parentId } = message.payload;
      resolveWorkItemsContext(message.payload.settings)
        .then(async (context) => {
          // The parent's type decides what may go under it, and only the
          // service worker can read it: a Feature is not in the list the panel
          // is showing. Checked before anything is written, and partially — the
          // ones that fit are moved and the rest come back with a reason.
          const parent = await getWorkItemDetails(
            context.organization,
            context.project,
            parentId
          );
          const { allowed, refused } = checkBulkParent(
            {
              ids: items.map((item) => item.id),
              candidates: items.map((item) => ({
                id: item.id,
                title: '',
                workItemType: item.workItemType,
                state: '',
                parentId: null,
                url: ''
              }))
            },
            parentId,
            parent.workItemType
          );

          const outcome =
            allowed.length === 0
              ? { parented: [], failed: [] }
              : await parentWorkItemsInDevOps(
                  context.organization,
                  context.project,
                  allowed,
                  parentId
                );

          return { ...outcome, refused };
        })
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'FETCH_PULL_REQUEST_ACTIVITY') {
      resolveWorkItemsContext(message.payload.settings)
        .then((context) =>
          fetchPullRequestActivity(context.organization, context.project)
        )
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'FETCH_CLOSED_PARENT_ROLLUP') {
      resolveWorkItemsContext(message.payload.settings)
        .then((context) => fetchClosedParentRollup(message.payload, context))
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type === 'FETCH_AUTHORED_WORK_ITEMS') {
      resolveWorkItemsContext(message.payload.settings)
        .then((context) => fetchAuthoredWorkItems(message.payload, context))
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error: Error) =>
          sendResponse({ ok: false, error: error.message })
        );
      return true;
    }

    if (message.type !== 'FETCH_WORK_ITEMS') {
      return;
    }

    resolveWorkItemsContext(message.payload.settings)
      .then((context) => fetchWorkItems(message.payload, context))
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error: Error) =>
        sendResponse({ ok: false, error: error.message })
      );

    return true;
  }
);

async function resolveWorkItemsContext(
  settings: Settings
): Promise<{ organization: string; project: string }> {
  const orgOverride = settings.organization.trim();
  const projectOverride = settings.project.trim();

  const stored = await chrome.storage.local.get(
    LAST_VISITED_DEVOPS_CONTEXT_KEY
  );
  const lastVisited = parseLastVisitedDevOpsContext(
    stored[LAST_VISITED_DEVOPS_CONTEXT_KEY]
  );

  const fallbackContext =
    lastVisited ?? (await findDevOpsContextFromTabsForFallback());

  if (!lastVisited && fallbackContext) {
    await chrome.storage.local.set({
      [LAST_VISITED_DEVOPS_CONTEXT_KEY]: fallbackContext
    });
  }

  const organization = orgOverride || (fallbackContext?.organization ?? '');
  const project = projectOverride || (fallbackContext?.project ?? '');

  if (!organization || !project) {
    throw new Error(
      'Organization/project not resolved. Open a dev.azure.com project once or set overrides in Settings.'
    );
  }

  return { organization, project };
}

async function recordLastVisitedDevOpsContext(
  rawUrl: string | undefined
): Promise<void> {
  if (!rawUrl) {
    return;
  }

  const context = tryCreateLastVisitedDevOpsContext(rawUrl);
  if (!context) {
    return;
  }

  await chrome.storage.local.set({
    [LAST_VISITED_DEVOPS_CONTEXT_KEY]: context
  });
}

/**
 * Keeps the recently visited work items, for the `#` list.
 *
 * The title comes from the tab, because that is the only readable thing about a
 * work item available without fetching it — and the point of the list is to
 * recognise one you have seen rather than to remember its number.
 */
async function recordRecentWorkItemVisit(
  rawUrl: string | undefined,
  title: string | undefined
): Promise<void> {
  if (!rawUrl) {
    return;
  }
  const id = getWorkItemIdFromUrl(rawUrl);
  if (!id) {
    return;
  }

  const stored = await chrome.storage.local.get(RECENT_WORK_ITEMS_KEY);
  const list = Array.isArray(stored[RECENT_WORK_ITEMS_KEY])
    ? (stored[RECENT_WORK_ITEMS_KEY] as RecentWorkItem[])
    : [];

  await chrome.storage.local.set({
    [RECENT_WORK_ITEMS_KEY]: recordRecentWorkItem(list, {
      id: Number(id),
      title: (title ?? '').trim(),
      url: rawUrl,
      at: Date.now()
    })
  });
}

async function loadRecentWorkItems(): Promise<RecentWorkItem[]> {
  const stored = await chrome.storage.local.get(RECENT_WORK_ITEMS_KEY);
  return Array.isArray(stored[RECENT_WORK_ITEMS_KEY])
    ? (stored[RECENT_WORK_ITEMS_KEY] as RecentWorkItem[])
    : [];
}

/**
 * Opens a work item, reusing a tab already showing it.
 *
 * A recently visited item carries its own address. A number typed by hand does
 * not, so it is built from the organization and project — the saved settings
 * first, then the last Azure DevOps page visited, which is what makes typing a
 * number work before anything has been configured.
 */
async function openWorkItem(id: number, url?: string): Promise<void> {
  let target = url;

  if (target === undefined) {
    const settings = await loadSettings();
    let organization = settings.organization;
    let project = settings.project;

    if (!organization.trim() || !project.trim()) {
      const stored = await chrome.storage.local.get(
        LAST_VISITED_DEVOPS_CONTEXT_KEY
      );
      const context = parseLastVisitedDevOpsContext(
        stored[LAST_VISITED_DEVOPS_CONTEXT_KEY]
      );
      organization = organization.trim() || (context?.organization ?? '');
      project = project.trim() || (context?.project ?? '');
    }

    target = buildWorkItemUrl(organization, project, id) ?? undefined;
  }

  if (target === undefined) {
    throw new Error(
      'No organization and project yet. Visit an Azure DevOps page or set them in Settings.'
    );
  }

  const tabs = await chrome.tabs.query({});
  const open = tabs.find(
    (tab) => tab.url !== undefined && isSamePage(tab.url, target)
  );
  if (open?.id != null) {
    await chrome.tabs.update(open.id, { active: true });
    if (open.windowId != null) {
      await chrome.windows.update(open.windowId, { focused: true });
    }
    return;
  }

  const windowId = await browsingWindowId();
  await chrome.tabs.create({
    url: target,
    ...(windowId === null ? {} : { windowId })
  });
  if (windowId !== null) {
    await chrome.windows.update(windowId, { focused: true });
  }
}

async function recordLastVisitedWorkItemRef(
  rawUrl: string | undefined
): Promise<void> {
  if (!rawUrl) {
    return;
  }

  const ref = tryCreateLastVisitedWorkItemRef(rawUrl);
  if (!ref) {
    return;
  }

  await chrome.storage.local.set({
    [LAST_VISITED_WORK_ITEM_REF_KEY]: ref
  });
}

async function seedLastVisitedFromActiveTab(): Promise<void> {
  const tabs = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true
  });
  await Promise.all([
    recordLastVisitedDevOpsContext(tabs[0]?.url),
    recordLastVisitedWorkItemRef(tabs[0]?.url)
  ]);
}

async function findDevOpsContextFromTabsForFallback() {
  const activeTabs = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true
  });
  const allTabs = await chrome.tabs.query({});
  const candidateUrls = [...activeTabs, ...allTabs].map((tab) => tab.url);

  for (const rawUrl of candidateUrls) {
    const context = tryCreateLastVisitedDevOpsContext(rawUrl ?? '');
    if (context) {
      return context;
    }
  }

  return null;
}

async function resolveRuntimeActiveWorkItemUrl(
  forceResync: boolean
): Promise<string> {
  if (forceResync) {
    const refreshedUrl = await findWorkItemUrlFromTabsForFallback();
    if (refreshedUrl) {
      await recordLastVisitedWorkItemRef(refreshedUrl);
      return refreshedUrl;
    }
  }

  const stored = await chrome.storage.local.get(LAST_VISITED_WORK_ITEM_REF_KEY);
  const storedRef = parseLastVisitedWorkItemRef(
    stored[LAST_VISITED_WORK_ITEM_REF_KEY]
  );

  if (storedRef) {
    return storedRef.url;
  }

  const fallbackUrl = await findWorkItemUrlFromTabsForFallback();
  if (fallbackUrl) {
    await recordLastVisitedWorkItemRef(fallbackUrl);
    return fallbackUrl;
  }

  throw new Error(
    'No recent Azure DevOps work item view found. Open a work item once to hydrate context.'
  );
}

async function findWorkItemUrlFromTabsForFallback(): Promise<string | null> {
  const activeTabs = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true
  });
  const allTabs = await chrome.tabs.query({});
  const candidateUrls = [...activeTabs, ...allTabs].map((tab) => tab.url);

  for (const rawUrl of candidateUrls) {
    if (!rawUrl) {
      continue;
    }

    if (tryCreateLastVisitedWorkItemRef(rawUrl)) {
      return rawUrl;
    }
  }

  return null;
}
