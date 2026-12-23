import {
  frameWidth,
  isInPlace,
  leftEdgeBounds,
  TABS_WINDOW_WIDTH
} from './leftEdge';

describe('frameWidth', () => {
  it('is the invisible border on one side', () => {
    expect(frameWidth(376, 360, 1)).toBe(8);
  });

  it('is nothing where the window has no border', () => {
    expect(frameWidth(360, 360, 1)).toBe(0);
  });

  it('is not misled by page zoom', () => {
    expect(frameWidth(376, 288, 1.25)).toBe(8);
  });

  it('never exceeds a plausible border', () => {
    expect(frameWidth(900, 360, 1)).toBe(12);
    expect(frameWidth(300, 360, 1)).toBe(0);
  });
});

describe('leftEdgeBounds', () => {
  it('fills the height of the work area at the left edge', () => {
    expect(leftEdgeBounds({ left: 0, top: 0, height: 1040 }, 0)).toEqual({
      left: 0,
      top: 0,
      width: TABS_WINDOW_WIDTH,
      height: 1040
    });
  });

  it('pushes the invisible border off the screen', () => {
    expect(leftEdgeBounds({ left: 0, top: 0, height: 1040 }, 8)).toEqual({
      left: -8,
      top: 0,
      width: TABS_WINDOW_WIDTH + 16,
      height: 1048
    });
  });

  it('uses the edge of the screen it is on, not of the first one', () => {
    expect(
      leftEdgeBounds({ left: 1920, top: 30, height: 1000 }, 0)
    ).toMatchObject({ left: 1920, top: 30 });
  });
});

describe('isInPlace', () => {
  const target = { left: 0, top: 0, width: 360, height: 1040 };

  it('forgives rounding on a scaled display', () => {
    expect(isInPlace({ ...target, left: 1, height: 1038 }, target)).toBe(true);
  });

  it('notices a window that was moved, resized or not measured', () => {
    expect(isInPlace({ ...target, left: 40 }, target)).toBe(false);
    expect(isInPlace({ ...target, width: 500 }, target)).toBe(false);
    expect(isInPlace({}, target)).toBe(false);
  });
});
