import EmbeddedPostgres from 'embedded-postgres'
import { mkdirSync, existsSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { resolve } from 'node:path'
import postgres from 'postgres'
const databaseDir = resolve('.local/pg')
mkdirSync('.local', { recursive: true })
if (!existsSync('.env.local')) {
  if (existsSync(databaseDir + '/PG_VERSION'))
    throw Error('Recupere .env.local antes de iniciar a base existente.')
  writeFileSync(
    '.env.local',
    `DATABASE_URL=postgres://postgres:${randomBytes(28).toString('hex')}@127.0.0.1:55437/postgres
APP_URL=http://127.0.0.1:3000
FLUXO_MODE=local
`,
    { flag: 'wx', mode: 0o600 },
  )
}
process.loadEnvFile('.env.local')
const url = new URL(process.env.DATABASE_URL)
if (url.hostname !== '127.0.0.1' || url.port !== '55437' || process.env.MIGRATION_URL)
  throw Error('Configuração externa detectada. Use db:migrate.')
const pg = new EmbeddedPostgres({
  databaseDir,
  port: 55437,
  user: 'postgres',
  password: url.password,
  authMethod: 'scram-sha-256',
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  postgresFlags: ['-h', '127.0.0.1'],
  persistent: true,
  autoRehydrateSymlinks: true,
})
if (!existsSync(databaseDir + '/PG_VERSION')) await pg.initialise()
await pg.start()
const sql = postgres(process.env.DATABASE_URL)
if (!(await sql`select 1 from pg_database where datname='fluxo_test'`).length)
  await sql`create database fluxo_test`
await sql.end()
await import('./migrate.mjs')
await import('./daily.mjs')
console.log('PostgreSQL local pronto na porta 55437. Mantenha este processo aberto.')
