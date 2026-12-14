import { isFavoritesShortcut, isPanelShortcut } from './dashboardKeys';

const key = (overrides: Partial<KeyboardEvent>) =>
  ({
    key: 'p',
    ctrlKey: true,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...overrides
  }) as KeyboardEvent;

describe('dashboard keys', () => {
  it('reads Ctrl+P as the panel and Ctrl+. as the favorites', () => {
    expect(isPanelShortcut(key({}))).toBe(true);
    expect(isFavoritesShortcut(key({ key: '.' }))).toBe(true);
    expect(
      isFavoritesShortcut(key({ key: '.', ctrlKey: false, metaKey: true }))
    ).toBe(true);
  });

  it('leaves other combinations alone', () => {
    expect(isPanelShortcut(key({ shiftKey: true, key: 'P' }))).toBe(false);
    expect(isPanelShortcut(key({ ctrlKey: false }))).toBe(false);
    expect(isFavoritesShortcut(key({ key: '.', altKey: true }))).toBe(false);
    expect(isFavoritesShortcut(key({ key: ',' }))).toBe(false);
  });
});
