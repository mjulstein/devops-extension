import { useState } from 'react';
import { Button } from '@/sidepanel/atoms/Button';
import type { DayTask } from '@/devops/dayTasks';
import { openInBrowsingWindow } from './browsingWindowLinks';
import { RichText } from './RichText';
import classes from './DayNotes.module.css';

/** The day tasks on screen, read-only, and a quick entry for today. */
export function DayNotes({
  tasks,
  dates,
  today,
  error,
  isBusy,
  onAdd
}: {
  tasks: DayTask[];
  dates: string[];
  today: string;
  error: string | null;
  isBusy: boolean;
  onAdd: (text: string) => Promise<boolean>;
}) {
  const [text, setText] = useState('');
  const showsToday = dates.includes(today);

  return (
    <section className={classes.notes} aria-label="Day notes">
      <h2 className={classes.title}>Day notes</h2>
      {error && <p className={classes.error}>{error}</p>}
      {tasks.length === 0 && !showsToday && (
        <p className={classes.muted}>No day notes for these days.</p>
      )}
      {tasks.map((task) => (
        <article key={task.id} className={classes.day}>
          <header className={classes.dayHeader}>
            <strong>{task.date}</strong>
            <Button
              size="compact"
              onClick={() => {
                openInBrowsingWindow(task.url);
              }}
              description="Open the day's task in Azure DevOps to edit it"
            >
              Open item
            </Button>
          </header>
          <div className={classes.summary}>
            <RichText html={task.description} />
          </div>
          {task.entries.map((entry) => (
            <div key={entry.id} className={classes.entry}>
              <RichText html={entry.text} />
            </div>
          ))}
        </article>
      ))}
      {showsToday && (
        <form
          className={classes.add}
          onSubmit={(event) => {
            event.preventDefault();
            void onAdd(text).then((ok) => {
              if (ok) {
                setText('');
              }
            });
          }}
        >
          <textarea
            className={classes.input}
            aria-label="New entry for today"
            placeholder="Add an entry to today's notes (Ctrl+Enter)"
            rows={2}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <Button
            type="submit"
            disabled={isBusy || text.trim() === ''}
            description="Add this as a comment on today's day task, creating the task if there is none"
          >
            Add entry
          </Button>
        </form>
      )}
    </section>
  );
}
