// The selected quick task on the dashboard: its description, read and
// rewritten, and its state. Mentions are stripped as on every quick-task path.

import { authFetch } from './authFetch';
import { patchFields } from './meetingTasks';
import { stripMentions } from './quickTask';
import { isObject } from './typeGuards';

export interface QuickTaskDetails {
  id: number;
  title: string;
  state: string;
  /** HTML. */
  description: string;
}

/** The states the card offers; a process without one rejects it and says so. */
export const QUICK_TASK_STATES = ['In Progress', 'Done', 'Removed'];

export function parseQuickTaskDetails(raw: unknown): QuickTaskDetails {
  if (!isObject(raw) || typeof raw.id !== 'number' || !isObject(raw.fields)) {
    throw new Error('Unexpected work item response.');
  }
  const field = (name: string): string => {
    const value = (raw.fields as Record<string, unknown>)[name];
    return typeof value === 'string' ? value : '';
  };
  return {
    id: raw.id,
    title: field('System.Title'),
    state: field('System.State'),
    description: field('System.Description')
  };
}

export async function fetchQuickTaskDetails(
  organization: string,
  project: string,
  id: number
): Promise<QuickTaskDetails> {
  const fields = 'System.Title,System.State,System.Description';
  const response = await authFetch(
    `https://dev.azure.com/${encodeURIComponent(organization)}/${encodeURIComponent(project)}/_apis/wit/workitems/${String(id)}?fields=${fields}&api-version=7.0`,
    { headers: { Accept: 'application/json' } }
  );
  if (!response.ok) {
    throw new Error(
      `Could not read the task: HTTP ${String(response.status)} ${response.statusText}`
    );
  }
  return parseQuickTaskDetails(await response.json());
}

export function saveQuickTaskDescription(
  organization: string,
  project: string,
  id: number,
  description: string
): Promise<void> {
  return patchFields(
    organization,
    project,
    id,
    { 'System.Description': stripMentions(description) },
    'save the description'
  );
}

export function setQuickTaskState(
  organization: string,
  project: string,
  id: number,
  state: string
): Promise<void> {
  return patchFields(
    organization,
    project,
    id,
    { 'System.State': state },
    `set the state to ${state}`
  );
}
