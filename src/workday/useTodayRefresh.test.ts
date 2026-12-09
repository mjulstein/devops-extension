import { isTodayKey, TODAY_KEY_WINDOW_MS } from './useTodayRefresh';

describe('isTodayKey', () => {
  it('takes ! within the window after focus', () => {
    expect(isTodayKey('!', 1000, 1000 + TODAY_KEY_WINDOW_MS)).toBe(true);
  });

  it('ignores ! after the window', () => {
    expect(isTodayKey('!', 1000, 1001 + TODAY_KEY_WINDOW_MS)).toBe(false);
  });

  it('ignores other keys and a window never focused', () => {
    expect(isTodayKey('a', 1000, 1100)).toBe(false);
    expect(isTodayKey('!', null, 1100)).toBe(false);
  });
});
