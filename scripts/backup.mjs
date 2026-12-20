import postgres from 'postgres'
import { mkdir, readFile, writeFile, rename, readdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
export async function backup() {
  const url = new URL(process.env.DATABASE_URL)
  if (
    url.hostname !== '127.0.0.1' ||
    url.port !== '55437' ||
    !['/postgres', '/fluxo_test'].includes(url.pathname)
  )
    throw Error('Use o banco local.')
  const sql = postgres(url.toString(), { max: 1, prepare: false, onnotice: () => {} })
  const dir = '.local/backups' + url.pathname
  try {
    await mkdir(dir, { recursive: true })
    const day = new Date().toISOString().slice(0, 10)
    const file = dir + '/' + day + '.json.gz'
    const tables =
      await sql`select tablename from pg_tables where schemaname='fluxo' order by tablename`
    if (!tables.length) throw Error('Banco vazio')
    if (!(await readdir(dir)).includes(day + '.json.gz')) {
      const snapshot = await sql.begin('isolation level repeatable read read only', async (tx) => {
        const data = {}
        for (const { tablename: k } of tables) {
          const [r] =
            await tx`select coalesce(jsonb_agg(to_jsonb(t)),'[]')::text as content from fluxo.${tx(k)} t`
          data[k] = r.content
        }
        return data
      })
      const tmp = file + '.' + randomUUID()
      await writeFile(tmp, gzipSync(JSON.stringify(snapshot)), { mode: 0o600 })
      await rename(tmp, file)
    }
    const saved = JSON.parse(gunzipSync(await readFile(file)).toString())
    await sql.begin(async (tx) => {
      for (const { tablename: k } of tables) {
        if (!(k in saved)) continue
        await tx`create temporary table restore_check (like fluxo.${tx(k)} including constraints) on commit drop`
        await tx`insert into restore_check select * from jsonb_populate_recordset(null::fluxo.${tx(k)},${saved[k]}::text::jsonb)`
        const [check] = await tx`select count(*)::int as n from restore_check`
        if (check.n !== JSON.parse(saved[k]).length) throw Error('Falha ao recuperar ' + k)
        await tx`drop table pg_temp.restore_check`
      }
    })
    console.log('Backup local verificado em tabelas temporárias:', file)
  } finally {
    await sql.end()
  }
}
