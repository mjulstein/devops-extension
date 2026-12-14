import { useState } from 'react';
import { Button } from '@/sidepanel/atoms/Button';
import {
  occurrenceOn,
  outlookDayUrl,
  teamsMeetingUrl,
  WEEKDAY_NAMES,
  type Meeting,
  type MeetingSchedule,
  type Weekday
} from './meetings';
import { openInBrowsingWindow } from './browsingWindowLinks';
import { rowOf, TimeLinesList, type LineRow } from './TimeLinesList';
import { OPEN_MEETING_NOTES } from './meetingNotes';
import classes from './MeetingForm.module.css';

type RepeatChoice = 'none' | 'daily' | 'weekly' | 'biweekly';

/** What the form starts from: a fresh drawing, or a time box clicked. */
export interface MeetingDraft {
  /** Set when editing an existing time box. */
  meeting?: Meeting;
  prefix: string;
  name: string;
  /** A Teams join link, from the task or an imported invite. */
  joinUrl?: string | null;
  /** Teams' meeting ID and passcode from an imported invite. */
  joinDetails?: string;
  schedule: MeetingSchedule;
  /** The calendar date that was drawn on or clicked, for Skip and new lines. */
  date: string;
}

/** A saved line's new schedule, or null to remove it. */
export interface TimeLineEdit {
  line: Meeting;
  schedule: MeetingSchedule | null;
  /** The line's note; kept only on a one-off line. */
  note: string;
}

const ALL_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

function weekdayOf(date: string): Weekday {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(y, m - 1, d).getDay();
  return (day === 0 ? 7 : day) as Weekday;
}

/** Repeating is for meetings: the type is Meeting, or it carries a Teams link. */
export function isMeetingType(prefix: string, joinUrl?: string | null) {
  return prefix.trim().toLowerCase() === 'meeting' || Boolean(joinUrl);
}

/**
 * One time box. New: type, name and time, and for a meeting its repeat and
 * Open in Teams. Saved: type and name over every time line of the task, each
 * editable or removable, with lines added in place and their total; a meeting's
 * repeat applies to the line clicked. Open item goes to the task, Join to a
 * Teams link it holds.
 */
