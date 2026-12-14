import { schemeFor } from './browserPages';

const brands = (...names: string[]) => names.map((brand) => ({ brand }));

describe('schemeFor', () => {
  it('reads the brand list first', () => {
    expect(
      schemeFor(brands('Not)A;Brand', 'Microsoft Edge', 'Chromium'), '')
    ).toBe('edge');
    expect(schemeFor(brands('Chromium', 'Google Chrome'), '')).toBe('chrome');
    expect(schemeFor(brands('Opera', 'Chromium'), '')).toBe('opera');
    expect(schemeFor(brands('Brave', 'Chromium'), '')).toBe('brave');
  });

  it('falls back to the user agent', () => {
    expect(
      schemeFor(
        undefined,
        'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'
      )
    ).toBe('edge');
    expect(schemeFor([], 'Mozilla/5.0 Chrome/131.0.0.0 OPR/115.0.0.0')).toBe(
      'opera'
    );
  });

  it('defaults to chrome', () => {
    expect(schemeFor(undefined, '')).toBe('chrome');
    expect(schemeFor(brands('Chromium'), 'Mozilla/5.0 Chrome/131')).toBe(
      'chrome'
    );
  });
});
