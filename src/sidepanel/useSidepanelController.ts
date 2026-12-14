import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActiveWorkItemContext,
  ChildTaskItem,
  ClosedDateRange,
  ParentSuggestionGroup,
  ParentSuggestionItem,
  ParentSuggestionStore,
  Settings,
  WorkItem,
  WorkItemResult,
  WorkItemsFetchScope
} from '@/types';
import {
  clearPinnedActiveWorkItemContext,
  loadActiveSidepanelTab,
  loadCachedWorkItems,
  loadHiddenChildTaskStates,
  loadPinnedQuickTaskIds,
  loadBookmarkBaseline,
  loadStarredPages,
  saveBookmarkBaseline,
  saveStarredPages,
  savePinnedQuickTaskIds,
  loadLastVisitedDevOpsContext,
  loadParentSuggestions,
  loadPinnedActiveWorkItemContext,
  loadRecentFeaturesCollapsed,
  loadSettings,
  loadShowWorkItemParentDetails,
  loadWorkItemsClosedDateRange,
  saveActiveSidepanelTab,
  saveCachedWorkItems,
  saveHiddenChildTaskStates,
  saveLastVisitedDevOpsContext,
  savePinnedActiveWorkItemContext,
  saveRecentFeaturesCollapsed,
  saveSettings,
  saveShowWorkItemParentDetails,
  saveWorkItemsClosedDateRange,
  saveQuickTaskLinks,
  setParentSuggestionPinned,
  upsertParentSuggestion
} from './chromeStorage';
import { defaultSettings } from './defaultSettings';
import {
  areClosedDateRangesEqual,
  createDefaultClosedDateRange,
  isTodayDateInputValue,
  isValidClosedDateRange
} from './workItemsDateRange';
import { navigateToWorkItem } from './navigateToWorkItem';
import { deduplicateTabs } from './deduplicateTabs';
import { closeStaleTabs, resolveStaleTabDays } from './staleTabs';
import { addAppEnvironment } from './apps/appsFolder';
import {
  loadTabGroupOrder,
  TAB_GROUP_ORDER_KEY,
  useTabGroups
} from './useTabGroups';
import {
  fetchOrphanWorkItems,
  parentWorkItems
} from './tabMessaging/fetchOrphanWorkItems';
import { fetchInProgressByMe } from './tabMessaging/fetchInProgressByMe';
import type { InProgressByMe } from '@/devops/inProgressByMe';
import type { OrphansMode } from './work-items/atoms/orphansMode';
import type { OrphanCandidate } from '@/devops/orphanWorkItems';
import {
  createChildTask,
  archiveQuickTask,
  createQuickTask,
  ensureConnection,
  fetchAuthoredWorkItems,
  fetchClosedParentRollup,
  fetchPullRequestActivity,
  fetchQuickTasks,
  fetchChildTasksForCurrentParent,
  fetchWorkItems,
  getActiveTabId,
  getActiveWorkItemContext,
  getAdoTheme,
  isActiveTabAzureDevOps,
  openFavoritesSearch,
  setAdoTheme,
  retryConnection,
  setActiveWorkItemParent,
  type ConnectionStatus
} from './tabMessaging';
import type { WorkItemListTab } from './work-items/atoms/WorkItemListTabs';
import {
  sortQuickTasks,
  togglePinnedId
} from './work-items/atoms/quickTaskSorting';
import {
  ALL_STALE_LISTS,
  NO_STALE_LISTS,
  markFresh,
  needsReload,
  type StaleLists
} from './work-items/atoms/staleLists';
import {
  describeReconcile,
  reconcileBookmarkFolder,
  type BookmarkBaseline
} from './bookmarkSync';
import {
  isPageStarred,
  listOpenablePages,
  toggleStarredPage,
  type StarredPage
} from './starredPages';
import {
  describeShortcutRun,
  getShortcutRunLevel,
  isShortcutRun,
  SHORTCUT_RUN_KEY
} from './shortcutDiagnostics';
import {
  buildQuickTaskLinks,
  describeQuickTaskBookmarkSync,
  syncQuickTaskBookmarks
} from './quickTaskBookmarks';
import {
  applyTheme,
  loadLastKnownTheme,
  saveLastKnownTheme,
  saveThemeTokens
} from './theme';
import {
  applyThemeOverrides,
  readThemePalettes,
  resolvePalette
} from './themeTokens';
import type { AdoTheme } from '@/devops/theme';
import type { PullRequestActivityItem } from '@/types';
import type { DebugLogEntry } from './DebugConsolePane';
import type { SidepanelTabId } from './Tabs';
import { tryCreateLastVisitedDevOpsContext } from '../devops/lastVisitedContext';
import { isAzureDevOpsUrl } from './tabMessaging/isAzureDevOpsUrl';
import { normalizeTimeBoxPrefixes } from '@/workday/timeBoxPrefixes';

interface StatusMessage {
  kind: 'info' | 'success' | 'error';
  text: string;
}

const EMPTY_PARENT_SUGGESTIONS: ParentSuggestionStore = {
  recentByGroup: {
    parentable: [],
    feature: []
  },
  pinnedIdsByGroup: {
    parentable: [],
    feature: []
  }
};

const MAX_DYNAMIC_SUGGESTIONS = 5;
const MAX_IN_MEMORY_SUGGESTIONS = 40;
const MAX_DEBUG_LOG_ENTRIES = 120;

/**
 * How long to wait for bookmark events to settle before reconciling. A synced
 * change arrives as a burst of per-bookmark events; reconciling on each one
 * would read half-applied state.
 */
const BOOKMARK_EVENT_DEBOUNCE_MS = 400;

export interface SidepanelControllerOptions {
  /**
   * Opens on this tab instead of the one last used. Given by a window that
   * exists to show one thing — the settings window — where restoring the
   * remembered tab would show the wrong thing and lose the reason it opened.
   */
  initialTab?: SidepanelTabId;
}

