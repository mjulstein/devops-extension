// Meetings stored as quick tasks: read, rewrite and remove them.
//
// Creation goes through `createQuickTask` with a description and a tag, so a
// meeting lands exactly where every other quick task does (parent, area,
// iteration, assignee). What a meeting *is* (its time line) is the page's to
// parse; this module only moves the task's text.

import { authFetch } from './authFetch';
import { queryIds } from './inProgressByMeApi';
import { stripMentions, buildQuickTaskTitle } from './quickTask';
import { isObject } from './typeGuards';

export interface MeetingTask {
  id: number;
  title: string;
  /** HTML. */
  description: string;
  state: string;
  url: string;
}

const BATCH = 200;

function orgBase(organization: string): string {
  return `https://dev.azure.com/${encodeURIComponent(organization)}`;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Every task under the given parents carrying the tag, except Removed ones. */
export function buildMeetingsWiql(parentIds: number[], tag: string): string {
  const parents = parentIds.filter((id) => Number.isInteger(id) && id > 0);
  return [
    'SELECT [System.Id] FROM WorkItems',
    `WHERE [System.Parent] IN (${parents.join(', ')})`,
    `AND [System.Tags] CONTAINS '${tag.replace(/'/g, "''")}'`,
    "AND [System.State] <> 'Removed'"
  ].join(' ');
}

export function parseMeetingTasks(
  data: unknown,
  organization: string,
  project: string
): MeetingTask[] {
  if (!isObject(data) || !Array.isArray(data.value)) {
    return [];
  }
  const tasks: MeetingTask[] = [];
  for (const entry of data.value) {
    if (!isObject(entry) || !isObject(entry.fields)) {
      continue;
    }
    const id = Number(entry.id);
    if (!Number.isInteger(id)) {
      continue;
    }
    tasks.push({
      id,
      title: text(entry.fields['System.Title']),
      description: text(entry.fields['System.Description']),
      state: text(entry.fields['System.State']),
      url: `${orgBase(organization)}/${encodeURIComponent(project)}/_workitems/edit/${String(id)}`
    });
  }
  return tasks;
}

export async function fetchMeetingTasks(
  organization: string,
  project: string,
  parentIds: number[],
  tag: string
): Promise<MeetingTask[]> {
  if (!parentIds.some((id) => Number.isInteger(id) && id > 0)) {
    return [];
  }
  const ids = await queryIds(
    organization,
    project,
    buildMeetingsWiql(parentIds, tag)
  );
  const tasks: MeetingTask[] = [];
  for (let index = 0; index < ids.length; index += BATCH) {
    const response = await authFetch(
      `${orgBase(organization)}/_apis/wit/workitemsbatch?api-version=7.1`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          ids: ids.slice(index, index + BATCH),
          fields: ['System.Title', 'System.Description', 'System.State']
        })
      }
    );
    if (!response.ok) {
      throw new Error(
        `Could not read the meetings: HTTP ${String(response.status)} ${response.statusText}`
      );
    }
    tasks.push(
      ...parseMeetingTasks(await response.json(), organization, project)
    );
  }
  return tasks;
}

export async function patchFields(
  organization: string,
  project: string,
  id: number,
  fields: Record<string, string>,
  what: string
): Promise<void> {
  const response = await authFetch(
    `${orgBase(organization)}/${encodeURIComponent(project)}/_apis/wit/workitems/${String(id)}?api-version=7.0`,
    {
      method: 'PATCH',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json-patch+json'
      },
      body: JSON.stringify(
        Object.entries(fields).map(([name, value]) => ({
          op: 'add',
          path: `/fields/${name}`,
          value
        }))
      )
    }
  );
  if (!response.ok) {
    const body = await response.text();
    throw new Error(
      `Could not ${what}: HTTP ${String(response.status)} ${response.statusText}\n${body}`
    );
  }
}

/** Rewrites a meeting's title and description, mentions stripped. */
export function updateMeetingTask(
  organization: string,
  project: string,
  id: number,
  title: string,
  description: string
): Promise<void> {
  return patchFields(
    organization,
    project,
    id,
    {
      'System.Title': buildQuickTaskTitle(title),
      'System.Description': stripMentions(description)
    },
    'save the meeting'
  );
}

/**
 * Marks a meeting as not having happened: state Removed, which is reversible
 * and keeps the archive meaning "done". A process with no Removed state for a
 * Task (Basic) rejects it, and the error says so.
 */
export function removeMeetingTask(
  organization: string,
  project: string,
  id: number
): Promise<void> {
  return patchFields(
    organization,
    project,
    id,
    { 'System.State': 'Removed' },
    'remove the meeting'
  );
}

function commentsUrl(organization: string, project: string, id: number) {
  return `${orgBase(organization)}/${encodeURIComponent(project)}/_apis/wit/workItems/${String(id)}/comments`;
}

/**
 * Writes a comment on a meeting's task, or rewrites the one written before, and
 * returns its id. Mentions are stripped as everywhere on a quick task.
 */
export async function saveMeetingComment(
  organization: string,
  project: string,
  id: number,
  html: string,
  commentId: number | null
): Promise<number> {
  const base = commentsUrl(organization, project, id);
  const response = await authFetch(
    commentId === null
      ? `${base}?api-version=7.1-preview.4`
      : `${base}/${String(commentId)}?api-version=7.1-preview.4`,
    {
      method: commentId === null ? 'POST' : 'PATCH',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ text: stripMentions(html) })
    }
  );
  if (!response.ok) {
    const body = await response.text();
    throw new Error(
      `Could not save the meeting notes: HTTP ${String(response.status)} ${response.statusText}\n${body}`
    );
  }
  const data: unknown = await response.json();
  const saved = isObject(data) ? Number(data.id) : NaN;
  if (!Number.isInteger(saved)) {
    throw new Error(
      'Could not save the meeting notes: no comment id came back'
    );
  }
  return saved;
}
