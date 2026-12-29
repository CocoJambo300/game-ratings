import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
// @ts-expect-error plain JS script
import { TABLES } from '../scripts/backup.mjs';

it('backs up every table of the migrations', () => {
  const dir = 'supabase/migrations';
  const sql = readdirSync(dir).map((f) => readFileSync(`${dir}/${f}`, 'utf8')).join('\n');
  const created = [...sql.matchAll(/create table (?:if not exists )?public\.(\w+)/g)].map((m) => m[1]);
  expect(Object.keys(TABLES).sort()).toEqual(created.sort());
});
