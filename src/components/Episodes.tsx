import { useState } from 'react';
import { useSession, useStore } from '../app/store';
import { errorMessage } from '../data/errors';
import { currentSeason, episodesAverage, episodeScore } from '../domain/episodes';
import type { Game } from '../domain/types';
import { LIMITS } from '../domain/validate';
import { alertDialog, confirmDialog, haptic } from '../telegram/webapp';
import { FieldError, Section } from './common';
import { ScoreBadge, ScoreInput } from './Score';

/** Optional scores of single episodes. They are saved at once and do not change the overall score. */
export function Episodes({ game }: { game: Game }) {
  const { setSeasons, rateEpisode } = useStore();
  const { me, others } = useSession();
  const [chosen, setChosen] = useState(() => currentSeason(game, me.id));
  const [episode, setEpisode] = useState<number | null>(null);
  /** The season whose number of episodes is being typed; one after the last is a new season. */
  const [editing, setEditing] = useState<number | null>(null);
  const [count, setCount] = useState('');
  const [countError, setCountError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const total = game.seasons.length;
  // Somebody else may have removed the last season.
  const season = Math.min(chosen, total);
  const episodes = game.seasons[season - 1] ?? 0;
  const open = episode !== null && episode <= episodes ? episode : null;
  const people = [me, ...others];

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    try {
      await action();
      return true;
    } catch (e) {
      haptic.error();
      await alertDialog(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function edit(target: number) {
    setEditing(target);
    setCount(String(game.seasons[target - 1] ?? ''));
    setCountError(undefined);
  }

  async function saveCount(target: number) {
    const n = Number(count.trim());
    if (!Number.isInteger(n) || n < 1 || n > LIMITS.episodes) {
      setCountError(`Введите число от 1 до ${LIMITS.episodes}`);
      return;
    }
    const seasons = [...game.seasons];
    seasons[target - 1] = n;
    if (!(await run(() => setSeasons(game.id, seasons)))) return;
    haptic.success();
    setEditing(null);
    setChosen(target);
    setEpisode(null);
  }

  async function removeSeason() {
    haptic.warning();
    if (!(await confirmDialog(`Убрать сезон ${total}? Оценки его серий скроются у всех. Если добавить сезон снова, они вернутся.`)))
      return;
    if (await run(() => setSeasons(game.id, game.seasons.slice(0, -1)))) setEpisode(null);
  }

  return (
    <Section title="Серии">
      {total === 0 && editing === null && (
        <p className="hint about-text">По желанию можно оценить каждую серию. На общую оценку это не влияет.</p>
      )}

      {total > 0 && (
        <>
          <div className="avg-row">
            <span>Средняя по сериям</span>
            <ScoreBadge score={episodesAverage(game)} average size="lg" />
          </div>
          <div className="episode-people">
            {people.map((m) => (
              <span key={m.id} className="episode-person">
                <span className="hint">{m.id === me.id ? 'Я' : m.name}</span>
                <ScoreBadge score={episodesAverage(game, { userId: m.id })} average size="sm" />
              </span>
            ))}
          </div>

          <div className="season-head">
            {total > 1 ? (
              <select
                className="select"
                aria-label="Сезон"
                value={season}
                onChange={(e) => {
                  haptic.select();
                  setChosen(Number(e.target.value));
                  setEpisode(null);
                  setEditing(null);
                }}
              >
                {game.seasons.map((_, i) => (
                  <option key={i} value={i + 1}>
                    Сезон {i + 1}
                  </option>
                ))}
              </select>
            ) : (
              <span className="rating-name">Сезон 1</span>
            )}
            <ScoreBadge score={episodesAverage(game, { season })} average />
          </div>

          <div className="episode-grid">
            {Array.from({ length: episodes }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                className={`episode${open === n ? ' selected' : ''}`}
                aria-label={`Серия ${n}`}
                aria-pressed={open === n}
                onClick={() => {
                  haptic.select();
                  setEpisode(open === n ? null : n);
                }}
              >
                <span className="hint">{n}</span>
                <ScoreBadge score={episodeScore(game, me.id, season, n)} size="sm" />
              </button>
            ))}
          </div>

          {open === null ? (
            <p className="hint footnote">Под номером серии ваша оценка. Нажмите на серию, чтобы оценить.</p>
          ) : (
            <div className="episode-editor">
              <div className="rating-name">Серия {open}: моя оценка</div>
              <ScoreInput
                value={episodeScore(game, me.id, season, open)}
                disabled={busy}
                onChange={(score) => void run(() => rateEpisode(game.id, season, open, score))}
              />
              <div className="episode-people">
                {others.map((m) => (
                  <span key={m.id} className="episode-person">
                    <span className="hint">{m.name}</span>
                    <ScoreBadge score={episodeScore(game, m.id, season, open)} size="sm" />
                  </span>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {editing !== null ? (
        <form
          className="season-form"
          onSubmit={(e) => {
            e.preventDefault();
            void saveCount(editing);
          }}
        >
          <label className="field">
            <span className="field-label">Сколько серий в сезоне {editing}</span>
            <input
              className="input"
              inputMode="numeric"
              autoFocus
              placeholder="Например, 10"
              value={count}
              disabled={busy}
              onChange={(e) => {
                setCount(e.target.value);
                setCountError(undefined);
              }}
            />
            <FieldError message={countError} />
          </label>
          <div className="group-card-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              Сохранить
            </button>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setEditing(null)}>
              Отмена
            </button>
          </div>
        </form>
      ) : (
        <div className="season-actions">
          {total < LIMITS.seasons && (
            <button type="button" className="btn btn-secondary btn-block" disabled={busy} onClick={() => edit(total + 1)}>
              Добавить сезон
            </button>
          )}
          {total > 0 && (
            <div className="season-links">
              <button type="button" className="group-rename" disabled={busy} onClick={() => edit(season)}>
                Изменить число серий
              </button>
              {season === total && (
                <button type="button" className="group-rename danger" disabled={busy} onClick={() => void removeSeason()}>
                  Убрать сезон
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </Section>
  );
}
