import { useMemo } from 'react';
import { useRouter } from '../app/router';
import { useSession, useStore } from '../app/store';
import { Cover } from '../components/Cover';
import { EmptyState } from '../components/common';
import { Screen } from '../components/Screen';
import { ScoreBadge } from '../components/Score';
import { plural, yearOf } from '../domain/format';
import {
  EMPTY_FILTERS,
  SORT_LABELS,
  UNRATED_FILTERS,
  filterGames,
  sortGames,
  unratedLabel,
  usedPlatforms,
  type SortKey,
  type UnratedFilter,
} from '../domain/list';
import { averageScore, scoreOf } from '../domain/ratings';
import { GAME_STATUSES, STATUS_LABELS, type Game, type GameStatus, type Session } from '../domain/types';
import { haptic } from '../telegram/webapp';
import { RootTabs } from './RootTabs';

function GameCard({ game, session, onOpen }: { game: Game; session: Session; onOpen: () => void }) {
  const year = yearOf(game.finishedAt);
  return (
    <li>
      <button type="button" className="game-card" onClick={onOpen}>
        <Cover game={game} variant="thumb" />
        <div className="game-card-body">
          <div className="game-card-title">{game.title}</div>
          <div className="game-card-meta">
            {game.platform} · {game.status !== 'planned' && <>{year ?? 'без даты'} · </>}
            <span className={`status status-${game.status}`}>{STATUS_LABELS[game.status]}</span>
          </div>
          <div className="game-card-scores">
            <span className="score-cell">
              <span className="score-label">Я</span>
              <ScoreBadge score={scoreOf(game, session.me.id)} size="sm" />
            </span>
            <span className="score-cell">
              <span className="score-label">{session.partner.name}</span>
              <ScoreBadge score={scoreOf(game, session.partner.id)} size="sm" />
            </span>
            <span className="score-cell score-cell-avg">
              <span className="score-label">Средняя</span>
              <ScoreBadge score={averageScore(game)} average size="sm" />
            </span>
          </div>
        </div>
      </button>
    </li>
  );
}

export function GamesList() {
  const { games, sort, setSort, filters, setFilters } = useStore();
  const session = useSession();
  const { push } = useRouter();

  const platforms = useMemo(() => usedPlatforms(games), [games]);
  const visible = useMemo(
    () => sortGames(filterGames(games, filters, session), sort, session),
    [games, filters, sort, session],
  );
  const filtered =
    filters.query !== '' || filters.platform !== null || filters.status !== null || filters.unrated !== null;

  return (
    <Screen
      title={<RootTabs current="list" />}
      mainButton={{
        text: 'Добавить игру',
        onClick: () => {
          haptic.tap();
          push({ name: 'form', id: null });
        },
      }}
    >
      {games.length > 0 && (
        <div className="toolbar">
          <input
            type="search"
            className="input"
            placeholder="Поиск по названию"
            value={filters.query}
            onChange={(e) => setFilters({ ...filters, query: e.target.value })}
            enterKeyHint="search"
          />
          <div className="toolbar-row">
            <select
              className="select"
              aria-label="Сортировка"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
            >
              {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
                <option key={k} value={k}>
                  {k === 'partner' ? `По оценке: ${session.partner.name}` : SORT_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="toolbar-row">
            <select
              className="select"
              aria-label="Платформа"
              value={filters.platform ?? ''}
              onChange={(e) => setFilters({ ...filters, platform: e.target.value || null })}
            >
              <option value="">Все платформы</option>
              {platforms.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <select
              className="select"
              aria-label="Статус"
              value={filters.status ?? ''}
              onChange={(e) =>
                setFilters({ ...filters, status: (e.target.value || null) as GameStatus | null })
              }
            >
              <option value="">Все статусы</option>
              {GAME_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </div>
          <div className="toolbar-row">
            <select
              className="select"
              aria-label="Оценки"
              value={filters.unrated ?? ''}
              onChange={(e) =>
                setFilters({ ...filters, unrated: (e.target.value || null) as UnratedFilter | null })
              }
            >
              <option value="">Любые оценки</option>
              {UNRATED_FILTERS.map((f) => (
                <option key={f} value={f}>
                  {unratedLabel(f, session)}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {games.length === 0 ? (
        <EmptyState icon="🎮" title="Пока нет ни одной игры">
          Нажмите «Добавить игру», чтобы начать список.
        </EmptyState>
      ) : visible.length === 0 ? (
        <EmptyState icon="🔍" title="Ничего не найдено">
          <button type="button" className="btn btn-secondary" onClick={() => setFilters(EMPTY_FILTERS)}>
            Сбросить фильтры
          </button>
        </EmptyState>
      ) : (
        <>
          <p className="list-count hint">
            {filtered ? `${visible.length} из ${games.length}` : visible.length}{' '}
            {plural(filtered ? games.length : visible.length, ['игра', 'игры', 'игр'])}
          </p>
          <ul className="game-list">
            {visible.map((g) => (
              <GameCard
                key={g.id}
                game={g}
                session={session}
                onOpen={() => push({ name: 'game', id: g.id })}
              />
            ))}
          </ul>
        </>
      )}
    </Screen>
  );
}
