import { useEffect, useState, type PointerEvent } from 'react';
import clsx from 'clsx';
import { addDays, DAY_START_HOUR, dayStart } from '@/devops/workDay';
import { Button } from '@/sidepanel/atoms/Button';
import {
  buildBlocks,
  formatMinutes,
  overlapSteps,
  peak,
  SOURCES,
  totalMinutes,
  type HeadspacePoint,
  type OwnPullRequestMode,
  type HeadspaceRule,
  type HeadspaceSource,
  type Interval
} from './headspace';
import type { MeetingOccurrence } from './meetings';
import classes from './HeadspaceTimeline.module.css';

export interface TimelineDay {
  /** `YYYY-MM-DD`. */
  key: string;
  label: string;
  points: HeadspacePoint[];
  /** The meetings that count on the day. */
  meetings: MeetingOccurrence[];
}

const SOURCE_LABEL: Record<HeadspaceSource, string> = {
  workItem: 'Work items',
  review: 'Reviews',
  ownPullRequest: 'Your PRs',
  meeting: 'Time boxes'
};

const MINUTE = 60_000;
/** A drawn meeting snaps to quarter hours. */
const SNAP = 15 * MINUTE;

/** The moment a clock hour (fractions allowed) falls at on a day's date. */
function clockOn(key: string, hour: number): number {
  const date = dayStart(key);
  date.setHours(Math.floor(hour), Math.round((hour % 1) * 60), 0, 0);
  return date.getTime();
}
/** SVG user units across; the svg is stretched to the row's width. */
const WIDTH = 1000;
const BAR_HEIGHT = 40;
const BAND_HEIGHT = 4;

interface Lane {
  label: string;
  points: HeadspacePoint[];
  meetings: MeetingOccurrence[];
}

/** The day's headspace in minutes, counting overlapping work once. */
export function dayTotal(day: TimelineDay, rule: HeadspaceRule): number {
  return totalMinutes(
    buildBlocks(
      day.points,
      rule,
      day.meetings.map((m) => m.interval)
    )
  );
}

interface Drag {
  key: string;
  anchor: number;
  current: number;
}

/**
 * One row per day: stepped bars for how many windows overlap, coloured by
 * source, over a thin band marking the blocks, and the total at the end. Every
 * row runs 06:00 to 06:00 on one bar scale, with the core hours framed in the
 * same place, so days compare at a glance.
 * Expanding a day gives each source a lane of its own. Dragging across a
 * day's row draws a meeting; clicking a meeting opens it.
 */
