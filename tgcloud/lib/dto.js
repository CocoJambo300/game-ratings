// lib/dto.js — DB rows → JSON sent to the Mini App (shape of src/domain/types.ts Game).
// Pure module, unit-tested locally.

/** Date | number (ms) | string → ISO 8601 string. */
export function toIso(v) {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'number') return new Date(v).toISOString();
  if (typeof v === 'string') return new Date(v).toISOString();
  return new Date(0).toISOString();
}

export function ratingDto(row) {
  return {
    userId: row.userId,
    score: row.score ?? null,
    comment: row.comment ?? null,
    updatedAt: toIso(row.updatedAt),
  };
}

/** One game with the rating rows that belong to it. */
export function gameDto(row, ratingRows) {
  return {
    id: row.id,
    title: row.title,
    platform: row.platform,
    finishedAt: row.finishedAt ?? null,
    status: row.status,
    hours: row.hours ?? null,
    coverUrl: row.coverUrl ?? null,
    coverFileId: row.coverFileId ?? null,
    coverThumbFileId: row.coverThumbFileId ?? null,
    createdBy: row.createdBy,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
    ratings: ratingRows.filter((r) => r.gameId === row.id).map(ratingDto),
  };
}

/** Joins all games with all ratings in memory (the list is small). */
export function gamesDto(gameRows, ratingRows) {
  const byGame = new Map();
  for (const r of ratingRows) {
    if (!byGame.has(r.gameId)) byGame.set(r.gameId, []);
    byGame.get(r.gameId).push(r);
  }
  return gameRows.map((g) => gameDto(g, byGame.get(g.id) ?? []));
}
