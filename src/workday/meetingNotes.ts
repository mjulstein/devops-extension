// Notes taken during a meeting, kept in browser storage as they are typed and
// written to the meeting's task as one comment, rewritten in place on each save.

import type { MeetingTask } from '@/devops/meetingTasks';
import {
  joinUrlIn,
  occurrenceOn,
  occursOn,
  parseTimeLines,
  calendarDateOf,
  type Meeting
} from './meetings';
import { splitTitle } from './timeBoxPrefixes';

export const NOTES_SCHEDULE_KEY = 'meetingNotesSchedule';
export const NOTES_LAST_CHECK_KEY = 'meetingNotesLastCheck';
export const NOTES_TARGET_KEY = 'meetingNotesTarget';
export const SAVE_MEETING_NOTES = 'SAVE_MEETING_NOTES';
export const OPEN_MEETING_NOTES = 'OPEN_MEETING_NOTES';

/** Which occurrence the notes window shows. */
export interface NotesTarget {
  taskId: number;
  /** The occurrence's start, ms. */
  start: number;
  end: number;
  title: string;
  joinUrl: string | null;
}

export interface MeetingNote extends NotesTarget {
  text: string;
  /** The text as last written to the task, or null before the first save. */
  savedText: string | null;
  commentId: number | null;
  error?: string;
}

export function noteKey(target: { taskId: number; start: number }): string {
  return `${String(target.taskId)}@${String(target.start)}`;
}

export function isUnsaved(note: MeetingNote): boolean {
  return note.text.trim() !== '' && note.text !== note.savedText;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** The comment: a heading naming the occurrence, then the text as typed. */
export function noteHtml(note: MeetingNote): string {
  const start = new Date(note.start);
  const clock = (d: Date) =>
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const heading = `Meeting notes ${calendarDateOf(note.start)} ${clock(start)}–${clock(new Date(note.end))}`;
  return `<div><b>${escapeHtml(heading)}</b></div><div>${escapeHtml(note.text).replace(/\n/g, '<br>')}</div>`;
}

/** The time-box tasks as session lines, as the dashboard reads them. */
export function meetingsOfTasks(tasks: MeetingTask[]): Meeting[] {
  return tasks.flatMap((task) => {
    const lines = parseTimeLines(task.description);
    const { prefix, name } = splitTitle(task.title);
    const joinUrl = joinUrlIn(task.description);
    return lines.map((line) => ({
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
    }));
  });
}

export function isMeetingPrefix(prefix: string): boolean {
  return prefix.trim().toLowerCase() === 'meeting';
}

/** Meetings (not other time boxes) starting after `from`, up to `to`. */
export function meetingsStarting(
  meetings: Meeting[],
  from: number,
  to: number
): NotesTarget[] {
  const found: NotesTarget[] = [];
  const dates = new Set([calendarDateOf(from), calendarDateOf(to)]);
  for (const meeting of meetings) {
    if (!isMeetingPrefix(meeting.prefix) && meeting.joinUrl === null) {
      continue;
    }
    for (const date of dates) {
      if (!occursOn(meeting.schedule, date)) {
        continue;
      }
      const { start, end } = occurrenceOn(meeting.schedule, date);
      if (start > from && start <= to) {
        found.push({
          taskId: meeting.id,
          start,
          end,
          title: meeting.name,
          joinUrl: meeting.joinUrl
        });
      }
    }
  }
  return found.sort((a, b) => a.start - b.start);
}
