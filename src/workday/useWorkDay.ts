import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Settings } from '@/types';
import { loadSettings } from '@/sidepanel/chromeStorage';
import {
  expectRuntimeResponse,
  type RuntimeResponse
} from '@/sidepanel/tabMessaging/runtimeResponse';
import {
  addDays,
  dayKey,
  emptyRangesKey,
  nextWindow,
  parseMinChanges,
  recordEmpty,
  spanOf,
  workingDays,
  type ActivityChange,
  type DayRange
} from '@/devops/workDay';
import type { ActivityItem, WindowActivity } from '@/devops/workDayApi';

/**
 * Windows searched and found empty, per user and N. Browser-local: a past
 * day's history does not change, so it never needs searching again.
 */
const EMPTY_RANGES_KEY = 'workDayEmptyRanges';

type EmptyRangeStore = Record<string, DayRange[]>;

async function loadEmptyRanges(key: string): Promise<DayRange[]> {
  const stored = await chrome.storage.local.get(EMPTY_RANGES_KEY);
  const all = stored[EMPTY_RANGES_KEY] as EmptyRangeStore | undefined;
  const ranges = all?.[key];
  return Array.isArray(ranges) ? ranges : [];
}

async function saveEmptyRanges(key: string, ranges: DayRange[]): Promise<void> {
  const stored = await chrome.storage.local.get(EMPTY_RANGES_KEY);
  const all = (stored[EMPTY_RANGES_KEY] as EmptyRangeStore | undefined) ?? {};
  await chrome.storage.local.set({
    [EMPTY_RANGES_KEY]: { ...all, [key]: ranges }
  });
}

async function fetchWindow(
  settings: Settings,
  range: DayRange
): Promise<RuntimeResponse<WindowActivity>> {
  return expectRuntimeResponse(
    await chrome.runtime.sendMessage({
      type: 'FETCH_WORK_DAY_ACTIVITY',
      payload: { settings, from: range.from, to: range.to }
    }),
    'FETCH_WORK_DAY_ACTIVITY'
  );
}

export interface WorkDayState {
  settings: Settings | null;
  identity: string;
  minChanges: number;
  /** The day on screen, or null while none is found. */
  day: string | null;
  /** True when the day on screen is today, which is still changing. */
  isToday: boolean;
  /** That day plus the quiet days joined to it. */
  span: DayRange | null;
  /** Every change loaded so far, across windows. */
  changes: ActivityChange[];
  items: Map<number, ActivityItem>;
  /** The oldest day searched so far. */
  searchedFrom: string | null;
  /** The last window that held no working day, for the heading. */
  emptyWindow: DayRange | null;
  isLoading: boolean;
  error: string | null;
  canGoForward: boolean;
  /** Refetches today's changes; older days keep what was loaded. */
  refreshToday: () => Promise<void>;
  /** Puts today on screen. */
  goToday: () => void;
  back: () => void;
  forward: () => void;
}

