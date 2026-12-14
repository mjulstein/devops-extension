import { useEffect, useRef, useState } from 'react';
import { dayKey } from '@/devops/workDay';
import { REFRESH_WORK_DAY_TODAY } from './dashboardKeys';

/** How long after the window takes focus `!` still means "today, fresh". */
export const TODAY_KEY_WINDOW_MS = 2000;

/** Whether a `!` pressed at `now` falls inside the window opened by focus. */
export function isTodayKey(
  key: string,
  focusedAt: number | null,
  now: number
): boolean {
  return (
    key === '!' && focusedAt !== null && now - focusedAt <= TODAY_KEY_WINDOW_MS
  );
}

/**
 * Counts the requests for today's data afresh: the dashboard asked for while
 * already open, or `!` pressed within moments of the window taking focus,
 * which also puts today on screen. Later, `!` is only a character. A page left
 * open past the day's start reloads instead, so it opens on the new today.
 */
export function useTodayRefresh(today: string, goToday: () => void): number {
  const [count, setCount] = useState(0);
  const goTodayRef = useRef(goToday);
  goTodayRef.current = goToday;

  useEffect(() => {
    const refresh = (): boolean => {
      if (dayKey(new Date()) !== today) {
        location.reload();
        return false;
      }
      setCount((n) => n + 1);
      return true;
    };
    const onMessage = (message: { type?: string }) => {
      if (message.type === REFRESH_WORK_DAY_TODAY) {
        refresh();
      }
    };
    let focusedAt: number | null = document.hasFocus() ? Date.now() : null;
    const onFocus = () => {
      focusedAt = Date.now();
    };
    const onKey = (event: KeyboardEvent) => {
      if (!isTodayKey(event.key, focusedAt, Date.now())) {
        return;
      }
      event.preventDefault();
      focusedAt = null;
      if (refresh()) {
        goTodayRef.current();
      }
    };
    chrome.runtime.onMessage.addListener(onMessage);
    window.addEventListener('focus', onFocus);
    window.addEventListener('keydown', onKey, true);
    return () => {
      chrome.runtime.onMessage.removeListener(onMessage);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [today]);

  return count;
}
