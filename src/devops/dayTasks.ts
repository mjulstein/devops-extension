// Day tasks: a personal scratch pad per day, a quick task titled `Day: <date>`
// with the `day` tag. The description is a summary; entries are comments.

import { authFetch } from './authFetch';
import { queryIds } from './inProgressByMeApi';
import { isObject } from './typeGuards';

export const DAY_TAG = 'day';
export const DAY_TITLE_PREFIX = 'Day: ';

export interface DayEntry {
  id: number;
  /** HTML as stored. */
  text: string;
  createdAt: number;
}

export interface DayTask {
  id: number;
  /** `YYYY-MM-DD`. */
  date: string;
  url: string;
  /** HTML. */
  description: string;
  entries: DayEntry[];
}

function orgBase(organization: string): string {
  return `https://dev.azure.com/${encodeURIComponent(organization)}`;
}

/** The user's own Day tasks for these dates, under the given parents. */
export function buildDayTasksWiql(
  parentIds: number[],
  dates: string[]
): string {
  const parents = parentIds.filter((id) => Number.isInteger(id) && id > 0);
  const titles = dates
    .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date))
    .map((date) => `'${DAY_TITLE_PREFIX}${date}'`);
  return [
    'SELECT [System.Id] FROM WorkItems',
    `WHERE [System.Parent] IN (${parents.join(', ')})`,
    `AND [System.Title] IN (${titles.join(', ')})`,
    `AND [System.Tags] CONTAINS '${DAY_TAG}'`,
    'AND [System.CreatedBy] = @Me',
    'AND [System.AssignedTo] = @Me',
    "AND [System.State] <> 'Removed'"
  ].join(' ');
}

export function parseDayEntries(data: unknown): DayEntry[] {
  if (!isObject(data) || !Array.isArray(data.comments)) {
    return [];
  }
  return data.comments
    .filter(isObject)
    .filter((c) => c.isDeleted !== true)
    .map((c) => ({
      id: Number(c.id),
      text: typeof c.text === 'string' ? c.text : '',
      createdAt: Date.parse(
        typeof c.createdDate === 'string' ? c.createdDate : ''
      )
    }))
    .filter((e) => Number.isInteger(e.id))
    .sort((a, b) => a.createdAt - b.createdAt);
}

export async function fetchDayTasks(
  organization: string,
  project: string,
  parentIds: number[],
  dates: string[]
): Promise<DayTask[]> {
  if (
    dates.length === 0 ||
    !parentIds.some((id) => Number.isInteger(id) && id > 0)
  ) {
    return [];
  }
  const ids = await queryIds(
    organization,
    project,
    buildDayTasksWiql(parentIds, dates)
  );
  if (ids.length === 0) {
    return [];
  }
  const response = await authFetch(
    `${orgBase(organization)}/_apis/wit/workitemsbatch?api-version=7.1`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        ids,
        fields: ['System.Title', 'System.Description']
      })
    }
  );
  if (!response.ok) {
    throw new Error(
      `Could not read the day notes: HTTP ${String(response.status)} ${response.statusText}`
    );
  }
  const data: unknown = await response.json();
  const rows = isObject(data) && Array.isArray(data.value) ? data.value : [];
  const tasks: DayTask[] = [];
  for (const row of rows) {
    if (!isObject(row) || !isObject(row.fields)) {
      continue;
    }
    const id = Number(row.id);
    const fields = row.fields;
    const field = (name: string) =>
      typeof fields[name] === 'string' ? fields[name] : '';
    const title = field('System.Title');
    const date = title.slice(DAY_TITLE_PREFIX.length);
    const comments = await authFetch(
      `${orgBase(organization)}/${encodeURIComponent(project)}/_apis/wit/workItems/${String(id)}/comments?$top=200&api-version=7.1-preview.4`,
      { headers: { Accept: 'application/json' } }
    );
    tasks.push({
      id,
      date,
      url: `${orgBase(organization)}/${encodeURIComponent(project)}/_workitems/edit/${String(id)}`,
      description: field('System.Description'),
      entries: comments.ok ? parseDayEntries(await comments.json()) : []
    });
  }
  return tasks.sort((a, b) => a.date.localeCompare(b.date));
}
