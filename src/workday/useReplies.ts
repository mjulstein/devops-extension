import { useCallback, useEffect, useState } from 'react';
import type { Settings } from '@/types';
import { expectRuntimeResponse } from '@/sidepanel/tabMessaging/runtimeResponse';
import {
  pruneSeen,
  REPLIES_WINDOW_DAYS,
  unseen,
  type Reply,
  type SeenMarks
} from '@/devops/replies';
import type { RepliesResult } from '@/devops/repliesApi';

/** Browser-local: what was dismissed here is nobody else's business. */
const SEEN_KEY = 'workDayRepliesSeen';

async function loadSeen(): Promise<SeenMarks> {
  const stored = await chrome.storage.local.get(SEEN_KEY);
  const value = stored[SEEN_KEY] as SeenMarks | undefined;
  return value && typeof value === 'object' ? value : {};
}

/**
 * Threads waiting on the user over the last 14 days. Independent of the day
 * on screen: a reply is a loose end whichever day it is looked at from.
 */
export function useReplies(
  settings: Settings | null,
  /** Bumped to fetch again. */
  refresh = 0
) {
  const [replies, setReplies] = useState<Reply[]>([]);
  const [openThreads, setOpenThreads] = useState<Reply[]>([]);
  const [seen, setSeen] = useState<SeenMarks>({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** A fetch over lists already shown, which stay usable meanwhile. */
  const [refreshed, setRefreshed] = useState(0);

  useEffect(() => {
    void loadSeen().then(setSeen);
  }, []);

  useEffect(() => {
    if (!settings) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const response = expectRuntimeResponse<RepliesResult>(
          await chrome.runtime.sendMessage({
            type: 'FETCH_WORK_DAY_REPLIES',
            payload: { settings }
          }),
          'FETCH_WORK_DAY_REPLIES'
        );
        if (cancelled) {
          return;
        }
        if (response.ok) {
          setReplies(response.result.replies);
          setOpenThreads(response.result.openThreads);
          setError(null);
        } else {
          setError(response.error);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
          setRefreshed(refresh);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [settings, refresh]);

  const markSeen = useCallback(
    async (reply: Reply) => {
      const since = new Date(
        Date.now() - REPLIES_WINDOW_DAYS * 24 * 60 * 60 * 1000
      ).toISOString();
      const next = pruneSeen({ ...seen, [reply.key]: reply.lastAt }, since);
      setSeen(next);
      await chrome.storage.local.set({ [SEEN_KEY]: next });
    },
    [seen]
  );

  const visible = unseen(replies, seen);
  return {
    mentions: visible.filter((r) => r.mention),
    replies: visible.filter((r) => !r.mention),
    // Shown in full: a thread leaves only by being resolved or deleted. One
    // already listed as waiting on the user is not listed twice.
    openThreads: openThreads.filter(
      (r) => !visible.some((v) => v.key === r.key)
    ),
    isLoading,
    isRefreshing: refreshed < refresh,
    error,
    markSeen
  };
}
