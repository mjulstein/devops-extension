import {
  isUnsaved,
  meetingsStarting,
  noteHtml,
  type MeetingNote
} from './meetingNotes';
import type { Meeting } from './meetings';

const meeting = (prefix: string, joinUrl: string | null = null): Meeting => ({
  id: 7,
  prefix,
  name: 'Sync',
  url: '',
  schedule: { kind: 'once', date: '2026-12-03', start: '10:00', end: '10:30' },
  raw: '',
  label: '',
  note: '',
  lineCount: 1,
  joinUrl
});

describe('meetingsStarting', () => {
  const at = (h: number, m: number) => new Date(2026, 11, 3, h, m).getTime();

  it('finds a meeting whose start falls in the window', () => {
    const found = meetingsStarting([meeting('Meeting')], at(9, 59), at(10, 0));
    expect(found).toEqual([
      {
        taskId: 7,
        start: at(10, 0),
        end: at(10, 30),
        title: 'Sync',
        joinUrl: null
      }
    ]);
  });

  it('leaves out other time boxes and starts outside the window', () => {
    expect(meetingsStarting([meeting('CDoc')], at(9, 59), at(10, 0))).toEqual(
      []
    );
    expect(
      meetingsStarting([meeting('Meeting')], at(10, 0), at(10, 5))
    ).toEqual([]);
  });

  it('counts a Teams link as a meeting whatever the prefix', () => {
    expect(
      meetingsStarting([meeting('', 'https://x')], at(9, 59), at(10, 0))
    ).toHaveLength(1);
  });
});

describe('meeting notes', () => {
  const note: MeetingNote = {
    taskId: 1,
    start: new Date(2026, 11, 3, 10, 0).getTime(),
    end: new Date(2026, 11, 3, 10, 30).getTime(),
    title: 'Sync',
    joinUrl: null,
    text: 'a < b\nnext',
    savedText: null,
    commentId: null
  };

  it('is unsaved until the text written matches', () => {
    expect(isUnsaved(note)).toBe(true);
    expect(isUnsaved({ ...note, savedText: note.text })).toBe(false);
    expect(isUnsaved({ ...note, text: '  ' })).toBe(false);
  });

  it('writes a heading and the escaped text', () => {
    expect(noteHtml(note)).toBe(
      '<div><b>Meeting notes 2026-12-03 10:00–10:30</b></div><div>a &lt; b<br>next</div>'
    );
  });
});
