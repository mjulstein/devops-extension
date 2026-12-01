[root](../../README.md) / [specs](../README.md) / [ideas](./README.md) / headspace-timeline

# Headspace timeline

## Value

The [last working day dashboard](./last-working-day-dashboard.md) says *what* was done.
It does not say how much of the day it took. Activity in Azure DevOps leaves timestamps,
and each one stands for a stretch of attention around it: reading before, settling after.
Turning those points into blocks on a timeline shows how long the day really was, where
the gaps were, and when many things were going on at once.

## Cost rule

- Every activity holds **±7.5 minutes** of headspace (a 15-minute window).
- Windows that overlap or touch merge into one **block**.
- A block shorter than **30 minutes** is widened to 30, centred on its middle, and blocks
  that then overlap merge again. A lone activity costs 30 minutes; adding a second one
  close by never makes the block shorter.
- A day's **headspace** is the sum of its blocks.

The defaults are a personal estimate, not a research result. They lean on *attention
residue* (Leroy, 2009: attention stays partly on the previous task after switching) and
Gloria Mark's interruption studies (on the order of 20+ minutes to get back to an
interrupted task). All three numbers are settings.

## Activity sources

First iteration, three sources, each its own colour and lane:

- **Work items**: the subject user's work item changes (already loaded by the dashboard).
- **Reviews**: the user's comments on pull requests somebody else opened. Always counted.
- **Your PRs**: pull requests the user opened, read one of two ways by a switch on the
  timeline (remembered per browser, default *opened*), never both:
  - *opened + comments*: when each was opened, plus the user's comments on it;
  - *commits*: the user's commits on it, at their **author date** (when the work was
    done, which a rebase does not move). Read with one `/commits` call per own PR, only
    in this mode.

Pull requests come from the same candidate set as the PRs tab (own + active + updated
since the day on screen), one threads call each; a PR opened after the day still brings
that day's commits. Resolved threads count too: work done is work done.

Later, in this order:

1. **Confluence**: page versions and comments by the user. A new Insights setting for site,
   email and a read-only *scoped* API token, entered at runtime and stored in
   `chrome.storage.local` only. Lives under `src/atlassian/`, not `src/devops/`, and asks
   for the site's host permission when the token is saved rather than at install.
2. **Commits outside pull requests** (pushed straight to a branch): searched per
   repository, so costly. Commits on the user's own PRs are already in (above).

The timeline is built from a plain list of `{ at, source }` points, so a new source only
adds points.

## Meetings

Meetings take headspace that leaves almost no Azure DevOps trace, so they show as gaps.
They are drawn by hand rather than read from a calendar: no Graph app registration, no
tenant consent, nothing to sign in to.

- **Draw** by dragging across a day's row; the selection snaps to 15 minutes. A form under
  the timeline holds name, start and end (editable to the minute), repeat and end date.
  **Create** writes the meeting; closing the form drops the drawing.
- **Stored as a quick task** under the quick-task parent, so it outlives the browser:
  title `Meeting: <name>`, tag `meeting`, and one readable line in the description:
  - one-off: `Meeting: 2026-12-01 09:00–10:00`
  - repeating: `Meeting: 09:00–09:15 · Daily from 2026-12-01 until 2027-06-30 · skip 2026-12-24`

  Times are local clock times, so a repeating meeting stays at 09:00 across daylight
  saving. The quick-task rules hold: no `#`/`!` before a number, no relation but the
  parent.
- **Repeats**: `Daily` (weekdays), `Weekly on Mon, Wed`, `Every 2 weeks on Tue`; start
  date, optional end date. Monthly and richer rules are out: draw those as one-offs.
- **Found** under the quick-task parent and its archive, in any state but Removed: an
  archived or done meeting still happened.
- **Counts** for exactly its length, merged with blocks it overlaps or touches; never
  padded or widened to the minimum block. Draw it longer to count time around it.
  A repeating occurrence counts only on a day with other activity of the user's (a day off
  has none, so it drops out by itself) and not on a skipped day; a one-off always counts.
- **Shown** as a box over the bars, and as a **Time boxes** lane when expanded.
- **Edit** by clicking a box: the same form with **Save**, **Skip this day** (repeating)
  and **Remove**, which sets the task to Removed (reversible; archive keeps meaning done).
  The Basic process has no Removed state for a Task, so Remove fails there.
- **Time-box types**: a meeting is one type of time box. The title prefix before the first
  colon is the type (`Meeting: …`, or any other). Settings → **Insights** lists prefixes,
  `Meeting` by default, each with a colour square (empty = the default colour) that marks
  its boxes on the timeline; prefixes found in time-box titles but not listed are offered
  as suggestions. The form picks the type for a new box.
- **Import** a meeting's calendar file (`.ics`) by dropping it on the dashboard or with
  **Import .ics**: the form opens filled in (subject, time, a daily/weekly/fortnightly
  repeat with end and cancelled dates, else a one-off) and nothing is written until
  **Create**. Times in UTC are converted; a named zone is taken as local, so a meeting
  booked in another zone comes out wrong. The Teams join link is kept as a description
  block, and the form shows **Join** for any box that has one.
- **Several sessions per task**: a task may carry several time lines, each its own box.
  Any label works (`Review: 2026-12-01 10:45–11:05`), and a one-off line may end in
  `· <note>`, kept on save. Remove on such a task removes only that line.
- **Open in Teams** in the form opens Teams' own new-meeting form with the name and time
  filled in (`teams.microsoft.com/l/meeting/new`), independent of the quick task: nothing
  is booked until it is sent in Teams, and recurrence is set there.

## Layout

On the dashboard, a strip above the two columns:

- One row per day on screen (a joined weekend gives each of its days a row).
- **A day runs 06:00 to 06:00**, everywhere on the dashboard (the list, the timeline and
  finding a working day), so late-night work counts with the evening it belongs to. The
  empty-window record is keyed on the day-start hour, so the switch from midnight days
  starts it afresh.
- Every row is the same fixed **24 hours from 06:00**, never stretched, with the **core
  hours** (08:00–16:00 by default) framed in the same place. Stepping Back and Forward
  shows the same area day after day, and rows can later be stacked into a week.
- **Collapsed** (default): general activity only. Stepped bars whose height is the number
  of overlapping windows at that moment, coloured by source, over a thin band marking the
  blocks; the day's total at the row's end.
- **Expanded**: one lane per source on the same axis, each with its own total. A lane is
  measured on its own, so the lanes can add up to more than the collapsed total, which
  counts overlapping work once.
- The heading gains the headspace total for everything on screen.
- **What was done** gains **Your PRs** and **Reviewed** groups below the work items.

## Settings

Insights region: window minutes (15), shortest block minutes (30), core hours start and
end (8, 16; inside the 06:00 day). Empty or unusable values fall back to the defaults.

## Deferred

- A page of its own over a week or more, one row per day with totals.
- Confluence and commits as sources (above).
- Linking a block to the rows it is made of.

## Open questions

- Whether the PR candidate read stays affordable when stepping weeks back.
- Whether the cost numbers match how the days felt; adjust the defaults after use.

## Status

First iteration implemented on the dashboard (see [`src/workday`](../../src/workday/README.md)):
work items, reviews and your PRs (opened + comments or commits), collapsed and expanded
rows, the heading total, the Your PRs / Reviewed groups and the four settings. Not yet compared against real days.

## Promotion criteria

Promote once the totals have been compared against a few remembered days.
