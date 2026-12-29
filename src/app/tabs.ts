import type { Section } from '../domain/sections';
import type { Route } from './router';

export type Tab = Section | 'stats' | 'settings';

/** Root screens from left to right, as in the header. */
export function tabOrder(sections: readonly Section[]): Tab[] {
  return [...sections, 'stats', 'settings'];
}

/** The tab a root screen belongs to; null for screens opened on top of it. */
export function tabOf(route: Route): Tab | null {
  if (route.name === 'list') return route.section;
  return route.name === 'stats' || route.name === 'settings' ? route.name : null;
}

/** Statistics open for the section the person came from. */
export function routeOf(tab: Tab, from: Route, sections: readonly Section[]): Route {
  if (tab === 'settings') return { name: 'settings' };
  if (tab === 'stats') return { name: 'stats', section: 'section' in from ? from.section : sections[0] };
  return { name: 'list', section: tab };
}
