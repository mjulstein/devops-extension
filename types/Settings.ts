export interface Settings {
  organization: string;
  project: string;
  assignedTo: string;
  todoStates: string[];
  /**
   * Work item that quick tasks are parented to — a personal catch-all for small
   * jobs that do not belong to real planned work. Stored as text so the field
   * can be empty; empty disables the quick-task button.
   */
  quickTaskParentId: string;
  /**
   * Work item that finished quick tasks are moved under, to keep the Quick list
   * to what is still live. Empty hides the archive action.
   */
  quickTaskArchiveId: string;
  /**
   * How many days a tab may go untouched before the deduplicate button's
   * right-click offers to close it. Stored as text so the field can be cleared,
   * which is how the default is asked for.
   */
  staleTabDays: string;
  /**
   * Bookmarks folder that favorites are mirrored into, so they also appear in
   * omnibox autocomplete. Empty disables the mirror — the name is the user's to
   * choose and is never assumed.
   */
  bookmarkFolderName: string;
  /**
   * How many of the user's changes a day needs before the last-working-day
   * dashboard counts it as a working day. Stored as text so it can be cleared,
   * which asks for the default.
   */
  workDayMinChanges: string;
  /**
   * The headspace timeline's rule, as text so a cleared field asks for the
   * default: the window each activity holds (minutes), the shortest block
   * (minutes), and the core hours framed on every row (clock hours).
   */
  headspaceWindowMinutes: string;
  headspaceMinBlockMinutes: string;
  headspaceCoreFrom: string;
  headspaceCoreTo: string;
  /** Time-box title prefixes and their colours on the timeline. */
  timeBoxPrefixes: TimeBoxPrefix[];
  /**
   * Colour tokens overridden per theme, keyed by custom-property name without
   * the leading dashes. Absent tokens fall through to the defaults in
   * `src/theme.css`, so this holds only what the user actually changed rather
   * than a full copy of the palette that would silently freeze against it.
   */
  themeOverrides: ThemeOverrides;
}

export interface TimeBoxPrefix {
  prefix: string;
  /** `#rrggbb`, or empty for the default time-box colour. */
  color: string;
}

export interface ThemeOverrides {
  light: Record<string, string>;
  dark: Record<string, string>;
}

