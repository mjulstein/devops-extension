[root](../../README.md) / [src](../README.md) / workday

# Last working day

A dashboard window, opened by typing `!` alone in the favorites search, that
shows what you did on your last working day and what that day left open.

A **working day** is a local-time day with at least N of your own work-item
changes (Settings → **Insights**, default 3), so weekends, vacations and the
odd stray comment fall away by themselves. A day runs from 06:00 to 06:00, so
work after midnight counts with the evening before (`DAY_START_HOUR` in
`src/devops/workDay.ts`). The dashboard opens on **today**, fetched fresh
and never recorded as empty since it is still changing; meanwhile the search
for the last working day starts at yesterday and covers 15 days. Asking
for the dashboard again with `!` while it is open refetches today's lists
(`useTodayRefresh.ts`); older days keep what was loaded, and a page left open
past the day's start reloads onto the new today. So does `!` pressed within
2 seconds of the window taking focus, which also puts today on screen. While
that fetch runs, what is shown stays usable and the heading reads **⟳
updating…**. **← Back**
and **Forward →** step between today and the working days, and Back past the
last one searches the 15 days before. A working day takes the
quiet days after it along, up to the next working day or yesterday, so a few
changes on a weekend show with the Friday before; the heading names the range
only as far as there were changes. Quiet days inside a stretch already
recorded as empty were never fetched, so they are not joined. A 15-day window that held
no working day is remembered in `chrome.storage.local` under
`workDayEmptyRanges`, keyed on user and N, and never searched again.

"You" is the `assignedTo` setting, or the signed-in user when it is empty.

## Files

- `WorkDayApp.tsx` + `WorkDayApp.module.css` — the page: heading, the day's
  items on the left, loose ends top right and quick tasks bottom right, in a
  2×2 grid that fills the window: the page never scrolls, each card does.
  Clicking a quick task opens **Selected quick task** bottom left; its ✕
  closes it and gives the whole left column back to the day's items.
- `QuickTaskDetailsCard.tsx` + `useQuickTaskDetails.ts` — the selected quick
  task: a state select (In Progress / Done / Removed) at the top and its
  description, edited in place and saved as HTML, mentions stripped
  (`src/devops/quickTaskDetails.ts`, `FETCH_QUICK_TASK_DETAILS`,
  `SAVE_QUICK_TASK_DESCRIPTION`, `SET_QUICK_TASK_STATE`). The editor starts
  from what `RichText` draws, so nothing is injected. Shown, a bare http(s)
  address is a link too (`RichText`'s `linkify`, `linkify.ts`).
- `headspace.ts` — the headspace rule, pure and source-blind: each point
  holds a window (±7.5 min by default), touching windows merge into blocks,
  a block under the minimum (30 min) is widened to it, and the blocks sum to
  the day's headspace. Also the overlap steps behind the stacked bars.
  Settings → **Insights** holds the two minutes and the core hours.
- `HeadspaceTimeline.tsx` + `HeadspaceTimeline.module.css` — (today's row carries a **V** at the current time, redrawn each minute) the strip above
  the columns: a row per day with stepped bars (overlap count, coloured by
  source) over a band of blocks and the total at the end; a day expands into
  a lane per source. Every row is the same fixed 24 hours from 06:00 on one bar
  scale, with the core hours (08–16 by default) framed in the same place, so
  days compare as you step and can later be stacked into a week. Dragging
  across a day's row draws a time box (snapped to 15 minutes); clicking one
  opens it. A time box whose prefix has a colour is drawn in it.
- `usePullRequestDay.ts` — the user's PR activity across the days on screen
  (`FETCH_WORK_DAY_PULL_REQUESTS`, calls in
  [`src/devops/pullRequestDay.ts`](../devops/pullRequestDay.ts)): comments,
  PRs opened, and in commits mode the user's commits on their own PRs. A
  past span is fetched once per page load for each mode, so switching back
  and forth reads it from memory; a reload starts over.
- `pullRequestPoints.ts` — turns that into timeline points: comments on
  others' PRs are **Reviews**, always; the user's own PRs are **Your PRs**,
  as opened + comments or as commits, never both. Also the row notes for the
  **Your PRs** and **Reviewed** groups under What was done.
- `meetings.ts` — time boxes, pure: the readable description lines a
  time-box task carries, one per session, with any label and an optional
  trailing note on a one-off (`Meeting: 2026-12-01 09:00–10:00 · note`, or
  `Meeting: 09:00–09:15 · Daily from … until … · skip …`), adding, replacing
  and removing a line in place, its repeats (Daily on weekdays, Weekly,
  Every 2 weeks), which occurrences count on a day (a repeating one only on a
  day with other activity, never on a skipped date), and the Teams new-meeting
  link. A meeting counts for exactly its length, merged with what it touches.
- `icsImport.ts` — a meeting read from an `.ics` file, pure: subject, start
  and end (UTC converted to local, a named zone taken as local), a daily,
  weekly or fortnightly repeat with its end and cancelled dates (anything
  else comes in as a one-off), and the Teams join link (from the Teams
  property, either description, the location or the url) with its meeting ID
  and passcode, kept together in the task's join block. An invite with the
  same link, or else the same name, as a logged meeting (`matchingMeeting`)
  asks first: **Update it** gives that meeting the invite's time, repeat and
  name, and its link if it has none; **New meeting** opens the form as usual. Dropping a file on
  the dashboard or **Import .ics** opens the form filled in; **Create**
  writes it, with the join link as a description block.
- `PanelDock.tsx` — the side panel docked along the dashboard's right edge,
  opened and closed from the button on its rail: the real panel page in a
  frame, as in the panel's pop-out window, loaded on first open and kept after.
  Whether it is open is browser-local `workDayPanelDocked`. Ctrl+P toggles it
  too; the dashboard's keys pressed inside the frame are passed up to the
  dashboard.
- `browsingWindowLinks.ts` — the dashboard is never navigated away from: every
  web link on it, and in the docked panel's frame, and every Join, Open item and
  Open in Teams, opens as a new tab of the last focused normal window, through
  the service worker's `OPEN_STARRED_PAGE`.
- `MeetingForm.tsx` + `TimeLinesList.tsx` — the time-box form. New: type,
  name and time; repeat and **Open in Teams** only for a meeting (type
  `Meeting`, or a Teams link). Saved: type and name over every time line of
  the task, the clicked one marked, each editable or removable, **+ Add line**
  for another session, an editable note on each one-off line, **↻ Refresh**
  to fetch the task again after an outside change, and the total; a meeting's repeat applies to the line
  clicked and **Skip** shows only on a repeating one. **Open item** on every
  saved one, **Join** when the task holds a Teams link (`l/meetup-join` or
  `/meet/`); a `Meeting` with no Teams link offers **Open in Outlook**,
  Outlook on the web's calendar on that day (`outlookDayUrl`; the invite
  carries no id Outlook can open the event by); **Remove** sets the whole task to Removed.
- `dashboardKeys.ts` — keys that mean something only on the dashboard: Ctrl+P
  for the docked panel, and Ctrl+. for the favorites drawn over the dashboard
  rather than in a window. Ctrl+. is the extension's own command, which the
  browser takes before the page, so the service worker passes it on
  (`SHOW_FAVORITES_HERE`) when the dashboard is the window in front, and opens
  the palette window as usual otherwise. A page picked there opens in a new
  tab of the browsing window, never in the dashboard's own.
- `extensionReload.ts` + `StatusBar.tsx` — the 32 px bar along the bottom of
  the dashboard: when the extension last loaded (the service worker notes it in
  session storage, which the browser clears on every load), the build sha, and
  **⟳ Reload extension**. That button and Ctrl+Shift+R reload the whole
  extension rather than the page, so a fresh build is picked up. The page only
  asks (`RELOAD_AND_REOPEN`); the service worker leaves a note in storage,
  closes the dashboard and waits for it to be gone, reloads, and reopens it on
  its next start, so no closing window is mistaken for the one to raise.
- `DayNotes.tsx` + `useDayNotes.ts` + `dayEntries.ts` + `RichText.tsx` — the
  day notes: each day's `Day: <date>` task read-only (summary and comments),
  and on today a quick entry written as a comment, the task created when there
  is none. Reading is `src/devops/dayTasks.ts`. Azure DevOps HTML is rebuilt
  as React elements from a few allowed tags and http(s) links only.
- `meetingNotes.ts` — meeting notes, pure: the meetings starting in a span
  (type `Meeting` or a Teams link), the comment's HTML, and the tasks read as
  session lines (`meetingsOfTasks`, shared with `useMeetings`). The window is
  in [`src/meetingNotes`](../meetingNotes/README.md).
- `timeBoxPrefixes.ts` — a time box's type is its title prefix (before the
  first colon); the `timeBoxPrefixes` setting gives each a colour, and
  prefixes used in titles but not listed are suggested.
