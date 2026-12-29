// Turns a copy made by backup.mjs into SQL for a NEW, empty project with all migrations applied:
//   node scripts/restore-sql.mjs <copy.json.gz> <out.sql>
// The SQL refuses to run where there are records already. Covers are uploaded separately,
// into the bucket `covers`, keeping their folders.
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { TABLES } from './backup.mjs';

export function restoreSql({ tables }) {
  const tag = `$b${randomUUID().replaceAll('-', '')}$`; // cannot occur in the data
  const out = [
    'begin;',
    `do $$ begin
  if exists (select from public.members) or exists (select from public.games) then
    raise exception 'The database is not empty';
  end if;
end $$;`,
    'delete from public.groups;',
  ];
  for (const table of Object.keys(TABLES)) {
    const rows = tables[table] ?? [];
    if (rows.length === 0) continue;
    const cols = Object.keys(rows[0]).map((c) => `"${c}"`).join(', ');
    for (let i = 0; i < rows.length; i += 1000)
      out.push(
        `insert into public.${table} (${cols}) overriding system value
  select ${cols} from jsonb_populate_recordset(null::public.${table}, ${tag}${JSON.stringify(rows.slice(i, i + 1000))}${tag});`,
      );
    if (TABLES[table].join() === 'id')
      out.push(`select setval(pg_get_serial_sequence('public.${table}', 'id'), (select max(id) from public.${table}));`);
  }
  return [...out, 'commit;', ''].join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , from, to] = process.argv;
  if (!from || !to) {
    console.error('node scripts/restore-sql.mjs <copy.json.gz> <out.sql>');
    process.exit(2);
  }
  writeFileSync(to, restoreSql(JSON.parse(gunzipSync(readFileSync(from)).toString('utf8'))));
}
