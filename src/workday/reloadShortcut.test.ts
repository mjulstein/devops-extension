import { isReloadShortcut } from './reloadShortcut';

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
