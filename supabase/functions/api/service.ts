// Business logic of every API action. Independent of HTTP and of Supabase, so it
// is unit-tested with an in-memory Repo.

import { ApiError, rejectInvalid } from './errors.ts';
import type { Session } from './members.ts';
import { gameAddedText, gameDeletedText, gameUpdatedText, ratingText, reactionText, type Notify } from './notify.ts';
import type { GameFields, GameRow, Repo } from './repo.ts';
import {
  COVER_MIME,
  COVER_PATH_RE,
  LIMITS,
  REACTIONS,
  isIntIn,
  parseGameInput,
  parseId,
  parseRatingInput,
  parseSeasons,
  type GameValue,
  type ItemKind,
} from './validate.ts';

const NOT_FOUND_TEXT = 'Запись не найдена — возможно, её уже удалили';

/** JSON shape of a game for the Mini App (src/domain/types.ts → Game). */
export function gameDto(row: GameRow) {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    platform: row.platform,
    finishedAt: row.finished_at,
    status: row.status,
    hours: row.hours,
    coverUrl: row.cover_url,
    coverFileId: row.cover_file_id,
    coverThumbFileId: row.cover_thumb_file_id,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    ratings: row.ratings.map((r) => ({
      userId: r.user_id,
      score: r.score,
      comment: r.comment,
      reactions: r.reactions.map((x) => ({ userId: x.user_id, emoji: x.emoji })),
      updatedAt: new Date(r.updated_at).toISOString(),
    })),
    seasons: row.seasons,
    // Scores outside the current seasons are kept in the database but not shown.
    episodeRatings: row.episode_ratings
      .filter((e) => e.season <= row.seasons.length)
      .map((e) => ({ userId: e.user_id, season: e.season, scores: e.scores.slice(0, row.seasons[e.season - 1]) })),
  };
}

function toFields(v: GameValue): GameFields {
  return {
    kind: v.kind,
    title: v.title,
    platform: v.platform,
    finished_at: v.finishedAt,
    status: v.status,
    hours: v.hours,
    cover_url: v.coverUrl,
    cover_file_id: v.coverFileId,
    cover_thumb_file_id: null,
  };
}

function requireId(v: unknown): number {
  const id = parseId(v);
  if (id === null) throw new ApiError('VALIDATION', 'Неверный id записи');
  return id;
}

async function loadGame(repo: Repo, id: number) {
  const row = await repo.getGame(id);
  if (!row) throw new ApiError('NOT_FOUND', NOT_FOUND_TEXT);
  return gameDto(row);
}

async function requireSeries(repo: Repo, id: number): Promise<GameRow> {
  const row = await repo.getGame(id);
  if (!row) throw new ApiError('NOT_FOUND', NOT_FOUND_TEXT);
  if (row.kind !== 'series') throw new ApiError('VALIDATION', 'Серии бывают только у сериалов');
  return row;
}

/** Removing an old cover must never fail the user's action. */
async function removeCoverQuietly(repo: Repo, path: string | null): Promise<void> {
  if (!path) return;
  try {
    await repo.removeCover(path);
  } catch (e) {
    console.warn('cover cleanup failed', path, e);
  }
}

