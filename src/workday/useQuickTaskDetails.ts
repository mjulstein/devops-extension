import { useCallback, useEffect, useState } from 'react';
import type { Settings } from '@/types';
import { expectRuntimeResponse } from '@/sidepanel/tabMessaging/runtimeResponse';
import type { QuickTaskDetails } from '@/devops/quickTaskDetails';

async function send<T>(type: string, payload: unknown): Promise<T> {
  const response = expectRuntimeResponse<T>(
    await chrome.runtime.sendMessage({ type, payload }),
    type
  );
  if (!response.ok) {
    throw new Error(response.error);
  }
  return response.result;
}

/** The selected quick task's description and state, read and written. */
export function useQuickTaskDetails(
  settings: Settings | null,
  id: number | null,
  /** Called after a write, so the list can follow. */
  onChanged: () => Promise<void> | void
) {
  const [details, setDetails] = useState<QuickTaskDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!settings || id === null) {
      return;
    }
    let cancelled = false;
    void send<QuickTaskDetails>('FETCH_QUICK_TASK_DETAILS', { settings, id })
      .then((result) => {
        if (!cancelled) {
          setDetails(result);
          setError(null);
        }
      })
      .catch((caught: Error) => {
        if (!cancelled) {
          setError(caught.message);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [settings, id, version]);

  const write = useCallback(
    async (type: string, payload: Record<string, unknown>) => {
      if (!settings || id === null) {
        return false;
      }
      setIsBusy(true);
      try {
        await send(type, { settings, id, ...payload });
        setError(null);
        setVersion((v) => v + 1);
        await onChanged();
        return true;
      } catch (caught) {
        setError((caught as Error).message);
        return false;
      } finally {
        setIsBusy(false);
      }
    },
    [settings, id, onChanged]
  );

  const current = details?.id === id ? details : null;
  return {
    details: current,
    isLoading: id !== null && current === null && error === null,
    error: id === null ? null : error,
    isBusy,
    saveDescription: (description: string) =>
      write('SAVE_QUICK_TASK_DESCRIPTION', { description }),
    setState: (state: string) => write('SET_QUICK_TASK_STATE', { state })
  };
}
