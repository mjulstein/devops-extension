import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  groupAdoTabs,
  readAdoTabs,
  toTabGroupNodes,
  type OpenTab
} from './adoTabs';
import {
  applyKeyOrder,
  buildAppGroups,
  buildOtherGroup,
  claimedTabIds,
  type TabGroupNode
} from './tabGroups';
import { readAppFolders, type AppFolder } from './appGroups';
import { findAppsFolder } from './apps/appsFolder';

/**
 * The open tabs worth grouping, kept current.
 *
 * Re-read on every tab event rather than patched: the list is short, and
 * keeping a second model of the browser's tabs correct through creates, moves,
 * navigations and closes is more to go wrong than simply asking again.
 */
export const TAB_GROUP_ORDER_KEY = 'tabGroupKeyOrder';

/** The order the groups were last dragged into, as stored. */
export async function loadTabGroupOrder(): Promise<string[]> {
  try {
    const stored = await chrome.storage.local.get(TAB_GROUP_ORDER_KEY);
    const value: unknown = stored[TAB_GROUP_ORDER_KEY];
    return Array.isArray(value) && value.every((key) => typeof key === 'string')
      ? value
      : [];
  } catch {
    return [];
  }
}

/**
 * The stored order, and the way to change it.
 *
 * Followed rather than read once: the panel and the tabs window can both be
 * open, and the one that missed a move would undo it with its own next one.
 */
export function useTabGroupOrder(): [string[], (keys: string[]) => void] {
  const [order, setOrder] = useState<string[]>([]);

  useEffect(() => {
    const load = () => {
      void loadTabGroupOrder().then(setOrder);
    };
    const onChanged = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && TAB_GROUP_ORDER_KEY in changes) {
        load();
      }
    };
    load();
    chrome.storage?.onChanged?.addListener(onChanged);
    return () => {
      chrome.storage?.onChanged?.removeListener(onChanged);
    };
  }, []);

  const saveOrder = useCallback((keys: string[]) => {
    setOrder(keys);
    void chrome.storage.local
      .set({ [TAB_GROUP_ORDER_KEY]: keys })
      .catch(() => undefined);
  }, []);

  return [order, saveOrder];
}

export function useTabGroups(
  favoritesFolderName: string,
  orderedKeys: string[]
): {
  groups: TabGroupNode[];
  refresh: () => void;
} {
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [folders, setFolders] = useState<AppFolder[]>([]);

  const refresh = useCallback(() => {
    void chrome.tabs
      ?.query({})
      .then((open) => {
        // The tabs window lists what is open; it is not one of the things.
        const own = chrome.runtime.getURL('tabswindow.html');
        setTabs(open.filter((tab) => !(tab.url ?? '').startsWith(own)));
      })
      .catch(() => undefined);

    // The group definitions are the bookmark folders themselves, so they are
    // re-read with the tabs: a folder added on another machine arrives the
    // same way a tab does.
    void chrome.bookmarks
      ?.getTree()
      .then((tree) => {
        setFolders(readAppFolders(findAppsFolder(tree, favoritesFolderName)));
      })
      .catch(() => undefined);
  }, [favoritesFolderName]);

  useEffect(() => {
    refresh();

    const events = [
      chrome.tabs?.onCreated,
      chrome.tabs?.onRemoved,
      chrome.tabs?.onUpdated,
      chrome.tabs?.onActivated,
      chrome.tabs?.onMoved,
      chrome.bookmarks?.onCreated,
      chrome.bookmarks?.onRemoved,
      chrome.bookmarks?.onChanged,
      chrome.bookmarks?.onMoved,
      chrome.bookmarks?.onChildrenReordered
    ];
    for (const event of events) {
      event?.addListener(refresh);
    }
    return () => {
      for (const event of events) {
        event?.removeListener(refresh);
      }
    };
  }, [refresh]);

  // Azure DevOps's sections first, then the configured domains, all at the same
  // level: by the time you are looking at this you are asking what you have
  // open, not what kind of thing it is.
  const groups = useMemo(() => {
    const defined = [
      ...toTabGroupNodes(groupAdoTabs(readAdoTabs(tabs))),
      ...buildAppGroups(folders, tabs)
    ];
    // Last, and only when it holds something: everything that landed nowhere,
    // by host, each one a group waiting to be made permanent.
    const other = buildOtherGroup(tabs, claimedTabIds(defined));
    const all = other === null ? defined : [...defined, other];
    return applyKeyOrder(all, orderedKeys);
  }, [folders, orderedKeys, tabs]);

  return { groups, refresh };
}
