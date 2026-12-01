import { parseIcs } from './icsImport';

const ics = (...event: string[]) =>
  [
    'BEGIN:VCALENDAR',
    'BEGIN:VTIMEZONE',
    'TZID:Somewhere',
    'END:VTIMEZONE',
    'BEGIN:VEVENT',
    ...event,
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');

describe('parseIcs', () => {
  it('reads a one-off with a join link', () => {
    const meeting = parseIcs(
      ics(
        'SUMMARY:Planning\\, Q1',
        'DTSTART;TZID=Somewhere:20261201T090000',
        'DTEND;TZID=Somewhere:20261201T100000',
        'DESCRIPTION:Join: https://teams.microsoft.com/l/meetup-join/19%3am',
        ' eeting_abc%40thread.v2/0?context=x\\nMore'
      )
    );
    expect(meeting).toEqual({
      name: 'Planning, Q1',
      joinUrl:
        'https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc%40thread.v2/0?context=x',
      schedule: {
        kind: 'once',
        date: '2026-12-01',
        start: '09:00',
        end: '10:00'
      }
    });
  });

  it('converts UTC and reads a duration', () => {
    const meeting = parseIcs(
      ics('SUMMARY:Sync', 'DTSTART:20261201T080000Z', 'DURATION:PT30M')
    );
    const start = new Date(Date.UTC(2026, 11, 1, 8, 0));
    expect(meeting?.schedule).toMatchObject({
      kind: 'once',
      start: `${String(start.getHours()).padStart(2, '0')}:00`
    });
  });

  it('reads a fortnightly repeat with an end and cancelled dates', () => {
    const meeting = parseIcs(
      ics(
        'SUMMARY:Retro',
        'DTSTART:20261201T130000',
        'DTEND:20261201T140000',
        'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU;UNTIL=20270629T120000',
        'EXDATE:20261215T130000,20261229T130000'
      )
    );
    expect(meeting?.schedule).toEqual({
      kind: 'repeat',
      start: '13:00',
      end: '14:00',
      repeat: { kind: 'biweekly', weekdays: [2] },
      from: '2026-12-01',
      until: '2027-06-29',
      skips: ['2026-12-15', '2026-12-29']
    });
  });

  it('takes a repeat it cannot express as a one-off', () => {
    const meeting = parseIcs(
      ics(
        'DTSTART:20261201T130000',
        'DTEND:20261201T140000',
        'RRULE:FREQ=MONTHLY;BYMONTHDAY=1'
      )
    );
    expect(meeting).toMatchObject({
      name: 'Meeting',
      schedule: { kind: 'once', date: '2026-12-01' }
    });
  });

  it('skips overrides and rejects all-day events', () => {
    expect(
      parseIcs(
        [
          'BEGIN:VEVENT',
          'RECURRENCE-ID:20261208T130000',
          'DTSTART:20261208T150000',
          'DTEND:20261208T160000',
          'END:VEVENT',
          'BEGIN:VEVENT',
          'DTSTART:20261201T130000',
          'DTEND:20261201T140000',
          'END:VEVENT'
        ].join('\n')
      )?.schedule
    ).toMatchObject({ start: '13:00' });
    expect(
      parseIcs(ics('DTSTART;VALUE=DATE:20261201', 'DTEND;VALUE=DATE:20261202'))
    ).toBeNull();
  });
});
