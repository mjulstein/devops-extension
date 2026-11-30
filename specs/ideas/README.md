[root](../../README.md) / [specs](../README.md) / ideas

# Ideas

This directory is the incubator for new features before they become promoted specs.

## Files in this directory

Keep ideas in Markdown only. Prefer one file per concept.

- [`separate-open-closed-work-item-results.md`](./separate-open-closed-work-item-results.md) — explores stronger open/closed result typing and future independent refresh behavior for the Work items tab.
- [`centered-favorites-palette.md`](./centered-favorites-palette.md) — opening favorites as a centred dialog with its own focused search: an overlay injected into Azure DevOps pages, falling back to the side-panel menu everywhere else.
- [`shared-theme-with-azure-devops.md`](./shared-theme-with-azure-devops.md) — a switch in the panel that toggles Azure DevOps's own dark/light setting, with the panel following it instead of keeping a second preference.
- [`last-working-day-dashboard.md`](./last-working-day-dashboard.md) — a dashboard window, opened with `!`, showing the last day with real activity, its loose ends, and room for quick tasks.
- [`headspace-timeline.md`](./headspace-timeline.md) — a timeline of the day on the dashboard: each activity holds ±7.5 minutes of headspace, merged into blocks of at least 30, with stacked bars for how much went on at once.
- [`provider-port-and-reconnect-generalization.md`](./provider-port-and-reconnect-generalization.md) — deferred follow-ups from the PAT redesign: a generic `RECONNECT` capability and provider-contributed settings UI toward the ADR-0001 provider port.

## Rules

- Treat idea files as exploratory notes, not committed implementation scope.
- Capture value, rough user flow, open questions, and promotion criteria.
- Promote an idea into `specs/###-feature-name/` only when scope and acceptance are clear enough to plan.
- Link deferred follow-up work back here when a promoted spec intentionally leaves ideas for later.

