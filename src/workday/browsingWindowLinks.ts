// The dashboard is never navigated away from: every web link it holds opens as
// a new tab in the browsing window, a normal one, never in the dashboard.

/** Opens `url` in a new tab of the last focused normal window. */
export function openInBrowsingWindow(url: string): void {
  void chrome.runtime
    .sendMessage({ type: 'OPEN_STARRED_PAGE', payload: { url, newTab: true } })
    .catch(() => undefined);
}

export function webLinkOf(target: EventTarget | null): string | null {
  const element = target as Element | null;
  const anchor =
    typeof element?.closest === 'function' ? element.closest('a[href]') : null;
  const href = anchor?.getAttribute('href') ?? '';
  return /^https?:\/\//i.test(href) ? href : null;
}

/** Sends every web-link click in `doc` (left or middle) to the browsing window. */
export function keepLinksOutOf(doc: Document): void {
  const onClick = (event: MouseEvent) => {
    if (event.button > 1) {
      return;
    }
    const url = webLinkOf(event.target);
    if (url !== null) {
      event.preventDefault();
      event.stopPropagation();
      openInBrowsingWindow(url);
    }
  };
  doc.addEventListener('click', onClick, true);
  doc.addEventListener('auxclick', onClick, true);
}
