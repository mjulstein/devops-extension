import { useState } from 'react';
import { Button } from '@/sidepanel/atoms/Button';
import {
  occurrenceOn,
  teamsMeetingUrl,
  WEEKDAY_NAMES,
  type MeetingSchedule,
  type Weekday
} from './meetings';
import classes from './MeetingForm.module.css';

type RepeatChoice = 'none' | 'daily' | 'weekly' | 'biweekly';

/** What the form starts from: a fresh drawing, or a meeting clicked. */
export interface MeetingDraft {
  /** Set when editing an existing meeting. */
  id?: number;
  name: string;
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
 * Name, time and repeat for one meeting. Create and Save write the quick task;
 * Open in Teams only opens Teams' own form, filled in, and books nothing.
 */
export function MeetingForm({
  draft,
  isBusy,
  onCreate,
  onSave,
  onRemove,
  onClose
}: {
  draft: MeetingDraft;
  isBusy: boolean;
  onCreate: (name: string, schedule: MeetingSchedule) => void;
  onSave: (id: number, name: string, schedule: MeetingSchedule) => void;
  onRemove: (id: number) => void;
  onClose: () => void;
}) {
  const initial = draft.schedule;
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
  const isEdit = draft.id !== undefined;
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
      aria-label={isEdit ? 'Edit meeting' : 'New meeting'}
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSubmit) {
          return;
        }
        if (draft.id === undefined) {
          onCreate(name.trim(), schedule);
        } else {
          onSave(draft.id, name.trim(), schedule);
        }
      }}
    >
      <label className={classes.field}>
        Meeting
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
              if (draft.id !== undefined && schedule.kind === 'repeat') {
                onSave(draft.id, name.trim() || draft.name, {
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
        <Button
          disabled={name.trim() === ''}
          onClick={() => {
            window.open(
              teamsMeetingUrl(name.trim(), occurrenceOn(schedule, date)),
              '_blank',
              'noopener'
            );
          }}
          description="Open Teams' own new-meeting form with this name and time. Nothing is booked until you send it there; set repeats there too"
        >
          Open in Teams
        </Button>
        {isEdit && (
          <Button
            disabled={isBusy}
            onClick={() => {
              if (draft.id !== undefined) {
                onRemove(draft.id);
              }
            }}
            description="It did not happen: sets the task to Removed, so the timeline leaves it out. Reversible in Azure DevOps"
          >
            Remove
          </Button>
        )}
        <Button onClick={onClose} description="Close without saving">
          Cancel
        </Button>
      </div>
    </form>
  );
}
