import {
  noteKey,
  type MeetingNote,
  type NotesTarget
} from '@/workday/meetingNotes';

export const NOTE_PREFIX = 'meetingNote:';

export function storageKeyOf(target: { taskId: number; start: number }) {
  return `${NOTE_PREFIX}${noteKey(target)}`;
}

/** The occurrence's note, a blank one when none was written. */
export async function readNote(target: NotesTarget): Promise<MeetingNote> {
  const key = storageKeyOf(target);
  const stored = (await chrome.storage.local.get(key))[key] as
    | MeetingNote
    | undefined;
  return stored ?? { ...target, text: '', savedText: null, commentId: null };
}

export async function writeNoteText(
  target: NotesTarget,
  text: string
): Promise<void> {
  const note = await readNote(target);
  await chrome.storage.local.set({
    [storageKeyOf(target)]: { ...note, ...target, text }
  });
}

/** Every note kept in browser storage. */
export async function readAllNotes(): Promise<MeetingNote[]> {
  const all = await chrome.storage.local.get(null);
  return Object.entries(all)
    .filter(([key]) => key.startsWith(NOTE_PREFIX))
    .map(([, value]) => value as MeetingNote);
}
