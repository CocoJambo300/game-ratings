import { useCallback, useEffect, useState } from 'react';
import { useRouter } from '../app/router';
import { useStore } from '../app/store';
import { ErrorView, Section, Spinner } from '../components/common';
import { Screen } from '../components/Screen';
import { errorMessage } from '../data/errors';
import { summarize, type GroupStats } from '../domain/admin';
import { formatDate } from '../domain/format';

/** For the owner of the app only (the server checks it): how many groups there are and how much they use. */
export function Admin() {
  const { back } = useRouter();
  const { getAdminStats } = useStore();
  const [groups, setGroups] = useState<GroupStats[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    getAdminStats().then(setGroups, (e: unknown) => setError(errorMessage(e)));
  }, [getAdminStats]);
  useEffect(load, [load]);

  if (error) {
    return (
      <Screen title="Админ-панель" onBack={back}>
        <ErrorView message={error} onRetry={load} />
      </Screen>
    );
  }
  if (!groups) {
    return (
      <Screen title="Админ-панель" onBack={back}>
        <Spinner />
      </Screen>
    );
  }

  const total = summarize(groups);
  const tiles: [number, string][] = [
    [total.groups, 'групп'],
    [total.waiting, 'ждут участников'],
    [total.records, 'карточек'],
    [total.covers, 'загруженных обложек'],
  ];
  return (
    <Screen title="Админ-панель" onBack={back}>
      <div className="tiles">
        {tiles.map(([value, label]) => (
          <div key={label} className="tile">
            <div className="tile-value">{value}</div>
            <div className="tile-label">{label}</div>
          </div>
        ))}
      </div>
      <Section title="Все списки">
        <ul className="rank-list">
          {groups.map((g) => (
            <li key={g.id} className="admin-group">
              <div className="admin-group-head">
                <span>{g.members.join(', ') || 'Без участников'}</span>
                <span>{g.games + g.cinema}</span>
              </div>
              <div className="hint">
                {[
                  `игры: ${g.games}`,
                  `кино: ${g.cinema}`,
                  `обложки: ${g.covers}`,
                  g.stars > 0 ? `⭐ ${g.stars}` : '',
                  g.members.length < 2 ? 'ждёт участников' : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
              <div className="hint">
                {g.home ? 'ваш список' : `с ${formatDate(g.createdAt)}`}
                {g.lastActivity && ` · последняя правка ${formatDate(g.lastActivity)}`}
              </div>
            </li>
          ))}
        </ul>
      </Section>
    </Screen>
  );
}
