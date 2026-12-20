import { expect, test } from 'vitest'
import { pace, range } from '../src/lib/finance'
test('média usa dias corridos e projeta apenas mês em curso com dados diários', () => {
  const day = '2024-02-10',
    p = range('Mês atual', day)
  const r = { date: p.from, amount_minor: 12345, granularity: 'daily_campaign' as const }
  expect(pace(p, [r], day)).toEqual({ elapsed: 10, daily: 1235, projected: 35801 })
  expect(pace(p, [{ ...r, date: p.to }], day)).toBeNull()
  expect(pace(p, [{ ...r, granularity: 'monthly_snapshot' }], day)).toBeNull()
  expect(pace(p, [r], p.to)?.projected).toBeNull()
  expect(pace(range('Todo o histórico', day), [r], day)).toBeNull()
})
