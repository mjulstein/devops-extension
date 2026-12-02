import { matchingMeeting, parseIcs } from './icsImport';
import type { Meeting } from './meetings';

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
      joinDetails: '',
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

describe('Teams details and matching', () => {
  const ics = (description: string, extra = '') =>
    [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'SUMMARY:Weekly sync',
      'DTSTART:20261202T090000',
      'DTEND:20261202T093000',
      `DESCRIPTION:${description}`,
      extra,
      'END:VEVENT',
      'END:VCALENDAR'
    ]
      .filter(Boolean)
      .join('\r\n');

  it('reads a /meet/ link with its meeting ID and passcode', () => {
    const imported = parseIcs(
      ics(
        'Join the meeting now<https://teams.microsoft.com/meet/3812345?p=xYz>\\nMeeting ID: 381 234 5\\nPasscode: Ab12cd'
      )
    );
    expect(imported?.joinUrl).toBe(
      'https://teams.microsoft.com/meet/3812345?p=xYz'
    );
    expect(imported?.joinDetails).toBe(
      'Meeting ID: 381 234 5 · Passcode: Ab12cd'
    );
  });

  it('finds the link in the HTML description when the text has none', () => {
    const imported = parseIcs(
      ics(
        'Agenda only',
        'X-ALT-DESC;FMTTYPE=text/html:<a href="https://teams.microsoft.com/l/meetup-join/19%3ameeting_x">Join</a>'
      )
    );
    expect(imported?.joinUrl).toBe(
      'https://teams.microsoft.com/l/meetup-join/19%3ameeting_x'
    );
  });

  it('matches a logged meeting on its link, else on its name', () => {
    const imported = parseIcs(ics('https://teams.microsoft.com/meet/1?p=a'))!;
    const logged = (name: string, joinUrl: string | null) =>
      ({ name, joinUrl }) as Meeting;
    expect(
      matchingMeeting(
        [logged('Other', 'https://teams.microsoft.com/meet/1?p=a')],
        imported
      )?.name
    ).toBe('Other');
    expect(
      matchingMeeting([logged(' weekly  SYNC', null)], imported)?.name
    ).toBe(' weekly  SYNC');
    expect(
      matchingMeeting([logged('Standup', null)], imported)
    ).toBeUndefined();
  });
});
