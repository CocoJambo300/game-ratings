import { FREE_LIMITS, MAX_MEMBERS, type Access } from '../domain/access';
import type { GroupStats } from '../domain/admin';
import type { Section } from '../domain/sections';
import type {
  Game,
  GameInput,
  Member,
  Rating,
  RatingInput,
  Reaction,
  Session,
  UploadedCover,
  UserId,
} from '../domain/types';
import {
  hasErrors,
  normalizeGameInput,
  normalizeRatingInput,
  validateGameInput,
  validateRatingInput,
} from '../domain/validate';
import type { DataProvider } from './DataProvider';
import { AccessDeniedError, DataError } from './errors';
import { MOCK_MEMBERS, SEED_GAMES } from './mockSeed';

// Stored rows mirror the server tables (games / ratings) so the mock behaves
// like the real backend, including "delete game → delete its ratings".
type GameRow = Omit<Game, 'ratings'>;
interface RatingRow extends Rating {
  gameId: number;
}
interface MockDb {
  nextGameId: number;
  nextCoverId: number;
  games: GameRow[];
  ratings: RatingRow[];
}

const DB_KEY = 'game-ratings:mock:v1';
const COVER_KEY = (id: string) => `game-ratings:mock:cover:${id}`;

export interface MockOptions {
  /** Which fake member is "me": 1 or 2. */
  meId?: UserId;
  /** How many people are in the group: 2 to 5. */
  members?: number;
  /** Adds a second group where the user is still alone. */
  secondGroup?: boolean;
  /** Simulate a user who is not on the allow-list. */
  denied?: boolean;
  /** Which step of getting access to show. */
  access?: Access['status'];
  /** Artificial latency, ms. */
  latency?: number;
}

