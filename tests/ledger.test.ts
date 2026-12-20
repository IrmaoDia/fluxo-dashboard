import { expect, test } from 'vitest'
import { admin } from '@/services/admin'
import { result } from '@/lib/ledger'
test('resultado separa anúncios, despesas e receitas e respeita arquivo e moeda', async () => {
  const data = {
    kind: 'Faturamento',
    amount_minor: 100000,
    date: '2180-01-10',
    currency: 'BRL',
    description: 'Teste',
    account_id: null,
    sales: 5,
    visits: 100,
    customers: 2,
  }
  const a: any = await admin({ action: 'ledgerAdd', data })
  const b: any = await admin({
    action: 'ledgerAdd',
    data: { ...data, kind: 'Despesa', amount_minor: 20000, sales: 0, visits: 0, customers: 0 },
  })
  const query = async (currency = 'BRL') =>
    ((await admin({ action: 'ledger', currency, from: data.date, to: data.date })) as any[]).filter(
      (x) => [a.id, b.id].includes(x.id),
    )
  expect(result(await query(), 30000)).toMatchObject({ profit: 50000, sales: 5 })
  expect(await query('EUR')).toHaveLength(0)
  await admin({ action: 'ledgerArchive', id: b.id })
  expect(result(await query(), 30000).profit).toBe(70000)
})
