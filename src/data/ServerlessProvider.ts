import { PLUS_LIMITS, type Access } from '../domain/access';
import type { GroupStats } from '../domain/admin';
import type { Game, GameInput, Member, RatingInput, Reaction, UploadedCover, UserId } from '../domain/types';
import { base64ToBlob, blobToBase64 } from './base64';
import type { DataProvider } from './DataProvider';
import { AccessDeniedError, DataError } from './errors';

/** No answer from Serverless.call for this long → treat as a network failure. */
const CALL_TIMEOUT_MS = 30_000;

function toError(err: TgServerlessError): Error {
  const code = typeof err.parameters?.code === 'string' ? err.parameters.code : undefined;
  if (err.type === 'UNAUTHORIZED' || code === 'FORBIDDEN') return new AccessDeniedError();
  if (err.type === 'ENDPOINT_ERROR') return new DataError(err.message, code ?? 'ENDPOINT');
  if (err.status === 0) return new DataError('Нет связи с сервером. Проверьте интернет и повторите.', 'NETWORK');
  return new DataError('Ошибка сервера. Попробуйте ещё раз.', err.type || 'SERVER');
}

/**
 * Calls a tgcloud endpoint via Telegram.WebApp.Serverless.call. The client
 * sends Telegram's init data; the platform verifies it before the endpoint runs.
 */
function call<T>(name: string, input: Record<string, unknown> = {}): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const serverless = window.Telegram?.WebApp?.Serverless;
    if (!serverless) {
      reject(new DataError('Обновите Telegram: эта версия не поддерживает приложение', 'NO_SERVERLESS'));
      return;
    }
    let settled = false;
    const timer = window.setTimeout(() => {
      settled = true;
      reject(new DataError('Сервер не отвечает. Попробуйте ещё раз.', 'TIMEOUT'));
    }, CALL_TIMEOUT_MS);

    serverless.call(name, input, (err, result) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (err) reject(toError(err));
      else resolve(result as T);
    });
  });
}

/**
 * Alternative backend, behind Supabase: `tgcloud/` knows neither «Кино» (`kind`)
 * nor reactions nor groups yet.
 */
export class ServerlessProvider implements DataProvider {
  async getAccess(): Promise<Access> {
    const { me, partner } = await call<{ me: Member; partner: Member }>('me');
    return { status: 'ready', groupId: 0, groups: [], newGroupStars: 0, session: { me, others: [partner] }, invite: null, canLeave: false, removable: [], plus: true, stars: 0, limits: PLUS_LIMITS, sections: ['games', 'cinema'], admin: false };
  }

  openGroup(): Promise<Access> {
    return this.getAccess();
  }

  createGroupLink(): Promise<string> {
    return Promise.reject(new DataError('Новые группы не поддерживаются этим сервером', 'UNSUPPORTED'));
  }

  requestAccess(): Promise<Access> {
    return Promise.reject(new DataError('Новые списки не поддерживаются этим сервером', 'UNSUPPORTED'));
  }

  setSections(): Promise<Access> {
    return Promise.reject(new DataError('Выбор разделов не поддерживается этим сервером', 'UNSUPPORTED'));
  }

  renameGroup(): Promise<Access> {
    return Promise.reject(new DataError('Названия групп не поддерживаются этим сервером', 'UNSUPPORTED'));
  }

  leaveGroup(): Promise<Access> {
    return Promise.reject(new DataError('Выход не поддерживается этим сервером', 'UNSUPPORTED'));
  }

  removeMember(): Promise<Access> {
    return Promise.reject(new DataError('Удаление участников не поддерживается этим сервером', 'UNSUPPORTED'));
  }

  getAdminStats(): Promise<GroupStats[]> {
    return Promise.reject(new DataError('Статистика недоступна на этом сервере', 'UNSUPPORTED'));
  }

  createSupportLink(): Promise<string> {
    return Promise.reject(new DataError('Поддержка недоступна на этом сервере', 'UNSUPPORTED'));
  }

  listGames(): Promise<Game[]> {
    return call<Game[]>('listGames');
  }

  createGame(input: GameInput, myRating: RatingInput | null): Promise<Game> {
    return call<Game>('createGame', { game: input, myRating });
  }

  updateGame(id: number, input: GameInput): Promise<Game> {
    return call<Game>('updateGame', { id, game: input });
  }

  async deleteGame(id: number): Promise<void> {
    await call('deleteGame', { id });
  }

  setMyRating(gameId: number, rating: RatingInput): Promise<Game> {
    return call<Game>('setMyRating', { gameId, rating });
  }

  setReaction(_gameId: number, _userId: UserId, _reaction: Reaction | null): Promise<Game> {
    return Promise.reject(new DataError('Реакции не поддерживаются этим сервером', 'UNSUPPORTED'));
  }

  setSeasons(): Promise<Game> {
    return Promise.reject(new DataError('Серии не поддерживаются этим сервером', 'UNSUPPORTED'));
  }

  rateEpisode(): Promise<Game> {
    return Promise.reject(new DataError('Серии не поддерживаются этим сервером', 'UNSUPPORTED'));
  }

  async uploadCover(image: Blob): Promise<UploadedCover> {
    const data = await blobToBase64(image);
    return call<UploadedCover>('uploadCover', { data, mime: image.type || 'image/jpeg' });
  }

  async getCoverImage(fileId: string): Promise<Blob> {
    const res = await call<{ data: string; mime: string }>('getCover', { fileId });
    return base64ToBlob(res.data, res.mime);
  }
}
