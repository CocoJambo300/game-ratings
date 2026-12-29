import { useCallback, useEffect, useState } from 'react';
import { useRouter } from '../app/router';
import { useStore } from '../app/store';
import { ErrorView, Spinner } from '../components/common';
import { Screen } from '../components/Screen';
import { errorMessage } from '../data/errors';
import { summarize, type GroupStats } from '../domain/admin';
import { formatDate, plural } from '../domain/format';

const RECORDS: [string, string, string] = ['карточка', 'карточки', 'карточек'];
/** Uploaded ones only. */
const COVERS: [string, string, string] = ['обложка', 'обложки', 'обложек'];

function Fact({ value, label }: { value: number; label: string }) {
  return (
    <div>
      <dd>{value}</dd>
      <dt>{label}</dt>
    </div>
  );
}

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
    [total.groups, plural(total.groups, ['группа', 'группы', 'групп'])],
    [total.waiting, plural(total.waiting, ['ждёт участников', 'ждут участников', 'ждут участников'])],
    [total.records, plural(total.records, RECORDS)],
    [total.covers, plural(total.covers, COVERS)],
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
      <h2 className="section-title">Все группы</h2>
      <ul className="admin-groups">
        {groups.map((g) => (
          <li key={g.id} className="admin-group">
            <div className="admin-group-name">{g.name}</div>
            <div className="hint">👥 {g.members.join(', ') || 'Без участников'}</div>
            <div className="hint">
              {g.home ? 'Ваша группа' : `Создана ${formatDate(g.createdAt)}`}
              {g.members.length < 2 && ' · ждёт участников'}
            </div>
            <dl className="admin-facts">
              <Fact value={g.games} label={plural(g.games, ['игра', 'игры', 'игр'])} />
              <Fact value={g.cinema} label="кино" />
              <Fact value={g.covers} label={plural(g.covers, COVERS)} />
              <Fact value={g.stars} label={plural(g.stars, ['звезда', 'звезды', 'звёзд'])} />
            </dl>
            {g.lastActivity && <div className="hint">Последняя правка: {formatDate(g.lastActivity)}</div>}
          </li>
        ))}
      </ul>
    </Screen>
  );
}
