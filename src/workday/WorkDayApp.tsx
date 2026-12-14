import clsx from 'clsx';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import type { WorkItem } from '@/types';
import { Button } from '@/sidepanel/atoms/Button';
import { applyTheme, loadLastKnownTheme } from '@/sidepanel/theme';
import { WorkItemRow } from '@/sidepanel/work-items/atoms/WorkItemRow';
import { DayNotes } from './DayNotes';
import { useDayNotes } from './useDayNotes';
import { QuickTaskList } from '@/sidepanel/work-items/atoms/QuickTaskList';
import {
  addDays,
  dayKey,
  dayStart,
  findLooseEnds,
  summariseDay,
  type DayItemSummary
} from '@/devops/workDay';
import type { ActivityItem } from '@/devops/workDayApi';
import { useTodayRefresh } from './useTodayRefresh';
import { useQuickTaskDetails } from './useQuickTaskDetails';
import { QuickTaskDetailsCard } from './QuickTaskDetailsCard';
import { useWorkDay } from './useWorkDay';
import { useQuickTasksFeed } from './useQuickTasksFeed';
import { useReplies } from './useReplies';
import type { Reply } from '@/devops/replies';
import { usePullRequestDay } from './usePullRequestDay';
import { useOwnPullRequestMode } from './useOwnPullRequestMode';
import { useMeetings } from './useMeetings';
import { MeetingForm, type MeetingDraft } from './MeetingForm';
import {
  calendarDateOf,
  clockOf,
  meetingsOnDay,
  type Meeting
} from './meetings';
import { matchingMeeting, parseIcs, type ImportedMeeting } from './icsImport';
import { StatusBar } from './StatusBar';
import { PanelDock } from './PanelDock';
import {
  colorFor,
  DEFAULT_TIME_BOX_PREFIXES,
  normalizeTimeBoxPrefixes
} from './timeBoxPrefixes';
import type { Interval } from './headspace';
import { pullRequestNote, pullRequestPoints } from './pullRequestPoints';
import type { PullRequestDayItem } from '@/devops/pullRequestDay';
import {
  HeadspaceTimeline,
  dayTotal,
  type TimelineDay
} from './HeadspaceTimeline';
import {
  DEFAULT_RULE,
  formatMinutes,
  parseRule,
  type HeadspacePoint,
  type OwnPullRequestMode
} from './headspace';
import classes from './WorkDayApp.module.css';

function toWorkItem(item: ActivityItem): WorkItem {
  return {
    id: item.id,
    workItemType: item.workItemType,
    title: item.title,
    state: item.state,
    assignedTo: item.assignedTo,
    parentId: item.parentId,
    parent: null,
    closedDate: null,
    lastChangedDate: null,
    url: item.url
  };
}

function formatDay(day: string): string {
  return dayStart(day).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'short'
  });
}

function timeAgo(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (minutes < 60) {
    return `${String(minutes)} min ago`;
  }
  const hours = Math.round(minutes / 60);
  return hours < 48
    ? `${String(hours)} h ago`
    : `${String(Math.round(hours / 24))} days ago`;
}

/** A fresh one-off time box over an interval, for the form. */
/** The draft with its time line as last fetched, for after a refresh. */
function freshDraft(draft: MeetingDraft, all: Meeting[]): MeetingDraft {
  const { meeting } = draft;
  if (!meeting) {
    return draft;
  }
  const fresh =
    all.find((m) => m.id === meeting.id && m.raw === meeting.raw) ??
    all.find((m) => m.id === meeting.id);
  return fresh ? { ...draft, meeting: fresh, joinUrl: fresh.joinUrl } : draft;
}

function draftFor(interval: Interval, prefix: string): MeetingDraft {
  const date = calendarDateOf(interval.start);
  return {
    prefix,
    name: '',
    schedule: {
      kind: 'once',
      date,
      start: clockOf(interval.start),
      end: clockOf(interval.end)
    },
    date
  };
}

/** An hour at the start of core hours on a day, for + Meeting. */
function defaultMeeting(day: string, rule: { coreFrom: number }): Interval {
  const start = dayStart(day);
  start.setHours(
    Math.floor(rule.coreFrom),
    Math.round((rule.coreFrom % 1) * 60)
  );
  return { start: start.getTime(), end: start.getTime() + 3_600_000 };
}

