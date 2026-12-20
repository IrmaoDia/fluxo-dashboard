import { z } from 'zod'
import { amount, day, text, currency, uuid, ensure } from './domain'
const count = z.number().int().min(0).max(100000000)
export const ledgerEntry = z.object({
  date: day,
  amount_minor: amount.positive(),
  currency,
  account_id: uuid.nullable(),
  kind: z.enum(['Faturamento', 'Despesa']),
  description: text,
  sales: count,
  customers: count,
  visits: count,
})
export type LedgerEntry = z.infer<typeof ledgerEntry> & { id: string; archived_at: string | null }
export function result(rows: LedgerEntry[], ads: number) {
  let income = 0,
    expenses = 0,
    sales = 0,
    customers = 0,
    visits = 0
  for (const r of rows) {
    if (r.archived_at) continue
    if (r.kind === 'Despesa') expenses += r.amount_minor
    else {
      income += r.amount_minor
      sales += r.sales
      customers += r.customers
      visits += r.visits
    }
  }
  ensure(Number.isSafeInteger(income) && Number.isSafeInteger(expenses + ads), 'Reduza o período.')
  return { income, expenses, sales, customers, visits, profit: income - expenses - ads, ads }
}
