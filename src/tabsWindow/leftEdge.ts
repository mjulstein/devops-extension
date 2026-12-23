// Where the tabs window belongs: the left edge of its screen, top to bottom, at
// one width. Pure, so the arithmetic can be tested without a browser window.

/** The visible width of the window. */
export const TABS_WINDOW_WIDTH = 360;

export interface Bounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The part of a screen windows may use, so without the taskbar. */
export interface WorkArea {
  left: number;
  top: number;
  height: number;
}

/** No invisible border is wider than this; anything more is a misreading. */
const MAX_FRAME = 12;

/** Scaled displays round, so a pixel or two off is already in place. */
const TOLERANCE = 2;

/**
 * The window border on one side.
 *
 * Windows counts an invisible resize border as part of a window, so one placed
 * at 0 stands a few pixels clear of the edge. `innerWidth` shrinks as the page
 * is zoomed in and `outerWidth` does not, hence the zoom.
 */
export function frameWidth(
  outerWidth: number,
  innerWidth: number,
  zoom: number
): number {
  const frame = Math.round((outerWidth - innerWidth * zoom) / 2);
  return Math.min(MAX_FRAME, Math.max(0, frame));
}

/** The bounds that put the visible window flush left, from top to bottom. */
export function leftEdgeBounds(area: WorkArea, frame: number): Bounds {
  return {
    left: area.left - frame,
    top: area.top,
    width: TABS_WINDOW_WIDTH + 2 * frame,
    // The border is at the sides and the bottom, never the top.
    height: area.height + frame
  };
}

export function isInPlace(current: Partial<Bounds>, target: Bounds): boolean {
  return (['left', 'top', 'width', 'height'] as const).every(
    (key) => Math.abs((current[key] ?? Infinity) - target[key]) <= TOLERANCE
  );
}
