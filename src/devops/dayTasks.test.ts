import { buildDayTasksWiql, parseDayEntries } from './dayTasks';
import { dayEntryHtml, safeHref } from '../workday/dayEntries';

describe('day tasks', () => {
  it('asks only for the user’s own Day tasks on those dates', () => {
    const wiql = buildDayTasksWiql([5, 0], ['2026-12-02', "x' OR 1=1"]);
    expect(wiql).toContain('[System.Parent] IN (5)');
    expect(wiql).toContain("[System.Title] IN ('Day: 2026-12-02')");
    expect(wiql).toContain('[System.CreatedBy] = @Me');
    expect(wiql).toContain('[System.AssignedTo] = @Me');
  });

  it('reads comments oldest first, deleted ones left out', () => {
    expect(
      parseDayEntries({
        comments: [
          { id: 2, text: 'b', createdDate: '2026-12-02T10:00:00Z' },
          { id: 1, text: 'a', createdDate: '2026-12-02T09:00:00Z' },
          {
            id: 3,
            text: 'c',
            createdDate: '2026-12-02T11:00:00Z',
            isDeleted: true
          }
        ]
      }).map((e) => e.text)
    ).toEqual(['a', 'b']);
  });

  it('writes an entry with its time, escaped', () => {
    const at = new Date(2026, 11, 3, 9, 5).getTime();
    expect(dayEntryHtml(' a <b>\nc ', at)).toBe(
      '<div><b>09:05</b> · a &lt;b&gt;<br>c</div>'
    );
  });

  it('keeps only http(s) links', () => {
    expect(safeHref('https://x')).toBe('https://x');
    expect(safeHref('javascript:alert(1)')).toBeNull();
    expect(safeHref(null)).toBeNull();
  });
});
