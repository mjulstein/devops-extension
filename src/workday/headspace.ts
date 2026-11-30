// Headspace: how much of a day activity really took.
//
// Every activity holds a window of attention around it. Windows that overlap
// merge into blocks; a block shorter than the minimum is widened to it, centred,
// so a second activity nearby never makes the day look shorter. The sum of the
// blocks is the day's headspace. Pure, and blind to where points come from: a
// source only adds `{ at, source }` points.

/**
 * Work item changes; comments on pull requests somebody else opened; and the
 * user's own pull requests, read either as opened-plus-comments or as commits
 * (`OwnPullRequestMode`), never both.
 */
export type HeadspaceSource = 'workItem' | 'review' | 'ownPullRequest';

export const SOURCES: HeadspaceSource[] = [
  'workItem',
  'review',
  'ownPullRequest'
];

export type OwnPullRequestMode = 'opened' | 'commits';

export interface HeadspacePoint {
  /** Epoch ms. */
  at: number;
  source: HeadspaceSource;
}

export interface HeadspaceRule {
  windowMinutes: number;
  minBlockMinutes: number;
  /** Frame start and end, in hours of the local day. */
  dayFrom: number;
  dayTo: number;
}

export const DEFAULT_RULE: HeadspaceRule = {
  windowMinutes: 15,
  minBlockMinutes: 30,
  dayFrom: 7,
  dayTo: 19
};

const MINUTE = 60_000;

function parseNumber(
  value: string,
  fallback: number,
  min: number,
  max: number
): number {
  const parsed = Number(value.trim());
  return value.trim() !== '' &&
    Number.isFinite(parsed) &&
    parsed >= min &&
    parsed <= max
    ? parsed
    : fallback;
}

/** Reads the settings, falling back to the defaults for anything unusable. */
export function parseRule(settings: {
  headspaceWindowMinutes: string;
  headspaceMinBlockMinutes: string;
  headspaceDayFrom: string;
  headspaceDayTo: string;
}): HeadspaceRule {
  const windowMinutes = parseNumber(
    settings.headspaceWindowMinutes,
    DEFAULT_RULE.windowMinutes,
    1,
    240
  );
  const minBlockMinutes = parseNumber(
    settings.headspaceMinBlockMinutes,
    DEFAULT_RULE.minBlockMinutes,
    0,
    480
  );
  // Whole hours: the axis is drawn as one even cell per hour.
  let dayFrom = Math.floor(
    parseNumber(settings.headspaceDayFrom, DEFAULT_RULE.dayFrom, 0, 23)
  );
  let dayTo = Math.ceil(
    parseNumber(settings.headspaceDayTo, DEFAULT_RULE.dayTo, 1, 24)
  );
  if (dayTo <= dayFrom) {
    dayFrom = DEFAULT_RULE.dayFrom;
    dayTo = DEFAULT_RULE.dayTo;
  }
  return { windowMinutes, minBlockMinutes, dayFrom, dayTo };
}

export interface Interval {
  start: number;
  end: number;
}

function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const interval of sorted) {
    const last = merged[merged.length - 1];
    if (last && interval.start <= last.end) {
      last.end = Math.max(last.end, interval.end);
    } else {
      merged.push({ ...interval });
    }
  }
  return merged;
}

/** The blocks a set of points makes under the rule. */
export function buildBlocks(
  points: HeadspacePoint[],
  rule: HeadspaceRule
): Interval[] {
  const half = (rule.windowMinutes * MINUTE) / 2;
  const min = rule.minBlockMinutes * MINUTE;
  let blocks = mergeIntervals(
    points.map((p) => ({ start: p.at - half, end: p.at + half }))
  );
  // Widening can make neighbours overlap, and merging can leave nothing short,
  // so one widen-then-merge pass settles it.
  blocks = blocks.map((b) => {
    const length = b.end - b.start;
    if (length >= min) {
      return b;
    }
    const middle = (b.start + b.end) / 2;
    return { start: middle - min / 2, end: middle + min / 2 };
  });
  return mergeIntervals(blocks);
}

export function totalMinutes(blocks: Interval[]): number {
  return Math.round(
    blocks.reduce((sum, b) => sum + (b.end - b.start), 0) / MINUTE
  );
}

/** A stretch of time where the overlap count per source is constant. */
export interface Step extends Interval {
  counts: Record<HeadspaceSource, number>;
}

function zeroCounts(): Record<HeadspaceSource, number> {
  return { workItem: 0, review: 0, ownPullRequest: 0 };
}

/** How many windows overlap at each moment, per source. Gaps are left out. */
export function overlapSteps(
  points: HeadspacePoint[],
  rule: HeadspaceRule
): Step[] {
  const half = (rule.windowMinutes * MINUTE) / 2;
  const edges: { at: number; source: HeadspaceSource; delta: number }[] = [];
  for (const p of points) {
    edges.push({ at: p.at - half, source: p.source, delta: 1 });
    edges.push({ at: p.at + half, source: p.source, delta: -1 });
  }
  edges.sort((a, b) => a.at - b.at);
  const steps: Step[] = [];
  const counts = zeroCounts();
  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    counts[edge.source] += edge.delta;
    const next = edges[i + 1];
    if (!next || next.at === edge.at) {
      continue;
    }
    if (SOURCES.some((s) => counts[s] > 0)) {
      steps.push({ start: edge.at, end: next.at, counts: { ...counts } });
    }
  }
  return steps;
}

/** The highest stacked count in a set of steps. */
export function peak(steps: Step[]): number {
  return steps.reduce(
    (max, s) =>
      Math.max(
        max,
        SOURCES.reduce((sum, src) => sum + s.counts[src], 0)
      ),
    0
  );
}

/**
 * The time a day's row spans: the rule's frame, stretched to cover anything
 * outside it. `midnight` is the local midnight the day starts at.
 */
export function dayFrame(
  midnight: number,
  blocks: Interval[],
  rule: HeadspaceRule
): Interval {
  const hour = 60 * MINUTE;
  let start = midnight + rule.dayFrom * hour;
  let end = midnight + rule.dayTo * hour;
  for (const b of blocks) {
    // Whole hours from midnight, so a half-hour time zone still lines up.
    start = Math.min(
      start,
      midnight + Math.floor((b.start - midnight) / hour) * hour
    );
    end = Math.max(end, midnight + Math.ceil((b.end - midnight) / hour) * hour);
  }
  return { start, end };
}

/** `5 h 40 min`, `45 min`, `0 min`. */
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) {
    return `${String(m)} min`;
  }
  return m === 0 ? `${String(h)} h` : `${String(h)} h ${String(m)} min`;
}
