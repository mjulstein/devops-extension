import { useState } from 'react';
import clsx from 'clsx';
import { dayStart } from '@/devops/workDay';
import { Button } from '@/sidepanel/atoms/Button';
import {
  buildBlocks,
  dayFrame,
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
import classes from './HeadspaceTimeline.module.css';

export interface TimelineDay {
  /** `YYYY-MM-DD`. */
  key: string;
  label: string;
  points: HeadspacePoint[];
}

const SOURCE_LABEL: Record<HeadspaceSource, string> = {
  workItem: 'Work items',
  review: 'Reviews',
  ownPullRequest: 'Your PRs'
};

const HOUR = 3_600_000;
/** SVG user units across; the svg is stretched to the row's width. */
const WIDTH = 1000;
const BAR_HEIGHT = 40;
const BAND_HEIGHT = 4;

interface Lane {
  label: string;
  points: HeadspacePoint[];
}

/** The day's headspace in minutes, counting overlapping work once. */
export function dayTotal(
  points: HeadspacePoint[],
  rule: HeadspaceRule
): number {
  return totalMinutes(buildBlocks(points, rule));
}

/**
 * One row per day: stepped bars for how many windows overlap, coloured by
 * source, over a thin band marking the blocks, and the total at the end. Every
 * row shares one axis and one bar scale, so days compare at a glance.
 * Expanding a day gives each source a lane of its own.
 */
export function HeadspaceTimeline({
  days,
  rule,
  mode,
  onModeChange
}: {
  days: TimelineDay[];
  rule: HeadspaceRule;
  /** How the user's own pull requests are read. */
  mode: OwnPullRequestMode;
  onModeChange: (mode: OwnPullRequestMode) => void;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  // One frame for all rows, as offsets from each day's midnight.
  let frameFrom = rule.dayFrom * HOUR;
  let frameTo = rule.dayTo * HOUR;
  let scale = 1;
  for (const day of days) {
    const midnight = dayStart(day.key).getTime();
    const frame = dayFrame(midnight, buildBlocks(day.points, rule), rule);
    frameFrom = Math.min(frameFrom, frame.start - midnight);
    frameTo = Math.max(frameTo, frame.end - midnight);
    scale = Math.max(scale, peak(overlapSteps(day.points, rule)));
  }
  const span = frameTo - frameFrom;
  const hours: number[] = [];
  for (let h = frameFrom; h <= frameTo; h += HOUR) {
    hours.push(h / HOUR);
  }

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

  const row = (midnight: number, lane: Lane, sub: boolean) => {
    const x = (at: number) => ((at - midnight - frameFrom) / span) * WIDTH;
    const steps = overlapSteps(lane.points, rule);
    const blocks = buildBlocks(lane.points, rule);
    return (
      <>
        <svg
          className={clsx(classes.chart, sub && classes.subChart)}
          viewBox={`0 0 ${String(WIDTH)} ${String(BAR_HEIGHT + BAND_HEIGHT + 2)}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {hours.map((h) => (
            <line
              key={h}
              className={classes.gridLine}
              x1={((h * HOUR - frameFrom) / span) * WIDTH}
              x2={((h * HOUR - frameFrom) / span) * WIDTH}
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
          {hours.slice(0, -1).map((h) => (
            <span key={h} className={classes.tick}>
              {String(h).padStart(2, '0')}
            </span>
          ))}
        </div>
        <span />
      </div>
      {days.map((day) => {
        const midnight = dayStart(day.key).getTime();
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
              {row(midnight, { label: day.label, points: day.points }, false)}
            </div>
            {isOpen &&
              SOURCES.map((source) => (
                <div key={source} className={classes.row}>
                  <span className={classes.laneLabel}>
                    {SOURCE_LABEL[source]}
                  </span>
                  {row(
                    midnight,
                    {
                      label: SOURCE_LABEL[source],
                      points: day.points.filter((p) => p.source === source)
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
