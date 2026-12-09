export interface TextPart {
  text: string;
  url: boolean;
}

// Trailing punctuation is the sentence's, not the address's.
const URL_PATTERN = /https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]'}]/gi;

/** Splits text into plain runs and http(s) addresses. */
export function splitUrls(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    const start = match.index;
    if (start > last) {
      parts.push({ text: text.slice(last, start), url: false });
    }
    parts.push({ text: match[0], url: true });
    last = start + match[0].length;
  }
  if (last < text.length) {
    parts.push({ text: text.slice(last), url: false });
  }
  return parts;
}
