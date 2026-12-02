import { useState } from 'react';
import { Button } from '@/sidepanel/atoms/Button';
import {
  occurrenceOn,
  teamsMeetingUrl,
  WEEKDAY_NAMES,
  type Meeting,
  type MeetingSchedule,
  type Weekday
} from './meetings';
import { openInBrowsingWindow } from './browsingWindowLinks';
import { TimeLinesEditor, type TimeLineEdit } from './TimeLinesEditor';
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
  schedule: MeetingSchedule;
  /** The calendar date that was drawn on or clicked, for Skip. */
  date: string;
}

const ALL_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

function weekdayOf(date: string): Weekday {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(y, m - 1, d).getDay();
  return (day === 0 ? 7 : day) as Weekday;
}

/**
 * Type, name, time and repeat for one time box. Create and Save write the quick
 * task; an existing Teams meeting offers Join and Open item, and any other
 * with several time lines offers Edit times, every line at once. Open in Teams, on a new one, only opens Teams' own form, filled in, and books nothing.
 */
export function MeetingForm({
  draft,
  prefixes,
  isBusy,
  onCreate,
  onSave,
  onRemove,
  lines,
  onSaveLines,
  onClose
}: {
  draft: MeetingDraft;
  /** The prefixes to choose from. */
  prefixes: string[];
  isBusy: boolean;
  onCreate: (prefix: string, name: string, schedule: MeetingSchedule) => void;
  onSave: (
    meeting: Meeting,
    prefix: string,
    name: string,
    schedule: MeetingSchedule
  ) => void;
  onRemove: (meeting: Meeting) => void;
  /** Every time line of the task being edited. */
  lines: Meeting[];
  onSaveLines: (edits: TimeLineEdit[]) => void;
  onClose: () => void;
}) {
  const [isEditingLines, setIsEditingLines] = useState(false);
  const initial = draft.schedule;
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
  const skips = initial.kind === 'repeat' ? initial.skips : [];

  const schedule: MeetingSchedule =
    repeat === 'none'
      ? { kind: 'once', date, start, end }
      : {
          kind: 'repeat',
          start,
          end,
          repeat:
            repeat === 'daily'
              ? { kind: 'daily' }
              : {
                  kind: repeat,
                  weekdays: weekdays.length ? weekdays : [weekdayOf(date)]
                },
          from: date,
          until: until === '' ? null : until,
          skips
        };

  const canSubmit = name.trim() !== '' && start !== '' && end !== '' && !isBusy;
  const { meeting } = draft;
  const isEdit = meeting !== undefined;
  const prefixOptions = prefixes.some(
    (p) => p.toLowerCase() === draft.prefix.toLowerCase()
  )
    ? prefixes
    : [draft.prefix, ...prefixes];
  const isRepeating = schedule.kind === 'repeat';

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
          onCreate(prefix, name.trim(), schedule);
        } else {
          onSave(meeting, prefix, name.trim(), schedule);
        }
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
      <label className={classes.field}>
        {repeat === 'none' ? 'Date' : 'From'}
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
      {(repeat === 'weekly' || repeat === 'biweekly') && (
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
      {repeat !== 'none' && (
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
        {isEdit && isRepeating && (
          <Button
            disabled={isBusy}
            onClick={() => {
              if (meeting !== undefined && schedule.kind === 'repeat') {
                onSave(meeting, prefix, name.trim() || draft.name, {
                  ...schedule,
                  skips: [...new Set([...schedule.skips, draft.date])]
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
        {isEdit && meeting !== undefined && draft.joinUrl && (
          <Button
            onClick={() => {
              openInBrowsingWindow(meeting.url);
            }}
            description="Open this time box's task in Azure DevOps"
          >
            Open item
          </Button>
        )}
        {isEdit && !draft.joinUrl && lines.length > 1 && (
          <Button
            isExpanded={isEditingLines}
            onClick={() => {
              setIsEditingLines((open) => !open);
            }}
            description="Adjust every time recorded in this task"
          >
            Edit times
          </Button>
        )}
        {!isEdit && (
          <Button
            disabled={name.trim() === ''}
            onClick={() => {
              openInBrowsingWindow(
                teamsMeetingUrl(name.trim(), occurrenceOn(schedule, date))
              );
            }}
            description="Open Teams' own new-meeting form with this name and time. Nothing is booked until you send it there; set repeats there too"
          >
            Open in Teams
          </Button>
        )}
        {isEdit && (
          <Button
            disabled={isBusy}
            onClick={() => {
              if (meeting !== undefined) {
                onRemove(meeting);
              }
            }}
            description={
              meeting !== undefined && meeting.lineCount > 1
                ? 'It did not happen: removes this time line from the task'
                : 'It did not happen: sets the task to Removed, so the timeline leaves it out. Reversible in Azure DevOps'
            }
          >
            Remove
          </Button>
        )}
        <Button onClick={onClose} description="Close without saving">
          Cancel
        </Button>
      </div>
      {isEditingLines && (
        <TimeLinesEditor
          lines={lines}
          isBusy={isBusy}
          onSave={onSaveLines}
          onCancel={() => {
            setIsEditingLines(false);
          }}
        />
      )}
    </form>
  );
}
