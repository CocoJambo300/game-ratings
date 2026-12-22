import { table, integer, text, real, index, uniqueIndex, check, sql } from 'sdk/db';

// No foreign keys on this platform: ratings.game_id is a logical link to games.id.
// Deleting a game deletes its ratings in code (lib/games.js → deleteGameCascade).

export const games = table(
  'games',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    title: text('title').notNull(),
    platform: text('platform').notNull(),
    /** Calendar date 'YYYY-MM-DD', optional. */
    finishedAt: text('finished_at'),
    /** 'completed' | 'playing' | 'planned' | 'dropped' */
    status: text('status').notNull(),
    hours: real('hours'),
    /** Cover as an external link… */
    coverUrl: text('cover_url'),
    /** …or uploaded to the service channel: file_id of the largest photo size… */
    coverFileId: text('cover_file_id'),
    /** …and of a small size for lists. */
    coverThumbFileId: text('cover_thumb_file_id'),
    /** Telegram user id of the member who added the game. */
    createdBy: integer('created_by').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => ({
    finishedIdx: index('idx_games_finished_at').on(t.finishedAt),
    statusCheck: check('chk_games_status', sql`${t.status} IN ('completed', 'playing', 'planned', 'dropped')`),
  }),
);

export const ratings = table(
  'ratings',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    gameId: integer('game_id').notNull(),
    /** Telegram user id of the member. */
    userId: integer('user_id').notNull(),
    /** 1–10, or NULL when only a comment is left. */
    score: integer('score'),
    comment: text('comment'),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => ({
    // One rating per (game, member); also serves lookups by game.
    gameUserUq: uniqueIndex('uidx_ratings_game_user').on(t.gameId, t.userId),
    scoreCheck: check('chk_ratings_score', sql`${t.score} IS NULL OR ${t.score} BETWEEN 1 AND 10`),
  }),
);
