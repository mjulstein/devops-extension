// Time-box categories: a task's title prefix (the text before its first colon)
// names its category, and the settings give each known prefix a colour.

import type { TimeBoxPrefix } from '@/types';

export type { TimeBoxPrefix };

export const DEFAULT_TIME_BOX_PREFIXES: TimeBoxPrefix[] = [
  { prefix: 'Meeting', color: '' }
];

const MAX_PREFIX_LENGTH = 40;
const HEX = /^#[0-9a-f]{6}$/i;

/** Trimmed, non-empty, unique (ignoring case), with only valid colours kept. */
export function normalizeTimeBoxPrefixes(
  prefixes: TimeBoxPrefix[] | undefined
): TimeBoxPrefix[] {
  const seen = new Set<string>();
  const result: TimeBoxPrefix[] = [];
  for (const entry of prefixes ?? []) {
    const prefix = entry.prefix.replace(/:/g, '').trim();
    const key = prefix.toLowerCase();
    if (prefix === '' || seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push({ prefix, color: HEX.test(entry.color) ? entry.color : '' });
  }
  return result;
}

/** A title split into its prefix and the rest; no prefix when it has no colon. */
export function splitTitle(title: string): { prefix: string; name: string } {
  const colon = title.indexOf(':');
  if (colon <= 0 || colon > MAX_PREFIX_LENGTH) {
    return { prefix: '', name: title.trim() };
  }
  return {
    prefix: title.slice(0, colon).trim(),
    name: title.slice(colon + 1).trim()
  };
}

/** The colour set for a prefix, or empty for the default. */
export function colorFor(prefixes: TimeBoxPrefix[], prefix: string): string {
  const key = prefix.toLowerCase();
  return prefixes.find((p) => p.prefix.toLowerCase() === key)?.color ?? '';
}

/** Prefixes used in titles that are not in the list yet, most used first. */
export function suggestPrefixes(
  titles: string[],
  prefixes: TimeBoxPrefix[]
): string[] {
  const known = new Set(prefixes.map((p) => p.prefix.toLowerCase()));
  const counts = new Map<string, { prefix: string; count: number }>();
  for (const title of titles) {
    const { prefix } = splitTitle(title);
    const key = prefix.toLowerCase();
    if (prefix === '' || known.has(key)) {
      continue;
    }
    const entry = counts.get(key) ?? { prefix, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.prefix.localeCompare(b.prefix))
    .map((e) => e.prefix);
}
