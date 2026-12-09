import { describeLoadedAt, isReloadShortcut } from './extensionReload';

const key = (overrides: Partial<KeyboardEvent>) =>
  ({
    key: 'R',
    ctrlKey: true,
    metaKey: false,
    shiftKey: true,
    altKey: false,
    ...overrides
  }) as KeyboardEvent;

describe('isReloadShortcut', () => {
  it('matches Ctrl+Shift+R and Cmd+Shift+R', () => {
    expect(isReloadShortcut(key({}))).toBe(true);
    expect(isReloadShortcut(key({ ctrlKey: false, metaKey: true }))).toBe(true);
  });

  it('leaves a plain reload and other keys alone', () => {
    expect(isReloadShortcut(key({ shiftKey: false, key: 'r' }))).toBe(false);
    expect(isReloadShortcut(key({ ctrlKey: false }))).toBe(false);
    expect(isReloadShortcut(key({ altKey: true }))).toBe(false);
    expect(isReloadShortcut(key({ key: 'T' }))).toBe(false);
  });
});

describe('describeLoadedAt', () => {
  const now = new Date(2026, 11, 1, 14, 0).getTime();

  it('names today and yesterday, and dates anything older', () => {
    expect(describeLoadedAt(new Date(2026, 11, 1, 9, 5).getTime(), now)).toBe(
      'today 09:05'
    );
    expect(
      describeLoadedAt(new Date(2026, 10, 30, 23, 59).getTime(), now)
    ).toBe('yesterday 23:59');
    expect(describeLoadedAt(new Date(2026, 10, 28, 8, 0).getTime(), now)).toBe(
      '28 Nov 08:00'
    );
  });
});
