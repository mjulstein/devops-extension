import type { Settings } from '@/types';

export const defaultSettings: Settings = {
  organization: '',
  project: '',
  assignedTo: '',
  todoStates: [],
  quickTaskParentId: '',
  quickTaskArchiveId: '',
  staleTabDays: '',
  bookmarkFolderName: '',
  workDayMinChanges: '',
  headspaceWindowMinutes: '',
  headspaceMinBlockMinutes: '',
  headspaceCoreFrom: '',
  headspaceCoreTo: '',
  timeBoxPrefixes: [{ prefix: 'Meeting', color: '' }],
  themeOverrides: { light: {}, dark: {} }
};
