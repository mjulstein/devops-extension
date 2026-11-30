import { useEffect, useState } from 'react';
import type { Settings } from '@/types';
import { expectRuntimeResponse } from '@/sidepanel/tabMessaging/runtimeResponse';
import { addDays, dayStart, type DayRange } from '@/devops/workDay';
import type { PullRequestDayItem } from '@/devops/pullRequestDay';

/** The subject user's pull request activity across the days on screen. */
export function usePullRequestDay(
  settings: Settings | null,
  span: DayRange | null
) {
  const [items, setItems] = useState<PullRequestDayItem[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const from = span?.from ?? null;
  const to = span?.to ?? null;
  const key = from && to ? `${from}|${to}` : null;

  useEffect(() => {
    if (!settings || !from || !to) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const response = expectRuntimeResponse<PullRequestDayItem[]>(
        await chrome.runtime.sendMessage({
          type: 'FETCH_WORK_DAY_PULL_REQUESTS',
          payload: {
            settings,
            from: dayStart(from).getTime(),
            to: dayStart(addDays(to, 1)).getTime()
          }
        }),
        'FETCH_WORK_DAY_PULL_REQUESTS'
      );
      if (cancelled) {
        return;
      }
      if (response.ok) {
        setItems(response.result);
        setError(null);
      } else {
        setItems([]);
        setError(response.error);
      }
      setLoadedFor(`${from}|${to}`);
    })();
    return () => {
      cancelled = true;
    };
  }, [settings, from, to]);

  const current = key !== null && loadedFor === key;
  return {
    items: current ? items : [],
    isLoading: key !== null && !current,
    error: current ? error : null
  };
}