export function decodeBase64(data: string): Uint8Array {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Uploaded files that may exist beyond the limit: chosen in the form but not saved yet. */
const SPARE_FILES = 50;

const LIMIT_HINT = 'Увеличить лимит можно в настройках (шестерёнка вверху).';

async function requireRoomForCover(repo: Repo): Promise<void> {
  if ((await repo.countCovers()) >= repo.limits.covers)
    throw new ApiError(
      'VALIDATION',
      `Загруженных обложек уже ${repo.limits.covers}. Добавьте обложку ссылкой. ${LIMIT_HINT}`,
    );
}

type Input = Record<string, unknown>;

export async function handle(
  action: string,
  input: Input,
  session: Session,
  repo: Repo,
  notify: Notify = () => {},
  newId: () => string = () => crypto.randomUUID(),
): Promise<unknown> {
  const me = session.me.id;
  const tellOthers = (text: string | null) => {
    if (text) for (const m of session.others) notify(m.id, text);
  };

  switch (action) {
    case 'me':
      return session;

    case 'listGames':
      return (await repo.listGames()).map(gameDto);

    case 'createGame': {
      const game = parseGameInput(input.game);
      rejectInvalid(game.errors);
      let rating = null;
      if (input.myRating !== null && input.myRating !== undefined) {
        rating = parseRatingInput(input.myRating);
        rejectInvalid(rating.errors);
      }
      if ((await repo.countGames()) >= repo.limits.games)
        throw new ApiError('VALIDATION', `В списке уже ${repo.limits.games} записей. ${LIMIT_HINT}`);
      if (game.value.coverFileId) await requireRoomForCover(repo);
      const id = await repo.insertGame(toFields(game.value), me);
      if (rating && (rating.value.score !== null || rating.value.comment !== null)) {
        await repo.upsertRating(id, me, rating.value.score, rating.value.comment);
      }
      tellOthers(gameAddedText(session.me.name, game.value, rating?.value ?? null));
      return loadGame(repo, id);
    }

    case 'updateGame': {
      const id = requireId(input.id);
      const before = await repo.getGame(id);
      if (!before) throw new ApiError('NOT_FOUND', NOT_FOUND_TEXT);
      const game = parseGameInput(input.game, before.kind as ItemKind);
      rejectInvalid(game.errors);
      // Replacing an uploaded cover takes no extra room.
      if (game.value.coverFileId && !before.cover_file_id) await requireRoomForCover(repo);
      if (!(await repo.updateGame(id, toFields(game.value))))
        throw new ApiError('NOT_FOUND', NOT_FOUND_TEXT);
      if (before.cover_file_id && before.cover_file_id !== game.value.coverFileId) {
        await removeCoverQuietly(repo, before.cover_file_id);
      }
      tellOthers(gameUpdatedText(session.me.name, before, game.value));
      return loadGame(repo, id);
    }

    case 'deleteGame': {
      const id = requireId(input.id);
      const deleted = await repo.deleteGame(id);
      if (!deleted) throw new ApiError('NOT_FOUND', NOT_FOUND_TEXT);
      await removeCoverQuietly(repo, deleted.cover_file_id);
      tellOthers(gameDeletedText(session.me.name, deleted));
      return { deleted: true };
    }

    case 'setMyRating': {
      // The rating always belongs to the verified caller: nobody else's rating can be edited.
      const gameId = requireId(input.gameId);
      const rating = parseRatingInput(input.rating);
      rejectInvalid(rating.errors);
      const before = await repo.getGame(gameId);
      if (!before) throw new ApiError('NOT_FOUND', NOT_FOUND_TEXT);
      await repo.upsertRating(gameId, me, rating.value.score, rating.value.comment);
      const old = before.ratings.find((r) => r.user_id === me);
      // Nothing is left to react to.
      if (old?.reactions.length && rating.value.score === null && rating.value.comment === null) {
        await repo.clearReactions(old.id);
      }
      tellOthers(ratingText(session.me.name, before.title, old, rating.value));
      return loadGame(repo, gameId);
    }

    // Seasons belong to the record, so everyone may change them. No news about them or
    // about episodes: a message for each episode would be too much.
    case 'setSeasons': {
      const gameId = requireId(input.gameId);
      const seasons = parseSeasons(input.seasons);
      if (!seasons) throw new ApiError('VALIDATION', `В сезоне может быть от 1 до ${LIMITS.episodes} серий`);
      await requireSeries(repo, gameId);
      await repo.setSeasons(gameId, seasons);
      return loadGame(repo, gameId);
    }

    case 'rateEpisode': {
      const gameId = requireId(input.gameId);
      const { season, episode } = input;
      const score = input.score ?? null;
      if (score !== null && !isIntIn(score, 1, 10)) throw new ApiError('VALIDATION', 'Оценка — целое число от 1 до 10');
      const { seasons } = await requireSeries(repo, gameId);
      if (!isIntIn(season, 1, seasons.length) || !isIntIn(episode, 1, seasons[season - 1]))
        throw new ApiError('VALIDATION', 'Такой серии нет: возможно, число серий изменили');
      await repo.rateEpisode(gameId, me, season, episode, score);
      return loadGame(repo, gameId);
    }

    case 'setReaction': {
      // Reactions go only to the ratings of others: there is no way to react to your own.
      const gameId = requireId(input.gameId);
      const reaction = input.reaction ?? null;
      if (reaction !== null && (typeof reaction !== 'string' || !REACTIONS.includes(reaction)))
        throw new ApiError('VALIDATION', 'Неизвестная реакция');
      // An app opened before groups of five does not say whose rating it is.
      const userId = input.userId ?? (session.others.length === 1 ? session.others[0].id : null);
      if (!session.others.some((m) => m.id === userId)) throw new ApiError('VALIDATION', 'Неизвестный участник');
      const before = await repo.getGame(gameId);
      if (!before) throw new ApiError('NOT_FOUND', NOT_FOUND_TEXT);
      const target = before.ratings.find((r) => r.user_id === userId);
      if (!target || (target.score === null && target.comment === null))
        throw new ApiError('VALIDATION', 'Пока не на что реагировать: оценки ещё нет');
      await repo.setReaction(target.id, me, reaction);
      if (reaction !== null && reaction !== target.reactions.find((r) => r.user_id === me)?.emoji)
        notify(target.user_id, reactionText(session.me.name, before.title, reaction, target.comment));
      return loadGame(repo, gameId);
    }

    case 'uploadCover': {
      const mime = typeof input.mime === 'string' ? input.mime : '';
      const ext = COVER_MIME[mime];
      if (!ext) throw new ApiError('VALIDATION', 'Поддерживаются только JPEG, PNG и WebP');
      if (typeof input.data !== 'string' || input.data.length === 0)
        throw new ApiError('VALIDATION', 'Пустая картинка');
      // base64 is 4/3 of the size: reject oversized payloads before decoding.
      if (input.data.length > Math.ceil((LIMITS.coverBytes * 4) / 3) + 4)
        throw new ApiError('VALIDATION', 'Картинка слишком большая');
      let bytes: Uint8Array;
      try {
        bytes = decodeBase64(input.data);
      } catch {
        throw new ApiError('VALIDATION', 'Повреждённая картинка');
      }
      const maxFiles = repo.limits.covers + SPARE_FILES;
      if ((await repo.countFiles()) >= maxFiles) {
        await repo.removeUnusedFiles();
        if ((await repo.countFiles()) >= maxFiles)
          throw new ApiError('VALIDATION', 'Слишком много загрузок подряд. Попробуйте через час или добавьте ссылку.');
      }
      const path = `${newId()}.${ext}`;
      await repo.uploadCover(path, bytes, mime);
      return { fileId: path, thumbFileId: null };
    }

    case 'getCoverUrl': {
      const fileId = input.fileId;
      if (typeof fileId !== 'string' || !COVER_PATH_RE.test(fileId))
        throw new ApiError('VALIDATION', 'Неверный идентификатор обложки');
      return { url: await repo.coverUrl(fileId) };
    }

    default:
      throw new ApiError('BAD_REQUEST', `Неизвестное действие: ${action}`);
  }
}
