import { webLinkOf } from './browsingWindowLinks';

const inside = (href: string | null) =>
  ({
    closest: () => (href === null ? null : { getAttribute: () => href })
  }) as unknown as EventTarget;

describe('webLinkOf', () => {
  it('finds the web link around a click, and nothing else', () => {
    expect(webLinkOf(inside('https://example.com/x'))).toBe(
      'https://example.com/x'
    );
    expect(webLinkOf(inside('#top'))).toBeNull();
    expect(webLinkOf(inside(null))).toBeNull();
    expect(webLinkOf(null)).toBeNull();
  });
});
