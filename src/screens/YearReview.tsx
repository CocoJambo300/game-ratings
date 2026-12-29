import { Fragment, useMemo } from 'react';
import { useRouter } from '../app/router';
import { useSession, useStore } from '../app/store';
import { EmptyState, Section } from '../components/common';
import { Cover } from '../components/Cover';
import { Screen } from '../components/Screen';
import { ScoreBadge } from '../components/Score';
import { formatAverage, formatHours } from '../domain/format';
import { itemsOf, SECTION_TEXT, SECTIONS, type Section as SectionKey } from '../domain/sections';
import type { Game } from '../domain/types';
import { computeYear, summaryYears } from '../domain/year';

const MONTHS = [
  'январь',
  'февраль',
  'март',
  'апрель',
  'май',
  'июнь',
  'июль',
  'август',
  'сентябрь',
  'октябрь',
  'ноябрь',
  'декабрь',
];

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="fact">
      <span className="hint">{label}</span>
      <span className="fact-value">{value}</span>
    </div>
  );
}

function SectionReview({ section, items, year }: { section: SectionKey; items: Game[]; year: number }) {
  const session = useSession();
  const { push } = useRouter();
  const text = SECTION_TEXT[section];
  const s = useMemo(() => computeYear(items, year, session), [items, year, session]);
  if (s.completed + s.dropped === 0) return null;

  const best = s.top[0];
  const clash = s.biggestDisagreement;
  return (
    <Section title={`${text.icon} ${text.tab}`}>
      <div className="year-count">
        {s.completed} <span className="hint">{text.completedLabel}</span>
      </div>

      {best && (
        <button type="button" className="year-best" onClick={() => push({ name: 'game', id: best.game.id })}>
          <Cover game={best.game} variant="thumb" />
          <span className="year-best-body">
            <span className="hint">🏆 Лучшее за год</span>
            <span className="year-best-title">{best.game.title}</span>
          </span>
          <ScoreBadge score={best.average} average />
        </button>
      )}

      {s.top.length > 1 && (
        <ol className="rank-list" start={2}>
          {s.top.slice(1).map(({ game, average }, i) => (
            <li key={game.id}>
              <button type="button" className="rank-row" onClick={() => push({ name: 'game', id: game.id })}>
                <span className="rank-pos">{i + 2}</span>
                <span className="rank-title">{game.title}</span>
                <ScoreBadge score={average} average size="sm" />
              </button>
            </li>
          ))}
        </ol>
      )}

      {clash && (
        <button type="button" className="year-clash" onClick={() => push({ name: 'game', id: clash.game.id })}>
          <span className="hint">⚡ Главный спор года</span>
          <span className="year-best-title">{clash.game.title}</span>
          <span className="versus">
            {clash.sides.map(({ member, score }) => (
              <Fragment key={member.id}>
                <span className="hint">{member.id === session.me.id ? 'я' : member.name}</span>{' '}
                <ScoreBadge score={score} size="sm" />
              </Fragment>
            ))}
          </span>
        </button>
      )}

      <div className="facts">
        {s.averages.map(
          ({ member, average }) =>
            average !== null && (
              <Fact
                key={member.id}
                label={member.id === session.me.id ? 'Моя средняя' : `Средняя: ${member.name}`}
                value={formatAverage(average)}
              />
            ),
        )}
        {s.allScored > 0 && <Fact label="Оценки совпали" value={`${s.sameScore} из ${s.allScored}`} />}
        {s.hours > 0 && <Fact label="Всего часов" value={formatHours(s.hours)} />}
        {s.busiestMonth && (
          <Fact label="Самый активный месяц" value={`${MONTHS[s.busiestMonth.month]} (${s.busiestMonth.count})`} />
        )}
        {s.dropped > 0 && <Fact label="Брошено" value={String(s.dropped)} />}
      </div>
    </Section>
  );
}

/** «Итоги года»: games and cinema on one screen. */
export function YearReview({ year }: { year: number }) {
  const { games } = useStore();
  const { back, replace } = useRouter();
  const years = useMemo(() => summaryYears(games), [games]);
  const bySection = useMemo(() => SECTIONS.map((s) => ({ section: s, items: itemsOf(games, s) })), [games]);

  return (
    <Screen title={`Итоги ${year} года`} onBack={back}>
      {years.length > 1 && (
        <div className="toolbar">
          <select
            className="select"
            aria-label="Год"
            value={year}
            onChange={(e) => replace({ name: 'year', year: Number(e.target.value) })}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      )}
      {years.includes(year) ? (
        bySection.map(({ section, items }) => (
          <SectionReview key={section} section={section} items={items} year={year} />
        ))
      ) : (
        <EmptyState icon="🗓️" title="За этот год ничего нет" />
      )}
    </Screen>
  );
}