export function useSidepanelController({
  initialTab
}: SidepanelControllerOptions = {}) {
  const [activeTab, setActiveTab] = useState<SidepanelTabId>(
    initialTab ?? 'work-items'
  );
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  // What is actually persisted, so the Settings tab can tell a draft from a
  // saved value and only offer Save when something differs.
  const [savedSettings, setSavedSettings] = useState<Settings>(defaultSettings);
  const [isLoading, setIsLoading] = useState(false);
  const [isCreatingTask, setIsCreatingTask] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [activeWorkItemContext, setActiveWorkItemContext] =
    useState<ActiveWorkItemContext | null>(null);
  const [parentWorkItemId, setParentWorkItemId] = useState<number | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  const [childTasks, setChildTasks] = useState<ChildTaskItem[]>([]);
  const [loadingMessage, setLoadingMessage] = useState('Loading...');
  const [result, setResult] = useState<WorkItemResult | null>(null);
  const [statusMessage, setStatusMessage] = useState<StatusMessage | null>(
    null
  );
  const [createTaskStatusMessage, setCreateTaskStatusMessage] =
    useState<StatusMessage | null>(null);
  const [hasFetchedOnce, setHasFetchedOnce] = useState(false);
  // Which list the Work items tab is showing, plus the lazily-loaded Authored
  // data. `null` means "not fetched yet", which is distinct from an empty list.
  const [orphans, setOrphans] = useState<OrphanCandidate[] | null>(null);
  const [isOrphansLoading, setIsOrphansLoading] = useState(false);
  const [orphansError, setOrphansError] = useState<string | null>(null);
  const [orphansStatus, setOrphansStatus] = useState<string | null>(null);
  const [tabGroupOrder, setTabGroupOrder] = useState<string[]>([]);
  const { groups: tabGroups } = useTabGroups(
    savedSettings.bookmarkFolderName,
    tabGroupOrder
  );

  // The dragged order is browser-local panel state, read once on open.
  useEffect(() => {
    void loadTabGroupOrder().then(setTabGroupOrder);
  }, []);
  const [orphansMode, setOrphansMode] = useState<OrphansMode>('orphans');
  const [inProgressByMe, setInProgressByMe] = useState<InProgressByMe | null>(
    null
  );
  const [inProgressState, setInProgressState] = useState('');
  const [activeListTab, setActiveListTab] = useState<WorkItemListTab>('todo');
  const [authoredItems, setAuthoredItems] = useState<WorkItem[] | null>(null);
  const [isAuthoredLoading, setIsAuthoredLoading] = useState(false);
  const [authoredError, setAuthoredError] = useState<string | null>(null);
  // Closed list rolled up to finished parents. Loaded only while "show task
  // parent details" is on, since it needs every parent's child states.
  const [closedParentRollup, setClosedParentRollup] = useState<
    WorkItem[] | null
  >(null);
  const [isClosedRollupLoading, setIsClosedRollupLoading] = useState(false);
  const [closedRollupError, setClosedRollupError] = useState<string | null>(
    null
  );
  // Pull requests I am involved in. Loaded on first opening the PRs tab, since
  // it scans comment threads across every candidate PR.
  const [pullRequests, setPullRequests] = useState<
    PullRequestActivityItem[] | null
  >(null);
  const [isPullRequestsLoading, setIsPullRequestsLoading] = useState(false);
  const [pullRequestsError, setPullRequestsError] = useState<string | null>(
    null
  );
  // Quick tasks: the catch-all parent's children, in every state.
  const [quickTasks, setQuickTasks] = useState<WorkItem[] | null>(null);
  const [isQuickTasksLoading, setIsQuickTasksLoading] = useState(false);
  const [quickTasksError, setQuickTasksError] = useState<string | null>(null);
  const [pinnedQuickTaskIds, setPinnedQuickTaskIds] = useState<number[]>([]);
  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  // Lists the last refetch invalidated. They keep their rows on screen and
  // refresh in place, so a list never blanks out while loading.
  const [staleLists, setStaleLists] = useState<StaleLists>(NO_STALE_LISTS);
  // The task the last quick-task creation produced, kept as a one-click link.
  const [createdQuickTask, setCreatedQuickTask] = useState<{
    id: number;
    url: string;
  } | null>(null);
  // Starred Azure DevOps pages, plus the active tab so the menu knows whether
  // the current page can be starred.
  const [starredPages, setStarredPages] = useState<StarredPage[]>([]);
  const [activePage, setActivePage] = useState<{
    url: string;
    title: string;
  } | null>(null);
  // Bumped when the keyboard shortcut fires, so the menu opens and focuses its
  // search. A counter, so pressing it twice works.
  const [starredFocusRequest, setStarredFocusRequest] = useState(0);
  const [quickTaskPages, setQuickTaskPages] = useState<StarredPage[]>([]);
  // Azure DevOps's theme, mirrored rather than owned: the panel reads it, shows
  // it, and writes changes straight back so the two cannot drift apart.
  const [theme, setTheme] = useState<AdoTheme>('light');
  const [isThemeKnown, setIsThemeKnown] = useState(false);
  const [isThemeChanging, setIsThemeChanging] = useState(false);
  // Last known state of the mirrored folder, which is what lets a reconcile
  // tell a local addition from a deletion that arrived over bookmark sync.
  const bookmarkBaselineRef = useRef<BookmarkBaseline>({});
  // Guards against reacting to our own bookmark writes.
  const isWritingBookmarksRef = useRef(false);
  const [bookmarkSyncStatus, setBookmarkSyncStatus] = useState<string | null>(
    null
  );
  const [hiddenTaskStates, setHiddenTaskStates] = useState<string[]>([]);
  const [closedDateRange, setClosedDateRange] = useState<ClosedDateRange>(() =>
    createDefaultClosedDateRange()
  );
  const [isClosedEndTodayShortcut, setIsClosedEndTodayShortcut] =
    useState(true);
  const [showWorkItemParentDetails, setShowWorkItemParentDetails] =
    useState(false);
  const [parentSuggestions, setParentSuggestions] =
    useState<ParentSuggestionStore>(EMPTY_PARENT_SUGGESTIONS);
  const [pinnedActiveWorkItemContext, setPinnedActiveWorkItemContext] =
    useState<ActiveWorkItemContext | null>(null);
  const [isRecentFeaturesCollapsed, setIsRecentFeaturesCollapsed] =
    useState(false);
  const [linkExternal, setLinkExternal] = useState(true);
  const [debugLogs, setDebugLogs] = useState<DebugLogEntry[]>([]);
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('connected');
  const [awaitingManualRetry, setAwaitingManualRetry] = useState(false);
  const workItemsFetchSequenceRef = useRef(0);

  const isReconnectNeeded = connectionStatus === 'reconnect-needed';

  function pushDebugLog(level: DebugLogEntry['level'], message: string): void {
    const entry: DebugLogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: Date.now(),
      level,
      message
    };

    setDebugLogs((current) =>
      [entry, ...current].slice(0, MAX_DEBUG_LOG_ENTRIES)
    );
  }

  const isActiveItemPinned = Boolean(pinnedActiveWorkItemContext);

  const availableTaskStates = useMemo(() => {
    const unique = new Set(childTasks.map((task) => task.state));
    return Array.from(unique).sort((left, right) => {
      return getStateSortWeight(left) - getStateSortWeight(right);
    });
  }, [childTasks]);

  const visibleChildTasks = useMemo(() => {
    const hidden = new Set(hiddenTaskStates);
    return childTasks.filter((task) => !hidden.has(task.state));
  }, [childTasks, hiddenTaskStates]);

  const recentFeatureSuggestions = useMemo(
    () => getSuggestionsByGroup(parentSuggestions, 'feature'),
    [parentSuggestions]
  );

  const recentParentableSuggestions = useMemo(
    () => getSuggestionsByGroup(parentSuggestions, 'parentable'),
    [parentSuggestions]
  );

  useEffect(() => {
    void (async () => {
      const [
        storedSettings,
        lastVisitedDevOpsContext,
        cachedResult,
        storedActiveTab,
        storedHiddenStates,
        storedParentSuggestions,
        storedPinnedContext,
        storedClosedDateRange,
        storedShowWorkItemParentDetails,
        storedRecentFeaturesCollapsed,
        storedPinnedQuickTaskIds,
        storedStarredPages,
        storedBookmarkBaseline
      ] = await Promise.all([
        loadSettings(),
        loadLastVisitedDevOpsContext(),
        loadCachedWorkItems(),
        loadActiveSidepanelTab(),
        loadHiddenChildTaskStates(),
        loadParentSuggestions(),
        loadPinnedActiveWorkItemContext(),
        loadWorkItemsClosedDateRange(),
        loadShowWorkItemParentDetails(),
        loadRecentFeaturesCollapsed(),
        loadPinnedQuickTaskIds(),
        loadStarredPages(),
        loadBookmarkBaseline()
      ]);

      const resolvedLastVisitedContext =
        lastVisitedDevOpsContext ?? (await loadActiveTabDevOpsContext());

      pushDebugLog(
        'info',
        resolvedLastVisitedContext
          ? `Resolved org/project context: ${resolvedLastVisitedContext.organization}/${resolvedLastVisitedContext.project}`
          : 'No org/project context resolved yet from storage or active tab.'
      );

      if (!lastVisitedDevOpsContext && resolvedLastVisitedContext) {
        void saveLastVisitedDevOpsContext(resolvedLastVisitedContext).catch(
          () => undefined
        );
      }

      const hydratedSettings = {
        ...storedSettings,
        organization:
          storedSettings.organization.trim() ||
          (resolvedLastVisitedContext?.organization ?? ''),
        project:
          storedSettings.project.trim() ||
          (resolvedLastVisitedContext?.project ?? '')
      };

      setSettings(hydratedSettings);
      setSavedSettings(getTrimmedSettingsFromState(hydratedSettings));

      if (
        hydratedSettings.organization !== storedSettings.organization ||
        hydratedSettings.project !== storedSettings.project
      ) {
        void saveSettings(hydratedSettings).catch(() => undefined);
      }

      // The remembered theme paints immediately so the panel does not flash
      // light before Azure DevOps answers.
      const remembered = await loadLastKnownTheme();
      setTheme(remembered);
      paintTheme(remembered, hydratedSettings.themeOverrides);

      // Lazy ensure-valid PAT when the side panel opens (spec FR-005).
      const orgForConnection = hydratedSettings.organization.trim();
      if (orgForConnection) {
        void ensureConnection(orgForConnection)
          .then((status) => {
            setConnectionStatus(status);
            // Only now is there anything to authenticate a read with. Asking
            // first raced the connection and always failed with "Reconnect
            // needed", which read as "the theme cannot be read at all".
            if (status === 'connected') {
              void refreshAdoTheme(
                getTrimmedSettingsFromState(hydratedSettings)
              );
            }
          })
          .catch(() => undefined);
      }

      // A window opened on a given tab keeps it: the stored tab is the side
      // panel's memory, not this window's.
      setActiveTab(initialTab ?? storedActiveTab);
      setHiddenTaskStates(storedHiddenStates);
      setPinnedQuickTaskIds(storedPinnedQuickTaskIds);
      setStarredPages(storedStarredPages);
      bookmarkBaselineRef.current = storedBookmarkBaseline;
      // Reconcile on open: the folder may have picked up additions, renames or
      // deletions from another machine over the browser's bookmark sync while
      // this panel was closed.
      void reconcileBookmarks(
        storedStarredPages,
        storedSettings.bookmarkFolderName
      );
      setClosedDateRange(storedClosedDateRange);
      setIsClosedEndTodayShortcut(
        isTodayDateInputValue(storedClosedDateRange.end)
      );
      setShowWorkItemParentDetails(storedShowWorkItemParentDetails);
      setParentSuggestions(storedParentSuggestions);
      setPinnedActiveWorkItemContext(storedPinnedContext);
      setIsRecentFeaturesCollapsed(storedRecentFeaturesCollapsed);
      await refreshActiveTabLinkMode();

      if (cachedResult) {
        pushDebugLog(
          'info',
          `Loaded cached work items (${cachedResult.count}).`
        );
        setResult(cachedResult);
        setHasFetchedOnce(true);
        setStatusMessage({
          kind: 'info',
          text: 'Showing last fetched work items. Click Fetch work items to refresh.'
        });
      }

      if (storedPinnedContext) {
        setActiveWorkItemContext(storedPinnedContext);
        setParentWorkItemId(storedPinnedContext.parent?.id ?? null);
        setSelectedTaskId(storedPinnedContext.viewedTaskId ?? null);
        if (storedPinnedContext.parent?.id) {
          await refreshChildTasks(storedPinnedContext.parent.id);
        }
        return;
      }

      await refreshActiveWorkItemContext();
      pushDebugLog('success', 'Side panel initialization complete.');
    })();
  }, []);

  // Kept current every render so the bookmark listener, which is registered
  // once, always reconciles against the latest favorites and folder name.
  const reconcileBookmarksRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    reconcileBookmarksRef.current = () => {
      void reconcileBookmarks(starredPages, settings.bookmarkFolderName);
    };
  });

  // Every shortcut press is recorded by the service worker, which has no console
  // of its own that anyone would think to open. Mirroring each run into the
  // panel's console puts the outcome — palette, fallback, or failure — where the
  // rest of the panel's story already is.
  useEffect(() => {
    function onStorageChanged(
      changes: Record<string, chrome.storage.StorageChange>
    ) {
      const change = changes[SHORTCUT_RUN_KEY];
      if (!change || !isShortcutRun(change.newValue)) {
        return;
      }
      pushDebugLogRef.current(
        getShortcutRunLevel(change.newValue),
        `Favorites shortcut: ${describeShortcutRun(change.newValue)}`
      );
    }

    chrome.storage?.onChanged?.addListener(onStorageChanged);
    return () => {
      chrome.storage?.onChanged?.removeListener(onStorageChanged);
    };
  }, []);

  // Same reason: the runtime-message listener is registered once, but needs the
  // current settings when a recovered connection makes the theme readable.
  const pushDebugLogRef = useRef(pushDebugLog);
  pushDebugLogRef.current = pushDebugLog;

  const refreshAdoThemeRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    refreshAdoThemeRef.current = () => {
      void refreshAdoTheme();
    };
  });

  useEffect(() => {
    // Bookmark sync is how favorites travel between machines, so a change the
    // browser pulls down from the cloud has to reach the panel. Edge applies a
    // sync in a burst of individual events, hence the debounce.
    if (!chrome.bookmarks?.onCreated) {
      return;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      if (isWritingBookmarksRef.current) {
        return;
      }
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      timer = setTimeout(() => {
        reconcileBookmarksRef.current();
      }, BOOKMARK_EVENT_DEBOUNCE_MS);
    };

    chrome.bookmarks.onCreated.addListener(schedule);
    chrome.bookmarks.onChanged.addListener(schedule);
    chrome.bookmarks.onRemoved.addListener(schedule);
    chrome.bookmarks.onMoved.addListener(schedule);
    chrome.bookmarks.onChildrenReordered?.addListener(schedule);

    return () => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      chrome.bookmarks.onCreated.removeListener(schedule);
      chrome.bookmarks.onChanged.removeListener(schedule);
      chrome.bookmarks.onRemoved.removeListener(schedule);
      chrome.bookmarks.onMoved.removeListener(schedule);
      chrome.bookmarks.onChildrenReordered?.removeListener(schedule);
    };
  }, []);

  useEffect(() => {
    // The service worker broadcasts connection-status changes (auto-recovery
    // outcomes, etc.) so the panel reflects them without a manual reload (FR-009).
    const onRuntimeMessage = (message: {
      type?: unknown;
      payload?: {
        status?: ConnectionStatus;
        awaitingManualRetry?: boolean;
        message?: string;
      };
    }) => {
      if (message?.type === 'SW_DEBUG') {
        if (typeof message.payload?.message === 'string') {
          pushDebugLog('info', `SW: ${message.payload.message}`);
        }
        return;
      }
      if (message?.type !== 'CONNECTION_STATUS' || !message.payload) {
        return;
      }
      if (message.payload.status) {
        setConnectionStatus(message.payload.status);
        // A connection recovered in the background is the other moment Azure
        // DevOps's theme becomes readable.
        if (message.payload.status === 'connected') {
          refreshAdoThemeRef.current();
        }
      }
      setAwaitingManualRetry(Boolean(message.payload.awaitingManualRetry));
    };

    chrome.runtime.onMessage.addListener(onRuntimeMessage);
    return () => chrome.runtime.onMessage.removeListener(onRuntimeMessage);
  }, []);

  useEffect(() => {
    const onFocus = () => {
      void refreshActiveTabLinkMode();

      if (isActiveItemPinned) {
        return;
      }

      void refreshActiveWorkItemContext();
    };

    const onVisibilityChange = () => {
      void refreshActiveTabLinkMode();

      if (document.hidden || isActiveItemPinned) {
        return;
      }

      void refreshActiveWorkItemContext();
    };

    const onTabActivated = () => {
      void refreshActiveTabLinkMode();

      if (isActiveItemPinned) {
        return;
      }

      void refreshActiveWorkItemContext();
      // The Starred menu offers to star the *current* page, so it has to track
      // tab changes even while an item is pinned.
      void refreshActivePage();
    };

    const onTabUpdated = (
      _tabId: number,
      changeInfo: chrome.tabs.OnUpdatedInfo,
      tab: chrome.tabs.Tab
    ) => {
      void refreshActiveTabLinkMode();

      if (tab.active && (changeInfo.status === 'complete' || changeInfo.url)) {
        void refreshActivePage();
      }

      if (isActiveItemPinned || !tab.active) {
        return;
      }

      if (changeInfo.status === 'complete' || changeInfo.url) {
        void refreshActiveWorkItemContext();
      }
    };

    const onRuntimeMessage = (message: unknown) => {
      if (
        message &&
        typeof message === 'object' &&
        (message as { type?: unknown }).type === 'FOCUS_STARRED_SEARCH'
      ) {
        setStarredFocusRequest((count) => count + 1);
      }
    };
    chrome.runtime.onMessage.addListener(onRuntimeMessage);

    void refreshActivePage();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    chrome.tabs.onActivated.addListener(onTabActivated);
    chrome.tabs.onUpdated.addListener(onTabUpdated);

    return () => {
      chrome.runtime.onMessage.removeListener(onRuntimeMessage);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      chrome.tabs.onActivated.removeListener(onTabActivated);
      chrome.tabs.onUpdated.removeListener(onTabUpdated);
    };
  }, [isActiveItemPinned, pinnedActiveWorkItemContext, activeWorkItemContext]);

  async function refreshActiveTabLinkMode() {
    try {
      const isAzureDevOpsTab = await isActiveTabAzureDevOps();
      setLinkExternal(!isAzureDevOpsTab);
    } catch {
      setLinkExternal(true);
    }
  }

  async function loadActiveTabDevOpsContext() {
    try {
      const activeTabId = await getActiveTabId();
      const tab = await chrome.tabs.get(activeTabId);
      return tryCreateLastVisitedDevOpsContext(tab.url ?? '');
    } catch {
      return null;
    }
  }

  /**
   * Colour edits repaint as they are typed rather than on save: a palette is
   * judged by looking at it, and a preview that waits for Save cannot be judged
   * at all. Saving is still what makes them persist.
   */
  function onChangeSettings(next: Settings) {
    setSettings(next);
    if (next.themeOverrides !== settings.themeOverrides) {
      paintTheme(theme, next.themeOverrides);
    }
  }

  async function onSaveSettings() {
    const trimmed = getTrimmedSettingsFromState(settings);
    await saveSettings(trimmed);
    setSavedSettings(trimmed);
    pushDebugLog(
      'success',
      `Saved settings for ${settings.organization.trim() || '(auto org)'}/${settings.project.trim() || '(auto project)'}.`
    );
    setStatusMessage({ kind: 'success', text: 'Settings saved.' });

    // Naming the folder is exactly when the sync should appear; waiting for the
    // next star would make it look broken.
    await reconcileBookmarks(starredPages, settings.bookmarkFolderName);
  }

  function onReloadExtension() {
    pushDebugLog('info', 'Manual extension reload triggered.');
    setHasFetchedOnce(false);
    setStatusMessage({
      kind: 'info',
      text: 'Extension reloading. Re-open the side panel when it is ready.'
    });
    chrome.runtime.reload();
  }

  function connectionOrganization(): string {
    return settings.organization.trim();
  }

  // Open a *new* Azure DevOps tab so any SSO/ENTRA prompt lands on a tab the user
  // controls; the interceptor then captures a fresh Bearer (spec US-2 / FR-007).
  function onReconnect() {
    const org = connectionOrganization();
    const project = settings.project.trim();
    const url =
      org && project
        ? `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}`
        : org
          ? `https://dev.azure.com/${encodeURIComponent(org)}`
          : 'https://dev.azure.com/';
    void chrome.tabs.create({ url }).catch(() => undefined);
  }

  async function onRetryConnection() {
    const org = connectionOrganization();
    if (!org) {
      setStatusMessage({
        kind: 'error',
        text: 'Open an Azure DevOps project once so the extension knows your organization.'
      });
      return;
    }
    try {
      const status = await retryConnection(org);
      setConnectionStatus(status);
      if (status === 'connected') {
        setAwaitingManualRetry(false);
      }
    } catch (error) {
      setStatusMessage({
        kind: 'error',
        text: error instanceof Error ? error.message : String(error)
      });
    }
  }

  async function onFetchWorkItems(options?: {
    closedDateRange?: ClosedDateRange;
    source?: string;
    scope?: WorkItemsFetchScope;
    refetchedClosedDay?: string;
  }) {
    if (isReconnectNeeded) {
      setStatusMessage({
        kind: 'error',
        text: 'Reconnect needed. Open Azure DevOps to reconnect before fetching.'
      });
      return;
    }

    const startedAt = Date.now();
    const fetchSequence = ++workItemsFetchSequenceRef.current;

    // The lazily-loaded lists are derived from the same query parameters, so a
    // refetch invalidates them rather than leaving a stale Authored count or a
    // rollup computed for a different date range. They are marked stale, not
    // cleared: rows the user can already see stay put until the refresh lands.
    setStaleLists(ALL_STALE_LISTS);
    const effectiveClosedDateRange =
      options?.closedDateRange ?? closedDateRange;
    const fetchSource = options?.source ?? 'manual';
    const scope = options?.scope ?? 'all';
    const refetchedClosedDay = options?.refetchedClosedDay ?? null;

    try {
      pushDebugLog(
        'info',
        `Fetch requested via ${fetchSource} [${scope}] (org=${settings.organization.trim() || '(auto)'}, project=${settings.project.trim() || '(auto)'}, assignedTo=${settings.assignedTo.trim() || '@me'}, closed=${effectiveClosedDateRange.start}..${effectiveClosedDateRange.end}).`
      );
      setIsLoading(true);
      setLoadingMessage(
        scope === 'all'
          ? 'Fetching work items...'
          : refetchedClosedDay
            ? `Refreshing closed items for ${refetchedClosedDay}...`
            : 'Refreshing closed items...'
      );
      setHasFetchedOnce(true);
      setStatusMessage(null);

      const response = await fetchWorkItems({
        settings: getTrimmedSettingsFromState(settings),
        closedDateRange: effectiveClosedDateRange,
        scope
      });

      if (fetchSequence !== workItemsFetchSequenceRef.current) {
        return;
      }

      if (!response.ok) {
        pushDebugLog(
          'error',
          `Fetch failed in ${Date.now() - startedAt}ms: ${response.error}`
        );
        setStatusMessage({
          kind: 'error',
          text: result
            ? `${response.error} Showing last fetched work items.`
            : response.error
        });
        return;
      }

      const nextResult =
        scope === 'all'
          ? response.result
          : mergeClosedItemsIntoResult(
              result,
              response.result.closedItems,
              effectiveClosedDateRange,
              refetchedClosedDay
            );

      setResult(nextResult);

      if (scope === 'all') {
        setClosedDateRange(response.result.closedDateRange);
        setIsClosedEndTodayShortcut(
          isTodayDateInputValue(response.result.closedDateRange.end)
        );
      }

      pushDebugLog(
        'success',
        scope === 'all'
          ? `Fetch succeeded in ${Date.now() - startedAt}ms with ${nextResult.count} work items.`
          : `Closed-items refresh succeeded in ${Date.now() - startedAt}ms with ${response.result.closedItems.length} closed work items.`
      );
      setStatusMessage({
        kind: 'success',
        text:
          scope === 'all'
            ? `Fetched ${nextResult.count} work item(s).`
            : refetchedClosedDay
              ? `Refetched closed work items for ${formatClosedDayLabel(refetchedClosedDay)}.`
              : `Updated closed work items for ${effectiveClosedDateRange.start} through ${effectiveClosedDateRange.end}.`
      });
      void saveCachedWorkItems(nextResult).catch(() => undefined);

      // What is on screen refreshes itself, so a fetch updates the visible
      // lists instead of waiting for a tab to be reselected.
      void refreshActiveListTab();
      if (showWorkItemParentDetails) {
        void loadClosedParentRollup();
      }
    } catch (error) {
      if (fetchSequence !== workItemsFetchSequenceRef.current) {
        return;
      }

      const errorMessage =
        error instanceof Error ? error.message : String(error);
      pushDebugLog(
        'error',
        `Fetch exception in ${Date.now() - startedAt}ms: ${errorMessage}`
      );
      setStatusMessage({
        kind: 'error',
        text: result
          ? `${errorMessage} Showing last fetched work items.`
          : errorMessage
      });
    } finally {
      if (fetchSequence === workItemsFetchSequenceRef.current) {
        setIsLoading(false);
      }
    }
  }

  /** Opens the just-created quick task in a new tab and drops the notice. */
  async function onOpenCreatedQuickTask() {
    const created = createdQuickTask;
    if (!created) {
      return;
    }

    setCreatedQuickTask(null);
    await chrome.tabs.create({ url: created.url });
  }

  function onDismissStatusMessage() {
    setStatusMessage(null);
  }

  function onDismissCreatedQuickTask() {
    setCreatedQuickTask(null);
  }

  /**
   * Reloads whichever lazy list the active tab shows, if it went stale. TODO is
   * skipped: its rows come from the fetch that triggers this, so reloading it
   * here would fetch twice.
   */
  async function refreshActiveListTab() {
    if (activeListTab === 'todo') {
      return;
    }

    await loadListTab(activeListTab);
  }

  async function onClosedDateRangeChange(
    key: keyof ClosedDateRange,
    value: string
  ) {
    const nextRange = {
      ...closedDateRange,
      [key]: value
    };

    setClosedDateRange(nextRange);

    if (key === 'end') {
      setIsClosedEndTodayShortcut(isTodayDateInputValue(value));
    }

    if (!isValidClosedDateRange(nextRange)) {
      setStatusMessage({
        kind: 'info',
        text: 'Choose a valid closed date range to refresh closed items.'
      });
      return;
    }

    await saveWorkItemsClosedDateRange(nextRange);
    await onFetchWorkItems({
      closedDateRange: nextRange,
      source: 'closed-date-range change',
      scope: 'closed'
    });
  }

  async function onResetClosedDateRange() {
    const nextRange = createDefaultClosedDateRange();
    setClosedDateRange(nextRange);
    setIsClosedEndTodayShortcut(true);
    setStatusMessage(null);
    await saveWorkItemsClosedDateRange(nextRange);

    await onFetchWorkItems({
      closedDateRange: nextRange,
      source: areClosedDateRangesEqual(nextRange, closedDateRange)
        ? 'closed-date-range reset refetch'
        : 'closed-date-range reset',
      scope: 'closed'
    });
  }

  async function onRefetchClosedDay(date: string) {
    setStatusMessage(null);
    await onFetchWorkItems({
      closedDateRange: { start: date, end: date },
      source: `closed-day refetch ${date}`,
      scope: 'closed',
      refetchedClosedDay: date
    });
  }

  function onEnableCustomClosedEndDate() {
    setIsClosedEndTodayShortcut(false);
  }

  async function onToggleShowWorkItemParentDetails() {
    const nextValue = !showWorkItemParentDetails;
    setShowWorkItemParentDetails(nextValue);
    await saveShowWorkItemParentDetails(nextValue);

    if (nextValue) {
      await loadClosedParentRollup();
    }
  }

  async function onCreateQuickTask() {
    await runQuickTaskCreate({});
  }

  async function runQuickTaskCreate(options: { title?: string }) {
    const parentId = Number(settings.quickTaskParentId.trim());
    if (!Number.isInteger(parentId) || parentId <= 0) {
      setStatusMessage({
        kind: 'error',
        text: 'Set a quick-task parent work item id in Settings first.'
      });
      return;
    }

    // A typed title needs no page; only the page button reads the active tab.
    let pageTitle = '';
    let pageUrl = '';

    if (!options.title) {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true
      });
      pageTitle = tab?.title ?? '';
      pageUrl = tab?.url ?? '';

      if (!pageUrl) {
        setStatusMessage({
          kind: 'error',
          text: 'Could not read the active tab, so there is no page to capture.'
        });
        return;
      }
    }

    setIsLoading(true);
    setLoadingMessage('Creating quick task...');
    try {
      const response = await createQuickTask(
        getTrimmedSettingsFromState(settings),
        pageTitle,
        pageUrl,
        options.title
      );
      if (response.ok) {
        // The notice is deliberately terse and clickable: the point is to reach
        // the new task in one click, not to read its details in the panel.
        setCreatedQuickTask({
          id: response.result.id,
          url: response.result.url
        });
        setStatusMessage(null);
        pushDebugLog(
          'success',
          `Quick task #${response.result.id} created under #${response.result.parentId}.`
        );
        setQuickTaskTitle('');
        // The new task belongs in the Quick list, so refresh it rather than
        // leaving a stale view behind.
        await loadQuickTasks(true);
      } else {
        setCreatedQuickTask(null);
        setStatusMessage({ kind: 'error', text: response.error });
        pushDebugLog('error', `Quick task failed: ${response.error}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setStatusMessage({ kind: 'error', text: message });
      pushDebugLog('error', `Quick task threw: ${message}`);
    } finally {
      setIsLoading(false);
    }
  }

  async function loadQuickTasks(force = false) {
    if (
      !needsReload({
        data: quickTasks,
        isLoading: isQuickTasksLoading,
        isStale: staleLists.quick,
        force
      })
    ) {
      return;
    }

    setIsQuickTasksLoading(true);
    setQuickTasksError(null);
    try {
      const response = await fetchQuickTasks({
        settings,
        closedDateRange,
        scope: 'all'
      });
      if (response.ok) {
        setQuickTasks(response.result);
        setStaleLists((current) => markFresh(current, 'quick'));
        pushDebugLog(
          'success',
          `Quick tasks returned ${response.result.length} task(s).`
        );
        // Only once the list is known: the folder mirrors what was fetched, so
        // syncing against a stale or partial list would delete bookmarks for
        // tasks that are still in progress.
        await mirrorQuickTasksToBookmarks(response.result);
      } else {
        setQuickTasksError(response.error);
        pushDebugLog('error', `Quick task fetch failed: ${response.error}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setQuickTasksError(message);
      pushDebugLog('error', `Quick task fetch threw: ${message}`);
    } finally {
      setIsQuickTasksLoading(false);
    }
  }

  /**
   * Mirrors the in-progress quick tasks into a sub-folder of the favorites
   * folder, and leaves the same list where the palette can find it.
   *
   * The bookmarks are how a task in progress reaches the other machine — the
   * browser's own sync carries the folder — and the stored copy is how the
   * palette lists them, since it is opened by the service worker with no panel
   * to ask.
   */
  async function mirrorQuickTasksToBookmarks(tasks: WorkItem[]) {
    const links = buildQuickTaskLinks(tasks);
    setQuickTaskPages(links);
    await saveQuickTaskLinks(links).catch(() => undefined);

    const folderName = settings.bookmarkFolderName.trim();
    if (!folderName) {
      return;
    }

    const result = await syncQuickTaskBookmarks(folderName, tasks);
    if (!result.ok) {
      pushDebugLog('error', `Quick task bookmarks: ${result.error}`);
      return;
    }
    const summary = describeQuickTaskBookmarkSync(result.plan);
    if (summary) {
      pushDebugLog('success', summary);
    }
  }

  async function onCreateQuickTaskFromTitle() {
    const title = quickTaskTitle.trim();
    if (!title) {
      return;
    }
    await runQuickTaskCreate({ title });
  }

  /**
   * Persists favorites and reconciles them with the bookmarks folder.
   * Everything that changes favorites locally goes through here.
   *
   * `previous` is needed because a favorite the user just unstarred still has a
   * bookmark; without knowing it was removed here, the reconcile would read that
   * bookmark as one from another machine and adopt it back.
   */
  async function commitStarredPages(
    next: StarredPage[],
    previous: StarredPage[] = starredPages
  ) {
    setStarredPages(next);
    await saveStarredPages(next);

    const nextUrls = new Set(next.map((page) => page.url));
    const removedLocally = previous
      .map((page) => page.url)
      .filter((url) => !nextUrls.has(url));

    await reconcileBookmarks(next, settings.bookmarkFolderName, removedLocally);
  }

  /**
   * Merges the bookmarks folder with local favorites in both directions and
   * records the outcome, so Settings can say what the sync actually did. Without
   * that the feature is invisible until you happen to look in the bookmark
   * manager.
   */
  async function reconcileBookmarks(
    favorites: StarredPage[],
    folderName: string,
    removedLocally: string[] = []
  ) {
    const name = folderName.trim();
    if (!name) {
      setBookmarkSyncStatus(null);
      return;
    }

    // Our own writes raise bookmark events; without this the listener would
    // re-enter on every change we make.
    isWritingBookmarksRef.current = true;
    try {
      const result = await reconcileBookmarkFolder({
        folderName: name,
        favorites,
        baseline: bookmarkBaselineRef.current,
        removedLocally
      });

      if (!result.ok) {
        setBookmarkSyncStatus(result.error);
        pushDebugLog('error', `Bookmark sync failed: ${result.error}`);
        return;
      }

      bookmarkBaselineRef.current = result.baseline;
      await saveBookmarkBaseline(result.baseline);

      // The folder may have contributed additions, renames or deletions, so the
      // merged list — not the one we passed in — is what the panel shows.
      const changedLocally =
        result.adopted.length > 0 ||
        result.renamedRemotely.length > 0 ||
        result.droppedRemotely.length > 0;
      if (changedLocally) {
        setStarredPages(result.favorites);
        await saveStarredPages(result.favorites);
      }

      const summary = describeReconcile(name, result);
      setBookmarkSyncStatus(summary);
      pushDebugLog('info', `Bookmark sync ${summary}`);
    } finally {
      isWritingBookmarksRef.current = false;
    }
  }

  async function refreshActivePage() {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true
    });
    setActivePage(tab?.url ? { url: tab.url, title: tab.title ?? '' } : null);
  }

  async function onToggleStarActivePage() {
    // Read the tab at click time rather than trusting cached state.
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true
    });
    if (!tab?.url || !isAzureDevOpsUrl(tab.url)) {
      setStatusMessage({
        kind: 'error',
        text: 'Only Azure DevOps pages can be starred.'
      });
      return;
    }
    const next = toggleStarredPage(starredPages, tab.url, tab.title ?? '');
    setActivePage({ url: tab.url, title: tab.title ?? '' });
    await commitStarredPages(next);
  }

  /**
   * Navigates to a favorite in the current tab, or in a new one when Ctrl/Cmd
   * was held. In place is the default because a favorite is somewhere you are
   * going, not something you are collecting.
   */
  /**
   * Reads Azure DevOps's theme and adopts it, which is what makes Azure DevOps
   * authoritative: whatever the panel was last set to, an answer here wins on
   * open, so a theme changed in Azure DevOps is picked up rather than fought.
   */
  /**
   * Paints a theme: the stylesheet's tokens with the user's overrides on top,
   * then a copy of the result left in storage for the favorites palette, which
   * is opened from the service worker and has no document to read them from.
   */
  function paintTheme(next: AdoTheme, overrides = settings.themeOverrides) {
    applyTheme(next);
    const palettes = readThemePalettes();
    applyThemeOverrides(next, overrides, palettes);
    void saveThemeTokens(resolvePalette(palettes[next], overrides[next])).catch(
      () => undefined
    );
  }

  async function refreshAdoTheme(
    currentSettings = getTrimmedSettingsFromState(settings)
  ) {
    const response = await getAdoTheme(currentSettings);
    if (!response.ok || response.result === null) {
      // The panel keeps whatever theme it last had. Only the promise that the
      // two are in step is lost, which is what the switch's tooltip says.
      setIsThemeKnown(false);
      pushDebugLog(
        'info',
        `Could not read the Azure DevOps theme; the panel is using its own. ${response.ok ? '' : response.error}`.trim()
      );
      return;
    }
    setTheme(response.result);
    setIsThemeKnown(true);
    paintTheme(response.result, currentSettings.themeOverrides);
    await saveLastKnownTheme(response.result);
  }

  /**
   * Flips the theme. The panel always follows; Azure DevOps is told as well and
   * is authoritative when it answers, but a failure there does not veto the
   * change — how this panel looks is this panel's business, and a switch that
   * refuses because a REST call failed is a broken switch.
   */
  async function onToggleTheme() {
    const next: AdoTheme = theme === 'dark' ? 'light' : 'dark';
    setIsThemeChanging(true);
    setTheme(next);
    paintTheme(next);
    await saveLastKnownTheme(next);

    try {
      const response = await setAdoTheme(
        getTrimmedSettingsFromState(settings),
        next
      );
      if (response.ok) {
        setIsThemeKnown(true);
        pushDebugLog('success', `Azure DevOps theme set to ${next}.`);
      } else {
        setIsThemeKnown(false);
        pushDebugLog(
          'error',
          `Panel switched to ${next}, but Azure DevOps kept its own theme: ${response.error}`
        );
      }
    } finally {
      setIsThemeChanging(false);
    }
  }

  /**
   * True when the favorites search opened somewhere else — the palette over an
   * Azure DevOps page — so the in-panel menu should stay shut. A failure here
   * means the panel is the surface, which is also the safe answer.
   */
  async function onRequestFavoritesSearch(): Promise<boolean> {
    try {
      const response = await openFavoritesSearch();
      return response.ok && response.result === 'overlay';
    } catch {
      return false;
    }
  }

  async function onOpenStarredPage(url: string, newTab = false) {
    if (!newTab) {
      const [active] = await chrome.tabs.query({
        active: true,
        currentWindow: true
      });
      if (active?.id != null) {
        await chrome.tabs.update(active.id, { url });
        return;
      }
    }
    await chrome.tabs.create({ url });
  }

  async function onSaveStarredPages(next: StarredPage[]) {
    await commitStarredPages(next);
    setStatusMessage({ kind: 'success', text: 'Favorites saved.' });
  }

  async function onArchiveQuickTask(id: number) {
    const archiveId = Number(settings.quickTaskArchiveId.trim());
    if (!Number.isInteger(archiveId) || archiveId <= 0) {
      setStatusMessage({
        kind: 'error',
        text: 'Set a quick-task archive work item id in Settings first.'
      });
      return;
    }

    try {
      const response = await archiveQuickTask(
        getTrimmedSettingsFromState(settings),
        id
      );
      if (response.ok) {
        pushDebugLog(
          'success',
          `Archived quick task #${id} under #${archiveId}.`
        );
        // It is no longer a child of the quick-task parent, so refetch.
        await loadQuickTasks(true);
      } else {
        setStatusMessage({ kind: 'error', text: response.error });
        pushDebugLog('error', `Archiving #${id} failed: ${response.error}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setStatusMessage({ kind: 'error', text: message });
      pushDebugLog('error', `Archiving #${id} threw: ${message}`);
    }
  }

  async function onTogglePinQuickTask(id: number) {
    const next = togglePinnedId(pinnedQuickTaskIds, id);
    setPinnedQuickTaskIds(next);
    await savePinnedQuickTaskIds(next);
  }

  /**
   * Work items of yours that are under nothing.
   *
   * Refetched whenever the tab is selected, like the other lists: the whole
   * point is to act on it, and a list that still shows what you just parented
   * would be reporting a problem it has already helped you fix.
   */
  async function loadOrphans(force = false) {
    if (
      !needsReload({
        data: orphans,
        isLoading: isOrphansLoading,
        isStale: true,
        force
      })
    ) {
      return;
    }

    setIsOrphansLoading(true);
    setOrphansError(null);
    try {
      const response = await fetchOrphanWorkItems(settings);
      if (response.ok) {
        setOrphans(response.result);
        pushDebugLog(
          'success',
          `Found ${response.result.length} work item(s) with no parent.`
        );
      } else {
        setOrphansError(response.error);
      }
    } catch (error) {
      setOrphansError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsOrphansLoading(false);
    }
  }

  /**
   * Puts the ticked work items under one parent.
   *
   * The types go with the request so the worker can check them against the
   * parent's own type before writing anything — the parent is a Feature, which
   * is not in this list, so the panel has no way to know what it is. The worker
   * reports what it moved, what it refused and why.
   */
  async function onParentOrphans(ids: number[], parentId: number) {
    const byId = new Map((orphans ?? []).map((item) => [item.id, item]));
    const items = ids
      .map((id) => byId.get(id))
      .filter((item): item is OrphanCandidate => item !== undefined)
      .map((item) => ({ id: item.id, workItemType: item.workItemType }));

    if (items.length === 0) {
      return;
    }

    setOrphansStatus(null);
    setIsOrphansLoading(true);
    try {
      const response = await parentWorkItems({ settings, items, parentId });
      if (!response.ok) {
        setOrphansStatus(response.error);
        return;
      }

      const { parented, failed, refused } = response.result;
      setOrphansStatus(
        [
          parented.length > 0
            ? `Parented ${parented.length} under #${parentId}.`
            : 'Nothing was moved.',
          failed.length > 0
            ? `${failed.length} failed: ${failed.map((entry) => `#${entry.id} ${entry.reason}`).join('; ')}`
            : '',
          refused.length > 0
            ? refused.map((entry) => `#${entry.id}: ${entry.reason}`).join(' ')
            : ''
        ]
          .filter(Boolean)
          .join(' ')
      );
      await loadOrphans(true);
    } finally {
      setIsOrphansLoading(false);
    }
  }

  /**
   * The other reading of the Orphans tab.
   *
   * Asked for by hand rather than on tab selection: it needs a state name, and
   * it confirms each candidate against that work item's own history, which is
   * one call apiece. Neither is something to spend on simply opening a tab.
   */
  async function onRefreshInProgress() {
    if (inProgressState.trim() === '') {
      return;
    }

    setIsOrphansLoading(true);
    setOrphansError(null);
    try {
      const response = await fetchInProgressByMe(settings, inProgressState);
      if (response.ok) {
        setInProgressByMe(response.result);
        pushDebugLog(
          'success',
          `In progress by me: ${response.result.assigned.length} assigned, ${response.result.startedForOthers.length} started for others.`
        );
      } else {
        setOrphansError(response.error);
      }
    } catch (error) {
      setOrphansError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsOrphansLoading(false);
    }
  }

  async function loadPullRequests(force = false) {
    if (
      !needsReload({
        data: pullRequests,
        isLoading: isPullRequestsLoading,
        isStale: staleLists.prs,
        force
      })
    ) {
      return;
    }

    setIsPullRequestsLoading(true);
    setPullRequestsError(null);
    try {
      const response = await fetchPullRequestActivity({
        settings,
        closedDateRange,
        scope: 'all'
      });
      if (response.ok) {
        setPullRequests(response.result);
        setStaleLists((current) => markFresh(current, 'prs'));
        pushDebugLog(
          'success',
          `Pull-request activity returned ${response.result.length} PR(s).`
        );
      } else {
        setPullRequestsError(response.error);
        pushDebugLog('error', `Pull-request fetch failed: ${response.error}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setPullRequestsError(message);
      pushDebugLog('error', `Pull-request fetch threw: ${message}`);
    } finally {
      setIsPullRequestsLoading(false);
    }
  }

  async function loadClosedParentRollup(force = false) {
    if (
      !needsReload({
        data: closedParentRollup,
        isLoading: isClosedRollupLoading,
        isStale: staleLists.closedRollup,
        force
      })
    ) {
      return;
    }

    setIsClosedRollupLoading(true);
    setClosedRollupError(null);
    try {
      const response = await fetchClosedParentRollup({
        settings,
        closedDateRange,
        scope: 'all'
      });
      if (response.ok) {
        setClosedParentRollup(response.result);
        setStaleLists((current) => markFresh(current, 'closedRollup'));
        pushDebugLog(
          'success',
          `Closed rollup returned ${response.result.length} finished item(s).`
        );
      } else {
        setClosedRollupError(response.error);
        pushDebugLog('error', `Closed rollup failed: ${response.error}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setClosedRollupError(message);
      pushDebugLog('error', `Closed rollup threw: ${message}`);
    } finally {
      setIsClosedRollupLoading(false);
    }
  }

  async function refreshActiveWorkItemContext(
    forceResync = false,
    bypassPinnedCheck = false
  ) {
    try {
      if (!bypassPinnedCheck && pinnedActiveWorkItemContext) {
        setActiveWorkItemContext(pinnedActiveWorkItemContext);
        setParentWorkItemId(pinnedActiveWorkItemContext.parent?.id ?? null);
        setSelectedTaskId(pinnedActiveWorkItemContext.viewedTaskId ?? null);

        if (pinnedActiveWorkItemContext.parent?.id) {
          await refreshChildTasks(pinnedActiveWorkItemContext.parent.id);
        } else {
          setSelectedTaskId(null);
          setChildTasks([]);
        }

        return;
      }

      const response = await getActiveWorkItemContext(forceResync);

      if (!response.ok) {
        if (forceResync && activeWorkItemContext) {
          setCreateTaskStatusMessage({
            kind: 'info',
            text: `Resync did not find a new active item. Keeping ${activeItemHeading}.`
          });
          return;
        }

        setActiveWorkItemContext(null);
        setParentWorkItemId(null);
        setSelectedTaskId(null);
        setChildTasks([]);
        setCreateTaskStatusMessage({ kind: 'info', text: response.error });
        return;
      }

      const normalizedCurrentType = normalizeWorkItemType(
        response.result.current.workItemType
      );

      if (normalizedCurrentType === 'feature') {
        const featureSuggestion = getSuggestionSource(response.result);
        if (featureSuggestion) {
          setParentSuggestions((current) =>
            upsertSuggestionInMemory(
              current,
              featureSuggestion.group,
              featureSuggestion.item
            )
          );
          void upsertParentSuggestion(
            featureSuggestion.group,
            featureSuggestion.item
          ).catch(() => undefined);
        }

        setCreateTaskStatusMessage({
          kind: 'info',
          text: 'Feature detected. Keeping current parentable work-item context.'
        });
        return;
      }

      setActiveWorkItemContext(response.result);
      setParentWorkItemId(response.result.parent?.id ?? null);

      const suggestion = getSuggestionSource(response.result);
      if (suggestion) {
        setParentSuggestions((current) =>
          upsertSuggestionInMemory(current, suggestion.group, suggestion.item)
        );
        void upsertParentSuggestion(suggestion.group, suggestion.item).catch(
          () => undefined
        );
      }

      if (response.result.parent?.id) {
        if (response.result.viewedTaskId) {
          setSelectedTaskId(response.result.viewedTaskId);
        }
        setCreateTaskStatusMessage({
          kind: 'info',
          text: `Ready to create child tasks for #${response.result.parent.id}.`
        });
        await refreshChildTasks(response.result.parent.id);
      } else {
        setSelectedTaskId(null);
        setChildTasks([]);
        setCreateTaskStatusMessage({
          kind: 'info',
          text: 'No parent detected. Pick a suggested parent or open a parentable work item.'
        });
      }
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);

      if (forceResync && activeWorkItemContext) {
        setCreateTaskStatusMessage({
          kind: 'error',
          text: `Resync failed: ${errorMessage}`
        });
        return;
      }

      setActiveWorkItemContext(null);
      setParentWorkItemId(null);
      setSelectedTaskId(null);
      setChildTasks([]);
      setCreateTaskStatusMessage({ kind: 'error', text: errorMessage });
    }
  }

  async function refreshChildTasks(preferredParentId?: number) {
    const response = await fetchChildTasksForCurrentParent(preferredParentId);

    if (!response.ok) {
      throw new Error(response.error);
    }

    setChildTasks(response.result);
    setSelectedTaskId((current) => {
      if (!response.result.length) {
        return null;
      }

      if (current && response.result.some((item) => item.id === current)) {
        return current;
      }

      return response.result[0]?.id ?? null;
    });
  }

  async function onCreateTaskFromCurrentWorkItem() {
    if (isReconnectNeeded) {
      setCreateTaskStatusMessage({
        kind: 'error',
        text: 'Reconnect needed. Open Azure DevOps to reconnect before creating tasks.'
      });
      return;
    }

    const trimmedTitle = taskTitle.trim();

    if (!trimmedTitle) {
      setCreateTaskStatusMessage({
        kind: 'error',
        text: 'Enter a task title before creating.'
      });
      return;
    }

    try {
      setIsCreatingTask(true);
      setCreateTaskStatusMessage(null);

      const response = await createChildTask(
        trimmedTitle,
        parentWorkItemId ?? undefined
      );

      if (!response.ok) {
        setCreateTaskStatusMessage({
          kind: 'error',
          text: response.error
        });
        return;
      }

      setParentWorkItemId(response.result.parentId);
      await refreshChildTasks(response.result.parentId);
      setSelectedTaskId(response.result.id);
      setTaskTitle('');
      setCreateTaskStatusMessage({
        kind: 'success',
        text: `Created task #${response.result.id} under #${response.result.parentId}.`
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      setCreateTaskStatusMessage({
        kind: 'error',
        text: errorMessage
      });
    } finally {
      setIsCreatingTask(false);
    }
  }

  function onSelectTab(tabId: SidepanelTabId) {
    setActiveTab(tabId);

    if (tabId === 'settings') {
      return;
    }

    void saveActiveSidepanelTab(tabId).catch(() => undefined);
  }

  function onToggleTaskStateFilter(state: string, isChecked: boolean) {
    setHiddenTaskStates((current) => {
      const nextSet = new Set(current);

      if (isChecked) {
        nextSet.delete(state);
      } else {
        nextSet.add(state);
      }

      const next = Array.from(nextSet);
      void saveHiddenChildTaskStates(next).catch(() => undefined);
      return next;
    });
  }

  async function onSelectTask(task: ChildTaskItem) {
    setSelectedTaskId(task.id);

    try {
      const navigationResult = await navigateToWorkItem(task.url, linkExternal);

      pushDebugLog(
        'info',
        navigationResult === 'active-tab'
          ? `Navigated the active Azure DevOps tab to task #${task.id}.`
          : navigationResult === 'existing-tab'
            ? `Switched to an existing tab for task #${task.id}.`
            : `Opened task #${task.id} in a new tab.`
      );
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      pushDebugLog(
        'error',
        `Task button click failed for #${task.id}: ${errorMessage}`
      );
      setCreateTaskStatusMessage({
        kind: 'error',
        text: `Could not open task #${task.id}: ${errorMessage}`
      });
    }
  }

  async function onSetFeatureParent(featureId: number) {
    if (!activeWorkItemContext?.parent?.id) {
      setCreateTaskStatusMessage({
        kind: 'error',
        text: 'No active bug/PBI/improvement selected for feature reparenting.'
      });
      return;
    }

    try {
      setCreateTaskStatusMessage({
        kind: 'info',
        text: `Setting feature #${featureId} as parent for #${activeWorkItemContext.parent.id}...`
      });

      const response = await setActiveWorkItemParent(
        featureId,
        activeWorkItemContext.parent.id
      );
      if (!response.ok) {
        setCreateTaskStatusMessage({ kind: 'error', text: response.error });
        return;
      }

      await refreshActiveWorkItemContext();
      setCreateTaskStatusMessage({
        kind: 'success',
        text: `Feature parent updated to #${featureId} for #${activeWorkItemContext.parent.id}.`
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      setCreateTaskStatusMessage({ kind: 'error', text: errorMessage });
    }
  }

  async function onReparentSelectedTask(parentId: number) {
    if (!selectedTaskId) {
      setCreateTaskStatusMessage({
        kind: 'error',
        text: 'Select a task first before reparenting.'
      });
      return;
    }

    try {
      setCreateTaskStatusMessage({
        kind: 'info',
        text: `Reparenting task #${selectedTaskId} to #${parentId}...`
      });

      const response = await setActiveWorkItemParent(parentId, selectedTaskId);
      if (!response.ok) {
        setCreateTaskStatusMessage({ kind: 'error', text: response.error });
        return;
      }

      await refreshActiveWorkItemContext();
      setSelectedTaskId(selectedTaskId);
      setCreateTaskStatusMessage({
        kind: 'success',
        text: `Task #${selectedTaskId} reparented to #${parentId}.`
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      setCreateTaskStatusMessage({ kind: 'error', text: errorMessage });
    }
  }

  function onTogglePinSuggestedParent(
    group: ParentSuggestionGroup,
    parentId: number,
    isPinned: boolean
  ) {
    setParentSuggestions((current) => {
      const existing = current.pinnedIdsByGroup[group];
      const nextPinned = isPinned
        ? [parentId, ...existing.filter((entry) => entry !== parentId)]
        : existing.filter((entry) => entry !== parentId);

      return {
        ...current,
        pinnedIdsByGroup: {
          ...current.pinnedIdsByGroup,
          [group]: nextPinned
        }
      };
    });

    void setParentSuggestionPinned(group, parentId, isPinned).catch(
      () => undefined
    );
  }

  async function onTogglePinActiveItem() {
    if (isActiveItemPinned) {
      setPinnedActiveWorkItemContext(null);
      await clearPinnedActiveWorkItemContext();
      setCreateTaskStatusMessage({
        kind: 'info',
        text: 'Active work item unpinned. Detection is enabled again.'
      });
      await refreshActiveWorkItemContext(false, true);
      return;
    }

    if (!activeWorkItemContext) {
      setCreateTaskStatusMessage({
        kind: 'error',
        text: 'Open or detect a work item before pinning.'
      });
      return;
    }

    setPinnedActiveWorkItemContext(activeWorkItemContext);
    await savePinnedActiveWorkItemContext(activeWorkItemContext);
    setCreateTaskStatusMessage({
      kind: 'success',
      text: `Pinned #${activeWorkItemContext.current.id}. Detection is now bypassed.`
    });
  }

  async function onActiveItemBannerClick() {
    if (isActiveItemPinned && pinnedActiveWorkItemContext) {
      const tabId = await getActiveTabId();
      await chrome.tabs.update(tabId, {
        url: pinnedActiveWorkItemContext.current.url
      });
      return;
    }

    await onForceResyncActiveItem();
  }

  async function onForceResyncActiveItem() {
    setCreateTaskStatusMessage({
      kind: 'info',
      text: 'Resyncing active work item from page state...'
    });
    await refreshActiveWorkItemContext(true);
  }

  async function onDeduplicateTabs() {
    const closed = await deduplicateTabs();
    setCreateTaskStatusMessage(
      closed > 0
        ? {
            kind: 'success',
            text: `Closed ${closed} duplicate tab${closed === 1 ? '' : 's'}.`
          }
        : { kind: 'info', text: 'No duplicate tabs found.' }
    );
  }

  /**
   * Moves the panel into a window of its own.
   *
   * The service worker owns the window, not this panel: the panel instance that
   * asked may be the one the browser closes on the way, and the single-window
   * rule has to hold across every panel that could ask.
   */
  async function onPopOutPanel() {
    await chrome.runtime.sendMessage({ type: 'OPEN_PANEL_WINDOW' });
  }

  /**
   * Closes tabs nobody has looked at in a long time.
   *
   * It asks first, naming the count and the oldest: this is the one tidying
   * action that can take something you wanted, and an undo for it would be a
   * list of addresses nobody reads.
   */
  async function onCloseStaleTabs() {
    const days = resolveStaleTabDays(savedSettings.staleTabDays);
    const closed = await closeStaleTabs(
      (message) => window.confirm(message),
      days
    );
    setCreateTaskStatusMessage(
      closed > 0
        ? {
            kind: 'success',
            text: `Closed ${closed} tab${closed === 1 ? '' : 's'} untouched for ${days} days.`
          }
        : {
            kind: 'info',
            text: `No tabs closed.`
          }
    );
  }

  /**
   * Makes one of the catch-all's hosts an app of its own.
   *
   * A folder with nothing in it covers nothing, so the host's own address goes
   * in with it — that one bookmark is what gives the group its reach, and it is
   * the address worth having on a machine with no extension anyway.
   */
  async function onPromoteTabGroup(domain: string) {
    const result = await addAppEnvironment(
      savedSettings.bookmarkFolderName,
      domain,
      domain,
      `https://${domain}/`
    );
    pushDebugLog(
      'error' in result ? 'error' : 'success',
      'error' in result ? result.error : `Added ${domain} as an app.`
    );
  }

  /**
   * Remembers the order the groups were dragged into.
   *
   * Browser-local, like the sort direction: it arranges this machine's panel
   * and says nothing useful on another one. It records every top-level key,
   * including the built-in sections, because what is being arranged is the
   * list in front of you rather than the settings behind it.
   */
  async function onReorderTabGroups(keys: string[]) {
    setTabGroupOrder(keys);
    await chrome.storage.local.set({ [TAB_GROUP_ORDER_KEY]: keys });
  }

  async function onToggleRecentFeaturesCollapsed() {
    const nextValue = !isRecentFeaturesCollapsed;
    setIsRecentFeaturesCollapsed(nextValue);
    await saveRecentFeaturesCollapsed(nextValue);
  }

  const activeItemHeading = activeWorkItemContext?.parent
    ? `#${activeWorkItemContext.parent.id} [${activeWorkItemContext.parent.workItemType || 'Unknown'}] ${activeWorkItemContext.parent.title || '(untitled)'}`
    : 'No active Azure DevOps work item detected';

  const activeItemTabLabel =
    activeWorkItemContext?.viewedTaskId && activeWorkItemContext.parent
      ? `${activeItemHeading} (task #${activeWorkItemContext.viewedTaskId})`
      : activeItemHeading;

  // Selecting a tab is the refresh gesture now that the toolbar has no fetch
  // button, so every tab refetches its own data on click — including TODO,
  // whose rows come from the main work-items query.
  async function onSelectListTab(tab: WorkItemListTab) {
    setActiveListTab(tab);
    await loadListTab(tab, true);
  }

  async function loadListTab(tab: WorkItemListTab, force = false) {
    if (tab === 'todo') {
      await onFetchWorkItems({ source: 'todo tab' });
      return;
    }

    if (tab === 'prs') {
      await loadPullRequests(force);
      return;
    }

    if (tab === 'quick') {
      await loadQuickTasks(force);
      return;
    }

    if (tab === 'orphans') {
      await loadOrphans(force);
      return;
    }

    if (tab === 'authored') {
      await loadAuthoredItems(force);
    }
  }

  // Loaded lazily: the Authored list is a second query and should not slow the
  // TODO view that the panel exists to show.
  async function loadAuthoredItems(force = false) {
    if (
      !needsReload({
        data: authoredItems,
        isLoading: isAuthoredLoading,
        isStale: staleLists.authored,
        force
      })
    ) {
      return;
    }

    setIsAuthoredLoading(true);
    setAuthoredError(null);
    try {
      const response = await fetchAuthoredWorkItems({
        settings,
        closedDateRange,
        scope: 'all'
      });
      if (response.ok) {
        setAuthoredItems(response.result);
        setStaleLists((current) => markFresh(current, 'authored'));
        pushDebugLog(
          'success',
          `Authored fetch returned ${response.result.length} item(s).`
        );
      } else {
        setAuthoredError(response.error);
        pushDebugLog('error', `Authored fetch failed: ${response.error}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setAuthoredError(message);
      pushDebugLog('error', `Authored fetch threw: ${message}`);
    } finally {
      setIsAuthoredLoading(false);
    }
  }

  return {
    starredPages,
    bookmarkSyncStatus,
    openableStarredPages: listOpenablePages(starredPages, activePage?.url),
    quickTaskPages: listOpenablePages(quickTaskPages, activePage?.url),
    starredFocusRequest,
    canStarActivePage: isAzureDevOpsUrl(activePage?.url),
    isActivePageStarred: isPageStarred(starredPages, activePage?.url),
    onToggleStarActivePage,
    onOpenStarredPage,
    onRequestFavoritesSearch,
    onSaveStarredPages,
    refreshActivePage,
    quickTasks:
      quickTasks === null
        ? null
        : sortQuickTasks(quickTasks, pinnedQuickTaskIds),
    isQuickTasksLoading,
    quickTasksError,
    pinnedQuickTaskIds,
    quickTaskTitle,
    onQuickTaskTitleChange: setQuickTaskTitle,
    onCreateQuickTaskFromTitle,
    onTogglePinQuickTask,
    onArchiveQuickTask,
    quickTaskArchiveId:
      Number(settings.quickTaskArchiveId.trim()) > 0
        ? Number(settings.quickTaskArchiveId.trim())
        : null,
    onCreateQuickTask,
    createdQuickTask,
    onOpenCreatedQuickTask,
    onDismissCreatedQuickTask,
    onDismissStatusMessage,
    canCreateQuickTask: Number(settings.quickTaskParentId.trim()) > 0,
    pullRequests,
    isPullRequestsLoading,
    pullRequestsError,
    closedParentRollup,
    isClosedRollupLoading,
    closedRollupError,
    activeListTab,
    onSelectListTab,
    orphans,
    isOrphansLoading,
    orphansError,
    orphansStatus,
    onParentOrphans,
    orphansMode,
    onSelectOrphansMode: setOrphansMode,
    inProgressByMe,
    inProgressState,
    onInProgressStateChange: setInProgressState,
    onRefreshInProgress,
    authoredItems,
    isAuthoredLoading,
    authoredError,
    activeItemHeading,
    activeItemTabLabel,
    activeTab,
    availableTaskStates,
    closedDateRange,
    createTaskStatusMessage,
    debugLogs,
    hasFetchedOnce,
    hiddenTaskStates,
    isActionDisabled: isLoading || isCreatingTask || isReconnectNeeded,
    isActiveItemPinned,
    connectionStatus,
    theme,
    isThemeKnown: isThemeKnown && !isReconnectNeeded,
    isThemeChanging,
    onToggleTheme,
    isReconnectNeeded,
    awaitingManualRetry,
    reconnectOrganization: settings.organization.trim(),
    isClosedEndTodayShortcut,
    isLoading,
    isRecentFeaturesCollapsed,
    linkExternal,
    loadingMessage,
    parentWorkItemId,
    recentFeatureSuggestions,
    recentParentableSuggestions,
    result,
    selectedTaskId,
    settings,
    showWorkItemParentDetails,
    statusMessage,
    taskTitle,
    visibleChildTasks,
    onActiveItemBannerClick,
    onDeduplicateTabs,
    onCloseStaleTabs,
    staleTabDays: resolveStaleTabDays(savedSettings.staleTabDays),
    tabGroups,
    onPromoteTabGroup,
    onReorderTabGroups,
    onPopOutPanel,
    onChangeDebugLogs: setDebugLogs,
    onChangeSettings: onChangeSettings,
    savedSettings,
    onClosedDateRangeChange,
    onCreateTaskFromCurrentWorkItem,
    onEnableCustomClosedEndDate,
    onFetchWorkItems,
    onRefetchClosedDay,
    onReconnect,
    onRetryConnection,
    onReloadExtension,
    onReparentSelectedTask,
    onResetClosedDateRange,
    onSaveSettings,
    onSelectTab,
    onSelectTask,
    onSetFeatureParent,
    onTaskTitleChange: setTaskTitle,
    onTogglePinActiveItem,
    onTogglePinSuggestedParent,
    onToggleRecentFeaturesCollapsed,
    onToggleShowWorkItemParentDetails,
    onToggleTaskStateFilter
  };
}

function getTrimmedSettingsFromState(settings: Settings): Settings {
  return {
    organization: settings.organization.trim(),
    project: settings.project.trim(),
    assignedTo: settings.assignedTo.trim(),
    todoStates: normalizeTodoStates(settings.todoStates),
    quickTaskParentId: settings.quickTaskParentId.trim(),
    quickTaskArchiveId: settings.quickTaskArchiveId.trim(),
    staleTabDays: settings.staleTabDays.trim(),
    workDayMinChanges: settings.workDayMinChanges.trim(),
    headspaceWindowMinutes: settings.headspaceWindowMinutes.trim(),
    headspaceMinBlockMinutes: settings.headspaceMinBlockMinutes.trim(),
    headspaceCoreFrom: settings.headspaceCoreFrom.trim(),
    headspaceCoreTo: settings.headspaceCoreTo.trim(),
    timeBoxPrefixes: normalizeTimeBoxPrefixes(settings.timeBoxPrefixes),
    bookmarkFolderName: settings.bookmarkFolderName.trim(),
    // Not text, so there is nothing to trim — carried through as it is, or
    // saving would wipe every colour the user set.
    themeOverrides: settings.themeOverrides
  };
}

function normalizeTodoStates(states: string[]): string[] {
  const normalized = states.map((state) => state.trim()).filter(Boolean);

  const seen = new Set<string>();
  const unique: string[] = [];

  for (const state of normalized) {
    const key = state.toLowerCase();
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    unique.push(state);
  }

  return unique;
}

function mergeClosedItemsIntoResult(
  current: WorkItemResult | null,
  nextClosedItems: WorkItem[],
  selectedClosedDateRange: ClosedDateRange,
  refetchedClosedDay: string | null
): WorkItemResult {
  const openItems = current?.openItems ?? [];
  const closedItems = refetchedClosedDay
    ? replaceClosedItemsForDay(
        current?.closedItems ?? [],
        refetchedClosedDay,
        nextClosedItems
      )
    : nextClosedItems;

  return {
    count: openItems.length + closedItems.length,
    openItems,
    closedItems,
    closedDateRange: selectedClosedDateRange
  };
}

function replaceClosedItemsForDay(
  currentItems: WorkItem[],
  day: string,
  replacementItems: WorkItem[]
): WorkItem[] {
  const targetDayKey = normalizeClosedDayKey(day);
  const retainedItems = currentItems.filter(
    (item) => normalizeClosedDayKey(item.closedDate) !== targetDayKey
  );

  return [...retainedItems, ...replacementItems].sort(
    compareClosedItemsForView
  );
}

function normalizeClosedDayKey(value: string | null): string {
  if (!value) {
    return 'unknown';
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatClosedDayLabel(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

function compareClosedItemsForView(left: WorkItem, right: WorkItem): number {
  return (
    getClosedItemTimestamp(right.closedDate) -
      getClosedItemTimestamp(left.closedDate) || right.id - left.id
  );
}

function getClosedItemTimestamp(value: string | null): number {
  if (!value) {
    return 0;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

function normalizeWorkItemType(value: string): string {
  return value.trim().toLowerCase();
}

function isParentableType(workItemType: string): boolean {
  return (
    workItemType === 'bug' ||
    workItemType === 'pbi' ||
    workItemType === 'product backlog item' ||
    workItemType === 'improvement'
  );
}

function getSuggestionSource(context: ActiveWorkItemContext): {
  group: ParentSuggestionGroup;
  item: Omit<ParentSuggestionItem, 'lastVisitedAt'>;
} | null {
  const normalizedType = normalizeWorkItemType(context.current.workItemType);

  if (normalizedType === 'task' && context.parent) {
    return {
      group: 'parentable',
      item: {
        id: context.parent.id,
        title: context.parent.title,
        workItemType: context.parent.workItemType,
        url: context.parent.url
      }
    };
  }

  if (isParentableType(normalizedType)) {
    return {
      group: 'parentable',
      item: {
        id: context.current.id,
        title: context.current.title,
        workItemType: context.current.workItemType,
        url: context.current.url
      }
    };
  }

  if (normalizedType === 'feature') {
    return {
      group: 'feature',
      item: {
        id: context.current.id,
        title: context.current.title,
        workItemType: context.current.workItemType,
        url: context.current.url
      }
    };
  }

  return null;
}

function getSuggestionsByGroup(
  store: ParentSuggestionStore,
  group: ParentSuggestionGroup
): (ParentSuggestionItem & { isPinned: boolean })[] {
  const recent = store.recentByGroup[group];
  const pinnedIds = store.pinnedIdsByGroup[group];
  const byId = new Map(recent.map((entry) => [entry.id, entry]));

  const pinned = pinnedIds
    .map((id) => byId.get(id))
    .filter((entry): entry is ParentSuggestionItem => Boolean(entry))
    .map((entry) => ({ ...entry, isPinned: true }));

  const pinnedSet = new Set(pinned.map((entry) => entry.id));
  const dynamic = recent
    .filter((entry) => !pinnedSet.has(entry.id))
    .slice(0, MAX_DYNAMIC_SUGGESTIONS)
    .map((entry) => ({ ...entry, isPinned: false }));

  return [...pinned, ...dynamic];
}

function upsertSuggestionInMemory(
  current: ParentSuggestionStore,
  group: ParentSuggestionGroup,
  item: Omit<ParentSuggestionItem, 'lastVisitedAt'>
): ParentSuggestionStore {
  const now = Date.now();
  const pinnedIds = new Set(current.pinnedIdsByGroup[group]);
  const sorted = [
    { ...item, lastVisitedAt: now },
    ...current.recentByGroup[group].filter((entry) => entry.id !== item.id)
  ];

  const pinned = sorted.filter((entry) => pinnedIds.has(entry.id));
  const dynamic = sorted
    .filter((entry) => !pinnedIds.has(entry.id))
    .slice(0, MAX_IN_MEMORY_SUGGESTIONS);

  return {
    ...current,
    recentByGroup: {
      ...current.recentByGroup,
      [group]: [...pinned, ...dynamic]
    }
  };
}

function getStateSortWeight(state: string): number {
  const normalized = state.trim().toLowerCase();
  return normalized === 'to do' || normalized === 'todo' || normalized === 'new'
    ? 0
    : 1;
}
