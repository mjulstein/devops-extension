import { useCallback, useEffect, useState } from 'react';
import type { Settings } from '@/types';
import type { DayTask } from '@/devops/dayTasks';
import {
  expectRuntimeResponse,
  type RuntimeResponse
} from '@/sidepanel/tabMessaging/runtimeResponse';

async function send<T>(type: string, payload: unknown): Promise<T> {
  const response: RuntimeResponse<T> = expectRuntimeResponse<T>(
    await chrome.runtime.sendMessage({ type, payload }),
    type
  );
  if (!response.ok) {
    throw new Error(response.error);
  }
  return response.result;
}

/** The Day tasks for the dates on screen, and a quick entry on today's. */
export function useDayNotes(
  settings: Settings | null,
  dates: string[],
  today: string
) {
  const [tasks, setTasks] = useState<DayTask[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const datesKey = dates.join(',');

  const reload = useCallback(async () => {
    if (!settings || datesKey === '') {
      return;
    }
    try {
      setTasks(
        await send<DayTask[]>('FETCH_DAY_TASKS', {
          settings,
          dates: datesKey.split(',')
        })
      );
      setError(null);
    } catch (caught) {
      setError((caught as Error).message);
    }
  }, [settings, datesKey]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const addEntry = async (text: string): Promise<boolean> => {
    if (!settings || text.trim() === '') {
      return false;
    }
    setIsBusy(true);
    try {
      await send('ADD_DAY_ENTRY', { settings, date: today, text });
      await reload();
      return true;
    } catch (caught) {
      setError((caught as Error).message);
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  return { tasks, error, isBusy, addEntry, reload };
}
