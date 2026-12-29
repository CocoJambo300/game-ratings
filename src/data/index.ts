import { inTelegram, tg } from '../telegram/webapp';
import type { Access } from '../domain/access';
import type { DataProvider } from './DataProvider';
import { MockProvider } from './MockProvider';
import { ServerlessProvider } from './ServerlessProvider';
import { SupabaseProvider } from './SupabaseProvider';

export type { DataProvider } from './DataProvider';

/**
 * Chooses the data provider:
 *  - inside Telegram, VITE_API_URL set   → SupabaseProvider (GitHub Pages + Supabase);
 *  - inside Telegram, served by tgcloud  → ServerlessProvider (Telegram Serverless);
 *  - in a plain browser                  → MockProvider with demo data. URL params:
 *    ?as=2 — act as the second member, ?denied=1 — "no access" screen,
 *    ?access=none|rejected|invite — steps before the list opens,
 *    ?members=5 — size of the group (reset the data after changing it),
 *    ?groups=2 — a second group to switch to,
 *    ?reset=1 — restore the demo data.
 */
export function createProvider(): DataProvider {
  const params = new URLSearchParams(window.location.search);
  const apiUrl = import.meta.env.VITE_API_URL as string | undefined;

  if (inTelegram && tg) {
    if (apiUrl) {
      return new SupabaseProvider({
        apiUrl,
        groupId: Number(params.get('group')) || undefined,
        initData: tg.initData,
        anonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || undefined,
      });
    }
    return new ServerlessProvider();
  }

  if (params.get('reset') === '1') MockProvider.reset();
  return new MockProvider({
    meId: params.get('as') === '2' ? 2 : 1,
    members: Number(params.get('members')) || undefined,
    secondGroup: params.get('groups') === '2',
    denied: params.get('denied') === '1',
    access: (['none', 'rejected', 'invite'] as Access['status'][]).find((s) => s === params.get('access')),
  });
}