function plural(count: number, one: string, many: string): string {
  return `${String(count)} ${count === 1 ? one : many}`;
}

/**
 * The last-working-day dashboard.
 *
 * Left: what the user did on the day. Right: what that day left open, and the
 * quick tasks underneath. The day is found, not picked: the last one with at
 * least N of the user's changes, so weekends and vacations fall away by
 * themselves, and Back / Forward correct the pick when it is not the one meant.
 */
export function WorkDayApp() {
  const workDay = useWorkDay();
  const quick = useQuickTasksFeed(workDay.settings);
  const meetings = useMeetings(workDay.settings);
  const [draft, setDraft] = useState<MeetingDraft | null>(null);
  const [formVersion, setFormVersion] = useState(0);
  /** An imported invite that looks like a meeting already logged. */
  const [pendingImport, setPendingImport] = useState<{
    imported: ImportedMeeting;
    match: Meeting;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [now] = useState(() => Date.now());
  const today = dayKey(new Date(now));
  const refresh = useTodayRefresh(today, workDay.goToday);
  const replies = useReplies(workDay.settings, refresh);
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  const selectedTask = useQuickTaskDetails(
    workDay.settings,
    selectedTaskId,
    quick.reload
  );
  const spanDates: string[] = [];
  if (workDay.span) {
    for (let d = workDay.span.from; d <= workDay.span.to; d = addDays(d, 1)) {
      spanDates.push(d);
    }
  }
  const dayNotes = useDayNotes(workDay.settings, spanDates, today);
  const [mode, setMode] = useOwnPullRequestMode();
  const pullRequests = usePullRequestDay(
    workDay.settings,
    workDay.span,
    mode === 'commits',
    refresh
  );
  // Asked for again from the favorites: today's lists are fetched afresh.
  const reloadersRef = useRef<(() => Promise<void> | void)[]>([]);
  reloadersRef.current = [
    workDay.refreshToday,
    quick.reload,
    meetings.reload,
    dayNotes.reload
  ];
  // What is on screen stays usable until the new data is in.
  const [reloaded, setReloaded] = useState(0);
  useEffect(() => {
    if (refresh === 0) {
      return;
    }
    void Promise.allSettled(
      reloadersRef.current.map(async (reload) => reload())
    ).then(() => setReloaded((n) => Math.max(n, refresh)));
  }, [refresh]);
  const isRefreshing =
    reloaded < refresh || replies.isRefreshing || pullRequests.isRefreshing;
  const rule = workDay.settings ? parseRule(workDay.settings) : DEFAULT_RULE;
  const prefixes = normalizeTimeBoxPrefixes(
    workDay.settings?.timeBoxPrefixes ?? DEFAULT_TIME_BOX_PREFIXES
  );
  const newPrefix =
    prefixes.find((p) => p.prefix === 'Meeting')?.prefix ??
    prefixes[0]?.prefix ??
    '';

  useEffect(() => {
    void loadLastKnownTheme().then(applyTheme);
  }, []);

  const summaries: DayItemSummary[] = workDay.span
    ? summariseDay(workDay.changes, workDay.span)
    : [];
  // The heading names the joined days only as far as there were changes:
  // quiet days with none would only stretch it.
  const points: HeadspacePoint[] = [];
  if (workDay.span) {
    const { from, to } = workDay.span;
    for (const change of workDay.changes) {
      const day = dayKey(new Date(change.at));
      if (day >= from && day <= to) {
        points.push({ at: Date.parse(change.at), source: 'workItem' });
      }
    }
  }
  points.push(...pullRequestPoints(pullRequests.items, mode));
  // The heading names the joined days only as far as there was activity.
  const lastChangeDay = points.reduce<string | null>((latest, point) => {
    const day = dayKey(new Date(point.at));
    return latest === null || day > latest ? day : latest;
  }, null);
  // One timeline row per day: the working day always, joined days with activity.
  const timelineDays: TimelineDay[] = [];
  if (workDay.span) {
    for (let d = workDay.span.from; d <= workDay.span.to; d = addDays(d, 1)) {
      const dayPoints = points.filter((p) => dayKey(new Date(p.at)) === d);
      const dayMeetings = meetingsOnDay(
        meetings.meetings,
        d,
        dayPoints.length > 0
      );
      if (
        d === workDay.span.from ||
        dayPoints.length > 0 ||
        dayMeetings.length > 0
      ) {
        timelineDays.push({
          key: d,
          label: formatDay(d),
          points: dayPoints,
          meetings: dayMeetings
        });
      }
    }
  }
  const headspace = timelineDays.reduce(
    (sum, day) => sum + dayTotal(day, rule),
    0
  );
  const changeCount = summaries.reduce((sum, s) => sum + s.changeCount, 0);
  const looseEnds = findLooseEnds(
    summaries,
    [...workDay.items.values()],
    workDay.identity
  );

  const canStoreMeetings = quick.parentId !== null;
  const importFile = async (file: File | undefined) => {
    if (!file) {
      return;
    }
    const imported = parseIcs(await file.text());
    if (!imported) {
      setImportError(`No timed meeting found in ${file.name}.`);
      return;
    }
    setImportError(null);
    const match = matchingMeeting(meetings.meetings, imported);
    if (match) {
      setPendingImport({ imported, match });
      return;
    }
    draftImport(imported);
  };
  const draftImport = (imported: ImportedMeeting) => {
    const { schedule } = imported;
    setDraft({
      prefix: newPrefix,
      name: imported.name,
      schedule,
      date: schedule.kind === 'once' ? schedule.date : schedule.from,
      joinUrl: imported.joinUrl,
      joinDetails: imported.joinDetails
    });
  };
  const hasFiles = (event: DragEvent) =>
    event.dataTransfer.types.includes('Files');
  const afterMeetingChange = (ok: boolean) => {
    if (ok) {
      setDraft(null);
      void quick.reload();
    }
  };

  const assignedTo = workDay.settings?.assignedTo.trim() ?? '';
  const subject = assignedTo === '' ? 'you' : assignedTo;

  const rowFor = (id: number, note?: string, followUp = false) => {
    const item = workDay.items.get(id);
    if (!item) {
      return null;
    }
    return (
      <div key={id} className={classes.entry}>
        <WorkItemRow
          item={toWorkItem(item)}
          showState
          showParentDetails={false}
          linkExternal
        />
        {note && <span className={classes.note}>{note}</span>}
        {followUp && quick.parentId !== null && (
          <Button
            className={classes.followUp}
            onClick={() => {
              quick.draftFollowUp(item.title, item.url);
            }}
            description="Draft a quick task to follow this up. It is not linked to the item; edit the title and create it below"
          >
            ✎ Follow up
          </Button>
        )}
      </div>
    );
  };

  const replyRow = (reply: Reply, canHide = true) => (
    <div
      key={reply.key}
      role="listitem"
      className={reply.mention ? classes.mentionRow : classes.replyRow}
    >
      <a href={reply.url} target="_blank" rel="noreferrer">
        {reply.title}
      </a>
      <span className={classes.note}>
        {reply.lastAuthor} · {timeAgo(reply.lastAt, now)}
        {reply.excerpt && ` · ${reply.excerpt}`}
      </span>
      <span className={classes.replyActions}>
        {quick.parentId !== null && (
          <Button
            onClick={() => {
              quick.draftFollowUp(reply.title, reply.url);
            }}
            description="Draft a quick task to follow this up. It is not linked to the thread; edit the title and create it below"
          >
            ✎ Follow up
          </Button>
        )}
        {canHide && (
          <Button
            onClick={() => {
              void replies.markSeen(reply);
            }}
            description="Hide this thread until somebody writes in it again"
          >
            ✓ Seen
          </Button>
        )}
      </span>
    </div>
  );

  return (
    <div
      className={classes.wrap}
      onDragOver={(event) => {
        if (canStoreMeetings && hasFiles(event)) {
          event.preventDefault();
        }
      }}
      onDrop={(event) => {
        if (canStoreMeetings && hasFiles(event)) {
          event.preventDefault();
          void importFile(event.dataTransfer.files[0]);
        }
      }}
    >
      <div className={classes.body}>
        <div className={classes.content}>
          <header className={classes.header}>
            <Button
              onClick={workDay.back}
              disabled={workDay.isLoading}
              description={
                workDay.isToday
                  ? 'Your last working day'
                  : 'The working day before this one'
              }
            >
              ← Back
            </Button>
            <div className={classes.heading}>
              {workDay.day ? (
                <>
                  <h1 className={classes.title}>
                    {workDay.isToday
                      ? `Today, ${formatDay(workDay.day)}`
                      : lastChangeDay && lastChangeDay !== workDay.day
                        ? `${formatDay(workDay.day)} – ${formatDay(lastChangeDay)}`
                        : formatDay(workDay.day)}
                    {isRefreshing && (
                      <span
                        className={classes.pending}
                        role="status"
                        title="Fetching today's data; what is shown stays usable"
                      >
                        ⟳ updating…
                      </span>
                    )}
                  </h1>
                  <p className={classes.context}>
                    {plural(changeCount, 'change', 'changes')} across{' '}
                    {plural(summaries.length, 'item', 'items')} by {subject} ·{' '}
                    {formatMinutes(headspace)} of headspace
                    {pullRequests.isLoading && ' (reading pull requests…)'} · a
                    working day has at least {workDay.minChanges} changes
                  </p>
                </>
              ) : workDay.emptyWindow ? (
                <>
                  <h1 className={classes.title}>No working day found</h1>
                  <p className={classes.context}>
                    No day with at least {workDay.minChanges} changes by{' '}
                    {subject} between {formatDay(workDay.emptyWindow.from)} and{' '}
                    {formatDay(workDay.emptyWindow.to)}. Back searches the 15
                    days before.
                  </p>
                </>
              ) : (
                <h1 className={classes.title}>
                  {workDay.isLoading
                    ? 'Looking for your last working day…'
                    : ''}
                </h1>
              )}
              {workDay.error && (
                <p className={classes.error}>{workDay.error}</p>
              )}
              {pullRequests.error && (
                <p className={classes.error}>{pullRequests.error}</p>
              )}
            </div>
            <Button
              onClick={workDay.forward}
              disabled={workDay.isLoading || !workDay.canGoForward}
              description="The working day after this one"
            >
              Forward →
            </Button>
          </header>

          {timelineDays.length > 0 && (
            <HeadspaceTimeline
              days={timelineDays}
              rule={rule}
              mode={mode}
              onModeChange={setMode}
              onDraw={
                canStoreMeetings
                  ? (_key, interval) => {
                      setDraft(draftFor(interval, newPrefix));
                    }
                  : undefined
              }
              colorOf={(prefix) => colorFor(prefixes, prefix)}
              onSelectMeeting={(occurrence) => {
                setDraft({
                  meeting: occurrence.meeting,
                  prefix: occurrence.meeting.prefix,
                  name: occurrence.meeting.name,
                  joinUrl: occurrence.meeting.joinUrl,
                  schedule: occurrence.meeting.schedule,
                  date: occurrence.date
                });
              }}
            />
          )}
          <div className={classes.meetingBar}>
            {canStoreMeetings ? (
              <>
                <span className={classes.note}>
                  Drag across a day to draw a time box, or drop a meeting’s .ics
                  file; click one to edit it.
                </span>
                {workDay.day && !draft && (
                  <Button
                    onClick={() => {
                      setDraft(
                        draftFor(
                          defaultMeeting(workDay.day ?? '', rule),
                          newPrefix
                        )
                      );
                    }}
                    description="Add a time box on the working day without drawing it"
                  >
                    + Time box
                  </Button>
                )}
                {!draft && (
                  <Button
                    onClick={() => {
                      fileInputRef.current?.click();
                    }}
                    description="Fill in a time box from a meeting's calendar file (.ics); dropping one on the page does the same"
                  >
                    Import .ics
                  </Button>
                )}
                <input
                  ref={fileInputRef}
                  className={classes.hidden}
                  type="file"
                  accept=".ics,text/calendar"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(event) => {
                    void importFile(event.target.files?.[0]);
                    event.target.value = '';
                  }}
                />
              </>
            ) : (
              <span className={classes.note}>
                Set a quick-task parent in Settings to keep time boxes.
              </span>
            )}
            {meetings.unreadable > 0 && (
              <span className={classes.note}>
                {plural(
                  meetings.unreadable,
                  'time-box task has',
                  'time-box tasks have'
                )}{' '}
                a time line that could not be read.
              </span>
            )}
            {importError && (
              <span className={classes.error}>{importError}</span>
            )}
            {pendingImport && (
              <span className={classes.importChoice} role="group">
                “{pendingImport.imported.name}” looks like{' '}
                {pendingImport.match.prefix
                  ? `${pendingImport.match.prefix}: `
                  : ''}
                {pendingImport.match.name}, already logged. Is it an update?
                <Button
                  disabled={meetings.isBusy}
                  onClick={() => {
                    const { imported, match } = pendingImport;
                    setPendingImport(null);
                    void meetings.updateFromImport(match, imported);
                  }}
                  description="Give the logged meeting this invite's time, repeat and name, and its Teams link if it has none"
                >
                  Update it
                </Button>
                <Button
                  onClick={() => {
                    const { imported } = pendingImport;
                    setPendingImport(null);
                    draftImport(imported);
                  }}
                  description="Log it as a meeting of its own"
                >
                  New meeting
                </Button>
                <Button
                  onClick={() => {
                    setPendingImport(null);
                  }}
                >
                  Cancel
                </Button>
              </span>
            )}
            {meetings.error && (
              <span className={classes.error}>{meetings.error}</span>
            )}
          </div>
          {draft && (
            <MeetingForm
              key={`${String(draft.meeting?.id ?? 'new')}-${draft.date}-${draft.schedule.start}-${String(formVersion)}`}
              draft={freshDraft(draft, meetings.meetings)}
              onRefresh={() => {
                void meetings.reload().then(() => {
                  setFormVersion((version) => version + 1);
                });
              }}
              prefixes={prefixes.map((p) => p.prefix)}
              isBusy={meetings.isBusy}
              onCreate={(prefix, name, schedule) => {
                void meetings
                  .create(
                    prefix,
                    name,
                    schedule,
                    draft.joinUrl ?? null,
                    draft.joinDetails ?? ''
                  )
                  .then(afterMeetingChange);
              }}
              lines={meetings.meetings.filter(
                (m) => m.id === draft.meeting?.id
              )}
              onSaveTask={(meeting, prefix, name, edits, added) => {
                void meetings
                  .saveTask(meeting, prefix, name, edits, added)
                  .then(afterMeetingChange);
              }}
              onSkip={(meeting, schedule) => {
                void meetings
                  .save(meeting, meeting.prefix, meeting.name, schedule)
                  .then(afterMeetingChange);
              }}
              onRemoveTask={(meeting) => {
                void meetings.removeTask(meeting).then(afterMeetingChange);
              }}
              onClose={() => {
                setDraft(null);
              }}
            />
          )}

          <main className={classes.columns}>
            <section
              className={clsx(
                classes.column,
                classes.doneCell,
                selectedTaskId === null && classes.fullColumn
              )}
              aria-label="What was done"
            >
              <DayNotes
                tasks={dayNotes.tasks}
                dates={spanDates}
                today={today}
                error={dayNotes.error}
                isBusy={dayNotes.isBusy}
                onAdd={dayNotes.addEntry}
              />
              <h2 className={classes.sectionTitle}>What was done</h2>
              <div role="list">
                {summaries.map((summary) =>
                  rowFor(summary.id, summary.actions.join(', '))
                )}
              </div>
              <PullRequestGroup
                title="Your PRs"
                items={pullRequests.items.filter((pr) => pr.ownedByMe)}
                mode={mode}
              />
              <PullRequestGroup
                title="Reviewed"
                items={pullRequests.items.filter((pr) => !pr.ownedByMe)}
                mode={mode}
              />
            </section>

            <section
              className={clsx(classes.column, classes.looseCell)}
              aria-label="Loose ends"
            >
              <h2 className={classes.sectionTitle}>Loose ends</h2>
              {replies.error && (
                <p className={classes.error}>{replies.error}</p>
              )}
              {replies.isLoading && (
                <p className={classes.note}>Reading recent threads…</p>
              )}
              <LooseEndGroup title="Mentioned you, no answer yet">
                {replies.mentions.map((reply) => replyRow(reply))}
              </LooseEndGroup>
              <LooseEndGroup title="Replied to you (last 14 days)">
                {replies.replies.map((reply) => replyRow(reply))}
              </LooseEndGroup>
              {workDay.isToday && (
                <LooseEndGroup title="Open PR threads you are in">
                  {replies.openThreads.map((reply) => replyRow(reply, false))}
                </LooseEndGroup>
              )}
              <LooseEndGroup title="Still in the state you moved them to">
                {looseEnds.stillInState.map((id) =>
                  rowFor(id, undefined, true)
                )}
              </LooseEndGroup>
              <LooseEndGroup title="Created with no parent">
                {looseEnds.createdWithoutParent.map((id) =>
                  rowFor(id, undefined, true)
                )}
              </LooseEndGroup>
              <LooseEndGroup title="Handed over">
                {looseEnds.handedOver.map((id) =>
                  rowFor(id, workDay.items.get(id)?.assignedTo, true)
                )}
              </LooseEndGroup>
            </section>
            {/* Shown only with a task selected; closing it gives the left
                column back to what was done. */}
            {selectedTaskId !== null && (
              <section
                className={clsx(classes.column, classes.taskCell)}
                aria-label="Selected quick task"
              >
                <div className={classes.cardHeader}>
                  <h2 className={classes.sectionTitle}>Selected quick task</h2>
                  <Button
                    variant="quiet"
                    size="compact"
                    icon="✕"
                    description="Close"
                    onClick={() => setSelectedTaskId(null)}
                  />
                </div>
                <QuickTaskDetailsCard task={selectedTask} />
              </section>
            )}
            <section
              className={clsx(classes.column, classes.quickCell)}
              aria-label="Quick tasks"
            >
              <h2 className={classes.sectionTitle}>Quick tasks</h2>
              {quick.error && <p className={classes.error}>{quick.error}</p>}
              {quick.noteUrl && (
                <p className={classes.draftLink}>
                  Description will link to {quick.noteUrl}{' '}
                  <Button
                    onClick={quick.dropNoteUrl}
                    description="Create the task without this link"
                  >
                    ✕
                  </Button>
                </p>
              )}
              <QuickTaskList
                items={quick.items}
                pinnedIds={quick.pinnedIds}
                parentId={quick.parentId}
                title={quick.title}
                isActionDisabled={quick.isBusy}
                linkExternal
                onTitleChange={quick.setTitle}
                onCreate={quick.onCreate}
                // There is no page behind this window to name a task after, so
                // an empty title creates nothing rather than "Last working day".
                onCreateFromPage={() => Promise.resolve()}
                canCreateFromPage={quick.parentId !== null}
                onTogglePin={quick.onTogglePin}
                archiveId={quick.archiveId}
                onArchive={quick.onArchive}
                selectedId={selectedTaskId}
                onSelect={setSelectedTaskId}
              />
            </section>
          </main>
        </div>
        <PanelDock />
      </div>
      <StatusBar />
    </div>
  );
}

function LooseEndGroup({
  title,
  children
}: {
  title: string;
  children: React.ReactNode[];
}) {
  const rows = children.filter(Boolean);
  if (rows.length === 0) {
    return null;
  }
  return (
    <div className={classes.group}>
      <h3 className={classes.groupTitle}>{title}</h3>
      <div role="list">{rows}</div>
    </div>
  );
}

function PullRequestGroup({
  title,
  items,
  mode
}: {
  title: string;
  items: PullRequestDayItem[];
  mode: OwnPullRequestMode;
}) {
  if (items.length === 0) {
    return null;
  }
  return (
    <div className={classes.prGroup}>
      <h3 className={classes.groupTitle}>{title}</h3>
      <div role="list">
        {items.map((pr) => (
          <div key={pr.id} role="listitem" className={classes.entry}>
            <a
              className={classes.prLink}
              href={pr.url}
              target="_blank"
              rel="noreferrer"
            >
              PR {pr.id}: {pr.title}
            </a>
            <span className={classes.note}>{pullRequestNote(pr, mode)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
