import type { Access } from '../domain/access';
import type { GroupStats } from '../domain/admin';
import type { Section } from '../domain/sections';
import type { Game, GameInput, RatingInput, Reaction, UploadedCover, UserId } from '../domain/types';
import { blobToBase64 } from './base64';
import type { DataProvider } from './DataProvider';
import { AccessDeniedError, DataError } from './errors';

const TIMEOUT_MS = 30_000;

interface ApiResponse<T> {
  ok: boolean;
  result?: T;
  error?: { code: string; message: string };
}

export interface SupabaseProviderOptions {
  /** https://<project-ref>.supabase.co/functions/v1/api */
  apiUrl: string;
  /** Telegram.WebApp.initData — verified by the Edge Function with the bot token. */
  initData: string;
  /** Optional public (anon/publishable) key, sent if the gateway wants one. */
  anonKey?: string;
}

/**
 * Fallback backend: a single Supabase Edge Function (`supabase/functions/api`)
 * in front of Postgres and Storage. The UI does not know the difference.
 */
export class SupabaseProvider implements DataProvider {
  constructor(private readonly options: SupabaseProviderOptions) {}

  private async call<T>(action: string, input: Record<string, unknown> = {}): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Telegram-Init-Data': this.options.initData,
    };
    if (this.options.anonKey) {
      headers.apikey = this.options.anonKey;
      headers.Authorization = `Bearer ${this.options.anonKey}`;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(this.options.apiUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({ action, input }),
        signal: controller.signal,
      });
    } catch (e) {
      throw controller.signal.aborted
        ? new DataError('Сервер не отвечает. Попробуйте ещё раз.', 'TIMEOUT')
        : new DataError('Нет связи с сервером. Проверьте интернет и повторите.', 'NETWORK');
    } finally {
      window.clearTimeout(timer);
    }

    let body: ApiResponse<T> | null = null;
    try {
      body = (await res.json()) as ApiResponse<T>;
    } catch {
      // non-JSON (gateway error page)
    }
    if (res.ok && body?.ok) return body.result as T;

    const code = body?.error?.code ?? `HTTP_${res.status}`;
    if (code === 'FORBIDDEN') throw new AccessDeniedError();
    if (code === 'UNAUTHORIZED') throw new AccessDeniedError(body?.error?.message);
    throw new DataError(body?.error?.message ?? `Ошибка сервера (${res.status}). Попробуйте ещё раз.`, code);
  }

  getAccess(): Promise<Access> {
    return this.call<Access>('access');
  }

  requestAccess(sections: Section[]): Promise<Access> {
    return this.call<Access>('requestAccess', { sections });
  }

  setSections(sections: Section[]): Promise<Access> {
    return this.call<Access>('setSections', { sections });
  }

  leaveGroup(): Promise<Access> {
    return this.call<Access>('leaveGroup');
  }

  removeMember(userId: UserId): Promise<Access> {
    return this.call<Access>('removeMember', { userId });
  }

  getAdminStats(): Promise<GroupStats[]> {
    return this.call<GroupStats[]>('adminStats');
  }

  async createSupportLink(stars: number): Promise<string> {
    return (await this.call<{ url: string }>('supportLink', { stars })).url;
  }

  listGames(): Promise<Game[]> {
    return this.call<Game[]>('listGames');
  }

  createGame(input: GameInput, myRating: RatingInput | null): Promise<Game> {
    return this.call<Game>('createGame', { game: input, myRating });
  }

  updateGame(id: number, input: GameInput): Promise<Game> {
    return this.call<Game>('updateGame', { id, game: input });
  }

  async deleteGame(id: number): Promise<void> {
    await this.call('deleteGame', { id });
  }

  setMyRating(gameId: number, rating: RatingInput): Promise<Game> {
    return this.call<Game>('setMyRating', { gameId, rating });
  }

  setReaction(gameId: number, userId: UserId, reaction: Reaction | null): Promise<Game> {
    return this.call<Game>('setReaction', { gameId, userId, reaction });
  }

  async uploadCover(image: Blob): Promise<UploadedCover> {
    const data = await blobToBase64(image);
    return this.call<UploadedCover>('uploadCover', { data, mime: image.type || 'image/jpeg' });
  }

  async getCoverImage(fileId: string): Promise<Blob> {
    const { url } = await this.call<{ url: string }>('getCoverUrl', { fileId });
    const res = await fetch(url);
    if (!res.ok) throw new DataError('Не удалось загрузить обложку', 'COVER');
    return res.blob();
  }
}
