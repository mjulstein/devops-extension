// Meetings: time boxes drawn on the headspace timeline, stored as quick tasks.
//
// A meeting's time lives in one readable line of its task's description, so it
// survives the browser and can be read (and fixed) by a person:
//
//   Meeting: 2026-12-01 09:00–10:00
//   Meeting: 09:00–09:15 · Daily from 2026-12-01 until 2027-06-30 · skip 2026-12-24
//
// Times are local clock times, so a repeating meeting stays at 09:00 across
// daylight saving. Pure: no calls, no storage.

import { addDays, dayKey } from '@/devops/workDay';
import type { Interval } from './headspace';

export const MEETING_TAG = 'meeting';
export const MEETING_TITLE_PREFIX = 'Meeting: ';

/** Monday is 1, Sunday is 7. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const WEEKDAY_NAMES: Record<Weekday, string> = {
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
  7: 'Sun'
};

export type Repeat =
  | { kind: 'daily' }
  | { kind: 'weekly'; weekdays: Weekday[] }
  | { kind: 'biweekly'; weekdays: Weekday[] };

interface ScheduleTimes {
  /** `HH:MM`, local. */
  start: string;
  /** `HH:MM`, local; at or before `start` means it ends the next morning. */
  end: string;
}

export type MeetingSchedule = ScheduleTimes &
  (
    | { kind: 'once'; date: string }
    | {
        kind: 'repeat';
        repeat: Repeat;
        from: string;
        until: string | null;
        /** Calendar dates an occurrence was skipped on. */
        skips: string[];
      }
  );

export interface Meeting {
  id: number;
  name: string;
  url: string;
  schedule: MeetingSchedule;
}

const TIME = '(\\d{1,2}:\\d{2})\\s*[–-]\\s*(\\d{1,2}:\\d{2})';
const DATE = '(\\d{4}-\\d{2}-\\d{2})';

function pad(time: string): string {
  const [h, m] = time.split(':');
  return `${h.padStart(2, '0')}:${m}`;
}

