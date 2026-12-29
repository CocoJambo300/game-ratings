import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../supabase/functions/api/errors.ts';
import { verifyInitData } from '../../supabase/functions/api/initData.ts';
import { parseAllowedUsers, sessionFor, type Session } from '../../supabase/functions/api/members.ts';
import type { GameFields, GameRow, Repo } from '../../supabase/functions/api/repo.ts';
import { handle } from '../../supabase/functions/api/service.ts';

// ---------- init data: signed independently with node:crypto ----------

const BOT_TOKEN = '123456:TEST-not-a-real-token';
const NOW = 1_800_000_000;

function sign(fields: Record<string, string>, token = BOT_TOKEN, excludeFromCheck: string[] = []): string {
  const dataCheck = Object.keys(fields)
    .filter((k) => !excludeFromCheck.includes(k))
    .sort()
    .map((k) => `${k}=${fields[k]}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const hash = createHmac('sha256', secret).update(dataCheck).digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
}

const user = JSON.stringify({ id: 111, first_name: 'Аня' });

describe('verifyInitData', () => {
  it('accepts correctly signed data', async () => {
    const data = sign({ auth_date: String(NOW - 60), query_id: 'AAE', user });
    expect(await verifyInitData(data, BOT_TOKEN, 3600, NOW)).toMatchObject({ id: 111 });
  });

  it('accepts data where the check string omits `signature`', async () => {
    const data = sign({ auth_date: String(NOW), signature: 'sig', user }, BOT_TOKEN, ['signature']);
    expect(await verifyInitData(data, BOT_TOKEN, 3600, NOW)).toMatchObject({ id: 111 });
  });

  it('rejects a wrong token, tampering, missing hash and stale data', async () => {
    const good = sign({ auth_date: String(NOW), user });
    expect(await verifyInitData(good, 'other:token', 3600, NOW)).toBeNull();
    expect(await verifyInitData(good.replace('111', '222'), BOT_TOKEN, 3600, NOW)).toBeNull();
    expect(await verifyInitData('auth_date=1&user=%7B%7D', BOT_TOKEN, 3600, NOW)).toBeNull();
    expect(await verifyInitData('', BOT_TOKEN, 3600, NOW)).toBeNull();
    const old = sign({ auth_date: String(NOW - 7200), user });
    expect(await verifyInitData(old, BOT_TOKEN, 3600, NOW)).toBeNull();
  });
});

// ---------- allow-list ----------

describe('members', () => {
  it('parses ALLOWED_USERS', () => {
    expect(parseAllowedUsers('111:Аня, 222 : Боря')).toEqual([
      { id: 111, name: 'Аня' },
      { id: 222, name: 'Боря' },
    ]);
    expect(parseAllowedUsers('1:%D0%AD%D0%B2%D0%B0,2:Bob')).toEqual([
      { id: 1, name: 'Эва' },
      { id: 2, name: 'Bob' },
    ]);
    for (const bad of [undefined, '', '111:A', '111:A,111:B', '111:A,x:B', '111:A,222:', '1:A,2:B,3:C']) {
      expect(parseAllowedUsers(bad)).toBeNull();
    }
  });

  it('resolves only members', () => {
    const m = parseAllowedUsers('111:Аня,222:Боря')!;
    expect(sessionFor(m, 222)).toEqual({ me: { id: 222, name: 'Боря' }, others: [{ id: 111, name: 'Аня' }] });
    expect(sessionFor(m, 333)).toBeNull();
  });
});

// ---------- service with an in-memory repo ----------

class MemoryRepo implements Repo {
  games: GameRow[] = [];
  covers = new Map<string, Uint8Array>();
  private nextId = 1;
  private nextRatingId = 1;

  limits = { games: 200, covers: 100 };
  async countFiles() {
    return this.covers.size;
  }
  async removeUnusedFiles() {}
  async countGames() {
    return this.games.length;
  }
  async countCovers() {
    return this.covers.size;
  }
  async listGames() {
    return structuredClone(this.games);
  }
  async getGame(id: number) {
    return structuredClone(this.games.find((g) => g.id === id) ?? null);
  }
  async insertGame(fields: GameFields, createdBy: number) {
    const now = new Date().toISOString();
    const id = this.nextId++;
    this.games.push({ id, ...fields, created_by: createdBy, created_at: now, updated_at: now, ratings: [], seasons: [], episode_ratings: [] });
    return id;
  }
  async updateGame(id: number, fields: GameFields) {
    const g = this.games.find((x) => x.id === id);
    if (!g) return false;
    Object.assign(g, fields, { updated_at: new Date().toISOString() });
    return true;
  }
  async deleteGame(id: number) {
    const g = this.games.find((x) => x.id === id);
    if (!g) return null;
    this.games = this.games.filter((x) => x.id !== id); // ratings live inside the row: "cascade"
    return g;
  }
  async upsertRating(gameId: number, userId: number, score: number | null, comment: string | null) {
    const g = this.games.find((x) => x.id === gameId)!;
    const r = g.ratings.find((x) => x.user_id === userId);
    const updated_at = new Date().toISOString();
    if (r) Object.assign(r, { score, comment, updated_at });
    else g.ratings.push({ game_id: gameId, user_id: userId, score, comment, reactions: [], updated_at, id: this.nextRatingId++ });
  }
  private rating(id: number) {
    return this.games.flatMap((g) => g.ratings).find((r) => r.id === id)!;
  }
  async setReaction(ratingId: number, userId: number, emoji: string | null) {
    const r = this.rating(ratingId);
    r.reactions = r.reactions.filter((x) => x.user_id !== userId);
    if (emoji) r.reactions.push({ user_id: userId, emoji });
  }
  async clearReactions(ratingId: number) {
    this.rating(ratingId).reactions = [];
  }
  async setSeasons(gameId: number, seasons: number[]) {
    this.games.find((x) => x.id === gameId)!.seasons = seasons;
  }
  async rateEpisode(gameId: number, userId: number, season: number, episode: number, score: number | null) {
    const all = this.games.find((x) => x.id === gameId)!.episode_ratings;
    let row = all.find((e) => e.user_id === userId && e.season === season);
    if (!row) all.push((row = { user_id: userId, season, scores: [] }));
    while (row.scores.length < episode) row.scores.push(null);
    row.scores[episode - 1] = score;
  }
  async uploadCover(path: string, bytes: Uint8Array) {
    this.covers.set(path, bytes);
  }
  async coverUrl(path: string) {
    return `https://storage.test/${path}?token=x`;
  }
  async removeCover(path: string) {
    this.covers.delete(path);
  }
}

