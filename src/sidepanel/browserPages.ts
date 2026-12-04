// The browser's own pages live under a scheme named after the browser
// (`edge://extensions`, `chrome://extensions`), read from the running browser.

const BY_BRAND: [RegExp, string][] = [
  [/^Microsoft Edge$/, 'edge'],
  [/^Opera/, 'opera'],
  [/^Vivaldi$/, 'vivaldi'],
  [/^Brave$/, 'brave']
];

const BY_USER_AGENT: [RegExp, string][] = [
  [/\bEdg\//, 'edge'],
  [/\bOPR\//, 'opera'],
  [/\bVivaldi\//, 'vivaldi']
];

/** The scheme for a browser's brand list, else its user agent; `chrome` otherwise. */
export function schemeFor(
  brands: readonly { brand: string }[] | undefined,
  userAgent: string
): string {
  for (const [pattern, scheme] of BY_BRAND) {
    if (brands?.some((entry) => pattern.test(entry.brand))) {
      return scheme;
    }
  }
  for (const [pattern, scheme] of BY_USER_AGENT) {
    if (pattern.test(userAgent)) {
      return scheme;
    }
  }
  return 'chrome';
}

interface NavigatorWithBrands {
  userAgent?: string;
  userAgentData?: { brands?: { brand: string }[] };
}

/** A browser page such as `extensions/shortcuts`, under this browser's scheme. */
export function browserPage(path: string): string {
  const nav = globalThis.navigator as NavigatorWithBrands | undefined;
  return `${schemeFor(nav?.userAgentData?.brands, nav?.userAgent ?? '')}://${path}`;
}
