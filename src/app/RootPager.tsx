import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { haptic } from '../telegram/webapp';
import { useRouter } from './router';
import { useSections } from './store';
import { dragOffset, exitDuration, swipeAxis, swipeTarget } from './swipe';
import { routeOf, tabOf, tabOrder } from './tabs';

/** Android's own "back" gesture starts at the very edge of the screen. */
const SYSTEM_EDGE = 24;
const IN_MS = 300;
/** Starts at about the speed the old screen leaves with and slows down gently. */
const EASE_OUT = 'cubic-bezier(0.25, 0.6, 0.3, 1)';

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const at = (x: number) => `translate3d(${x}px, 0, 0)`;
/** The further from its place, the paler. */
const fade = (x: number) => String(1 - Math.min(0.5, Math.abs(x) / window.innerWidth));

/**
 * Swiping left and right between the root screens. The content follows the
 * finger; the header with the tabs stays. A tap on a tab gets the same slide-in.
 */
export function RootPager({ children }: { children: ReactNode }) {
  const { route, setRoot } = useRouter();
  const sections = useSections();
  const pager = useRef<HTMLDivElement>(null);
  const tabs = tabOrder(sections);
  const tab = tabOf(route);
  const index = tab === null ? -1 : tabs.indexOf(tab);
  // Listeners are set once and read the latest state from here.
  const state = useRef({ route, sections, setRoot, index });
  state.current = { route, sections, setRoot, index };

  /** The old screen on its way out. */
  const exit = useRef<Animation | null>(null);
  const previous = useRef(index);
  useLayoutEffect(() => {
    // Drops a swipe overtaken by a tap on a tab.
    exit.current?.cancel();
    exit.current = null;
    if (index === -1) return; // a screen on top: coming back from it is not a switch
    const from = previous.current;
    previous.current = index;
    const body = pager.current?.querySelector('.screen-body');
    if (from === index || !body || calm()) return;
    const start = Math.sign(index - from) * Math.min(120, window.innerWidth * 0.3);
    body.animate(
      [
        { transform: at(start), opacity: 0 },
        { transform: at(0), opacity: 1 },
      ],
      { duration: IN_MS, easing: EASE_OUT },
    );
  }, [index]);

  useEffect(() => {
    let body: HTMLElement | null = null;
    let axis: 'x' | 'y' | null = null;
    let startX = 0;
    let startY = 0;
    let x = 0;
    /** The latest positions of the finger, for its speed at the end. */
    let trail: { x: number; t: number }[] = [];

    const release = () => {
      if (body) {
        body.style.transform = '';
        body.style.opacity = '';
        body.style.willChange = '';
      }
      body = null;
      axis = null;
    };
    /** Back to its place from wherever the finger has left it. */
    const settle = () => {
      if (axis === 'x' && body && !calm())
        body.animate(
          [
            { transform: at(x), opacity: fade(x) },
            { transform: at(0), opacity: 1 },
          ],
          { duration: IN_MS, easing: EASE_OUT },
        );
      release();
    };

    const onStart = (e: TouchEvent) => {
      if (body) return settle(); // a second finger
      const touch = e.touches[0];
      const target = e.target as Element;
      if (exit.current || state.current.index === -1 || e.touches.length > 1) return;
      if (touch.clientX < SYSTEM_EDGE || touch.clientX > window.innerWidth - SYSTEM_EDGE) return;
      if (target.closest?.('input, textarea, select')) return;
      body = pager.current?.querySelector<HTMLElement>('.screen-body') ?? null;
      startX = touch.clientX;
      startY = touch.clientY;
      x = 0;
      trail = [{ x: startX, t: e.timeStamp }];
    };

    const onMove = (e: TouchEvent) => {
      if (!body) return;
      const touch = e.touches[0];
      if (axis === null) {
        axis = swipeAxis(touch.clientX - startX, touch.clientY - startY);
        if (axis === 'y') return release();
        if (axis === null) return;
        // The screen starts from under the finger instead of jumping to catch up with it.
        startX = touch.clientX;
        body.style.willChange = 'transform, opacity';
      }
      if (e.cancelable) e.preventDefault();
      x = dragOffset(touch.clientX - startX, state.current.index, tabOrder(state.current.sections).length);
      trail = [...trail.filter((p) => e.timeStamp - p.t < 100), { x: touch.clientX, t: e.timeStamp }];
      if (calm()) return;
      body.style.transform = at(x);
      body.style.opacity = fade(x);
    };

    const onEnd = (e: TouchEvent) => {
      if (!body) return;
      if (axis !== 'x') return release();
      const { route, sections, setRoot, index } = state.current;
      const order = tabOrder(sections);
      const dx = e.changedTouches[0].clientX - startX;
      const recent = trail.filter((p) => e.timeStamp - p.t < 100);
      const speed = recent.length > 1 ? (recent[recent.length - 1].x - recent[0].x) / Math.max(1, e.timeStamp - recent[0].t) : 0;
      const next = swipeTarget(dx, speed, window.innerWidth, index, order.length);
      if (next === index) return settle();

      haptic.select();
      const go = () => setRoot(routeOf(order[next], route, sections));
      if (calm()) {
        release();
        return go();
      }
      const out = Math.sign(dx) * Math.max(Math.abs(x) + 60, window.innerWidth * 0.5);
      // `forwards`: the old screen must not flash back before the new one is drawn.
      const animation = body.animate(
        [
          { transform: at(x), opacity: fade(x) },
          { transform: at(out), opacity: 0 },
        ],
        { duration: exitDuration(out - x, speed), easing: 'linear', fill: 'forwards' },
      );
      animation.onfinish = go;
      exit.current = animation;
      release();
    };

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', settle);
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', settle);
    };
  }, []);

  return (
    <div ref={pager} className="root-pager">
      {children}
    </div>
  );
}
