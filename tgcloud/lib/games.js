// lib/games.js — database operations shared by the endpoints.

import { db, EndpointError } from 'sdk';
import { eq, sql } from 'sdk/db';
import { games, ratings } from '../schema.js';
import { gameDto, gamesDto } from './dto.js';

export async function listGames() {
  const [gameRows, ratingRows] = await Promise.all([
    db.select().from(games).all(),
    db.select().from(ratings).all(),
  ]);
  return gamesDto(gameRows, ratingRows);
}

/** One game as DTO; throws NOT_FOUND if it does not exist. */
export async function loadGame(id) {
  const row = await db.select().from(games).where(eq(games.id, id)).get();
  if (!row) throw new EndpointError('Игра не найдена — возможно, её уже удалили', { code: 'NOT_FOUND' });
  const ratingRows = await db.select().from(ratings).where(eq(ratings.gameId, id)).all();
  return gameDto(row, ratingRows);
}

export async function assertGameExists(id) {
  const row = await db.select({ id: games.id }).from(games).where(eq(games.id, id)).get();
  if (!row) throw new EndpointError('Игра не найдена — возможно, её уже удалили', { code: 'NOT_FOUND' });
}

/** Inserts a game and returns its id. */
export async function insertGame(value, userId) {
  const now = new Date();
  const [row] = await db
    .insert(games)
    .values({ ...value, createdBy: userId, createdAt: now, updatedAt: now })
    .returning({ id: games.id });
  return row.id;
}

export async function updateGame(id, value) {
  await assertGameExists(id);
  await db.update(games).set({ ...value, updatedAt: new Date() }).where(eq(games.id, id)).run();
}

/**
 * Upserts the member's own rating. Raw SQL because ON CONFLICT targets the
 * (game_id, user_id) pair of uidx_ratings_game_user; it is atomic.
 */
export async function upsertRating(gameId, userId, { score, comment }) {
  const now = Date.now();
  await db.run(sql`
    INSERT INTO ratings (game_id, user_id, score, comment, updated_at)
    VALUES (${gameId}, ${userId}, ${score}, ${comment}, ${now})
    ON CONFLICT (game_id, user_id) DO UPDATE SET
      score = excluded.score,
      comment = excluded.comment,
      updated_at = excluded.updated_at
  `);
}

/**
 * Deletes a game and its ratings. No transactions/FKs on the platform, so the
 * children go first: if the call breaks in between, the worst case is a game
 * without ratings — never ratings pointing at a missing game.
 */
export async function deleteGameCascade(id) {
  await assertGameExists(id);
  await db.delete(ratings).where(eq(ratings.gameId, id)).run();
  await db.delete(games).where(eq(games.id, id)).run();
}
