import type { DataProvider } from './DataProvider';
import { MockProvider } from './MockProvider';

export type { DataProvider } from './DataProvider';

/**
 * Chooses the data provider.
 *  - outside Telegram (plain browser)  → MockProvider;
 *    URL params: ?as=2 — act as the second member, ?denied=1 — "no access" screen,
 *    ?reset=1 — restore the demo data.
 *  - inside Telegram → ServerlessProvider (stage 2).
 */
export function createProvider(): DataProvider {
  const params = new URLSearchParams(window.location.search);
  if (params.get('reset') === '1') MockProvider.reset();
  return new MockProvider({
    meId: params.get('as') === '2' ? 2 : 1,
    denied: params.get('denied') === '1',
  });
}