export function useWorkDay(): WorkDayState {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [identity, setIdentity] = useState('');
  const [day, setDay] = useState<string | null>(null);
  const [changes, setChanges] = useState<ActivityChange[]>([]);
  const [items, setItems] = useState<Map<number, ActivityItem>>(
    () => new Map()
  );
  const [searchedFrom, setSearchedFrom] = useState<string | null>(null);
  const [emptyWindow, setEmptyWindow] = useState<DayRange | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  // Fixed for the page's life: a window left open past midnight keeps the
  // day it was opened on rather than shifting under the user.
  const [today] = useState(() => dayKey(new Date()));
  const yesterday = addDays(today, -1);

  const minChanges = parseMinChanges(settings?.workDayMinChanges ?? '');

  /** Searches one window ending at `end`, and lands on its newest working day. */
  const searchFrom = useCallback(
    async (
      current: Settings,
      end: string,
      loaded: ActivityChange[],
      land = true
    ) => {
      if (busyRef.current) {
        return;
      }
      busyRef.current = true;
      setIsLoading(true);
      setError(null);
      try {
        const n = parseMinChanges(current.workDayMinChanges);
        const key = emptyRangesKey(current.assignedTo, n);
        const empty = await loadEmptyRanges(key);
        const range = nextWindow(end, empty);
        const response = await fetchWindow(current, range);
        if (!response.ok) {
          setError(response.error);
          return;
        }
        const { result } = response;
        setIdentity(result.identity);
        const merged = [...loaded, ...result.changes];
        setChanges(merged);
        setItems((previous) => {
          const next = new Map(previous);
          for (const item of result.items) {
            next.set(item.id, item);
          }
          return next;
        });
        setSearchedFrom(range.from);

        const found = workingDays(result.changes, range, n);
        if (!land) {
          // Searched ahead of Back; today stays on screen.
          setEmptyWindow(found.length > 0 ? null : range);
        } else if (found.length > 0) {
          setDay(found[0]);
          setEmptyWindow(null);
        } else {
          setDay(null);
          setEmptyWindow(range);
        }
        // Only a resolved identity makes "nothing" trustworthy enough to keep.
        if (found.length === 0 && result.identity !== '') {
          await saveEmptyRanges(key, recordEmpty(empty, range));
        }
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : String(caught));
      } finally {
        busyRef.current = false;
        setIsLoading(false);
      }
    },
    []
  );

  // Opens on today, never recorded as empty since it is still changing; the
  // search for the last working day runs behind it, ready for Back.
  useEffect(() => {
    void loadSettings().then(async (loaded) => {
      setSettings(loaded);
      setDay(today);
      setIsLoading(true);
      let todayChanges: ActivityChange[] = [];
      try {
        const response = await fetchWindow(loaded, { from: today, to: today });
        if (response.ok) {
          setIdentity(response.result.identity);
          todayChanges = response.result.changes;
          setChanges(todayChanges);
          setItems(new Map(response.result.items.map((i) => [i.id, i])));
        } else {
          setError(response.error);
        }
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : String(caught));
      } finally {
        setIsLoading(false);
      }
      void searchFrom(loaded, yesterday, todayChanges, false);
    });
  }, [searchFrom, today, yesterday]);

  const refreshToday = useCallback(async () => {
    if (!settings) {
      return;
    }
    try {
      const response = await fetchWindow(settings, { from: today, to: today });
      if (!response.ok) {
        setError(response.error);
        return;
      }
      const { result } = response;
      setError(null);
      setChanges((previous) => [
        ...previous.filter((c) => dayKey(new Date(c.at)) !== today),
        ...result.changes
      ]);
      setItems((previous) => {
        const next = new Map(previous);
        for (const item of result.items) {
          next.set(item.id, item);
        }
        return next;
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }, [settings, today]);

  const goToday = useCallback(() => {
    setDay(today);
    setEmptyWindow(null);
  }, [today]);

  const loadedDays = useMemo(
    () =>
      searchedFrom
        ? workingDays(
            changes,
            { from: searchedFrom, to: yesterday },
            minChanges
          )
        : [],
    [changes, searchedFrom, yesterday, minChanges]
  );

  const back = useCallback(() => {
    if (!settings || !searchedFrom) {
      return;
    }
    // Loaded days are newest first; an empty window on screen is older than
    // all of them, so from there the only way back is a new search.
    const older = day === null ? undefined : loadedDays.find((d) => d < day);
    if (older) {
      setDay(older);
      setEmptyWindow(null);
      return;
    }
    if (day === today && emptyWindow) {
      setDay(null);
      return;
    }
    void searchFrom(settings, addDays(searchedFrom, -1), changes);
  }, [
    settings,
    searchedFrom,
    loadedDays,
    day,
    today,
    emptyWindow,
    changes,
    searchFrom
  ]);

  const isToday = day === today;
  const newer = isToday
    ? undefined
    : ((day === null
        ? loadedDays[loadedDays.length - 1]
        : [...loadedDays].reverse().find((d) => d > day)) ?? today);

  const forward = useCallback(() => {
    if (newer) {
      setDay(newer);
      setEmptyWindow(null);
    }
  }, [newer]);

  return {
    settings,
    identity,
    minChanges,
    day,
    isToday,
    span: isToday
      ? { from: today, to: today }
      : day
        ? spanOf(day, loadedDays, yesterday)
        : null,
    changes,
    items,
    searchedFrom,
    emptyWindow,
    isLoading,
    error,
    canGoForward: newer !== undefined,
    refreshToday,
    goToday,
    back,
    forward
  };
}
