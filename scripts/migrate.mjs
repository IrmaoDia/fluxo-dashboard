import postgres from 'postgres'
import { readdirSync, readFileSync } from 'node:fs'
const url = process.env.MIGRATION_URL || process.env.DATABASE_URL
if (!url) throw Error('Defina DATABASE_URL')
const sql = postgres(url, {
  max: 1,
  onnotice: () => {},
  prepare: false,
  ssl: ['localhost', '127.0.0.1'].includes(new URL(url).hostname)
    ? false
    : { rejectUnauthorized: true, ca: process.env.DATABASE_CA?.replaceAll('\\n', '\n') },
})
try {
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(55703671)`
    await tx`create schema if not exists fluxo`
    await tx`revoke all on schema fluxo from public`
    await tx`create table if not exists fluxo.migrations(name text primary key, applied_at timestamptz default now())`
    for (const name of readdirSync('supabase/migrations')
      .filter((n) => n.endsWith('.sql'))
      .sort()) {
      if ((await tx`select name from fluxo.migrations where name=${name}`).length) continue
      await tx.unsafe(readFileSync('supabase/migrations/' + name, 'utf8')).simple()
      await tx`insert into fluxo.migrations(name) values(${name})`
      console.log('Aplicada', name)
    }
  })
} finally {
  await sql.end()
}