export function MeetingForm({
  draft,
  prefixes,
  isBusy,
  lines,
  onCreate,
  onSaveTask,
  onSkip,
  onRemoveTask,
  onRefresh,
  onClose
}: {
  draft: MeetingDraft;
  /** The prefixes to choose from. */
  prefixes: string[];
  isBusy: boolean;
  /** Every time line of the task being edited. */
  lines: Meeting[];
  onCreate: (prefix: string, name: string, schedule: MeetingSchedule) => void;
  onSaveTask: (
    meeting: Meeting,
    prefix: string,
    name: string,
    edits: TimeLineEdit[],
    added: { schedule: MeetingSchedule; note: string }[]
  ) => void;
  /** Fetches the task again, for changes made elsewhere. */
  onRefresh: () => void;
  /** Skips one occurrence of the clicked repeating line. */
  onSkip: (meeting: Meeting, schedule: MeetingSchedule) => void;
  onRemoveTask: (meeting: Meeting) => void;
  onClose: () => void;
}) {
  const initial = draft.schedule;
  const { meeting } = draft;
  const isEdit = meeting !== undefined;
  const [prefix, setPrefix] = useState(draft.prefix);
  const [name, setName] = useState(draft.name);
  const [date, setDate] = useState(
    initial.kind === 'once' ? initial.date : initial.from
  );
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [repeat, setRepeat] = useState<RepeatChoice>(
    initial.kind === 'once' ? 'none' : initial.repeat.kind
  );
  const [weekdays, setWeekdays] = useState<Weekday[]>(() =>
    initial.kind === 'repeat' && initial.repeat.kind !== 'daily'
      ? initial.repeat.weekdays
      : [weekdayOf(draft.date)]
  );
  const [until, setUntil] = useState(
    initial.kind === 'repeat' ? (initial.until ?? '') : ''
  );
  const [rows, setRows] = useState<LineRow[]>(() =>
    (lines.length > 0 ? lines : meeting ? [meeting] : []).map(rowOf)
  );
  const [addedCount, setAddedCount] = useState(0);

  const isMeeting = isMeetingType(prefix, draft.joinUrl);
  const selectedKey = meeting?.raw ?? '';

  /** The repeat chosen in the form, around a date and times. */
  const withRepeat = (
    on: string,
    from: string,
    to: string,
    skips: string[]
  ): MeetingSchedule =>
    !isMeeting || repeat === 'none'
      ? { kind: 'once', date: on, start: from, end: to }
      : {
          kind: 'repeat',
          start: from,
          end: to,
          repeat:
            repeat === 'daily'
              ? { kind: 'daily' }
              : {
                  kind: repeat,
                  weekdays: weekdays.length ? weekdays : [weekdayOf(on)]
                },
          from: on,
          until: until === '' ? null : until,
          skips
        };

  const scheduleOfRow = (row: LineRow): MeetingSchedule => {
    const saved = row.line?.schedule;
    if (row.key === selectedKey) {
      return withRepeat(
        row.date,
        row.start,
        row.end,
        saved?.kind === 'repeat' ? saved.skips : []
      );
    }
    if (saved?.kind === 'repeat') {
      return { ...saved, start: row.start, end: row.end, from: row.date };
    }
    return { kind: 'once', date: row.date, start: row.start, end: row.end };
  };

  const newSchedule = withRepeat(date, start, end, []);
  const kept = rows.filter((row) => !row.removed);
  const rowsValid = kept.every(
    (row) => row.date !== '' && row.start !== '' && row.end !== ''
  );
  const canSubmit =
    name.trim() !== '' &&
    !isBusy &&
    (isEdit ? kept.length > 0 && rowsValid : start !== '' && end !== '');
  const prefixOptions = prefixes.some(
    (p) => p.toLowerCase() === draft.prefix.toLowerCase()
  )
    ? prefixes
    : [draft.prefix, ...prefixes];
  const selectedRepeats = meeting?.schedule.kind === 'repeat';

  const toggleWeekday = (day: Weekday) => {
    setWeekdays((current) =>
      current.includes(day)
        ? current.filter((d) => d !== day)
        : [...current, day]
    );
  };

  return (
    <form
      className={classes.form}
      aria-label={isEdit ? 'Edit time box' : 'New time box'}
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSubmit) {
          return;
        }
        if (meeting === undefined) {
          onCreate(prefix, name.trim(), newSchedule);
          return;
        }
        onSaveTask(
          meeting,
          prefix,
          name.trim(),
          rows.flatMap((row) =>
            row.line
              ? [
                  {
                    line: row.line,
                    schedule: row.removed ? null : scheduleOfRow(row),
                    note: row.note
                  }
                ]
              : []
          ),
          rows
            .filter((row) => !row.line && !row.removed)
            .map((row) => ({
              schedule: {
                kind: 'once' as const,
                date: row.date,
                start: row.start,
                end: row.end
              },
              note: row.note
            }))
        );
      }}
    >
      <label className={classes.field}>
        Type
        <select
          className={classes.input}
          value={prefix}
          onChange={(event) => {
            setPrefix(event.target.value);
          }}
        >
          {prefixOptions.map((p) => (
            <option key={p} value={p}>
              {p === '' ? '(none)' : p}
            </option>
          ))}
        </select>
      </label>
      <label className={classes.field}>
        Name
        <input
          className={classes.input}
          value={name}
          placeholder="Name"
          autoFocus
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
      </label>
      {!isEdit && (
        <>
          <label className={classes.field}>
            {isMeeting && repeat !== 'none' ? 'From' : 'Date'}
            <input
              className={classes.input}
              type="date"
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
              }}
            />
          </label>
          <label className={classes.field}>
            Start
            <input
              className={classes.input}
              type="time"
              value={start}
              onChange={(event) => {
                setStart(event.target.value);
              }}
            />
          </label>
          <label className={classes.field}>
            End
            <input
              className={classes.input}
              type="time"
              value={end}
              onChange={(event) => {
                setEnd(event.target.value);
              }}
            />
          </label>
        </>
      )}
      {isMeeting && (
        <label className={classes.field}>
          Repeat
          <select
            className={classes.input}
            value={repeat}
            onChange={(event) => {
              setRepeat(event.target.value as RepeatChoice);
            }}
          >
            <option value="none">Does not repeat</option>
            <option value="daily">Daily (weekdays)</option>
            <option value="weekly">Weekly</option>
            <option value="biweekly">Every 2 weeks</option>
          </select>
        </label>
      )}
      {isMeeting && (repeat === 'weekly' || repeat === 'biweekly') && (
        <fieldset className={classes.weekdays}>
          <legend className={classes.legend}>On</legend>
          {ALL_WEEKDAYS.map((day) => (
            <label key={day} className={classes.weekday}>
              <input
                type="checkbox"
                checked={weekdays.includes(day)}
                onChange={() => {
                  toggleWeekday(day);
                }}
              />
              {WEEKDAY_NAMES[day]}
            </label>
          ))}
        </fieldset>
      )}
      {isMeeting && repeat !== 'none' && (
        <label className={classes.field}>
          Until (optional)
          <input
            className={classes.input}
            type="date"
            value={until}
            onChange={(event) => {
              setUntil(event.target.value);
            }}
          />
        </label>
      )}

      <div className={classes.actions}>
        <Button type="submit" disabled={!canSubmit}>
          {isEdit ? 'Save' : 'Create'}
        </Button>
        {meeting !== undefined && selectedRepeats && (
          <Button
            disabled={isBusy}
            onClick={() => {
              if (meeting.schedule.kind === 'repeat') {
                onSkip(meeting, {
                  ...meeting.schedule,
                  skips: [...new Set([...meeting.schedule.skips, draft.date])]
                });
              }
            }}
            description="This occurrence did not happen; the others still count"
          >
            Skip {draft.date}
          </Button>
        )}
        {draft.joinUrl && (
          <Button
            onClick={() => {
              openInBrowsingWindow(draft.joinUrl ?? '');
            }}
            description="Open the meeting in Teams"
          >
            Join
          </Button>
        )}
        {meeting !== undefined && (
          <Button
            onClick={() => {
              openInBrowsingWindow(meeting.url);
            }}
            description="Open this time box's task in Azure DevOps"
          >
            Open item
          </Button>
        )}
        {!isEdit && isMeeting && (
          <Button
            disabled={name.trim() === ''}
            onClick={() => {
              openInBrowsingWindow(
                teamsMeetingUrl(name.trim(), occurrenceOn(newSchedule, date))
              );
            }}
            description="Open Teams' own new-meeting form with this name and time. Nothing is booked until you send it there; set repeats there too"
          >
            Open in Teams
          </Button>
        )}
        {meeting !== undefined && isMeeting && (
          <Button
            onClick={() => {
              const selected = rows.find((row) => row.key === selectedKey);
              const schedule = selected ? scheduleOfRow(selected) : newSchedule;
              const { start, end } = occurrenceOn(schedule, draft.date);
              void chrome.runtime.sendMessage({
                type: OPEN_MEETING_NOTES,
                payload: {
                  taskId: meeting.id,
                  start,
                  end,
                  title: meeting.name,
                  joinUrl: draft.joinUrl ?? null
                }
              });
            }}
            description="Open the notes window for this occurrence; the notes are written to the task as a comment"
          >
            📝 Notes
          </Button>
        )}
        {prefix.trim().toLowerCase() === 'meeting' && !draft.joinUrl && (
          <Button
            disabled={name.trim() === ''}
            onClick={() => {
              const selected = rows.find((row) => row.key === selectedKey);
              const schedule = selected ? scheduleOfRow(selected) : newSchedule;
              openInBrowsingWindow(
                outlookDayUrl(
                  occurrenceOn(schedule, selected ? draft.date : date)
                )
              );
            }}
            description="Open Outlook's calendar on this meeting's day"
          >
            Open in Outlook
          </Button>
        )}
        {meeting !== undefined && (
          <Button
            disabled={isBusy}
            onClick={() => {
              onRemoveTask(meeting);
            }}
            description="Sets the whole task to Removed, so the timeline leaves every line of it out. Reversible in Azure DevOps"
          >
            Remove
          </Button>
        )}
        {meeting !== undefined && (
          <Button
            disabled={isBusy}
            onClick={onRefresh}
            description="Fetch this task again, for changes made in Azure DevOps; unsaved edits here are dropped"
          >
            ↻ Refresh
          </Button>
        )}
        <Button onClick={onClose} description="Close without saving">
          Cancel
        </Button>
      </div>
      {isEdit && (
        <TimeLinesList
          rows={rows}
          selectedKey={selectedKey}
          onChange={(key, change) => {
            setRows((current) =>
              current.map((row) =>
                row.key === key ? { ...row, ...change } : row
              )
            );
          }}
          onAdd={() => {
            const base = rows.find((row) => row.key === selectedKey);
            setRows((current) => [
              ...current,
              {
                key: `added-${String(addedCount)}`,
                repeats: false,
                date: draft.date,
                start: base?.start ?? start,
                end: base?.end ?? end,
                note: '',
                removed: false
              }
            ]);
            setAddedCount((count) => count + 1);
          }}
        />
      )}
    </form>
  );
}
