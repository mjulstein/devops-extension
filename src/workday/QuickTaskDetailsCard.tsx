import { useRef, useState } from 'react';
import { Button } from '@/sidepanel/atoms/Button';
import { QUICK_TASK_STATES } from '@/devops/quickTaskDetails';
import { RichText } from './RichText';
import type { useQuickTaskDetails } from './useQuickTaskDetails';
import classes from './QuickTaskDetailsCard.module.css';

interface Props {
  task: ReturnType<typeof useQuickTaskDetails>;
}

/**
 * The selected quick task: its state at the top, then its description, edited
 * in place. The editor starts from the description as `RichText` draws it,
 * so nothing from Azure DevOps is injected; what is typed is sent as HTML.
 */
export function QuickTaskDetailsCard({ task }: Props) {
  const [isEditing, setIsEditing] = useState(false);
  const [editorKey, setEditorKey] = useState(0);
  const editorRef = useRef<HTMLDivElement>(null);
  const { details } = task;

  if (!details) {
    return (
      <>
        {task.error && <p className={classes.error}>{task.error}</p>}
        {task.isLoading && <p className={classes.note}>Reading the task…</p>}
      </>
    );
  }

  const states = QUICK_TASK_STATES.includes(details.state)
    ? QUICK_TASK_STATES
    : [details.state, ...QUICK_TASK_STATES];

  const save = async () => {
    const html = editorRef.current?.innerHTML ?? '';
    if (await task.saveDescription(html)) {
      setIsEditing(false);
    }
  };

  return (
    <div className={classes.card}>
      <div className={classes.top}>
        <h3 className={classes.title} title={details.title}>
          {details.title}
        </h3>
        <label className={classes.state}>
          State{' '}
          <select
            value={details.state}
            disabled={task.isBusy}
            onChange={(event) => {
              void task.setState(event.target.value);
            }}
          >
            {states.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </select>
        </label>
      </div>
      {task.error && <p className={classes.error}>{task.error}</p>}
      {isEditing ? (
        <>
          <div
            key={editorKey}
            ref={editorRef}
            className={classes.editor}
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label="Description"
          >
            <RichText html={details.description} />
          </div>
          <div className={classes.actions}>
            <Button
              variant="primary"
              disabled={task.isBusy}
              onClick={() => {
                void save();
              }}
            >
              Save
            </Button>
            <Button
              disabled={task.isBusy}
              onClick={() => {
                setIsEditing(false);
                setEditorKey((k) => k + 1);
              }}
            >
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className={classes.description}>
            {details.description.trim() === '' ? (
              <p className={classes.note}>No description.</p>
            ) : (
              <RichText html={details.description} linkify />
            )}
          </div>
          <div className={classes.actions}>
            <Button
              onClick={() => {
                setEditorKey((k) => k + 1);
                setIsEditing(true);
              }}
            >
              ✎ Edit
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
