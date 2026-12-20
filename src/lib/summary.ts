import {
  active,
  filterRows,
  pace,
  previous,
  report,
  shift,
  sum,
  today,
  month,
  variation,
  type Filter,
} from './finance'
import { type State } from './domain'
export function closing(day: string, frequency: string) {
  const to = shift(day, -1)
  if (frequency === 'Mensal') return { from: month(day, -1), to: shift(month(day), -1) }
  if (frequency === 'Semanal') {
    const monday = shift(day, -((new Date(day).getUTCDay() + 6) % 7))
    return { from: shift(monday, -7), to: shift(monday, -1) }
  }
  return { from: to, to }
}
export function summary(s: State, f: Filter) {
  const activeRows = s.expenses.filter(active)
  const rows = filterRows(s, activeRows, f)
  const before = previous(f)
  const current = sum(rows),
    prior = sum(filterRows(s, activeRows, { ...f, ...before }))
  const pending = s.categories.find((c) => c.role === 'pending')?.id
  return {
    from: f.from,
    to: f.to,
    currency: f.currency,
    total_minor: current,
    previous_period: before,
    previous_minor: prior,
    change: variation(current, prior),
    daily: pace(f, rows, today(s.settings.timezone)),
    pending_minor: sum(rows.filter((r) => r.category_id === pending)),
    platforms: report(s, rows, 'Plataforma'),
    categories: report(s, rows, 'Categoria'),
  }
}
