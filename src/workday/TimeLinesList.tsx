import { Button } from '@/sidepanel/atoms/Button';
import type { Meeting } from './meetings';
import classes from './TimeLinesList.module.css';

/** One time line of the task in the form: a saved one, or one being added. */
export interface LineRow {
  key: string;
  /** Absent on a line added in the form. */
  line?: Meeting;
  repeats: boolean;
  date: string;
  start: string;
  end: string;
  note: string;
  removed: boolean;
}

export function rowOf(line: Meeting): LineRow {
  const { schedule } = line;
  return {
    key: line.raw,
    line,
    repeats: schedule.kind === 'repeat',
    date: schedule.kind === 'once' ? schedule.date : schedule.from,
    start: schedule.start,
    end: schedule.end,
    note: line.note,
    removed: false
  };
}

/** Minutes from start to end; an end at or before the start is the next day. */
export function minutesOf(start: string, end: string): number {
  const toMinutes = (clock: string) => {
    const [h, m] = clock.split(':').map(Number);
    return h * 60 + m;
  };
  if (!/^\d{1,2}:\d{2}$/.test(start) || !/^\d{1,2}:\d{2}$/.test(end)) {
    return 0;
  }
  const span = toMinutes(end) - toMinutes(start);
  return span > 0 ? span : span + 24 * 60;
}

export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0 ? `${m} min` : `${h} h ${String(m).padStart(2, '0')}`;
}

/** Every time line of one task, the clicked one marked, each editable. */
export function TimeLinesList({
  rows,
  selectedKey,
  onChange,
  onAdd
}: {
  rows: LineRow[];
  selectedKey: string;
  onChange: (key: string, change: Partial<LineRow>) => void;
  onAdd: () => void;
}) {
  const total = rows
    .filter((row) => !row.removed && !row.repeats)
    .reduce((sum, row) => sum + minutesOf(row.start, row.end), 0);

  return (
    <div className={classes.lines}>
      <ul className={classes.list} aria-label="Time lines in this task">
        {rows.map((row) => (
          <li
            key={row.key}
            className={
              row.removed
                ? classes.removed
                : row.key === selectedKey
                  ? classes.selected
                  : classes.row
            }
          >
            <input
              type="date"
              aria-label={row.repeats ? 'Repeats from' : 'Date'}
              value={row.date}
              disabled={row.removed}
              onChange={(event) => {
                onChange(row.key, { date: event.target.value });
              }}
            />
            <input
              type="time"
              aria-label="Start"
              value={row.start}
              disabled={row.removed}
              onChange={(event) => {
                onChange(row.key, { start: event.target.value });
              }}
            />
            <input
              type="time"
              aria-label="End"
              value={row.end}
              disabled={row.removed}
              onChange={(event) => {
                onChange(row.key, { end: event.target.value });
              }}
            />
            <span className={classes.length}>
              {formatMinutes(minutesOf(row.start, row.end))}
              {row.repeats && ' each'}
            </span>
            {row.repeats ? (
              row.note && <span className={classes.note}>{row.note}</span>
            ) : (
              <input
                className={classes.noteInput}
                aria-label="Note"
                placeholder="Note"
                value={row.note}
                disabled={row.removed}
                onChange={(event) => {
                  onChange(row.key, { note: event.target.value });
                }}
              />
            )}
            <Button
              size="compact"
              variant="quiet"
              onClick={() => {
                onChange(row.key, { removed: !row.removed });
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
      <div className={classes.footer}>
        <Button size="compact" onClick={onAdd}>
          + Add line
        </Button>
        <span className={classes.total}>Total {formatMinutes(total)}</span>
      </div>
    </div>
  );
}