const session: Session = { me: { id: 111, name: 'Аня' }, others: [{ id: 222, name: 'Боря' }] };
const partnerSession: Session = { me: session.others[0], others: [session.me] };
const UUID = '0b6f2b5e-6f0a-4c38-9a55-2f1d2f1c0a11';

const gameInput = {
  title: ' Hades ',
  platform: 'PC',
  finishedAt: '2025-10-05',
  status: 'completed',
  hours: 47,
  coverUrl: null,
  coverFileId: null,
  coverThumbFileId: null,
};

async function expectApiError(p: Promise<unknown>, code: string) {
  await expect(p).rejects.toBeInstanceOf(ApiError);
  await expect(p).rejects.toMatchObject({ code });
}

describe('service', () => {
  it('creates a game with my rating and lists it', async () => {
    const repo = new MemoryRepo();
    const game = (await handle('createGame', { game: gameInput, myRating: { score: 9, comment: 'топ' } }, session, repo)) as {
      id: number;
      title: string;
      createdBy: number;
      ratings: unknown[];
    };
    expect(game.title).toBe('Hades');
    expect(game.createdBy).toBe(111);
    expect(game.ratings).toEqual([expect.objectContaining({ userId: 111, score: 9, comment: 'топ' })]);
    expect(await handle('listGames', {}, session, repo)).toHaveLength(1);
  });

  it('rejects invalid input', async () => {
    const repo = new MemoryRepo();
    await expectApiError(handle('createGame', { game: { ...gameInput, title: '' } }, session, repo), 'VALIDATION');
    await expectApiError(
      handle('createGame', { game: gameInput, myRating: { score: 11, comment: null } }, session, repo),
      'VALIDATION',
    );
    expect(repo.games).toHaveLength(0);
    await expectApiError(handle('nope', {}, session, repo), 'BAD_REQUEST');
  });

  it('each member edits only their own rating', async () => {
    const repo = new MemoryRepo();
    await handle('createGame', { game: gameInput, myRating: { score: 9, comment: null } }, session, repo);
    const g = (await handle('setMyRating', { gameId: 1, rating: { score: 4, comment: 'скучно' } }, partnerSession, repo)) as {
      ratings: { userId: number; score: number }[];
    };
    expect(g.ratings.find((r) => r.userId === 111)?.score).toBe(9);
    expect(g.ratings.find((r) => r.userId === 222)?.score).toBe(4);
    await handle('setMyRating', { gameId: 1, rating: { score: 5, comment: null } }, partnerSession, repo);
    expect(repo.games[0].ratings).toHaveLength(2);
    await expectApiError(handle('setMyRating', { gameId: 99, rating: { score: 5 } }, session, repo), 'NOT_FOUND');
  });

  it('notifies the partner, never the author, and only about real changes', async () => {
    const repo = new MemoryRepo();
    const sent: { chatId: number; text: string }[] = [];
    const run = (action: string, input: Record<string, unknown>, who = session) =>
      handle(action, input, who, repo, (chatId, text) => void sent.push({ chatId, text }));
    const last = () => sent[sent.length - 1];

    await run('createGame', { game: gameInput, myRating: { score: 9, comment: 'топ' } });
    expect(last()).toEqual({
      chatId: 222,
      text: '🎮 Аня: новая игра в списке\n«Hades» · PC · Пройдено\n⭐ Оценка: 9/10\n💬 топ',
    });

    await run('setMyRating', { gameId: 1, rating: { score: 7, comment: null } }, partnerSession);
    expect(last()).toEqual({ chatId: 111, text: 'Боря: «Hades»\n⭐ Оценка: 7/10' });
    await run('setMyRating', { gameId: 1, rating: { score: 8, comment: null } }, partnerSession);
    expect(last().text).toContain('8/10 (было 7)');

    // Same rating, or an edit that keeps the status: silent.
    await run('setMyRating', { gameId: 1, rating: { score: 8, comment: null } }, partnerSession);
    await run('updateGame', { id: 1, game: { ...gameInput, hours: 50 } });
    await run('listGames', {});
    expect(sent).toHaveLength(3);

    await run('updateGame', { id: 1, game: { ...gameInput, status: 'dropped' } });
    expect(last()).toEqual({ chatId: 222, text: '🔄 Аня: «Hades»\nСтатус: Пройдено → Брошено' });
    await run('updateGame', { id: 1, game: { ...gameInput, status: 'planned', finishedAt: null } });
    expect(last().text).toContain('Брошено → Собираемся пройти');
    await run('deleteGame', { id: 1 });
    expect(last().text).toContain('удалена');
    await expectApiError(run('deleteGame', { id: 1 }), 'NOT_FOUND');
    expect(sent).toHaveLength(6);
  });

  it('stores movies and series with their own wording', async () => {
    const repo = new MemoryRepo();
    const sent: string[] = [];
    const run = (action: string, input: Record<string, unknown>) =>
      handle(action, input, session, repo, (_id, text) => void sent.push(text));

    const movie = { ...gameInput, kind: 'movie', title: 'Дюна', platform: '', status: 'planned', finishedAt: null, hours: null };
    expect(await run('createGame', { game: movie })).toMatchObject({ id: 1, kind: 'movie', platform: '' });
    expect(sent[0]).toBe('🎬 Аня: новый фильм в списке\n«Дюна» · Собираемся посмотреть');

    // An app opened before «Кино» sends no kind: the stored one is kept.
    const { kind: _kind, ...withoutKind } = movie;
    expect(await run('updateGame', { id: 1, game: { ...withoutKind, status: 'playing' } })).toMatchObject({ kind: 'movie' });
    expect(sent[1]).toContain('Собираемся посмотреть → Смотрим');
    await run('deleteGame', { id: 1 });
    expect(sent[2]).toBe('🗑 Аня: фильм «Дюна» удалён из списка');

    expect(await run('createGame', { game: gameInput })).toMatchObject({ kind: 'game' });
    await expectApiError(run('createGame', { game: { ...gameInput, platform: '' } }), 'VALIDATION');
    await expectApiError(run('createGame', { game: { ...gameInput, kind: 'book' } }), 'VALIDATION');
  });

  it('scores episodes of a series without touching the overall score or sending news', async () => {
    const repo = new MemoryRepo();
    const news: string[] = [];
    const run = (action: string, input: Record<string, unknown>, who = session) =>
      handle(action, input, who, repo, (_id, text) => void news.push(text)) as Promise<any>;
    const { id } = await run('createGame', { game: { ...gameInput, kind: 'series' }, myRating: { score: 9, comment: null } });
    news.length = 0;

    await expectApiError(run('rateEpisode', { gameId: id, season: 1, episode: 1, score: 8 }), 'VALIDATION');
    expect(await run('setSeasons', { gameId: id, seasons: [3, 2] }, partnerSession)).toMatchObject({ seasons: [3, 2] });
    await run('rateEpisode', { gameId: id, season: 1, episode: 3, score: 8 });
    await run('rateEpisode', { gameId: id, season: 2, episode: 1, score: 5 }, partnerSession);
    let g = await run('rateEpisode', { gameId: id, season: 1, episode: 1, score: 10 });
    expect(g.episodeRatings).toEqual([
      { userId: 111, season: 1, scores: [10, null, 8] },
      { userId: 222, season: 2, scores: [5] },
    ]);
    expect(g.ratings).toMatchObject([{ userId: 111, score: 9 }]);
    expect(news).toEqual([]);

    // Hidden, not lost, when the seasons become shorter; an edit of the record keeps them.
    g = await run('setSeasons', { gameId: id, seasons: [2] });
    expect(g.episodeRatings).toEqual([{ userId: 111, season: 1, scores: [10, null] }]);
    await run('setSeasons', { gameId: id, seasons: [3, 2] });
    g = await run('updateGame', { id, game: { ...gameInput, kind: 'series', title: 'X' } });
    expect(g).toMatchObject({ seasons: [3, 2], episodeRatings: [{ scores: [10, null, 8] }, { scores: [5] }] });
    g = await run('rateEpisode', { gameId: id, season: 1, episode: 1, score: null });
    expect(g.episodeRatings[0].scores).toEqual([null, null, 8]);

    for (const [season, episode, score] of [[0, 1, 5], [3, 1, 5], [1, 4, 5], [1, 0, 5], [1, 1.5, 5], ['1', 1, 5], [1, 1, 11], [1, 1, 0], [1, 1, '5']])
      await expectApiError(run('rateEpisode', { gameId: id, season, episode, score }), 'VALIDATION');
    for (const seasons of [undefined, 'x', [0], [301], [1.5], Array(51).fill(1)])
      await expectApiError(run('setSeasons', { gameId: id, seasons }), 'VALIDATION');
    await expectApiError(run('setSeasons', { gameId: 99, seasons: [1] }), 'NOT_FOUND');
    const movie = await run('createGame', { game: { ...gameInput, kind: 'movie' } });
    await expectApiError(run('setSeasons', { gameId: movie.id, seasons: [1] }), 'VALIDATION');
  });

  it("reacts only to the partner's rating and notifies about a new reaction", async () => {
    const repo = new MemoryRepo();
    const sent: { chatId: number; text: string }[] = [];
    const run = (action: string, input: Record<string, unknown>, who = session) =>
      handle(action, input, who, repo, (chatId, text) => void sent.push({ chatId, text }));
    await run('createGame', { game: gameInput, myRating: { score: 9, comment: 'топ' } });
    sent.length = 0;

    // The partner has not rated yet, so I have nothing to react to.
    await expectApiError(run('setReaction', { gameId: 1, reaction: '🔥' }), 'VALIDATION');
    await expectApiError(run('setReaction', { gameId: 1, reaction: 'x' }, partnerSession), 'VALIDATION');
    await expectApiError(run('setReaction', { gameId: 9, reaction: '🔥' }, partnerSession), 'NOT_FOUND');

    const g = await run('setReaction', { gameId: 1, reaction: '🔥' }, partnerSession);
    expect(g).toMatchObject({ ratings: [{ userId: 111, score: 9, comment: 'топ', reactions: [{ userId: 222, emoji: '🔥' }] }] });
    expect(sent).toEqual([{ chatId: 111, text: '🔥 Боря: реакция на комментарий к «Hades»\n💬 топ' }]);

    // The same reaction again and removing it are silent.
    await run('setReaction', { gameId: 1, reaction: '🔥' }, partnerSession);
    await run('setReaction', { gameId: 1, reaction: null }, partnerSession);
    expect(sent).toHaveLength(1);

    // A new score keeps the reaction, an emptied rating drops it.
    await run('setReaction', { gameId: 1, reaction: '❤️' }, partnerSession);
    await run('setMyRating', { gameId: 1, rating: { score: 8, comment: 'топ' } });
    expect(repo.games[0].ratings[0].reactions).toEqual([{ user_id: 222, emoji: '❤️' }]);
    await run('setMyRating', { gameId: 1, rating: { score: null, comment: null } });
    expect(repo.games[0].ratings[0].reactions).toEqual([]);
  });

  it('works for five: news go to everyone else, a reaction only to its addressee', async () => {
    const repo = new MemoryRepo();
    const people = [1, 2, 3, 4, 5].map((id) => ({ id, name: `P${id}` }));
    let sent: number[] = [];
    const run = (id: number, action: string, input: Record<string, unknown>) =>
      handle(action, input, sessionFor(people, id)!, repo, (chatId) => void sent.push(chatId));

    await run(3, 'createGame', { game: gameInput, myRating: { score: 9, comment: null } });
    expect(sent).toEqual([1, 2, 4, 5]);
    await run(1, 'setMyRating', { gameId: 1, rating: { score: 5, comment: null } });

    sent = [];
    await run(2, 'setReaction', { gameId: 1, userId: 3, reaction: '🔥' });
    await run(4, 'setReaction', { gameId: 1, userId: 3, reaction: '👍' });
    await run(2, 'setReaction', { gameId: 1, userId: 3, reaction: '😂' });
    await run(2, 'setReaction', { gameId: 1, userId: 1, reaction: '👎' });
    expect(sent).toEqual([3, 3, 3, 1]);
    const g = await run(4, 'setReaction', { gameId: 1, userId: 3, reaction: null });
    expect(g).toMatchObject({
      ratings: [
        { userId: 3, reactions: [{ userId: 2, emoji: '😂' }] },
        { userId: 1, reactions: [{ userId: 2, emoji: '👎' }] },
      ],
    });

    // Own rating, a stranger, nobody named, and no rating yet.
    for (const userId of [2, 99, undefined, 5])
      await expectApiError(run(2, 'setReaction', { gameId: 1, userId, reaction: '🔥' }), 'VALIDATION');
  });

  it('updates and deletes games, cleaning up uploaded covers', async () => {
    const repo = new MemoryRepo();
    const uploaded = (await handle('uploadCover', { data: btoa('jpegbytes'), mime: 'image/jpeg' }, session, repo, undefined, () => UUID)) as {
      fileId: string;
    };
    expect(uploaded.fileId).toBe(`${UUID}.jpg`);
    expect(repo.covers.has(uploaded.fileId)).toBe(true);

    await handle('createGame', { game: { ...gameInput, coverFileId: uploaded.fileId } }, session, repo);
    const url = (await handle('getCoverUrl', { fileId: uploaded.fileId }, session, repo)) as { url: string };
    expect(url.url).toContain(uploaded.fileId);

    // Switching to a link removes the old uploaded file.
    await handle('updateGame', { id: 1, game: { ...gameInput, coverUrl: 'https://x.test/c.jpg' } }, partnerSession, repo);
    expect(repo.covers.size).toBe(0);
    expect(repo.games[0].cover_url).toBe('https://x.test/c.jpg');

    await handle('deleteGame', { id: 1 }, session, repo);
    expect(repo.games).toHaveLength(0);
    await expectApiError(handle('deleteGame', { id: 1 }, session, repo), 'NOT_FOUND');
    await expectApiError(handle('updateGame', { id: 1, game: gameInput }, session, repo), 'NOT_FOUND');
  });

  it('validates cover uploads and ids', async () => {
    const repo = new MemoryRepo();
    await expectApiError(handle('uploadCover', { data: btoa('x'), mime: 'image/gif' }, session, repo), 'VALIDATION');
    await expectApiError(handle('uploadCover', { data: '', mime: 'image/jpeg' }, session, repo), 'VALIDATION');
    await expectApiError(
      handle('uploadCover', { data: 'A'.repeat(3_000_000), mime: 'image/jpeg' }, session, repo),
      'VALIDATION',
    );
    await expectApiError(handle('getCoverUrl', { fileId: '../secret' }, session, repo), 'VALIDATION');
    await expectApiError(
      handle('createGame', { game: { ...gameInput, coverFileId: 'not-a-uuid.jpg' } }, session, repo),
      'VALIDATION',
    );
  });
});
