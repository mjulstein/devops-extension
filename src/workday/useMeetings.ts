import { useCallback, useEffect, useState } from 'react';
import type { Settings } from '@/types';
import {
  expectRuntimeResponse,
  type RuntimeResponse
} from '@/sidepanel/tabMessaging/runtimeResponse';
import type { MeetingTask } from '@/devops/meetingTasks';
import {
  formatMeetingLine,
  MEETING_TAG,
  MEETING_TITLE_PREFIX,
  parseMeetingLine,
  withMeetingLine,
  type Meeting,
  type MeetingSchedule
} from './meetings';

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

function nameOf(title: string): string {
  return title.startsWith(MEETING_TITLE_PREFIX)
    ? title.slice(MEETING_TITLE_PREFIX.length)
    : title;
}

/**
 * Meetings, stored as quick tasks tagged `meeting` under the quick-task parent
 * or its archive. A task whose time line cannot be read is left out rather
 * than guessed at; fixing the line in Azure DevOps brings it back.
 */
export function useMeetings(settings: Settings | null) {
  const [tasks, setTasks] = useState<MeetingTask[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!settings) {
      return;
    }
    try {
      setTasks(
        await send<MeetingTask[]>('FETCH_MEETINGS', {
          settings,
          tag: MEETING_TAG
        })
      );
      setError(null);
    } catch (caught) {
      setError((caught as Error).message);
    }
  }, [settings]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const meetings: Meeting[] = [];
  let unreadable = 0;
  for (const task of tasks) {
    const schedule = parseMeetingLine(task.description);
    if (schedule) {
      meetings.push({
        id: task.id,
        name: nameOf(task.title),
        url: task.url,
        schedule
      });
    } else {
      unreadable += 1;
    }
  }

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    if (!settings) {
      return false;
    }
    setIsBusy(true);
    try {
      await action();
      await reload();
      return true;
    } catch (caught) {
      setError((caught as Error).message);
      return false;
    } finally {
      setIsBusy(false);
    }
  }

  const descriptionOf = (id: number) =>
    tasks.find((t) => t.id === id)?.description ?? '';

  return {
    meetings,
    unreadable,
    error,
    isBusy,
    create: (name: string, schedule: MeetingSchedule) =>
      run(() =>
        send('CREATE_QUICK_TASK', {
          settings,
          pageTitle: '',
          pageUrl: '',
          title: `${MEETING_TITLE_PREFIX}${name}`,
          description: withMeetingLine('', formatMeetingLine(schedule)),
          tags: MEETING_TAG
        })
      ),
    save: (id: number, name: string, schedule: MeetingSchedule) =>
      run(() =>
        send('UPDATE_MEETING', {
          settings,
          id,
          title: `${MEETING_TITLE_PREFIX}${name}`,
          description: withMeetingLine(
            descriptionOf(id),
            formatMeetingLine(schedule)
          )
        })
      ),
    remove: (id: number) => run(() => send('REMOVE_MEETING', { settings, id }))
  };
}
