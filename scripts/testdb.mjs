process.loadEnvFile('.env.local')
const url = new URL(process.env.DATABASE_URL)
if (url.hostname !== '127.0.0.1' || url.port !== '55437' || process.env.MIGRATION_URL)
  throw Error('Testes exigem o cluster local isolado.')
url.pathname = '/fluxo_test'
process.env.DATABASE_URL = url.toString()
await import('./migrate.mjs')
