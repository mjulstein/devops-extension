import { useEffect, useRef, useState } from 'react';
import { Button } from '@/sidepanel/atoms/Button';
import { applyTheme, loadLastKnownTheme } from '@/sidepanel/theme';
import { openInBrowsingWindow } from '@/workday/browsingWindowLinks';
import { calendarDateOf, clockOf } from '@/workday/meetings';
import {
  isUnsaved,
  noteKey,
  NOTES_TARGET_KEY,
  SAVE_MEETING_NOTES,
  type MeetingNote,
  type NotesTarget
} from '@/workday/meetingNotes';
import { readNote, writeNoteText } from './noteStorage';
import classes from './MeetingNotesApp.module.css';

/** The window open during a meeting: its notes, and Join for a Teams one. */
export function MeetingNotesApp() {
  const [target, setTarget] = useState<NotesTarget | null>(null);
  const [note, setNote] = useState<MeetingNote | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    void loadLastKnownTheme().then(applyTheme);
    const load = async () => {
      const stored = await chrome.storage.local.get(NOTES_TARGET_KEY);
      const next = stored[NOTES_TARGET_KEY] as NotesTarget | undefined;
      setTarget(next ?? null);
      setNote(next ? await readNote(next) : null);
    };
    void load();
    const onChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string
    ) => {
      if (area !== 'local') {
        return;
      }
      if (NOTES_TARGET_KEY in changes) {
        void load().then(() => textRef.current?.focus());
        return;
      }
      setNote((current) => {
        if (!current) {
          return current;
        }
        const change = changes[`meetingNote:${noteKey(current)}`];
        const saved = change?.newValue as MeetingNote | undefined;
        // Only what the worker writes is taken; the text is this window's own.
        return saved
          ? {
              ...current,
              savedText: saved.savedText,
              commentId: saved.commentId,
              error: saved.error
            }
          : current;
      });
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => {
      chrome.storage.onChanged.removeListener(onChange);
    };
  }, []);

  useEffect(() => {
    if (target) {
      document.title = `Notes · ${target.title}`;
    }
  }, [target]);

  if (!target || !note) {
    return (
      <main className={classes.page}>
        <p className={classes.muted}>
          No meeting chosen. Open one from the dashboard with 📝 Notes.
        </p>
      </main>
    );
  }

  const save = async () => {
    setIsSaving(true);
    setError(null);
    try {
      const response: { ok?: boolean; error?: string } | undefined =
        await chrome.runtime.sendMessage({ type: SAVE_MEETING_NOTES });
      if (response?.ok !== true) {
        setError(response?.error ?? 'The notes were not saved.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const status = note.error
    ? `Not saved yet: ${note.error}`
    : isUnsaved(note)
      ? 'Kept here; written to the task on Save or when this window closes'
      : note.savedText === null
        ? 'Nothing written yet'
        : 'Saved to the task';

  return (
    <main className={classes.page}>
      <header className={classes.header}>
        <div className={classes.title}>
          <strong>{target.title}</strong>
          <span className={classes.muted}>
            {calendarDateOf(target.start)} {clockOf(target.start)}–
            {clockOf(target.end)}
          </span>
        </div>
        {target.joinUrl && (
          <Button
            variant="primary"
            onClick={() => {
              openInBrowsingWindow(target.joinUrl ?? '');
            }}
            description="Join the Teams meeting"
          >
            Join
          </Button>
        )}
      </header>
      <textarea
        ref={textRef}
        className={classes.text}
        aria-label="Meeting notes"
        placeholder="Notes for this meeting"
        autoFocus
        value={note.text}
        onChange={(event) => {
          const text = event.target.value;
          setNote({ ...note, text });
          void writeNoteText(target, text);
        }}
      />
      <footer className={classes.footer}>
        <span className={classes.muted}>{error ?? status}</span>
        <Button
          disabled={isSaving || !isUnsaved(note)}
          onClick={() => {
            void save();
          }}
          description="Write these notes to the meeting's task as a comment; later saves rewrite the same comment"
        >
          Save to task
        </Button>
      </footer>
    </main>
  );
}
