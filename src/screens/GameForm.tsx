import { useMemo, useRef, useState } from 'react';
import { useRouter } from '../app/router';
import { useSession, useStore } from '../app/store';
import { Cover } from '../components/Cover';
import { EmptyState, FieldError, Section } from '../components/common';
import { Screen } from '../components/Screen';
import { ScoreInput } from '../components/Score';
import { Segmented } from '../components/Segmented';
import { uploadedCovers } from '../domain/access';
import { errorMessage } from '../data/errors';
import { hoursToField, parseHours, todayIso } from '../domain/format';
import { knownPlatforms } from '../domain/list';
import { CINEMA_KINDS, itemsOf, KIND_LABELS, SECTION_TEXT, sectionOf, type Section as SectionKey } from '../domain/sections';
import { ratingOf } from '../domain/ratings';
import {
  GAME_STATUSES,
  type Game,
  type GameInput,
  type GameStatus,
  type ItemKind,
} from '../domain/types';
import {
  LIMITS,
  hasErrors,
  normalizeGameInput,
  normalizeRatingInput,
  validateGameInput,
  type FieldErrors,
} from '../domain/validate';
import { compressImage } from '../images/compress';
import { primeCover } from '../images/coverCache';
import { confirmDialog, haptic } from '../telegram/webapp';

const OTHER = '__other__';

type CoverMode = 'none' | 'url' | 'upload';

const COVER_MODES = [
  { value: 'none', label: 'Нет' },
  { value: 'url', label: 'Ссылка' },
  { value: 'upload', label: 'Загрузить' },
] as const;

interface FormState {
  kind: ItemKind;
  title: string;
  platformChoice: string;
  customPlatform: string;
  finishedAt: string;
  status: GameStatus;
  hours: string;
  coverMode: CoverMode;
  coverUrl: string;
  coverFileId: string | null;
  coverThumbFileId: string | null;
  score: number | null;
  comment: string;
}

function initialState(game: Game | undefined, platforms: string[], section: SectionKey): FormState {
  if (!game) {
    return {
      kind: section === 'games' ? 'game' : 'movie',
      title: '',
      platformChoice: '',
      customPlatform: '',
      finishedAt: todayIso(),
      status: 'completed',
      hours: '',
      coverMode: 'none',
      coverUrl: '',
      coverFileId: null,
      coverThumbFileId: null,
      score: null,
      comment: '',
    };
  }
  // An empty place is the «Не указано» option of the select.
  const known = game.platform === '' || platforms.includes(game.platform);
  return {
    kind: game.kind,
    title: game.title,
    platformChoice: known ? game.platform : OTHER,
    customPlatform: known ? '' : game.platform,
    finishedAt: game.finishedAt ?? '',
    status: game.status,
    hours: hoursToField(game.hours),
    coverMode: game.coverUrl ? 'url' : game.coverFileId ? 'upload' : 'none',
    coverUrl: game.coverUrl ?? '',
    coverFileId: game.coverFileId,
    coverThumbFileId: game.coverThumbFileId,
    score: null,
    comment: '',
  };
}

function toInput(f: FormState): GameInput {
  // The date and hours fields are hidden for a game that is only planned.
  const planned = f.status === 'planned';
  return normalizeGameInput({
    kind: f.kind,
    title: f.title,
    platform: f.platformChoice === OTHER ? f.customPlatform : f.platformChoice,
    finishedAt: planned ? null : f.finishedAt || null,
    status: f.status,
    hours: planned ? null : parseHours(f.hours),
    coverUrl: f.coverMode === 'url' ? f.coverUrl : null,
    coverFileId: f.coverMode === 'upload' ? f.coverFileId : null,
    coverThumbFileId: f.coverMode === 'upload' ? f.coverThumbFileId : null,
  });
}

export function GameForm({ id, section }: { id: number | null; section: SectionKey }) {
  const { games } = useStore();
  const { back } = useRouter();
  const game = id === null ? undefined : games.find((g) => g.id === id);

  if (id !== null && !game) {
    return (
      <Screen onBack={back}>
        <EmptyState icon="🗑️" title="Запись не найдена">
          Возможно, её уже удалили.
        </EmptyState>
      </Screen>
    );
  }
  return <GameFormView game={game} section={game ? sectionOf(game.kind) : section} />;
}

