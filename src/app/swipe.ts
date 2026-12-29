/** Pixels a finger moves before it is clear whether it scrolls or swipes. */
const SLOP = 6;
/** A shorter move switches only when it is fast. */
const DISTANCE = 0.2;
const FLICK_MIN = 20;
const FLICK_SPEED = 0.3; // px per ms

/** 'x' — a swipe between screens, 'y' — ordinary scrolling, null — too early to say. */
export function swipeAxis(dx: number, dy: number): 'x' | 'y' | null {
  if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return null;
  return Math.abs(dx) > Math.abs(dy) * 1.3 ? 'x' : 'y';
}

/** How far the screen follows the finger: past the first and the last one it resists. */
export function dragOffset(dx: number, index: number, count: number): number {
  const edge = dx > 0 ? index === 0 : index === count - 1;
  return edge ? dx / 4 : dx;
}

/** Time for the old screen to leave at the speed of the finger, within limits that look smooth. */
export function exitDuration(distance: number, speed: number): number {
  return Math.min(180, Math.max(90, Math.abs(distance) / Math.max(0.1, Math.abs(speed))));
}

/** Index of the screen to end up on. `speed` is signed like `dx`: a move to the left opens the next one. */
export function swipeTarget(dx: number, speed: number, width: number, index: number, count: number): number {
  const flick = Math.abs(dx) > FLICK_MIN && Math.abs(speed) > FLICK_SPEED && Math.sign(speed) === Math.sign(dx);
  // Pulled back at the end: the person has changed their mind.
  const returning = Math.abs(speed) > FLICK_SPEED && Math.sign(speed) !== Math.sign(dx);
  if (returning || (!flick && Math.abs(dx) < width * DISTANCE)) return index;
  return Math.min(count - 1, Math.max(0, index + (dx < 0 ? 1 : -1)));
}
