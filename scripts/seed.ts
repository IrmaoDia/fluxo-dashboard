import { write } from '../src/services/db'
import { validate, commit } from '../src/services/imports'
import { today, shift } from '../src/lib/finance'
async function main() {
  await import('./testdb.mjs')
  const d = today('America/Sao_Paulo')
  const records = Array.from({ length: 30 }, (_, i) => ({
    date: shift(d, i - 29),
    platform: 'meta_ads',
    account_name: 'Demonstração local',
    account_external_id: 'demo-001',
    campaign_name: 'Teste local',
    campaign_external_id: 'demo-01',
    category: i % 3 ? 'Vendas' : 'Aquecimento',
    amount_minor: 1000 + ((i * 547) % 5000),
    currency: 'BRL',
  }))
  const v = await write('admin', 'validate', (c) =>
    validate(c, {
      source: 'arquivo',
      external_source: 'arquivo',
      granularity: 'daily_campaign',
      timezone: 'America/Sao_Paulo',
      period_start: records[0].date,
      period_end: d,
      currency: 'BRL',
      records,
    }),
  )
  const r = await write('admin', 'commit', (c) => commit(c, v.validation_id, v.validation_id))
  console.log('Seed somente em fluxo_test', r.status)
}
main().catch(() => {
  console.error('Não foi possível executar o seed de testes.')
  process.exitCode = 1
})
