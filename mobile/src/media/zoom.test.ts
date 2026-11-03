import { clampView, doubleTap, FITTED, fitted, MAX_ZOOM, zoomAbout } from './zoom';

const frame = { width: 400, height: 800 };

describe('fitted', () => {
  it('fits a wide photo to the width and a tall one to the height', () => {
    expect(fitted(frame, 2)).toEqual({ width: 400, height: 200 });
    expect(fitted(frame, 0.25)).toEqual({ width: 200, height: 800 });
  });

  it('fills the frame when the shape is not known', () => {
    expect(fitted(frame, null)).toEqual(frame);
  });
});

describe('clampView', () => {
  const photo = fitted(frame, 1); // 400 × 400

  it('keeps the scale between the whole photo and the maximum', () => {
    expect(clampView({ scale: 0.5, x: 0, y: 0 }, frame, photo).scale).toBe(1);
    expect(clampView({ scale: 9, x: 0, y: 0 }, frame, photo).scale).toBe(MAX_ZOOM);
  });

  it('stops an edge at the frame, and centres an axis that still fits', () => {
    // At 2×, the photo is 800 × 800: 200 to spare each side across, none up and down.
    expect(clampView({ scale: 2, x: 500, y: 300 }, frame, photo)).toEqual({ scale: 2, x: 200, y: 0 });
    expect(clampView({ scale: 2, x: -500, y: -300 }, frame, photo)).toEqual({ scale: 2, x: -200, y: -0 });
  });
});

describe('zoomAbout', () => {
  it('keeps the point under the fingers where it was', () => {
    const at = { x: 100, y: -50 };
    const view = zoomAbout(FITTED, at, at, 3);
    // The photo point under `at` before (at itself, at scale 1) is still under `at`.
    expect(view.x + 3 * at.x).toBeCloseTo(at.x);
    expect(view.y + 3 * at.y).toBeCloseTo(at.y);
  });

  it('follows the fingers when they move while pinching', () => {
    const view = zoomAbout(FITTED, { x: 0, y: 0 }, { x: 30, y: 40 }, 2);
    expect(view).toEqual({ scale: 2, x: 30, y: 40 });
  });
});

describe('doubleTap', () => {
  const photo = fitted(frame, 0.5); // 400 × 800, fills the frame

  it('zooms in on the tapped point', () => {
    const view = doubleTap(FITTED, { x: 50, y: 100 }, frame, photo);
    expect(view.scale).toBe(2.5);
    expect(view.x).toBeCloseTo(-75);
    expect(view.y).toBeCloseTo(-150);
  });

  it('goes back to the whole photo when already zoomed', () => {
    expect(doubleTap({ scale: 2, x: 10, y: 10 }, { x: 0, y: 0 }, frame, photo)).toBe(FITTED);
  });
});
