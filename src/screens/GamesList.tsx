import { useMemo } from 'react';
import { useRouter } from '../app/router';
import { useSession, useStore } from '../app/store';
import { Cover } from '../components/Cover';
import { GroupSwitcher } from '../components/GroupSwitcher';
import { EmptyState } from '../components/common';
import { Screen } from '../components/Screen';
import { ScoreBadge } from '../components/Score';
import { plural, yearOf } from '../domain/format';
import {
  EMPTY_FILTERS,
  filterGames,
  sortGames,
  sortOptions,
  unratedOptions,
  usedPlatforms,
  type ListFilters,
  type SortKey,
  type UnratedFilter,
} from '../domain/list';
import { averageScore, scoreOf } from '../domain/ratings';
import { CINEMA_KINDS, itemsOf, KIND_LABELS, SECTION_TEXT, statusLabel, type Section } from '../domain/sections';
import { GAME_STATUSES, type Game, type GameStatus, type ItemKind, type Session } from '../domain/types';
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
            {[
              game.kind === 'game' ? '' : KIND_LABELS[game.kind],
              game.platform,
              game.status === 'planned' ? '' : String(year ?? 'без даты'),
            ]
              .filter(Boolean)
              .join(' · ')}{' '}
            ·{' '}
            <span className={`status status-${game.status}`}>{statusLabel(game)}</span>
          </div>
          <div className="game-card-scores">
            <span className="score-cell">
              <span className="score-label">Я</span>
              <ScoreBadge score={scoreOf(game, session.me.id)} size="sm" />
            </span>
            {session.others.map((m) => (
              <span key={m.id} className="score-cell">
                <span className="score-label">{m.name}</span>
                <ScoreBadge score={scoreOf(game, m.id)} size="sm" />
              </span>
            ))}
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

export function GamesList({ section }: { section: Section }) {
  const { access, games: allGames, sort: savedSort, setSort, filters: allFilters, setFilters: setSectionFilters } = useStore();
  const text = SECTION_TEXT[section];
  const games = useMemo(() => itemsOf(allGames, section), [allGames, section]);
  const filters = allFilters[section];
  const setFilters = (next: ListFilters) => setSectionFilters(section, next);
  const plannedCount = games.filter((g) => g.status === 'planned').length;
  const session = useSession();
  const { push } = useRouter();
  const sorts = sortOptions(session, text.sortFinished);
  const sort = sorts.some((o) => o.key === savedSort) ? savedSort : 'finished';

  const platforms = useMemo(
    () => (section === 'cinema' ? text.defaultPlatforms : usedPlatforms(games)),
    [games, section, text],
  );
  const visible = useMemo(
    () => sortGames(filterGames(games, filters, session), sort, session),
    [games, filters, sort, session],
  );
  const filtered =
    filters.query !== '' ||
    filters.kind !== null ||
    filters.platform !== null || filters.status !== null || filters.unrated !== null;

  return (
    <Screen
      title={<RootTabs current={section} />}
      mainButton={{
        text: text.addButton,
        onClick: () => {
          haptic.tap();
          push({ name: 'form', id: null, section });
        },
      }}
    >
      {access && <GroupSwitcher groups={access.groups} current={access.groupId} />}
      {plannedCount > 0 && (
        <button
          type="button"
          className="btn btn-secondary btn-block year-link"
          onClick={() => {
            haptic.tap();
            push({ name: 'pick', section });
          }}
        >
          🎲 {text.pickTitle}
        </button>
      )}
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
              {sorts.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
            {section === 'cinema' && (
              <select
                className="select"
                aria-label="Фильмы или сериалы"
                value={filters.kind ?? ''}
                onChange={(e) => setFilters({ ...filters, kind: (e.target.value || null) as ItemKind | null })}
              >
                <option value="">Фильмы и сериалы</option>
                {CINEMA_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k === 'movie' ? 'Только фильмы' : 'Только сериалы'}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="toolbar-row">
            <select
              className="select"
              aria-label={text.platformLabel}
              value={filters.platform ?? ''}
              onChange={(e) => setFilters({ ...filters, platform: e.target.value || null })}
            >
              <option value="">{text.allPlatforms}</option>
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
                  {text.statusLabels[s]}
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
              {unratedOptions(session).map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {games.length === 0 ? (
        <EmptyState icon={text.icon} title={text.emptyTitle}>
          {text.emptyHint}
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
            {plural(filtered ? games.length : visible.length, text.forms)}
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