function seedDb(): MockDb {
  const now = new Date().toISOString();
  const db: MockDb = { nextGameId: 1, nextCoverId: 1, games: [], ratings: [] };
  for (const s of SEED_GAMES) {
    const id = db.nextGameId++;
    db.games.push({
      id,
      kind: s.kind ?? 'game',
      title: s.title,
      platform: s.platform,
      finishedAt: s.finishedAt,
      status: s.status,
      hours: s.hours,
      coverUrl: null,
      coverFileId: null,
      coverThumbFileId: null,
      seasons: s.seasons ?? [],
      episodeRatings: (s.seasons ?? []).flatMap((n, i) =>
        MOCK_MEMBERS.map((m) => ({
          userId: m.id,
          season: i + 1,
          scores: Array.from({ length: n }, (_, e) => 6 + ((e * 3 + m.id * 2 + i) % 5)),
        })),
      ),
      createdBy: MOCK_MEMBERS[id % 2].id,
      createdAt: now,
      updatedAt: now,
    });
    MOCK_MEMBERS.forEach((m, i) => {
      // Only the first two have hand-written scores.
      const score = i < 2 ? s.scores[i] : s.status === 'planned' ? null : 4 + ((id * 3 + i * 5) % 7);
      const comment = s.comments?.[i] ?? null;
      if (score !== null || comment !== null) {
        db.ratings.push({ gameId: id, userId: m.id, score, comment, reactions: [], updatedAt: now });
      }
    });
  }
  return db;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export class MockProvider implements DataProvider {
  private readonly meId: UserId;
  private readonly denied: boolean;
  private readonly latency: number;
  private members: Member[];
  private groupId = 1;
  private names: Record<number, string> = { 1: 'Группа 1', 2: 'Группа 2' };
  private secondGroup: boolean;
  private access: Access['status'];
  private sections: Section[] = ['games', 'cinema'];

  constructor(options: MockOptions = {}) {
    this.meId = options.meId === 2 ? 2 : 1;
    this.denied = options.denied ?? false;
    this.members = MOCK_MEMBERS.slice(0, Math.min(MAX_MEMBERS, Math.max(2, options.members ?? 2)));
    this.secondGroup = options.secondGroup ?? false;
    this.latency = options.latency ?? 250;
    this.access = options.access ?? 'ready';
  }

  /** Drops all local data and restores the seed list. */
  static reset(): void {
    localStorage.removeItem(DB_KEY);
  }

  private async tick(): Promise<void> {
    await new Promise((r) => setTimeout(r, this.latency));
    if (this.denied) throw new AccessDeniedError();
  }

  private load(): MockDb {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      try {
        return JSON.parse(raw) as MockDb;
      } catch {
        // fall through to a fresh seed
      }
    }
    const db = seedDb();
    this.save(db);
    return db;
  }

  private save(db: MockDb): void {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  }

  private assemble(db: MockDb, row: GameRow): Game {
    const ratings = db.ratings
      .filter((r) => r.gameId === row.id && this.members.some((m) => m.id === r.userId))
      // Data saved before groups of five has no `reactions`.
      .map(({ gameId: _gameId, ...r }) => ({ ...r, reactions: r.reactions ?? [] }));
    // Data saved before «Кино» has no kind.
    const episodeRatings = (row.episodeRatings ?? [])
      .filter((e) => e.season <= row.seasons.length && this.members.some((m) => m.id === e.userId))
      .map((e) => ({ ...e, scores: e.scores.slice(0, row.seasons[e.season - 1]) }));
    return { ...row, kind: row.kind ?? 'game', ratings, seasons: row.seasons ?? [], episodeRatings };
  }

  private findGame(db: MockDb, id: number): GameRow {
    const row = db.games.find((g) => g.id === id);
    if (!row) throw new DataError('Запись не найдена — возможно, её уже удалили', 'NOT_FOUND');
    return row;
  }

  private checkGame(input: GameInput): GameInput {
    const normalized = normalizeGameInput(input);
    const errors = validateGameInput(normalized);
    if (hasErrors(errors)) throw new DataError(Object.values(errors).join('; '), 'VALIDATION');
    return normalized;
  }

  private writeRating(db: MockDb, gameId: number, input: RatingInput): void {
    const rating = normalizeRatingInput(input);
    const errors = validateRatingInput(rating);
    if (hasErrors(errors)) throw new DataError(Object.values(errors).join('; '), 'VALIDATION');
    const now = new Date().toISOString();
    const existing = db.ratings.find((r) => r.gameId === gameId && r.userId === this.meId);
    if (existing) {
      Object.assign(existing, rating, { updatedAt: now });
      if (rating.score === null && rating.comment === null) existing.reactions = [];
    } else db.ratings.push({ gameId, userId: this.meId, ...rating, reactions: [], updatedAt: now });
  }

  private async session(): Promise<Session> {
    await this.tick();
    const me = this.members.find((m) => m.id === this.meId)!;
    return { me, others: this.members.filter((m) => m !== me) };
  }

  async getAccess(): Promise<Access> {
    const invite = `https://t.me/ratings_GE_bot?start=${'0'.repeat(32)}`;
    const others = this.members.filter((m) => m.id !== this.meId).map((m) => m.name);
    const groups = [
      { id: 1, name: this.names[1], sections: this.sections, others },
      ...(this.secondGroup ? [{ id: 2, name: this.names[2], sections: this.sections, others: [] }] : []),
    ];
    const common = { groupId: this.groupId, groups, newGroupStars: 250, stars: 100 };
    if (this.access === 'ready')
      return { status: 'ready', ...common, session: await this.session(), invite: this.members.length < MAX_MEMBERS ? invite : null, canLeave: true, removable: this.meId === 1 ? this.members.slice(1).map((m) => m.id) : [], plus: false, limits: FREE_LIMITS, sections: this.sections, admin: this.meId === 1 };
    await this.tick();
    if (this.access === 'invite') return { status: 'invite', link: invite, ...common };
    return this.access === 'none' ? { status: 'none', newGroupStars: 0 } : { status: this.access, ...common };
  }

  setSections(sections: Section[]): Promise<Access> {
    this.sections = sections;
    return this.getAccess();
  }

  renameGroup(name: string): Promise<Access> {
    this.names[this.groupId] = name.trim();
    return this.getAccess();
  }

  requestAccess(sections: Section[], another = false): Promise<Access> {
    if (another) {
      this.secondGroup = true;
      return this.openGroup(2);
    }
    this.sections = sections;
    this.access = 'invite';
    return this.getAccess();
  }

  openGroup(id: number): Promise<Access> {
    this.groupId = id;
    this.access = id === 2 ? 'invite' : 'ready';
    return this.getAccess();
  }

  createGroupLink(): Promise<string> {
    return this.createSupportLink();
  }

  leaveGroup(): Promise<Access> {
    if (this.groupId === 2) {
      this.secondGroup = false;
      return this.openGroup(1);
    }
    this.access = 'none';
    return this.getAccess();
  }

  removeMember(userId: UserId): Promise<Access> {
    this.members = this.members.filter((m) => m.id !== userId);
    if (this.members.length < 2) this.access = 'invite';
    return this.getAccess();
  }

  async getAdminStats(): Promise<GroupStats[]> {
    await this.tick();
    const createdAt = '2026-12-29T09:00:00Z';
    const rest = { createdAt, home: false, stars: 0, lastActivity: createdAt };
    return [
      { ...rest, id: 3, name: 'Группа 1', members: ['@marina'], games: 0, cinema: 0, covers: 0, lastActivity: null },
      { ...rest, id: 2, name: 'Киноклуб', members: ['@oleg', '@ira', '@pavel'], games: 34, cinema: 12, covers: 20, stars: 250 },
      { ...rest, id: 1, name: this.names[1], home: true, members: this.members.map((m) => m.name), games: 10, cinema: 4, covers: 0 },
    ];
  }

  createSupportLink(): Promise<string> {
    return Promise.reject(new DataError('Звёзды работают только внутри Telegram', 'UNSUPPORTED'));
  }

  async listGames(): Promise<Game[]> {
    await this.tick();
    const db = this.load();
    return db.games.map((g) => this.assemble(db, g));
  }

  async createGame(input: GameInput, myRating: RatingInput | null): Promise<Game> {
    await this.tick();
    const data = this.checkGame(input);
    const db = this.load();
    const now = new Date().toISOString();
    const row: GameRow = {
      id: db.nextGameId++,
      ...data,
      seasons: [],
      episodeRatings: [],
      createdBy: this.meId,
      createdAt: now,
      updatedAt: now,
    };
    db.games.push(row);
    if (myRating && (myRating.score !== null || myRating.comment)) {
      this.writeRating(db, row.id, myRating);
    }
    this.save(db);
    return this.assemble(db, row);
  }

  async updateGame(id: number, input: GameInput): Promise<Game> {
    await this.tick();
    const data = this.checkGame(input);
    const db = this.load();
    const row = this.findGame(db, id);
    Object.assign(row, data, { updatedAt: new Date().toISOString() });
    this.save(db);
    return this.assemble(db, row);
  }

  async deleteGame(id: number): Promise<void> {
    await this.tick();
    const db = this.load();
    this.findGame(db, id);
    db.ratings = db.ratings.filter((r) => r.gameId !== id);
    db.games = db.games.filter((g) => g.id !== id);
    this.save(db);
  }

  async setMyRating(gameId: number, rating: RatingInput): Promise<Game> {
    await this.tick();
    const db = this.load();
    const row = this.findGame(db, gameId);
    this.writeRating(db, gameId, rating);
    this.save(db);
    return this.assemble(db, row);
  }

  async setReaction(gameId: number, userId: UserId, reaction: Reaction | null): Promise<Game> {
    await this.tick();
    const db = this.load();
    const row = this.findGame(db, gameId);
    const target = db.ratings.find((r) => r.gameId === gameId && r.userId === userId && userId !== this.meId);
    if (!target || (target.score === null && target.comment === null))
      throw new DataError('Пока не на что реагировать: оценки ещё нет', 'VALIDATION');
    target.reactions = (target.reactions ?? []).filter((r) => r.userId !== this.meId);
    if (reaction) target.reactions.push({ userId: this.meId, emoji: reaction });
    this.save(db);
    return this.assemble(db, row);
  }

  async setSeasons(gameId: number, seasons: number[]): Promise<Game> {
    await this.tick();
    const db = this.load();
    const row = this.findGame(db, gameId);
    row.seasons = seasons;
    this.save(db);
    return this.assemble(db, row);
  }

  async rateEpisode(gameId: number, season: number, episode: number, score: number | null): Promise<Game> {
    await this.tick();
    const db = this.load();
    const row = this.findGame(db, gameId);
    row.episodeRatings ??= [];
    let mine = row.episodeRatings.find((e) => e.userId === this.meId && e.season === season);
    if (!mine) row.episodeRatings.push((mine = { userId: this.meId, season, scores: [] }));
    while (mine.scores.length < episode) mine.scores.push(null);
    mine.scores[episode - 1] = score;
    this.save(db);
    return this.assemble(db, row);
  }

  async uploadCover(image: Blob): Promise<UploadedCover> {
    await this.tick();
    const db = this.load();
    const fileId = `mock-cover-${db.nextCoverId++}`;
    try {
      localStorage.setItem(COVER_KEY(fileId), await blobToDataUrl(image));
    } catch {
      throw new DataError('Не хватает места в localStorage для картинки', 'STORAGE_FULL');
    }
    this.save(db);
    return { fileId, thumbFileId: null };
  }

  async getCoverImage(fileId: string): Promise<Blob> {
    await this.tick();
    const dataUrl = localStorage.getItem(COVER_KEY(fileId));
    if (!dataUrl) throw new DataError('Картинка не найдена', 'NOT_FOUND');
    return (await fetch(dataUrl)).blob();
  }
}
