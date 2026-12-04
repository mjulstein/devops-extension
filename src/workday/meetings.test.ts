import {
  addTimeLine,
  joinBlock,
  joinUrlIn,
  formatMeetingLine,
  meetingsOnDay,
  occursOn,
  parseTimeLines,
  removeTimeLine,
  replaceTimeLine,
  teamsMeetingUrl,
  type Meeting,
  type MeetingSchedule
} from './meetings';

const scheduleOf = (description: string) =>
  parseTimeLines(description)[0]?.schedule ?? null;

const daily: MeetingSchedule = {
  kind: 'repeat',
  start: '09:00',
  end: '09:15',
  repeat: { kind: 'daily' },
  from: '2026-12-01',
  until: null,
  skips: []
};

describe('meeting line', () => {
  it('round-trips a one-off', () => {
    const once: MeetingSchedule = {
      kind: 'once',
      date: '2026-12-01',
      start: '09:00',
      end: '10:00'
    };
    const line = formatMeetingLine(once);
    expect(line).toBe('Meeting: 2026-12-01 09:00–10:00');
    expect(scheduleOf(`<div>${line}</div><div>notes</div>`)).toEqual(once);
  });

  it('round-trips a repeating meeting with end and skips', () => {
    const schedule: MeetingSchedule = {
      ...daily,
      repeat: { kind: 'biweekly', weekdays: [4, 2] },
      until: '2027-06-30',
      skips: ['2026-12-24', '2026-12-10']
    };
    const line = formatMeetingLine(schedule);
    expect(line).toBe(
      'Meeting: 09:00–09:15 · Every 2 weeks on Tue, Thu from 2026-12-01 until 2027-06-30 · skip 2026-12-10, 2026-12-24'
    );
    expect(scheduleOf(line)).toEqual({
      ...schedule,
      repeat: { kind: 'biweekly', weekdays: [2, 4] },
      skips: ['2026-12-10', '2026-12-24']
    });
  });

  it('accepts a plain hyphen and single-digit hours typed by hand', () => {
    expect(scheduleOf('Meeting: 2026-12-01 9:00-9:30')).toMatchObject({
      start: '09:00',
      end: '09:30'
    });
  });

  it('finds nothing in a broken line', () => {
    expect(scheduleOf('Meeting: sometime tomorrow')).toBeNull();
    expect(scheduleOf('<div>no meeting here: 12</div>')).toBeNull();
  });

  it('reads every line, with any label and a trailing note', () => {
    const lines = parseTimeLines(
      '<div><a href="u">Page: a title</a></div>' +
        '<div>Review: 2026-12-01 10:45–11:05 · v3–v5 </div>' +
        '<div>Review: 2026-12-02 09:00–09:30</div>'
    );
    expect(lines.map((l) => [l.label, l.note, l.raw])).toEqual([
      ['Review', 'v3–v5', 'Review: 2026-12-01 10:45–11:05 · v3–v5'],
      ['Review', '', 'Review: 2026-12-02 09:00–09:30']
    ]);
    expect(
      formatMeetingLine(lines[0].schedule, lines[0].label, lines[0].note)
    ).toBe(lines[0].raw);
  });

  it('adds, replaces and removes a line in place, keeping the rest', () => {
    const one = 'Meeting: 2026-12-01 09:00–10:00';
    const two = 'Meeting: 2026-12-02 09:00–10:00';
    const start = addTimeLine('<div>notes</div>', one);
    expect(start).toBe(`<div>notes</div><div>${one}</div>`);
    expect(replaceTimeLine(start, one, two)).toBe(
      `<div>notes</div><div>${two}</div>`
    );
    expect(removeTimeLine(`${start}<div>${two} </div>`, two)).toBe(start);
    expect(replaceTimeLine(start, two, one)).toBeNull();
  });
});

describe('occursOn', () => {
  it('runs daily on weekdays only, inside its dates, minus skips', () => {
    const schedule = { ...daily, until: '2026-12-31', skips: ['2026-12-03'] };
    expect(occursOn(schedule, '2026-12-02')).toBe(true); // Wednesday
    expect(occursOn(schedule, '2026-12-03')).toBe(false); // skipped
    expect(occursOn(schedule, '2026-12-05')).toBe(false); // Saturday
    expect(occursOn(schedule, '2026-11-30')).toBe(false); // before
    expect(occursOn(schedule, '2027-01-04')).toBe(false); // after
  });

  it('runs every other week from the start week', () => {
    const schedule: MeetingSchedule = {
      ...daily,
      repeat: { kind: 'biweekly', weekdays: [2] }
    };
    expect(occursOn(schedule, '2026-12-01')).toBe(true); // Tue, week 0
    expect(occursOn(schedule, '2026-12-08')).toBe(false); // week 1
    expect(occursOn(schedule, '2026-12-15')).toBe(true); // week 2
  });
});

describe('meetingsOnDay', () => {
  const meeting = (schedule: MeetingSchedule): Meeting => ({
    id: 1,
    prefix: 'Meeting',
    name: 'Stand-up',
    url: 'u',
    schedule,
    raw: '',
    label: 'Meeting',
    note: '',
    lineCount: 1,
    joinUrl: null
  });

  it('drops repeating occurrences on a day with no other activity', () => {
    expect(meetingsOnDay([meeting(daily)], '2026-12-02', false)).toEqual([]);
    expect(meetingsOnDay([meeting(daily)], '2026-12-02', true)).toHaveLength(1);
  });

  it('always counts a one-off', () => {
    const once = meeting({
      kind: 'once',
      date: '2026-12-02',
      start: '13:00',
      end: '14:00'
    });
    expect(meetingsOnDay([once], '2026-12-02', false)).toHaveLength(1);
  });

  it('puts a meeting before 06:00 on the day before', () => {
    const late = meeting({
      kind: 'once',
      date: '2026-12-03',
      start: '01:00',
      end: '02:00'
    });
    expect(meetingsOnDay([late], '2026-12-02', false)).toHaveLength(1);
    expect(meetingsOnDay([late], '2026-12-03', false)).toHaveLength(0);
  });
});

describe('teamsMeetingUrl', () => {
  it('fills in subject and times', () => {
    const url = new URL(teamsMeetingUrl('Sync', { start: 0, end: 3_600_000 }));
    expect(url.origin + url.pathname).toBe(
      'https://teams.microsoft.com/l/meeting/new'
    );
    expect(url.searchParams.get('subject')).toBe('Sync');
    expect(url.searchParams.get('endTime')).toBe('1970-01-01T01:00:00.000Z');
  });
});

describe('join link', () => {
  it('round-trips through a description block', () => {
    const url =
      'https://teams.microsoft.com/l/meetup-join/19%3am_1%40thread.v2/0?context=%7b%7d&x=1';
    expect(joinUrlIn(`<div>a</div>${joinBlock(url)}`)).toBe(url);
    expect(joinUrlIn('<div>none</div>')).toBeNull();
  });
});
