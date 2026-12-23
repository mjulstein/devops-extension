[root](../README.md) / src

# `src/`

This directory contains the extension runtime entry points, build-time manifest template, and the main source modules.

Keep this document shallow: describe the files that live directly in `src/` and link to child directory `README.md` files for deeper details.

## Files in this directory

- `content-script.ts` — generic runtime message bridge between extension UI requests and Azure DevOps-specific modules.
- `manifest.json` — Manifest V3 template copied into `dist/` during the build.
- `service-worker.ts` — background entry point that handles runtime messages, performs range-aware work-item fetches, and records last visited Azure DevOps context in `chrome.storage.local`.
- `sidepanel.html` — HTML shell for the side panel bundle; styling is emitted from the side panel entry's imported CSS modules.
- `sidepanel.tsx` — React entry point that renders `sidepanel/App.tsx` into `#app`.
- `bookmarks.html` + `bookmarks.tsx` — entry point for the bookmark manager page, rendering `bookmarks/BookmarksApp.tsx` into `#app`.
- `meetingnotes.html` + `meetingnotes.tsx` — entry point for the meeting notes window, rendering `meetingNotes/MeetingNotesApp.tsx`.
- `tabswindow.html` + `tabswindow.tsx` — entry point for the tabs window, rendering `tabsWindow/TabsWindowApp.tsx`.

## Subdirectories

- [`devops`](./devops/README.md) — Azure DevOps-specific DOM detection, URL/context parsing, REST calls, and work-item operations.
- [`bookmarks`](./bookmarks/README.md) — the extension's own bookmark manager page: a drag-and-drop organiser plus duplicate and empty-folder lists.
- [`workday`](./workday/README.md) — the last-working-day dashboard: what you did on your last real working day, what it left open, and your quick tasks.
- [`meetingNotes`](./meetingNotes/README.md) — the window for notes taken during a meeting, written to its task as a comment.
- [`tabsWindow`](./tabsWindow/README.md) — the Tabs tab in a window held at the left edge of the screen.
- [`favoritesPalette`](./favoritesPalette/README.md) — the centred favorites dialog the content script draws over an Azure DevOps page, inheriting that page's theme variables.
- [`sidepanel`](./sidepanel/README.md) — side panel state, storage helpers, navigation chrome, and runtime messaging helpers.


