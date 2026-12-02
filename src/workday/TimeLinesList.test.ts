import { formatMinutes, minutesOf } from './TimeLinesList';
import { joinUrlIn, outlookEventUrl } from './meetings';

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
});

describe('outlookEventUrl', () => {
  it('fills in subject, start and end', () => {
    const url = new URL(
      outlookEventUrl('Sync', {
        start: Date.UTC(2026, 11, 2, 9),
        end: Date.UTC(2026, 11, 2, 10)
      })
    );
    expect(url.pathname).toBe('/calendar/deeplink/compose');
    expect(url.searchParams.get('subject')).toBe('Sync');
    expect(url.searchParams.get('startdt')).toBe('2026-12-02T09:00:00.000Z');
    expect(url.searchParams.get('enddt')).toBe('2026-12-02T10:00:00.000Z');
  });
});
