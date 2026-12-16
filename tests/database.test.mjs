import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'

test('workspace policies deny anon and isolate reads, updates, deletion and ownership', async () => {
  const db = new PGlite()
  const a = crypto.randomUUID(),
    b = crypto.randomUUID()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key);
      insert into auth.users values ('${a}'),('${b}');
      create function auth.uid() returns uuid language sql stable as
        'select current_setting(''request.jwt.claim.sub'',true)::uuid';
      grant usage on schema auth to authenticated;
    `)
    for (const name of readdirSync('supabase/migrations').sort())
      await db.exec(readFileSync('supabase/migrations/' + name, 'utf8'))
    await db.exec('set role anon')
    await assert.rejects(db.query('select * from garden_workspaces'), /permission denied/)
    await db.exec('reset role; set role authenticated')
    const login = (id) => db.query("select set_config('request.jwt.claim.sub',$1,false)", [id])
    const insert = (id) =>
      db.query('insert into garden_workspaces values ($1,gen_random_uuid(),$2)', [
        id,
        JSON.stringify({ gardens: [{ name: 'Private' }], custom: [] }),
      ])
    await login(a)
    await insert(a)
    await assert.rejects(insert(b), /row-level security/)
    await assert.rejects(db.query('update garden_workspaces set owner_id=$1', [b]), /row-level security/)
    await login(b)
    assert.equal((await db.query('select * from garden_workspaces')).rows.length, 0)
    assert.equal((await db.query('update garden_workspaces set revision=gen_random_uuid()')).affectedRows, 0)
    assert.equal((await db.query('delete from garden_workspaces')).affectedRows, 0)
    await insert(b)
    const row = (await db.query('select * from garden_workspaces')).rows[0]
    assert.equal(row.owner_id, b)
    const save = () =>
      db.query('update garden_workspaces set revision=gen_random_uuid() where revision=$1', [row.revision])
    assert.equal((await save()).affectedRows, 1)
    assert.equal((await save()).affectedRows, 0)
    await login(a)
    assert.equal((await db.query('select * from garden_workspaces')).rows[0].owner_id, a)
  } finally {
    await db.close()
  }
})
