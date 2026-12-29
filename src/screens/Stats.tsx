import { Fragment, useMemo } from 'react';
import { useRouter } from '../app/router';
import { useSections, useSession, useStore } from '../app/store';
import { AddMember } from '../components/AddMember';
import { GroupSwitcher } from '../components/GroupSwitcher';
import { EmptyState, Section } from '../components/common';
import { Screen } from '../components/Screen';
import { Segmented } from '../components/Segmented';
import { ScoreBadge } from '../components/Score';
import { formatAverage, formatHours, plural } from '../domain/format';
import { computeStats } from '../domain/stats';
import { itemsOf, SECTION_TEXT, type Section as SectionKey } from '../domain/sections';
import { GAME_STATUSES } from '../domain/types';
import { summaryYears } from '../domain/year';
import { RootTabs } from './RootTabs';

/** «Итоги года» is hidden for now; the screen itself is kept. */
const SHOW_YEAR_REVIEW: boolean = false;

function Bars({ rows }: { rows: { label: string; count: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.label} className="bar-row">
          <span className="bar-label">{r.label}</span>
          <span className="bar-track">
            <span className="bar-fill" style={{ width: `${(r.count / max) * 100}%` }} />
          </span>
          <span className="bar-value">{r.count}</span>
        </li>
      ))}
    </ul>
  );
}

function Tile({ value, label }: { value: string; label: string }) {
  return (
    <div className="tile">
      <div className="tile-value">{value}</div>
      <div className="tile-label">{label}</div>
    </div>
  );
}

export function Stats({ section: asked }: { section: SectionKey }) {
  const sections = useSections();
  // The section may have been switched off in «О приложении» meanwhile.
  const section = sections.includes(asked) ? asked : sections[0];
  const { games: allGames, access } = useStore();
  const text = SECTION_TEXT[section];
  const games = useMemo(() => itemsOf(allGames, section), [allGames, section]);
  const lastYear = useMemo(() => summaryYears(allGames)[0], [allGames]);
  const session = useSession();
  const { push, replace } = useRouter();
  const s = useMemo(() => computeStats(games, session), [games, session]);

  return (
    <Screen title={<RootTabs current="stats" />}>
      {access && <GroupSwitcher groups={access.groups} current={access.groupId} />}
      {SHOW_YEAR_REVIEW && lastYear !== undefined && (
        <button
          type="button"
          className="btn btn-primary btn-block year-link"
          onClick={() => push({ name: 'year', year: lastYear })}
        >
          ✨ Итоги {lastYear} года
        </button>
      )}
      {sections.length > 1 && (
        <div className="year-link">
          <Segmented<SectionKey>
            ariaLabel="Статистика по разделу"
            options={sections.map((s) => ({ value: s, label: SECTION_TEXT[s].tab }))}
            value={section}
            onChange={(s) => replace({ name: 'stats', section: s })}
          />
        </div>
      )}
      {s.total === 0 ? (
        <EmptyState icon="📊" title={text.statsEmpty} />
      ) : (
        <>
          <div className="tiles">
            <Tile value={String(s.total)} label={plural(s.total, text.forms)} />
            {text.hoursLabel !== null && (
              <Tile value={s.totalHours > 0 ? formatHours(s.totalHours) : '—'} label={text.hoursLabel} />
            )}
            {s.averages.map(({ member, average, count }) => (
              <Tile
                key={member.id}
                value={formatAverage(average)}
                label={member.id === session.me.id ? `моя средняя (${count})` : `средняя: ${member.name} (${count})`}
              />
            ))}
          </div>

          <Section title="По годам">
            <Bars rows={s.byYear.map((y) => ({ label: y.year === null ? 'без даты' : String(y.year), count: y.count }))} />
          </Section>

          {s.top.length > 0 && (
            <Section title={text.topTitle}>
              <ol className="rank-list">
                {s.top.map(({ game, average }, i) => (
                  <li key={game.id}>
                    <button type="button" className="rank-row" onClick={() => push({ name: 'game', id: game.id })}>
                      <span className="rank-pos">{i + 1}</span>
                      <span className="rank-title">{game.title}</span>
                      <ScoreBadge score={average} average size="sm" />
                    </button>
                  </li>
                ))}
              </ol>
            </Section>
          )}

          <Section title="Где мы не сошлись">
            {s.disagreements.length === 0 ? (
              <p className="hint">Пока во всём согласны 🤝</p>
            ) : (
              <ul className="rank-list">
                {s.disagreements.map((d) => (
                  <li key={d.game.id}>
                    <button type="button" className="rank-row" onClick={() => push({ name: 'game', id: d.game.id })}>
                      <span className="rank-title">{d.game.title}</span>
                      <span className="versus">
                        {d.sides.map(({ member, score }) => (
                          <Fragment key={member.id}>
                            <span className="hint">{member.id === session.me.id ? 'я' : member.name}</span>{' '}
                            <ScoreBadge score={score} size="sm" />
                          </Fragment>
                        ))}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {s.byPlatform.length > 0 && (
            <Section title={text.platformStats}>
              <Bars rows={s.byPlatform.map((p) => ({ label: p.platform, count: p.count }))} />
            </Section>
          )}

          <Section title="Статусы">
            <Bars rows={GAME_STATUSES.map((st) => ({ label: text.statusLabels[st], count: s.byStatus[st] }))} />
          </Section>
        </>
      )}
      <AddMember />
      <button type="button" className="btn btn-secondary btn-block" onClick={() => push({ name: 'about' })}>
        О приложении
      </button>
      {access?.admin && (
        <button
          type="button"
          className="btn btn-secondary btn-block admin-link"
          onClick={() => push({ name: 'admin' })}
        >
          Админ-панель
        </button>
      )}
    </Screen>
  );
}