- `useMeetings.ts` — time-box tasks under the quick-task parent and archive
  (tag `meeting`, any state but Removed), one time box per readable line, and
  create / save / remove through
  `CREATE_QUICK_TASK`, `UPDATE_MEETING` and `REMOVE_MEETING` (calls in
  [`src/devops/meetingTasks.ts`](../devops/meetingTasks.ts)).
- `MeetingForm.tsx` + `MeetingForm.module.css` — the form a drawn or clicked
  time box opens: type, name, date, start, end, repeat, until; Create or
  Save, Skip this day, Remove (the line, or the task when it is its only one),
  **Join** when the task or invite has a Teams join link, and **Open in
  Teams**, which only opens Teams' own form.
- `useOwnPullRequestMode.ts` — the timeline's _opened + comments / commits_
  switch, remembered browser-locally (`workDayOwnPullRequestMode`).
- `useReplies.ts` — the **Mentioned you** / **Replied to you** groups: threads
  from the last 14 days, independent of Back / Forward, read through
  `FETCH_WORK_DAY_REPLIES`. **✓ Seen** is browser-local (`workDayRepliesSeen`)
  and lasts until a newer message. On today, **Open PR threads you are in**:
  every active or pending PR thread the user wrote in (`openThreadOf`), from
  the same thread reads, with no **✓ Seen**, gone only once resolved or
  deleted. Automated notes (a build service author, or a PR's "Mentioned in"
  and "Completing Pull Request" notes, even in the user's name) are neither
  the user's word nor a reply (`isAutomated`). Logic in
  [`src/devops/replies.ts`](../devops/replies.ts), calls in
  [`src/devops/repliesApi.ts`](../devops/repliesApi.ts).
- `useWorkDay.ts` — loading, the window search and Back / Forward.
- `useQuickTasksFeed.ts` — feeds the side panel's own `QuickTaskList`
  unchanged, through the same messages and pinned ids as the panel. The
  bookmark mirror stays the panel's job. Each loose end carries **✎ Follow
  up**, which only drafts: it fills the title box with `Follow up: <title>` and
  keeps the item's url to write into the new task's description as a plain
  hyperlink. Nothing is created until you press create, and the task is never
  related to or mentions the item.

The pure logic (day keys, windows, change summaries, loose ends) lives in
[`src/devops/workDay.ts`](../devops/workDay.ts) and the calls in
[`src/devops/workDayApi.ts`](../devops/workDayApi.ts).
