// The arithmetic behind the full-screen photo viewer's pinch, pan and double-tap (PhotoViewer.tsx).
// Points are measured from the centre of the frame, because that is where a React Native scale
// transform pivots: with `[translateX, translateY, scale]`, a point p of the photo lands at
// `translate + scale * p`. Kept free of React so it can be tested on its own.

export const MAX_ZOOM = 4;
export const DOUBLE_TAP_ZOOM = 2.5;
/** While pinching, the photo may shrink this far below its fitted size; it springs back on release. */
export const MIN_PINCH = 0.8;

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type View = { scale: number; x: number; y: number };

export const FITTED: View = { scale: 1, x: 0, y: 0 };

/** The photo's size on screen at scale 1: the whole photo, fitted inside the frame. */
export function fitted(frame: Size, aspect: number | null): Size {
  if (!aspect) return frame;
  return aspect > frame.width / frame.height
    ? { width: frame.width, height: frame.width / aspect }
    : { width: frame.height * aspect, height: frame.height };
}

/** Scale within [1, MAX_ZOOM], and no edge of the photo pulled inside the frame where it could cover it. */
export function clampView(view: View, frame: Size, photo: Size): View {
  const scale = Math.min(MAX_ZOOM, Math.max(1, view.scale));
  const limitX = Math.max(0, (photo.width * scale - frame.width) / 2);
  const limitY = Math.max(0, (photo.height * scale - frame.height) / 2);
  return {
    scale,
    x: Math.min(limitX, Math.max(-limitX, view.x)),
    y: Math.min(limitY, Math.max(-limitY, view.y)),
  };
}

/** The view at `scale` that keeps the part of the photo that was under `from` now under `to`. */
export function zoomAbout(start: View, from: Point, to: Point, scale: number): View {
  const px = (from.x - start.x) / start.scale;
  const py = (from.y - start.y) / start.scale;
  return { scale, x: to.x - px * scale, y: to.y - py * scale };
}

/** Double-tap: zoom in on the tapped point, or back out to the whole photo if already zoomed. */
export function doubleTap(view: View, at: Point, frame: Size, photo: Size): View {
  if (view.scale > 1) return FITTED;
  return clampView(zoomAbout(view, at, at, DOUBLE_TAP_ZOOM), frame, photo);
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
