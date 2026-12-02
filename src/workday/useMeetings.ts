import { useCallback, useEffect, useState } from 'react';
import type { Settings } from '@/types';
import {
  expectRuntimeResponse,
  type RuntimeResponse
} from '@/sidepanel/tabMessaging/runtimeResponse';
import type { MeetingTask } from '@/devops/meetingTasks';
import {
  addTimeLine,
  formatMeetingLine,
  joinBlock,
  joinUrlIn,
  MEETING_TAG,
  parseTimeLines,
  removeTimeLine,
  replaceTimeLine,
  type Meeting,
  type MeetingSchedule
} from './meetings';
import { splitTitle } from './timeBoxPrefixes';
import type { TimeLineEdit } from './MeetingForm';
import type { ImportedMeeting } from './icsImport';
import { stripMentions } from '@/devops/quickTask';

/** A note as written into a line: one line, no work-item or PR mention. */
function cleanNote(note: string): string {
  return stripMentions(note.replace(/\s+/g, ' ').trim());
}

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

function titleOf(prefix: string, name: string): string {
  return prefix === '' ? name : `${prefix}: ${name}`;
}

const LINE_GONE =
  'That time line was changed elsewhere; reload, or edit it in Azure DevOps.';

/**
 * Time boxes, stored as quick tasks tagged `meeting` under the quick-task
 * parent or its archive; each readable session line is one time box. A task
 * with no readable line is counted, not guessed at.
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
    const lines = parseTimeLines(task.description);
    if (lines.length === 0) {
      unreadable += 1;
    }
    const { prefix, name } = splitTitle(task.title);
    const joinUrl = joinUrlIn(task.description);
    for (const line of lines) {
      meetings.push({
        id: task.id,
        prefix,
        name,
        url: task.url,
        schedule: line.schedule,
        raw: line.raw,
        label: line.label,
        note: line.note,
        lineCount: lines.length,
        joinUrl
      });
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

  const update = (id: number, title: string, description: string | null) => {
    if (description === null) {
      throw new Error(LINE_GONE);
    }
    return send('UPDATE_MEETING', { settings, id, title, description });
  };

  return {
    meetings,
    /** Every time-box task title, for prefix suggestions. */
    titles: tasks.map((t) => t.title),
    unreadable,
    error,
    isBusy,
    create: (
      prefix: string,
      name: string,
      schedule: MeetingSchedule,
      joinUrl: string | null = null,
      joinDetails = ''
    ) =>
      run(() =>
        send('CREATE_QUICK_TASK', {
          settings,
          pageTitle: '',
          pageUrl: '',
          title: titleOf(prefix, name),
          description:
            addTimeLine('', formatMeetingLine(schedule, prefix || 'Meeting')) +
            (joinUrl ? joinBlock(joinUrl, joinDetails) : ''),
          tags: MEETING_TAG
        })
      ),
    save: (
      meeting: Meeting,
      prefix: string,
      name: string,
      schedule: MeetingSchedule
    ) =>
      run(() =>
        update(
          meeting.id,
          titleOf(prefix, name),
          replaceTimeLine(
            descriptionOf(meeting.id),
            meeting.raw,
            formatMeetingLine(schedule, meeting.label, meeting.note)
          )
        )
      ),
    /**
     * Title and every line of one task written back at once: an edit's null
     * removes that line, and the added schedules are appended.
     */
    saveTask: (
      meeting: Meeting,
      prefix: string,
      name: string,
      edits: TimeLineEdit[],
      added: { schedule: MeetingSchedule; note: string }[]
    ) =>
      run(() => {
        let description: string | null = descriptionOf(meeting.id);
        for (const { line, schedule, note } of edits) {
          if (description === null) {
            break;
          }
          description =
            schedule === null
              ? removeTimeLine(description, line.raw)
              : replaceTimeLine(
                  description,
                  line.raw,
                  formatMeetingLine(schedule, line.label, cleanNote(note))
                );
        }
        for (const { schedule, note } of added) {
          if (description !== null) {
            description = addTimeLine(
              description,
              formatMeetingLine(schedule, meeting.label, cleanNote(note))
            );
          }
        }
        return update(meeting.id, titleOf(prefix, name), description);
      }),
    /**
     * An imported invite taken as an update of a logged meeting: its line gets
     * the invite's time and repeat, the title its name, and the task its Teams
     * link when it has none yet.
     */
    updateFromImport: (meeting: Meeting, imported: ImportedMeeting) =>
      run(() => {
        let description = replaceTimeLine(
          descriptionOf(meeting.id),
          meeting.raw,
          formatMeetingLine(imported.schedule, meeting.label, meeting.note)
        );
        if (
          description !== null &&
          imported.joinUrl !== null &&
          joinUrlIn(description) === null
        ) {
          description += joinBlock(imported.joinUrl, imported.joinDetails);
        }
        return update(
          meeting.id,
          titleOf(meeting.prefix, imported.name),
          description
        );
      }),
    /** Fetches the time-box tasks again, for changes made elsewhere. */
    reload,
    /** Sets the whole task to Removed. */
    removeTask: (meeting: Meeting) =>
      run(() => send('REMOVE_MEETING', { settings, id: meeting.id })),
    /** Removes the line, or the whole task when it is the only one. */
    remove: (meeting: Meeting) =>
      run(() =>
        meeting.lineCount > 1
          ? update(
              meeting.id,
              titleOf(meeting.prefix, meeting.name),
              removeTimeLine(descriptionOf(meeting.id), meeting.raw)
            )
          : send('REMOVE_MEETING', { settings, id: meeting.id })
      )
  };
}
