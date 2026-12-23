[root](../../README.md) / [src](../README.md) / tabsWindow

# Tabs window

The panel's **Tabs** tab in a window of its own, held at the left edge of the
screen from top to bottom at a fixed width.

The browser has one side panel and an extension cannot choose its side, so a
second column on the left has to be a window. It is a popup, which leaves only
the title bar of the browser's own UI.

**Ctrl+.** raises it, opening it if needed, and then moves focus to the
favorites search. With the dashboard in front it is raised the same way and the
dashboard takes focus back, since the search is drawn there.

## Files

- `leftEdge.ts` — the width, and the bounds for a given screen. Windows counts
  an invisible border as part of a window; it is pushed off the edge so the
  visible part is flush
- `useLeftEdge.ts` — applies them on load, on focus and whenever the window is
  moved or resized. It uses the screen the window is on, so dragging it to
  another one moves it to that one's left edge
- `TabsWindowApp.tsx` — the page: `TabsPane` from the side panel, following the
  settings, the theme and the group order as they change
