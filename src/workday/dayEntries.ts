// The day task's entries as the dashboard writes and shows them.

/** A quick entry: the time it was written, then the text as typed. */
export function dayEntryHtml(text: string, at: number): string {
  const time = new Date(at);
  const clock = `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;
  const escaped = text
    .trim()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>');
  return `<div><b>${clock}</b> · ${escaped}</div>`;
}

const ALLOWED = new Set([
  'B',
  'STRONG',
  'I',
  'EM',
  'U',
  'DIV',
  'P',
  'SPAN',
  'BR',
  'UL',
  'OL',
  'LI',
  'A',
  'CODE'
]);

/** An http(s) address, or null for anything else (javascript:, data:, …). */
export function safeHref(href: string | null): string | null {
  return href !== null && /^https?:\/\//i.test(href.trim())
    ? href.trim()
    : null;
}

export { ALLOWED as ALLOWED_TAGS };