function validTime(time: string): boolean {
  const [h, m] = time.split(':').map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

function weekdaysText(weekdays: Weekday[]): string {
  return [...weekdays]
    .sort((a, b) => a - b)
    .map((d) => WEEKDAY_NAMES[d])
    .join(', ');
}

function repeatText(repeat: Repeat): string {
  switch (repeat.kind) {
    case 'daily':
      return 'Daily';
    case 'weekly':
      return `Weekly on ${weekdaysText(repeat.weekdays)}`;
    case 'biweekly':
      return `Every 2 weeks on ${weekdaysText(repeat.weekdays)}`;
  }
}

/** The description line for a schedule. */
export function formatMeetingLine(schedule: MeetingSchedule): string {
  const times = `${pad(schedule.start)}–${pad(schedule.end)}`;
  if (schedule.kind === 'once') {
    return `Meeting: ${schedule.date} ${times}`;
  }
  let line = `Meeting: ${times} · ${repeatText(schedule.repeat)} from ${schedule.from}`;
  if (schedule.until) {
    line += ` until ${schedule.until}`;
  }
  if (schedule.skips.length > 0) {
    line += ` · skip ${[...schedule.skips].sort().join(', ')}`;
  }
  return line;
}

function parseWeekdays(text: string): Weekday[] {
  const byName = new Map(
    Object.entries(WEEKDAY_NAMES).map(([n, name]) => [
      name.toLowerCase(),
      Number(n) as Weekday
    ])
  );
  const days = text
    .split(/[,\s]+/)
    .map((part) => byName.get(part.trim().slice(0, 3).toLowerCase()))
    .filter((d): d is Weekday => d !== undefined);
  return [...new Set(days)];
}

/** Plain text of a description, one line per block. */
function descriptionText(html: string): string {
  return html
    .replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

/** Reads the schedule out of a task description, or null when there is none. */
export function parseMeetingLine(description: string): MeetingSchedule | null {
  const line = descriptionText(description)
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.startsWith('Meeting:'));
  if (!line) {
    return null;
  }
  const once = new RegExp(`^Meeting:\\s*${DATE}\\s+${TIME}\\s*$`).exec(line);
  if (once) {
    const [, date, start, end] = once;
    return validTime(start) && validTime(end)
      ? { kind: 'once', date, start: pad(start), end: pad(end) }
      : null;
  }
  const repeating = new RegExp(
    `^Meeting:\\s*${TIME}\\s*·\\s*(Daily|Weekly on ([^·]+?)|Every 2 weeks on ([^·]+?))` +
      `\\s+from\\s+${DATE}(?:\\s+until\\s+${DATE})?(?:\\s*·\\s*skip\\s+(.+))?$`
  ).exec(line);
  if (!repeating) {
    return null;
  }
  const [, start, end, pattern, weekly, biweekly, from, until, skips] =
    repeating;
  if (!validTime(start) || !validTime(end)) {
    return null;
  }
  let repeat: Repeat;
  if (pattern === 'Daily') {
    repeat = { kind: 'daily' };
  } else if (weekly) {
    repeat = { kind: 'weekly', weekdays: parseWeekdays(weekly) };
  } else {
    repeat = { kind: 'biweekly', weekdays: parseWeekdays(biweekly) };
  }
  if (repeat.kind !== 'daily' && repeat.weekdays.length === 0) {
    return null;
  }
  return {
    kind: 'repeat',
    start: pad(start),
    end: pad(end),
    repeat,
    from,
    until: until ?? null,
    skips: skips ? (skips.match(/\d{4}-\d{2}-\d{2}/g) ?? []) : []
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * The description with its meeting line set to `line`, keeping anything else
 * written there. A description without one gets it as its first block.
 */
export function withMeetingLine(description: string, line: string): string {
  const block = `<div>${escapeHtml(line)}</div>`;
  const pattern = /Meeting:[^<]*/;
  if (pattern.test(description)) {
    return description.replace(pattern, escapeHtml(line));
  }
  return block + description;
}

function weekdayOf(date: string): Weekday {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(y, m - 1, d).getDay();
  return (day === 0 ? 7 : day) as Weekday;
}

function mondayOf(date: string): string {
  return addDays(date, 1 - weekdayOf(date));
}

function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round(
    (Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000
  );
}

/** True when the schedule has an occurrence on a calendar date. */
export function occursOn(schedule: MeetingSchedule, date: string): boolean {
  if (schedule.kind === 'once') {
    return schedule.date === date;
  }
  if (date < schedule.from || (schedule.until && date > schedule.until)) {
    return false;
  }
  if (schedule.skips.includes(date)) {
    return false;
  }
  const weekday = weekdayOf(date);
  const { repeat } = schedule;
  switch (repeat.kind) {
    case 'daily':
      return weekday <= 5;
    case 'weekly':
      return repeat.weekdays.includes(weekday);
    case 'biweekly': {
      const weeks = daysBetween(mondayOf(schedule.from), mondayOf(date)) / 7;
      return weeks % 2 === 0 && repeat.weekdays.includes(weekday);
    }
  }
}

function at(date: string, time: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, min).getTime();
}

/** The interval an occurrence on a calendar date covers. */
export function occurrenceOn(
  schedule: MeetingSchedule,
  date: string
): Interval {
  const start = at(date, schedule.start);
  let end = at(date, schedule.end);
  if (end <= start) {
    end = at(addDays(date, 1), schedule.end);
  }
  return { start, end };
}

export interface MeetingOccurrence {
  meeting: Meeting;
  /** The calendar date it falls on, for skipping. */
  date: string;
  interval: Interval;
}

/**
 * The meetings that count on a day (a 06:00 day key). An occurrence belongs to
 * the day its start falls in, so the calendar date after is checked too, for
 * meetings before 06:00. A repeating occurrence counts only on a day with other
 * activity: a day off has none, so its stand-up drops out by itself.
 */
export function meetingsOnDay(
  meetings: Meeting[],
  key: string,
  hasOtherActivity: boolean
): MeetingOccurrence[] {
  const found: MeetingOccurrence[] = [];
  for (const meeting of meetings) {
    const { schedule } = meeting;
    if (schedule.kind === 'repeat' && !hasOtherActivity) {
      continue;
    }
    for (const date of [key, addDays(key, 1)]) {
      if (!occursOn(schedule, date)) {
        continue;
      }
      const interval = occurrenceOn(schedule, date);
      if (dayKey(new Date(interval.start)) === key) {
        found.push({ meeting, date, interval });
      }
    }
  }
  return found.sort((a, b) => a.interval.start - b.interval.start);
}

/** `HH:MM` of a moment, local. */
export function clockOf(at: number): string {
  const date = new Date(at);
  return `${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes()
  ).padStart(2, '0')}`;
}

/** The calendar date of a moment, local (not the 06:00 day). */
export function calendarDateOf(at: number): string {
  const date = new Date(at);
  return `${String(date.getFullYear())}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

/**
 * Teams' own new-meeting form, filled in. Nothing is booked until it is sent
 * there; recurrence is set there too, since the link cannot carry it.
 */
export function teamsMeetingUrl(name: string, interval: Interval): string {
  const params = new URLSearchParams({
    subject: name,
    startTime: new Date(interval.start).toISOString(),
    endTime: new Date(interval.end).toISOString()
  });
  return `https://teams.microsoft.com/l/meeting/new?${params.toString()}`;
}
