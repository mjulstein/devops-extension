import { useState } from 'react';
import { Button } from '@/sidepanel/atoms/Button';
import type { Meeting, MeetingSchedule } from './meetings';
import classes from './TimeLinesEditor.module.css';

/** A line's new schedule, or null to remove it. */
export interface TimeLineEdit {
  line: Meeting;
  schedule: MeetingSchedule | null;
}

interface Row {
  line: Meeting;
  date: string;
  start: string;
  end: string;
  removed: boolean;
}

function rowOf(line: Meeting): Row {
  const { schedule } = line;
  return {
    line,
    date: schedule.kind === 'once' ? schedule.date : schedule.from,
    start: schedule.start,
    end: schedule.end,
    removed: false
  };
}

function scheduleOf(row: Row): MeetingSchedule {
  const { schedule } = row.line;
  const times = { start: row.start, end: row.end };
  return schedule.kind === 'once'
    ? { ...schedule, ...times, date: row.date }
    : { ...schedule, ...times, from: row.date };
}

/** Every time line of one task, each adjustable or removable, saved together. */
export function TimeLinesEditor({
  lines,
  isBusy,
  onSave,
  onCancel
}: {
  lines: Meeting[];
  isBusy: boolean;
  onSave: (edits: TimeLineEdit[]) => void;
  onCancel: () => void;
}) {
  const [rows, setRows] = useState(() => lines.map(rowOf));
  const update = (raw: string, change: Partial<Row>) => {
    setRows((current) =>
      current.map((row) => (row.line.raw === raw ? { ...row, ...change } : row))
    );
  };
  const kept = rows.filter((row) => !row.removed).length;
  const isValid = rows.every(
    (row) =>
      row.removed || (row.date !== '' && row.start !== '' && row.end !== '')
  );

  return (
    <div className={classes.editor}>
      <ul className={classes.list}>
        {rows.map((row) => (
          <li
            key={row.line.raw}
            className={row.removed ? classes.removed : classes.row}
          >
            <span className={classes.label}>{row.line.label}</span>
            <input
              type="date"
              aria-label={
                row.line.schedule.kind === 'once' ? 'Date' : 'Repeats from'
              }
              value={row.date}
              disabled={row.removed}
              onChange={(event) => {
                update(row.line.raw, { date: event.target.value });
              }}
            />
            <input
              type="time"
              aria-label="Start"
              value={row.start}
              disabled={row.removed}
              onChange={(event) => {
                update(row.line.raw, { start: event.target.value });
              }}
            />
            <input
              type="time"
              aria-label="End"
              value={row.end}
              disabled={row.removed}
              onChange={(event) => {
                update(row.line.raw, { end: event.target.value });
              }}
            />
            {row.line.schedule.kind === 'repeat' && (
              <span className={classes.note}>repeats</span>
            )}
            {row.line.note && (
              <span className={classes.note}>{row.line.note}</span>
            )}
            <Button
              size="compact"
              variant="quiet"
              onClick={() => {
                update(row.line.raw, { removed: !row.removed });
              }}
              description={
                row.removed ? 'Keep this time line' : 'Remove this time line'
              }
            >
              {row.removed ? '↺' : '✕'}
            </Button>
          </li>
        ))}
      </ul>
      <div className={classes.actions}>
        <Button
          variant="primary"
          disabled={isBusy || kept === 0 || !isValid}
          onClick={() => {
            onSave(
              rows.map((row) => ({
                line: row.line,
                schedule: row.removed ? null : scheduleOf(row)
              }))
            );
          }}
          description={
            kept === 0
              ? 'At least one line stays; use Remove to drop the whole time box'
              : 'Write every line back to the task'
          }
        >
          Save times
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
