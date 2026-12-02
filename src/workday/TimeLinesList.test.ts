import { formatMinutes, minutesOf } from './TimeLinesList';
import { joinUrlIn, outlookDayUrl } from './meetings';

describe('time line lengths', () => {
  it('counts minutes, an end before the start running past midnight', () => {
    expect(minutesOf('09:00', '10:30')).toBe(90);
    expect(minutesOf('23:30', '00:15')).toBe(45);
    expect(minutesOf('', '10:00')).toBe(0);
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(135)).toBe('2 h 15');
  });
});

describe('joinUrlIn', () => {
  it('reads the newer /meet/ Teams link as well as meetup-join', () => {
    expect(
      joinUrlIn('<a href="https://teams.microsoft.com/meet/123456?p=abc">x</a>')
    ).toBe('https://teams.microsoft.com/meet/123456?p=abc');
    expect(joinUrlIn('https://teams.microsoft.com/l/meetup-join/19%3a')).toBe(
      'https://teams.microsoft.com/l/meetup-join/19%3a'
    );
    expect(joinUrlIn('https://example.com/meet/1')).toBeNull();
  });

  it('reads a link wrapped and encoded by a mail filter', () => {
    const wrapped =
      'https://eur01.safelinks.protection.outlook.com/?url=https%3A%2F%2Fteams.microsoft.com%2Fl%2Fmeetup-join%2F19%253ameeting_x%2540thread.v2%2F0&data=1';
    expect(joinUrlIn(`Join: <${wrapped}>`)).toBe(
      'https://teams.microsoft.com/l/meetup-join/19%3ameeting_x%40thread.v2/0'
    );
  });
});

describe('outlookDayUrl', () => {
  it('opens the calendar on the local day of the start', () => {
    const start = new Date(2026, 11, 2, 9).getTime();
    expect(outlookDayUrl({ start, end: start + 3_600_000 })).toBe(
      'https://outlook.office.com/calendar/view/day/2026/12/2'
    );
  });
});
