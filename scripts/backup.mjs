// Backup of the live database and covers to a local folder:
//   <dest>/db/<date>.json.gz   every table, one file per run, nothing is ever deleted;
//   <dest>/covers/…            only new files are downloaded (a cover never changes under its name).
// Usage: node scripts/backup.mjs <dest>, with SUPABASE_URL and SUPABASE_SECRET_KEY in the environment.
// On Windows scripts/backup.ps1 does that. Turning a copy into SQL: scripts/restore-sql.mjs.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

/** All tables with their primary keys, parents before children (test/backup.test.ts compares it with the migrations). */
export const TABLES = {
  groups: ['id'],
  members: ['user_id', 'group_id'],
  games: ['id'],
  ratings: ['id'],
  reactions: ['rating_id', 'user_id'],
  episode_ratings: ['game_id', 'user_id', 'season'],
  payments: ['charge_id'],
  daily_usage: ['user_id', 'kind'],
};

const PAGE = 1000;
/** Names come from the server: nothing else may become a path on this computer. */
const COVER = /^(\d+\/)?[0-9a-f-]{36}\.(jpg|png|webp)$/;

export async function backup({ url, key, dest, now = new Date(), log = console.log }) {
  // Legacy keys are JWTs and go into both headers, new ones (sb_secret_…) only into apikey.
  const headers = { apikey: key, ...(key.startsWith('eyJ') && { Authorization: `Bearer ${key}` }) };
  const request = async (path, init = {}) => {
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetch(url + path, {
          ...init,
          headers: { ...headers, ...init.headers },
          signal: AbortSignal.timeout(60_000),
        });
        if (res.status < 500 || attempt === 3) return res;
        await res.body?.cancel();
      } catch (e) {
        if (attempt === 3) throw e;
      }
      await new Promise((r) => setTimeout(r, attempt * 2000));
    }
  };
  const ok = async (what, res) => {
    if (!res.ok) throw new Error(`${what}: ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res;
  };

  const tables = {};
  for (const [table, pk] of Object.entries(TABLES)) {
    const rows = [];
    for (let total = Infinity; rows.length < total; ) {
      const res = await ok(
        table,
        await request(`/rest/v1/${table}?select=*&order=${pk.join(',')}&limit=${PAGE}&offset=${rows.length}`, {
          headers: { Prefer: 'count=exact' },
        }),
      );
      const page = await res.json();
      total = Number(res.headers.get('content-range')?.split('/')[1]);
      if (!Number.isInteger(total)) throw new Error(`${table}: сервер не сообщил число строк`);
      if (page.length === 0 && rows.length < total) throw new Error(`${table}: получено ${rows.length} из ${total}`);
      rows.push(...page);
    }
    tables[table] = rows;
  }
  // A copy without people is a mistake, not a backup.
  if (tables.groups.length === 0 || tables.members.length === 0) throw new Error('База пришла пустой, копия не сохранена');

  const stamp = now.toISOString().slice(0, 19).replaceAll(':', '-');
  const file = join(dest, 'db', `${stamp}.json.gz`);
  save(file, gzipSync(JSON.stringify({ version: 1, createdAt: now.toISOString(), tables })));
  JSON.parse(gunzipSync(readFileSync(file)).toString('utf8'));
  log(`База: ${Object.entries(tables).map(([t, r]) => `${t} ${r.length}`).join(', ')}`);

  const list = async (prefix) => {
    const all = [];
    for (;;) {
      const res = await ok(
        'Список обложек',
        await request('/storage/v1/object/list/covers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prefix, limit: PAGE, offset: all.length, sortBy: { column: 'name', order: 'asc' } }),
        }),
      );
      const page = await res.json();
      all.push(...page);
      if (page.length < PAGE) return all;
    }
  };
  const root = await list('');
  const paths = root.filter((e) => e.id !== null).map((e) => e.name);
  for (const folder of root.filter((e) => e.id === null && /^\d+$/.test(e.name)))
    for (const e of await list(folder.name)) if (e.id !== null) paths.push(`${folder.name}/${e.name}`);

  const missing = paths.filter((p) => COVER.test(p) && !existsSync(join(dest, 'covers', p)));
  let saved = 0;
  const queue = [...missing];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let p; (p = queue.shift()); ) {
        const res = await request(`/storage/v1/object/authenticated/covers/${p}`);
        // Deleted while we were copying (storage answers 400 or 404).
        if (res.status === 404 || (res.status === 400 && /not.?found/i.test(await res.clone().text()))) continue;
        await ok(p, res);
        save(join(dest, 'covers', p), Buffer.from(await res.arrayBuffer()));
        saved++;
      }
    }),
  );
  log(`Обложки: всего ${paths.length}, новых ${saved}`);
  return { file, covers: paths.length, saved };
}

/** Never leaves a half-written file under the final name. */
function save(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.part`, data);
  renameSync(`${path}.part`, path);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
  const dest = process.argv[2];
  if (!url || !key || !dest) {
    console.error('Нужны SUPABASE_URL, SUPABASE_SECRET_KEY и папка');
    process.exit(2);
  }
  backup({ url, key: key.trim(), dest }).catch((e) => {
    console.error(`Ошибка: ${e.message}`);
    process.exitCode = 1;
  });
}
