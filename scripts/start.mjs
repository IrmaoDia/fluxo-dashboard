import { spawn } from 'node:child_process'
import { createConnection } from 'node:net'
import { existsSync } from 'node:fs'
const portBusy = (port) =>
  new Promise((resolve) => {
    const socket = createConnection({ port, host: '127.0.0.1' })
    socket.once('connect', () => {
      socket.end()
      resolve(true)
    })
    socket.once('error', () => resolve(false))
  })
if (await portBusy(3000))
  throw Error('Porta 3000 em uso. Confira http://127.0.0.1:3000 antes de iniciar outra instância.')
if (existsSync('.env.local')) process.loadEnvFile('.env.local')
if (process.env.DATABASE_URL && new URL(process.env.DATABASE_URL).host !== '127.0.0.1:55437')
  throw Error('Use npm run dev com banco externo.')
if (process.env.MIGRATION_URL) throw Error('Remova MIGRATION_URL para rodar somente o banco local.')
if (await portBusy(55437)) {
  if (!process.env.DATABASE_URL) throw Error('Porta do banco em uso e .env.local ausente.')
  await import('./migrate.mjs')
  await import('./daily.mjs')
} else await import('./local.mjs')
const child = spawn(
  process.execPath,
  ['node_modules/next/dist/bin/next', 'dev', '--webpack', '-H', '127.0.0.1'],
  { stdio: 'inherit' },
)
child.on('exit', (code) => process.exit(code || 0))
