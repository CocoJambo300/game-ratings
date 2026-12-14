import { inTelegram } from '../telegram/webapp';
import type { DataProvider } from './DataProvider';
import { MockProvider } from './MockProvider';
import { ServerlessProvider } from './ServerlessProvider';

export type { DataProvider } from './DataProvider';

/**
 * Chooses the data provider:
 *  - inside Telegram (init data present) → ServerlessProvider;
 *  - in a plain browser → MockProvider with demo data. URL params:
 *    ?as=2 — act as the second member, ?denied=1 — "no access" screen,
 *    ?reset=1 — restore the demo data.
 * A future SupabaseProvider (fallback plan) plugs in here and nowhere else.
 */
export function createProvider(): DataProvider {
  if (inTelegram) return new ServerlessProvider();

  const params = new URLSearchParams(window.location.search);
  if (params.get('reset') === '1') MockProvider.reset();
  return new MockProvider({
    meId: params.get('as') === '2' ? 2 : 1,
    denied: params.get('denied') === '1',
  });
}
