// A meeting read from an iCalendar (.ics) file: subject, time, repeat and join
// link. Times in UTC are converted to local; times with a named zone or none are
// taken as local clock times.

import {
  calendarDateOf,
  clockOf,
  type MeetingSchedule,
  type Repeat,
  type Weekday,
  joinUrlIn,
  type Meeting
} from './meetings';

export interface ImportedMeeting {
  name: string;
  schedule: MeetingSchedule;
  joinUrl: string | null;
  /** Teams' meeting ID and passcode as written in the invite, or ''. */
  joinDetails: string;
}

/** "Meeting ID: 123 456 · Passcode: abc", from an invite's text. */
export function joinDetailsIn(text: string): string {
  const id = /Meeting ID:\s*([\d ]*\d)/i.exec(text)?.[1];
  const passcode = /Passcode:\s*(\S+)/i.exec(text)?.[1];
  return [
    id ? `Meeting ID: ${id.trim()}` : '',
    passcode ? `Passcode: ${passcode}` : ''
  ]
    .filter(Boolean)
    .join(' · ');
}

interface Property {
  name: string;
  params: Record<string, string>;
  value: string;
}

const DAYS: Record<string, Weekday> = {
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
  SU: 7
};

function unfold(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');
}

function parseProperty(line: string): Property | null {
  const colon = line.search(/:(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  if (colon <= 0) {
    return null;
  }
  const [name, ...rawParams] = line.slice(0, colon).split(';');
  const params: Record<string, string> = {};
  for (const param of rawParams) {
    const eq = param.indexOf('=');
    if (eq > 0) {
      params[param.slice(0, eq).toUpperCase()] = param.slice(eq + 1);
    }
  }
  return { name: name.toUpperCase(), params, value: line.slice(colon + 1) };
}

function unescapeText(value: string): string {
  return value
    .replace(/\\n/gi, '\n')
    .replace(/\\([,;\\])/g, '$1')
    .trim();
}

/** A date-time as a local moment, or null for an all-day or unreadable value. */
function moment(value: string): number | null {
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(value);
  if (!match) {
    return null;
  }
  const [, y, mo, d, h, mi, s, utc] = match;
  const parts = [y, mo, d, h, mi, s].map(Number);
  return utc
    ? Date.UTC(parts[0], parts[1] - 1, parts[2], parts[3], parts[4], parts[5])
    : new Date(
        parts[0],
        parts[1] - 1,
        parts[2],
        parts[3],
        parts[4],
        parts[5]
      ).getTime();
}

function durationMs(value: string): number | null {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(value);
  if (!match) {
    return null;
  }
  const [, d, h, m] = match.map((part) => Number(part ?? 0));
  return ((d * 24 + h) * 60 + m) * 60_000;
}

function untilDate(value: string): string | null {
  const at = moment(value.length === 8 ? `${value}T000000` : value);
  return at === null ? null : calendarDateOf(at);
}

function repeatFrom(rule: string, start: number): Repeat | null {
  const parts = Object.fromEntries(
    rule.split(';').map((part) => part.split('=') as [string, string])
  );
  const days = (parts.BYDAY ?? '')
    .split(',')
    .map((day) => DAYS[day.slice(-2)])
    .filter((day): day is Weekday => day !== undefined);
  const interval = Number(parts.INTERVAL ?? 1);
  if (parts.FREQ === 'DAILY' && interval === 1) {
    return { kind: 'daily' };
  }
  if (parts.FREQ === 'WEEKLY' && (interval === 1 || interval === 2)) {
    const weekday = new Date(start).getDay();
    const weekdays = days.length
      ? days
      : [(weekday === 0 ? 7 : weekday) as Weekday];
    return { kind: interval === 1 ? 'weekly' : 'biweekly', weekdays };
  }
  return null;
}

/**
 * The first meeting in an .ics file, or null when it holds no timed event. A
 * repeat the timeline cannot express comes in as a one-off on its first date.
 */
export function parseIcs(text: string): ImportedMeeting | null {
  let inEvent = false;
  let current: Property[] = [];
  let props: Property[] | null = null;
  for (const line of unfold(text)) {
    if (line === 'BEGIN:VEVENT') {
      inEvent = true;
      current = [];
    } else if (line === 'END:VEVENT') {
      inEvent = false;
      if (!current.some((p) => p.name === 'RECURRENCE-ID')) {
        props = current;
        break;
      }
    } else if (inEvent) {
      const prop = parseProperty(line);
      if (prop) {
        current.push(prop);
      }
    }
  }
  if (!props) {
    return null;
  }
  const event = props;
  const get = (name: string) => event.find((p) => p.name === name);
  const startProp = get('DTSTART');
  const start = startProp ? moment(startProp.value) : null;
  if (start === null) {
    return null;
  }
  const endProp = get('DTEND');
  const duration = get('DURATION');
  const end = endProp
    ? moment(endProp.value)
    : duration
      ? start + (durationMs(duration.value) ?? 0)
      : null;
  if (end === null || end <= start) {
    return null;
  }

  const description = unescapeText(get('DESCRIPTION')?.value ?? '');
  // The link can sit in the Teams property, the plain or HTML description, the
  // location or the url, depending on what wrote the invite.
  const htmlDescription = unescapeText(get('X-ALT-DESC')?.value ?? '');
  const joinUrl =
    [
      get('X-MICROSOFT-SKYPETEAMSMEETINGURL')?.value ?? '',
      description,
      htmlDescription,
      unescapeText(get('LOCATION')?.value ?? ''),
      get('URL')?.value ?? ''
    ]
      .map(joinUrlIn)
      .find((url) => url !== null) ?? null;
  const joinDetails = joinUrl
    ? joinDetailsIn(
        `${description}\n${htmlDescription.replace(/<[^>]*>/g, ' ')}`
      )
    : '';
  const name = unescapeText(get('SUMMARY')?.value ?? '') || 'Meeting';
  const date = calendarDateOf(start);
  const times = { start: clockOf(start), end: clockOf(end) };

  const rule = get('RRULE')?.value;
  const repeat = rule ? repeatFrom(rule, start) : null;
  if (!repeat) {
    return {
      name,
      joinUrl,
      joinDetails,
      schedule: { kind: 'once', date, ...times }
    };
  }
  const until = /(?:^|;)UNTIL=([^;]+)/.exec(rule ?? '')?.[1];
  const skips = event
    .filter((p) => p.name === 'EXDATE')
    .flatMap((p) => p.value.split(','))
    .map((value) => moment(value.length === 8 ? `${value}T000000` : value))
    .filter((at): at is number => at !== null)
    .map(calendarDateOf);
  return {
    name,
    joinUrl,
    joinDetails,
    schedule: {
      kind: 'repeat',
      ...times,
      repeat,
      from: date,
      until: until ? untilDate(until) : null,
      skips: [...new Set(skips)].sort()
    }
  };
}

const normalName = (name: string) =>
  name.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * A logged meeting an imported invite probably updates: the same Teams link,
 * or else the same name.
 */
export function matchingMeeting(
  all: Meeting[],
  imported: ImportedMeeting
): Meeting | undefined {
  return (
    (imported.joinUrl
      ? all.find((m) => m.joinUrl === imported.joinUrl)
      : undefined) ??
    all.find((m) => normalName(m.name) === normalName(imported.name))
  );
}
