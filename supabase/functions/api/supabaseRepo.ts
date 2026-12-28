// Repo implementation on supabase-js with the service role key (bypasses RLS).
// Runs only inside the Edge Function (Deno).

import { createClient } from 'npm:@supabase/supabase-js@2';
import type { GameFields, GameRow, Repo } from './repo.ts';

const BUCKET = 'covers';
/** Signed cover URLs live for a day; the client caches the image itself. */
const SIGNED_URL_SECONDS = 24 * 60 * 60;

const GAME_COLUMNS =
  'id, kind, title, platform, finished_at, status, hours, cover_url, cover_file_id, cover_thumb_file_id, created_by, created_at, updated_at, ratings (game_id, user_id, score, comment, reaction, updated_at)';

function fail(what: string, error: { message: string }): never {
  throw new Error(`${what}: ${error.message}`);
}

export function createSupabaseRepo(url: string, serviceKey: string): Repo {
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  return {
    async listGames() {
      const { data, error } = await db.from('games').select(GAME_COLUMNS);
      if (error) fail('listGames', error);
      return (data ?? []) as unknown as GameRow[];
    },

    async getGame(id) {
      const { data, error } = await db.from('games').select(GAME_COLUMNS).eq('id', id).maybeSingle();
      if (error) fail('getGame', error);
      return (data as unknown as GameRow) ?? null;
    },

    async insertGame(fields: GameFields, createdBy: number) {
      const { data, error } = await db
        .from('games')
        .insert({ ...fields, created_by: createdBy })
        .select('id')
        .single();
      if (error) fail('insertGame', error);
      return (data as { id: number }).id;
    },

    async updateGame(id, fields) {
      const { data, error } = await db
        .from('games')
        .update({ ...fields, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select('id');
      if (error) fail('updateGame', error);
      return (data ?? []).length > 0;
    },

    async deleteGame(id) {
      const { data, error } = await db.from('games').delete().eq('id', id).select('*');
      if (error) fail('deleteGame', error);
      const row = (data ?? [])[0] as Omit<GameRow, 'ratings'> | undefined;
      return row ? { ...row, ratings: [] } : null;
    },

    async upsertRating(gameId, userId, score, comment) {
      const { error } = await db.from('ratings').upsert(
        { game_id: gameId, user_id: userId, score, comment, updated_at: new Date().toISOString() },
        { onConflict: 'game_id,user_id' },
      );
      if (error) fail('upsertRating', error);
    },

    async setReaction(gameId, userId, reaction) {
      const { data, error } = await db
        .from('ratings')
        .update({ reaction })
        .eq('game_id', gameId)
        .eq('user_id', userId)
        .select('id');
      if (error) fail('setReaction', error);
      return (data ?? []).length > 0;
    },

    async uploadCover(path, bytes, mime) {
      const { error } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: mime, upsert: false });
      if (error) fail('uploadCover', error);
    },

    async coverUrl(path) {
      const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS);
      if (error) fail('coverUrl', error);
      return data!.signedUrl;
    },

    async removeCover(path) {
      const { error } = await db.storage.from(BUCKET).remove([path]);
      if (error) fail('removeCover', error);
    },
  };
}
