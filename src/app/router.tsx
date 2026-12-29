import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Section } from '../domain/sections';

export type Route =
  | { name: 'list'; section: Section }
  | { name: 'stats'; section: Section }
  | { name: 'pick'; section: Section }
  | { name: 'year'; year: number }
  | { name: 'settings' }
  | { name: 'admin' }
  | { name: 'game'; id: number }
  /** `section` decides what a new item is; an existing one keeps its own. */
  | { name: 'form'; id: number | null; section: Section };

interface Entry {
  route: Route;
  /** Window scroll position saved when another screen was pushed on top. */
  scroll: number;
}

interface RouterValue {
  route: Route;
  /** 0 for a root screen (list / stats / settings). */
  depth: number;
  push(route: Route): void;
  back(): void;
  /** Replaces the top screen (e.g. "new game" form → the created game). */
  replace(route: Route): void;
  /** Replaces the whole stack (switching root tabs). */
  setRoot(route: Route): void;
}

const RouterContext = createContext<RouterValue | null>(null);

/** A tiny stack router: the app has a handful of screens and Telegram's BackButton drives "back". */
export function RouterProvider({ start, children }: { start: Section; children: ReactNode }) {
  const [stack, setStack] = useState<Entry[]>([{ route: { name: 'list', section: start }, scroll: 0 }]);
  const restoreTo = useRef<number | null>(null);

  const push = useCallback((route: Route) => {
    setStack((s) => {
      const copy = s.slice();
      copy[copy.length - 1] = { ...copy[copy.length - 1], scroll: window.scrollY };
      return [...copy, { route, scroll: 0 }];
    });
    restoreTo.current = 0;
  }, []);

  const back = useCallback(() => {
    setStack((s) => {
      if (s.length <= 1) return s;
      const next = s.slice(0, -1);
      restoreTo.current = next[next.length - 1].scroll;
      return next;
    });
  }, []);

  const replace = useCallback((route: Route) => {
    setStack((s) => [...s.slice(0, -1), { route, scroll: 0 }]);
    restoreTo.current = 0;
  }, []);

  const setRoot = useCallback((route: Route) => {
    setStack([{ route, scroll: 0 }]);
    restoreTo.current = 0;
  }, []);

  useLayoutEffect(() => {
    if (restoreTo.current !== null) {
      window.scrollTo(0, restoreTo.current);
      restoreTo.current = null;
    }
  }, [stack]);

  const value = useMemo<RouterValue>(
    () => ({
      route: stack[stack.length - 1].route,
      depth: stack.length - 1,
      push,
      back,
      replace,
      setRoot,
    }),
    [stack, push, back, replace, setRoot],
  );

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function useRouter(): RouterValue {
  const ctx = useContext(RouterContext);
  if (!ctx) throw new Error('useRouter outside RouterProvider');
  return ctx;
}
