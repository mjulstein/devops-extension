import {
  buildBlocks,
  dayFrame,
  DEFAULT_RULE,
  formatMinutes,
  overlapSteps,
  parseRule,
  peak,
  totalMinutes,
  type HeadspacePoint
} from './headspace';

const MIN = 60_000;
const wi = (minute: number): HeadspacePoint => ({
  at: minute * MIN,
  source: 'workItem'
});
const pr = (minute: number): HeadspacePoint => ({
  at: minute * MIN,
  source: 'review'
});

describe('buildBlocks', () => {
  it('gives a lone activity the minimum block, centred', () => {
    const blocks = buildBlocks([wi(100)], DEFAULT_RULE);
    expect(blocks).toEqual([{ start: 85 * MIN, end: 115 * MIN }]);
  });

  it('never makes a close pair shorter than a lone point', () => {
    const blocks = buildBlocks([wi(100), wi(110)], DEFAULT_RULE);
    expect(totalMinutes(blocks)).toBe(30);
  });

  it('merges a chain of overlapping windows into one block', () => {
    const blocks = buildBlocks([wi(0), wi(10), wi(20), wi(30)], DEFAULT_RULE);
    expect(blocks).toHaveLength(1);
    expect(totalMinutes(blocks)).toBe(45);
  });

  it('keeps distant activity apart', () => {
    const blocks = buildBlocks([wi(0), wi(120)], DEFAULT_RULE);
    expect(blocks).toHaveLength(2);
    expect(totalMinutes(blocks)).toBe(60);
  });

  it('merges blocks that widening made overlap', () => {
    // Windows 20 apart do not touch, but both widen to 30 and then overlap.
    const blocks = buildBlocks([wi(0), wi(20)], DEFAULT_RULE);
    expect(blocks).toHaveLength(1);
    expect(totalMinutes(blocks)).toBe(50);
  });
});

describe('overlapSteps', () => {
  it('counts overlapping windows per source and leaves gaps out', () => {
    const steps = overlapSteps([wi(0), pr(5), wi(100)], DEFAULT_RULE);
    expect(peak(steps)).toBe(2);
    const both = steps.find(
      (s) => s.counts.workItem === 1 && s.counts.review === 1
    );
    expect(both).toEqual({
      start: -2.5 * MIN,
      end: 7.5 * MIN,
      counts: { workItem: 1, review: 1, ownPullRequest: 0 }
    });
    expect(steps.every((s) => s.start < 13 * MIN || s.start >= 92 * MIN)).toBe(
      true
    );
  });
});

describe('dayFrame', () => {
  it('stretches the frame to cover an evening block', () => {
    const midnight = 0;
    const frame = dayFrame(
      midnight,
      [{ start: 21 * 60 * MIN, end: 21.5 * 60 * MIN }],
      DEFAULT_RULE
    );
    expect(frame).toEqual({ start: 7 * 60 * MIN, end: 22 * 60 * MIN });
  });
});

describe('parseRule', () => {
  it('falls back for empty and unusable values', () => {
    expect(
      parseRule({
        headspaceWindowMinutes: '',
        headspaceMinBlockMinutes: 'x',
        headspaceDayFrom: '20',
        headspaceDayTo: '8'
      })
    ).toEqual(DEFAULT_RULE);
  });

  it('reads valid values', () => {
    expect(
      parseRule({
        headspaceWindowMinutes: '20',
        headspaceMinBlockMinutes: '0',
        headspaceDayFrom: '6',
        headspaceDayTo: '22'
      })
    ).toEqual({ windowMinutes: 20, minBlockMinutes: 0, dayFrom: 6, dayTo: 22 });
  });
});

describe('formatMinutes', () => {
  it('reads as hours and minutes', () => {
    expect(formatMinutes(340)).toBe('5 h 40 min');
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(120)).toBe('2 h');
  });
});
