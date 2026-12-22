import { useMemo } from 'react';
import { useRouter } from '../app/router';
import { useSession, useStore } from '../app/store';
import { EmptyState, Section } from '../components/common';
import { Screen } from '../components/Screen';
import { ScoreBadge } from '../components/Score';
import { formatAverage, formatHours, plural } from '../domain/format';
import { computeStats } from '../domain/stats';
import { GAME_STATUSES, STATUS_LABELS } from '../domain/types';
import { RootTabs } from './RootTabs';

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

export function Stats() {
  const { games } = useStore();
  const session = useSession();
  const { push } = useRouter();
  const s = useMemo(() => computeStats(games, session), [games, session]);

  return (
    <Screen title={<RootTabs current="stats" />}>
      {s.total === 0 ? (
        <EmptyState icon="📊" title="Статистика появится, когда добавите пройденные игры" />
      ) : (
        <>
          <div className="tiles">
            <Tile value={String(s.total)} label={plural(s.total, ['игра', 'игры', 'игр'])} />
            <Tile value={s.totalHours > 0 ? formatHours(s.totalHours) : '—'} label="наиграно" />
            <Tile value={formatAverage(s.myAverage)} label={`моя средняя (${s.myRatedCount})`} />
            <Tile
              value={formatAverage(s.partnerAverage)}
              label={`средняя: ${session.partner.name} (${s.partnerRatedCount})`}
            />
          </div>

          <Section title="По годам">
            <Bars rows={s.byYear.map((y) => ({ label: y.year === null ? 'без даты' : String(y.year), count: y.count }))} />
          </Section>

          {s.top.length > 0 && (
            <Section title="Топ игр">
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
                        <span className="hint">я</span> <ScoreBadge score={d.mine} size="sm" />
                        <span className="hint">{session.partner.name}</span> <ScoreBadge score={d.partner} size="sm" />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Платформы">
            <Bars rows={s.byPlatform.map((p) => ({ label: p.platform, count: p.count }))} />
          </Section>

          <Section title="Статусы">
            <Bars rows={GAME_STATUSES.map((st) => ({ label: STATUS_LABELS[st], count: s.byStatus[st] }))} />
          </Section>
        </>
      )}
    </Screen>
  );
}
