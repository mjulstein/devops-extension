[root](../../README.md) / [src](../README.md) / meetingNotes

# Meeting notes

A small window for notes taken during a meeting. The service worker opens it,
or brings it to the front, when a meeting's time box starts (a `chrome.alarms`
check every minute against the time-box tasks, fetched at most every quarter
hour); **📝 Notes** in a meeting's form on the dashboard opens it on any
occurrence, past ones included. Move and resize it freely: its bounds are
remembered like the other extension windows.

What is typed is kept in browser storage on every keystroke, one entry per
occurrence. The service worker, not the window, writes it to the meeting's task
as one comment per occurrence, rewritten in place on later saves: on **Save to
task**, when any window closes (a closing page cannot finish a request), and
on every check. A failed write stays on the note and is tried again. Mentions
are stripped as on every quick task. Saved notes are dropped from storage a
month after the meeting.

- `MeetingNotesApp.tsx` + `MeetingNotesApp.module.css` — the window: name and
  time, **Join** for a Teams meeting, the notes and **Save to task**.
- `noteStorage.ts` — the notes in browser storage, keyed `meetingNote:<task>@<start>`.

The pure parts (which meetings start in a window, the comment's HTML) live in
[`src/workday/meetingNotes.ts`](../workday/README.md).