function GameFormView({ game, section }: { game: Game | undefined; section: SectionKey }) {
  const store = useStore();
  const session = useSession();
  const { back, replace } = useRouter();
  const isNew = game === undefined;
  const text = SECTION_TEXT[section];

  const platforms = useMemo(
    () => knownPlatforms(itemsOf(store.games, section), text.defaultPlatforms),
    [store.games, section, text],
  );
  const [initial] = useState(() => initialState(game, platforms, section));
  const [form, setForm] = useState<FormState>(initial);
  const [errors, setErrors] = useState<FieldErrors<GameInput>>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  async function handleBack() {
    if (dirty && !(await confirmDialog('Выйти без сохранения? Изменения пропадут.'))) return;
    back();
  }

  async function pickImage(file: File | undefined) {
    if (!file) return;
    // iPhone often reports an empty type for photos from the gallery (HEIC):
    // only reject files that are clearly not images; decoding decides the rest.
    if (file.type && !file.type.startsWith('image/')) {
      setFormError('Нужен файл с картинкой');
      return;
    }
    setUploading(true);
    setFormError(null);
    try {
      const compressed = await compressImage(file);
      const uploaded = await store.uploadCover(compressed);
      await primeCover(uploaded.fileId, compressed);
      if (uploaded.thumbFileId) await primeCover(uploaded.thumbFileId, compressed);
      setForm((f) => ({ ...f, coverFileId: uploaded.fileId, coverThumbFileId: uploaded.thumbFileId }));
      haptic.success();
    } catch (e) {
      haptic.error();
      setFormError(`Не удалось загрузить картинку. ${errorMessage(e)}`);
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  async function save() {
    const input = toInput(form);
    const found = validateGameInput(input);
    if (form.platformChoice === OTHER && !form.customPlatform.trim()) found.platform = 'Введите название';
    if (form.coverMode === 'upload' && !form.coverFileId) found.coverFileId = 'Выберите картинку или другой вариант обложки';
    setErrors(found);
    if (hasErrors(found)) {
      haptic.error();
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      if (isNew) {
        const rating = normalizeRatingInput(
          input.status === 'planned' ? { score: null, comment: '' } : { score: form.score, comment: form.comment },
        );
        const created = await store.createGame(
          input,
          rating.score !== null || rating.comment !== null ? rating : null,
        );
        haptic.success();
        replace({ name: 'game', id: created.id });
      } else {
        await store.updateGame(game.id, input);
        haptic.success();
        back();
      }
    } catch (e) {
      haptic.error();
      setFormError(errorMessage(e));
      setSaving(false);
    }
  }

  const preview = {
    title: form.title || '?',
    coverUrl: form.coverMode === 'url' && form.coverUrl.trim() ? form.coverUrl.trim() : null,
    coverFileId: form.coverMode === 'upload' ? form.coverFileId : null,
    coverThumbFileId: null,
  };
  const showPreview = preview.coverUrl !== null || preview.coverFileId !== null;
  // Replacing an uploaded cover takes no extra room.
  const coverLimit = store.access?.limits.covers ?? Infinity;
  const noRoomForCover = !game?.coverFileId && uploadedCovers(store.games) >= coverLimit;
  const myExisting = game ? ratingOf(game, session.me.id) : null;

  return (
    <Screen
      title={isNew ? text.newTitle : 'Редактирование'}
      onBack={handleBack}
      mainButton={{
        text: isNew ? 'Добавить' : 'Сохранить',
        onClick: save,
        loading: saving,
        disabled: uploading,
      }}
    >
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Section>
          {section === 'cinema' && (
            <div className="field">
              <Segmented<ItemKind>
                ariaLabel="Фильм или сериал"
                options={CINEMA_KINDS.map((k) => ({ value: k, label: KIND_LABELS[k] }))}
                value={form.kind}
                onChange={(k) => set('kind', k)}
              />
            </div>
          )}

          <label className="field">
            <span className="field-label">Название *</span>
            <input
              className="input"
              value={form.title}
              maxLength={LIMITS.title}
              onChange={(e) => set('title', e.target.value)}
              placeholder={text.titlePlaceholder}
              autoFocus={isNew}
            />
            <FieldError message={errors.title} />
          </label>

          <label className="field">
            <span className="field-label">{text.platformLabel}
              {section === 'games' && ' *'}</span>
            <select
              className="select"
              value={form.platformChoice}
              onChange={(e) => set('platformChoice', e.target.value)}
            >
              <option value="" disabled={section === 'games'}>
                {section === 'games' ? 'Выберите…' : 'Не указано'}
              </option>
              {platforms.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
              {text.otherPlatform && <option value={OTHER}>{text.otherPlatform}</option>}
            </select>
            {form.platformChoice === OTHER && (
              <input
                className="input"
                value={form.customPlatform}
                maxLength={LIMITS.platform}
                onChange={(e) => set('customPlatform', e.target.value)}
                placeholder={text.platformPlaceholder}
              />
            )}
            <FieldError message={errors.platform} />
          </label>

          <div className="field">
            <span className="field-label">Статус</span>
            <Segmented<GameStatus>
              ariaLabel="Статус"
              options={GAME_STATUSES.map((s) => ({ value: s, label: text.statusLabels[s] }))}
              value={form.status}
              onChange={(s) =>
                setForm((f) => ({
                  ...f,
                  status: s,
                  // A game still in progress has no finish date yet.
                  finishedAt:
                    s === 'playing' && f.finishedAt === todayIso()
                      ? ''
                      : s === 'completed' && f.status !== 'completed' && !f.finishedAt
                        ? todayIso() // just finished it
                        : f.finishedAt,
                }))
              }
            />
          </div>

          {form.status !== 'planned' && (
            <>
              <label className="field">
                <span className="field-label">
                  {form.status === 'playing' ? 'Дата (необязательно)' : text.finishedLabel}
                </span>
                <input
                  className="input"
                  type="date"
                  value={form.finishedAt}
                  max={todayIso()}
                  onChange={(e) => set('finishedAt', e.target.value)}
                />
                <FieldError message={errors.finishedAt} />
              </label>
              {section === 'games' && (
                <label className="field">
                  <span className="field-label">Сколько часов наиграли</span>
                  <input
                    className="input"
                    inputMode="decimal"
                    value={form.hours}
                    onChange={(e) => set('hours', e.target.value)}
                    placeholder="Например, 40"
                  />
                  <FieldError message={errors.hours} />
                </label>
              )}
            </>
          )}
        </Section>

        <Section title="Обложка">
          <Segmented<CoverMode>
            ariaLabel="Обложка"
            options={COVER_MODES}
            value={form.coverMode}
            onChange={(m) => set('coverMode', m)}
          />
          {form.coverMode === 'url' && (
            <label className="field">
              <input
                className="input"
                type="url"
                inputMode="url"
                value={form.coverUrl}
                maxLength={LIMITS.url}
                onChange={(e) => set('coverUrl', e.target.value)}
                placeholder="https://…/cover.jpg"
              />
              <FieldError message={errors.coverUrl} />
            </label>
          )}
          {form.coverMode === 'upload' && (
            <div className="field">
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => void pickImage(e.target.files?.[0])}
              />
              <button
                type="button"
                className="btn btn-secondary btn-block"
                disabled={uploading || noRoomForCover}
                onClick={() => fileInput.current?.click()}
              >
                {uploading ? 'Загружаем…' : form.coverFileId ? 'Выбрать другую картинку' : 'Выбрать картинку'}
              </button>
              {noRoomForCover && (
                <p className="hint">
                  Загружено уже {coverLimit} обложек. Добавьте эту ссылкой или увеличьте лимит в настройках (шестерёнка вверху).
                </p>
              )}
              <FieldError message={errors.coverFileId} />
            </div>
          )}
          {showPreview && (
            <div className="cover-preview">
              <Cover game={preview} variant="full" />
            </div>
          )}
        </Section>

        {form.status === 'planned' ? null : isNew ? (
          <Section title="Моя оценка">
            <ScoreInput value={form.score} onChange={(v) => set('score', v)} />
            <textarea
              className="input textarea"
              placeholder="Мой комментарий (необязательно)"
              value={form.comment}
              maxLength={LIMITS.comment}
              rows={3}
              onChange={(e) => set('comment', e.target.value)}
            />
          </Section>
        ) : (
          myExisting === null && <p className="hint footnote">Оценку можно поставить на странице записи.</p>
        )}

        <FieldError message={formError ?? undefined} />
        {/* Lets the keyboard "Go" key submit the form. */}
        <button type="submit" hidden />
      </form>
    </Screen>
  );
}