export function HeadspaceTimeline({
  days,
  rule,
  mode,
  onModeChange,
  onDraw,
  onSelectMeeting,
  colorOf
}: {
  days: TimelineDay[];
  rule: HeadspaceRule;
  /** How the user's own pull requests are read. */
  mode: OwnPullRequestMode;
  onModeChange: (mode: OwnPullRequestMode) => void;
  /** A meeting drawn on a day's row; absent when meetings cannot be stored. */
  onDraw?: (key: string, interval: Interval) => void;
  onSelectMeeting: (occurrence: MeetingOccurrence) => void;
  /** A time-box prefix's colour, or empty for the default. */
  colorOf: (prefix: string) => string;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [drag, setDrag] = useState<Drag | null>(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 60_000);
    return () => {
      clearInterval(timer);
    };
  }, []);

  // A fixed 24-hour axis from the day's start (06:00), the same on every row,
  // so rows line up when stepping through days or stacked into a week.
  let scale = 1;
  for (const day of days) {
    scale = Math.max(
      scale,
      peak(
        overlapSteps(
          day.points,
          rule,
          day.meetings.map((m) => m.interval)
        )
      )
    );
  }
  const hourCells = Array.from(
    { length: 24 },
    (_, i) => (DAY_START_HOUR + i) % 24
  );
  const inCore = (clock: number) => {
    const sinceStart = (clock - DAY_START_HOUR + 24) % 24;
    return (
      sinceStart >= rule.coreFrom - DAY_START_HOUR &&
      sinceStart < rule.coreTo - DAY_START_HOUR
    );
  };

  const coloredPrefixes = [
    ...new Map(
      days
        .flatMap((day) => day.meetings)
        .map((o) => [o.meeting.prefix, colorOf(o.meeting.prefix)] as const)
        .filter(([, color]) => color !== '')
    )
  ];

  const toggle = (key: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const row = (key: string, lane: Lane, sub: boolean) => {
    const start = dayStart(key).getTime();
    const span = dayStart(addDays(key, 1)).getTime() - start;
    const x = (at: number) => ((at - start) / span) * WIDTH;
    const intervals = lane.meetings.map((m) => m.interval);
    const steps = overlapSteps(lane.points, rule, intervals);
    const blocks = buildBlocks(lane.points, rule, intervals);
    const canDraw = !sub && onDraw !== undefined;

    // The moment under the pointer, snapped to a quarter hour of the day.
    const timeAt = (event: PointerEvent<SVGSVGElement>) => {
      const box = event.currentTarget.getBoundingClientRect();
      const fraction = Math.min(
        1,
        Math.max(0, (event.clientX - box.left) / box.width)
      );
      return start + Math.round((fraction * span) / SNAP) * SNAP;
    };
    const drawing = drag?.key === key ? drag : null;

    return (
      <>
        <svg
          className={clsx(
            classes.chart,
            sub && classes.subChart,
            canDraw && classes.drawable
          )}
          viewBox={`0 0 ${String(WIDTH)} ${String(BAR_HEIGHT + BAND_HEIGHT + 2)}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          onPointerDown={
            canDraw
              ? (event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  const at = timeAt(event);
                  setDrag({ key, anchor: at, current: at });
                }
              : undefined
          }
          onPointerMove={
            canDraw && drawing
              ? (event) => {
                  const at = timeAt(event);
                  setDrag((current) =>
                    current ? { ...current, current: at } : current
                  );
                }
              : undefined
          }
          onPointerUp={
            canDraw && drawing
              ? () => {
                  setDrag(null);
                  const from = Math.min(drawing.anchor, drawing.current);
                  const to = Math.max(drawing.anchor, drawing.current);
                  if (to - from >= SNAP) {
                    onDraw?.(key, { start: from, end: to });
                  }
                }
              : undefined
          }
          onPointerCancel={() => {
            setDrag(null);
          }}
        >
          <rect
            className={classes.core}
            x={x(clockOn(key, rule.coreFrom))}
            width={
              x(clockOn(key, rule.coreTo)) - x(clockOn(key, rule.coreFrom))
            }
            y={0}
            height={BAR_HEIGHT}
          />
          {hourCells.slice(1).map((clock, i) => (
            <line
              key={clock}
              className={classes.gridLine}
              x1={((i + 1) / 24) * WIDTH}
              x2={((i + 1) / 24) * WIDTH}
              y1={0}
              y2={BAR_HEIGHT}
            />
          ))}
          {steps.flatMap((step) => {
            let y = BAR_HEIGHT;
            return SOURCES.filter((s) => step.counts[s] > 0).map((source) => {
              const height = (step.counts[source] / scale) * BAR_HEIGHT;
              y -= height;
              return (
                <rect
                  key={`${String(step.start)}-${source}`}
                  className={classes[source]}
                  x={x(step.start)}
                  width={Math.max(0.5, x(step.end) - x(step.start))}
                  y={y}
                  height={height}
                />
              );
            });
          })}
          {lane.meetings.map((occurrence) => {
            const color = colorOf(occurrence.meeting.prefix);
            return (
              <rect
                key={`${String(occurrence.meeting.id)}-${occurrence.date}-${occurrence.meeting.raw}`}
                className={color ? classes.timeBox : classes.meetingBox}
                fill={color || undefined}
                stroke={color || undefined}
                x={x(occurrence.interval.start)}
                width={
                  x(occurrence.interval.end) - x(occurrence.interval.start)
                }
                y={0}
                height={BAR_HEIGHT}
                onPointerDown={(event) => {
                  // A click on a meeting edits it; it does not start a drawing.
                  event.stopPropagation();
                }}
                onClick={() => {
                  onSelectMeeting(occurrence);
                }}
              >
                <title>
                  {occurrence.meeting.prefix
                    ? `${occurrence.meeting.prefix}: ${occurrence.meeting.name}`
                    : occurrence.meeting.name}
                </title>
              </rect>
            );
          })}
          {drawing && (
            <rect
              className={classes.selection}
              x={x(Math.min(drawing.anchor, drawing.current))}
              width={Math.abs(x(drawing.current) - x(drawing.anchor))}
              y={0}
              height={BAR_HEIGHT}
            />
          )}
          {blocks.map((block: Interval) => (
            <rect
              key={block.start}
              className={classes.band}
              x={x(block.start)}
              width={x(block.end) - x(block.start)}
              y={BAR_HEIGHT + 2}
              height={BAND_HEIGHT}
            />
          ))}
          {!sub && now >= start && now < start + span && (
            <g className={classes.now}>
              <line x1={x(now)} x2={x(now)} y1={0} y2={BAR_HEIGHT} />
              <polygon
                points={`${String(x(now) - 6)},0 ${String(x(now) + 6)},0 ${String(x(now))},8`}
              />
            </g>
          )}
        </svg>
        <span className={classes.total}>
          {formatMinutes(totalMinutes(blocks))}
        </span>
      </>
    );
  };

  return (
    <section className={classes.timeline} aria-label="Headspace timeline">
      <div className={classes.legend}>
        {SOURCES.map((source) => (
          <span key={source} className={classes.legendItem}>
            <span
              className={clsx(classes.swatch, classes[`${source}Swatch`])}
            />
            {SOURCE_LABEL[source]}
          </span>
        ))}
        <span className={classes.legendItem}>
          <span className={clsx(classes.swatch, classes.bandSwatch)} />
          Block
        </span>
        {coloredPrefixes.map(([prefix, color]) => (
          <span key={prefix} className={classes.legendItem}>
            <svg
              className={classes.swatch}
              viewBox="0 0 10 10"
              aria-hidden="true"
            >
              <rect width={10} height={10} fill={color} />
            </svg>
            {prefix}
          </span>
        ))}
        <span
          className={classes.modeSwitch}
          role="group"
          aria-label="Your PRs count as"
        >
          Your PRs as
          <Button
            className={clsx(mode === 'opened' && classes.modeActive)}
            isPressed={mode === 'opened'}
            onClick={() => {
              onModeChange('opened');
            }}
            description="Count your pull requests by when you opened them and your comments on them"
          >
            opened + comments
          </Button>
          <Button
            className={clsx(mode === 'commits' && classes.modeActive)}
            isPressed={mode === 'commits'}
            onClick={() => {
              onModeChange('commits');
            }}
            description="Count your pull requests by your commits on them, at their author date"
          >
            commits
          </Button>
        </span>
      </div>
      <div className={classes.axisRow}>
        <span />
        <div className={classes.axis}>
          {/* Whole hours, evenly spaced: one cell per hour, labelled at its start. */}
          {hourCells.map((h) => (
            <span
              key={h}
              className={clsx(classes.tick, inCore(h) && classes.coreTick)}
            >
              {String(h).padStart(2, '0')}
            </span>
          ))}
        </div>
        <span />
      </div>
      {days.map((day) => {
        const isOpen = expanded.has(day.key);
        return (
          <div key={day.key} className={classes.day}>
            <div className={classes.row}>
              <Button
                className={classes.dayLabel}
                onClick={() => {
                  toggle(day.key);
                }}
                description={
                  isOpen ? 'Show the day as one row' : 'Show a lane per source'
                }
              >
                {isOpen ? '▾' : '▸'} {day.label}
              </Button>
              {row(
                day.key,
                {
                  label: day.label,
                  points: day.points,
                  meetings: day.meetings
                },
                false
              )}
            </div>
            {isOpen &&
              SOURCES.map((source) => (
                <div key={source} className={classes.row}>
                  <span className={classes.laneLabel}>
                    {SOURCE_LABEL[source]}
                  </span>
                  {row(
                    day.key,
                    {
                      label: SOURCE_LABEL[source],
                      points: day.points.filter((p) => p.source === source),
                      meetings: source === 'meeting' ? day.meetings : []
                    },
                    true
                  )}
                </div>
              ))}
          </div>
        );
      })}
    </section>
  );
}
