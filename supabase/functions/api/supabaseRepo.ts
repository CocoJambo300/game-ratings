// Repo implementation on supabase-js with the service role key (bypasses RLS).
// Runs only inside the Edge Function (Deno).

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import type { GameFields, GameRow, Repo, RepoLimits } from './repo.ts';

const BUCKET = 'covers';
/** Signed cover URLs live for a day; the client caches the image itself. */
const SIGNED_URL_SECONDS = 24 * 60 * 60;

const GAME_COLUMNS =
  'id, kind, title, platform, finished_at, status, hours, cover_url, cover_file_id, cover_thumb_file_id, created_by, created_at, updated_at, seasons, episode_ratings (user_id, season, scores), ratings (id, game_id, user_id, score, comment, updated_at, reactions (user_id, emoji))';

function fail(what: string, error: { message: string }): never {
  throw new Error(`${what}: ${error.message}`);
}

/** Covers of the home group were uploaded before groups existed and stay in the root. */
const folderOf = (group: { id: number; home: boolean }) => (group.home ? '' : String(group.id));

/**
 * The service role sees every group, so each query on `games` must be filtered
 * by `group_id`. Ratings are reached only after the service has found the game.
 */
export function createSupabaseRepo(db: SupabaseClient, group: { id: number; home: boolean }, limits: RepoLimits): Repo {
  const folder = folderOf(group);
  const objectPath = (path: string) => (folder ? `${folder}/${path}` : path);

  const listFiles = async () => {
    const { data, error } = await db.storage.from(BUCKET).list(folder, { limit: 1000 });
    if (error) fail('listFiles', error);
    // Folders of other groups in the root have no id.
    return (data ?? []).filter((f) => f.id !== null);
  };

  return {
    limits,

    async countGames() {
      const { count, error } = await db
        .from('games')
        .select('id', { count: 'exact', head: true })
        .eq('group_id', group.id);
      if (error) fail('countGames', error);
      return count ?? 0;
    },

    async countCovers() {
      const { count, error } = await db
        .from('games')
        .select('id', { count: 'exact', head: true })
        .eq('group_id', group.id)
        .not('cover_file_id', 'is', null);
      if (error) fail('countCovers', error);
      return count ?? 0;
    },

    async countFiles() {
      return (await listFiles()).length;
    },

    async removeUnusedFiles() {
      const { data, error } = await db.from('games').select('cover_file_id').eq('group_id', group.id);
      if (error) fail('usedCovers', error);
      const used = new Set((data ?? []).map((g) => g.cover_file_id));
      const hourAgo = Date.now() - 60 * 60 * 1000;
      const unused = (await listFiles()).filter((f) => !used.has(f.name) && Date.parse(f.created_at ?? '') < hourAgo);
      if (unused.length === 0) return;
      const res = await db.storage.from(BUCKET).remove(unused.map((f) => objectPath(f.name)));
      if (res.error) fail('removeUnusedFiles', res.error);
    },

    async listGames() {
      const { data, error } = await db.from('games').select(GAME_COLUMNS).eq('group_id', group.id);
      if (error) fail('listGames', error);
      return (data ?? []) as unknown as GameRow[];
    },

    async getGame(id) {
      const { data, error } = await db.from('games').select(GAME_COLUMNS).eq('group_id', group.id).eq('id', id).maybeSingle();
      if (error) fail('getGame', error);
      return (data as unknown as GameRow) ?? null;
    },

    async insertGame(fields: GameFields, createdBy: number) {
      const { data, error } = await db
        .from('games')
        .insert({ ...fields, created_by: createdBy, group_id: group.id })
        .select('id')
        .single();
      if (error) fail('insertGame', error);
      return (data as { id: number }).id;
    },

    async updateGame(id, fields) {
      const { data, error } = await db
        .from('games')
        .update({ ...fields, updated_at: new Date().toISOString() })
        .eq('group_id', group.id)
        .eq('id', id)
        .select('id');
      if (error) fail('updateGame', error);
      return (data ?? []).length > 0;
    },

    async deleteGame(id) {
      const { data, error } = await db.from('games').delete().eq('group_id', group.id).eq('id', id).select('*');
      if (error) fail('deleteGame', error);
      const row = (data ?? [])[0] as Omit<GameRow, 'ratings' | 'episode_ratings'> | undefined;
      return row ? { ...row, ratings: [], episode_ratings: [] } : null;
    },

    async upsertRating(gameId, userId, score, comment) {
      const { error } = await db.from('ratings').upsert(
        { game_id: gameId, user_id: userId, score, comment, updated_at: new Date().toISOString() },
        { onConflict: 'game_id,user_id' },
      );
      if (error) fail('upsertRating', error);
    },

    async setReaction(ratingId, userId, emoji) {
      const { error } =
        emoji === null
          ? await db.from('reactions').delete().eq('rating_id', ratingId).eq('user_id', userId)
          : await db
              .from('reactions')
              .upsert({ rating_id: ratingId, user_id: userId, emoji }, { onConflict: 'rating_id,user_id' });
      if (error) fail('setReaction', error);
    },

    async clearReactions(ratingId) {
      const { error } = await db.from('reactions').delete().eq('rating_id', ratingId);
      if (error) fail('clearReactions', error);
    },

    async setSeasons(gameId, seasons) {
      const { error } = await db.from('games').update({ seasons }).eq('group_id', group.id).eq('id', gameId);
      if (error) fail('setSeasons', error);
    },

    async rateEpisode(gameId, userId, season, episode, score) {
      const { error } = await db.rpc('rate_episode', {
        p_game: gameId,
        p_user: userId,
        p_season: season,
        p_episode: episode,
        p_score: score,
      });
      if (error) fail('rateEpisode', error);
    },

    async uploadCover(path, bytes, mime) {
      const { error } = await db.storage.from(BUCKET).upload(objectPath(path), bytes, { contentType: mime, upsert: false });
      if (error) fail('uploadCover', error);
    },

    async coverUrl(path) {
      const { data, error } = await db.storage.from(BUCKET).createSignedUrl(objectPath(path), SIGNED_URL_SECONDS);
      if (error) fail('coverUrl', error);
      return data!.signedUrl;
    },

    async removeCover(path) {
      const { error } = await db.storage.from(BUCKET).remove([objectPath(path)]);
      if (error) fail('removeCover', error);
    },
  };
}

/** Deletes all the covers of a group that no longer exists. */
export async function removeGroupCovers(db: SupabaseClient, groupId: number): Promise<void> {
  const bucket = db.storage.from(BUCKET);
  for (;;) {
    const { data, error } = await bucket.list(String(groupId), { limit: 100 });
    if (error) fail('listCovers', error);
    if (!data || data.length === 0) return;
    const res = await bucket.remove(data.map((f) => `${groupId}/${f.name}`));
    if (res.error) fail('removeCovers', res.error);
    if (!res.data || res.data.length === 0) return; // nothing was removed: do not loop forever
  }
}
