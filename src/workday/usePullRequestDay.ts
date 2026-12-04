import { useEffect, useState } from 'react';
import type { Settings } from '@/types';
import { expectRuntimeResponse } from '@/sidepanel/tabMessaging/runtimeResponse';
import { addDays, dayKey, dayStart, type DayRange } from '@/devops/workDay';
import type { PullRequestDayItem } from '@/devops/pullRequestDay';

// A past span's activity does not change, so each one is fetched once per page
// load: switching the commits view back and forth reads it from here. Reloading
// the extension starts over.
const pastSpans = new Map<string, PullRequestDayItem[]>();

/** The subject user's pull request activity across the days on screen. */
export function usePullRequestDay(
  settings: Settings | null,
  span: DayRange | null,
  /** Read the commits on the user's own PRs too. */
  commits: boolean
) {
  const [items, setItems] = useState<PullRequestDayItem[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const from = span?.from ?? null;
  const to = span?.to ?? null;
  const key = from && to ? `${from}|${to}|${String(commits)}` : null;

  const cacheKey = settings && key ? `${settings.assignedTo}|${key}` : null;
  const cached = cacheKey === null ? undefined : pastSpans.get(cacheKey);

  useEffect(() => {
    if (!settings || !from || !to || cacheKey === null || cached) {
      return;
    }
    const isPast = to < dayKey(new Date());
    let cancelled = false;
    void (async () => {
      const response = expectRuntimeResponse<PullRequestDayItem[]>(
        await chrome.runtime.sendMessage({
          type: 'FETCH_WORK_DAY_PULL_REQUESTS',
          payload: {
            settings,
            from: dayStart(from).getTime(),
            to: dayStart(addDays(to, 1)).getTime(),
            commits
          }
        }),
        'FETCH_WORK_DAY_PULL_REQUESTS'
      );
      if (cancelled) {
        return;
      }
      if (response.ok) {
        if (isPast) {
          pastSpans.set(cacheKey, response.result);
        }
        setItems(response.result);
        setError(null);
      } else {
        setItems([]);
        setError(response.error);
      }
      setLoadedFor(`${from}|${to}|${String(commits)}`);
    })();
    return () => {
      cancelled = true;
    };
  }, [settings, from, to, commits, cacheKey, cached]);

  if (cached) {
    return { items: cached, isLoading: false, error: null };
  }
  const current = key !== null && loadedFor === key;
  return {
    items: current ? items : [],
    isLoading: key !== null && !current,
    error: current ? error : null
  };
}
