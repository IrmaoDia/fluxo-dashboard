import { Catalog, Expense, find, ensure } from './domain'
export const periods = [
  'Hoje',
  'Ontem',
  'Últimos 7 dias',
  'Últimos 30 dias',
  'Mês atual',
  'Mês anterior',
  'Ano atual',
  'Personalizado',
  'Todo o histórico',
]
export const today = (timezone: string, now = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: timezone }).format(now)
export const iso = (date: Date) => date.toISOString().slice(0, 10)
export const shift = (date: string, n: number) => iso(new Date(Date.parse(date) + 86400000 * n))
export function month(date: string, n = 0) {
  return iso(new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1 + n, 1)))
}
export type Range = { from: string; to: string }
export function range(p: string, d: string): Range {
  const y = shift(d, -1)
  switch (p) {
    case 'Hoje':
      return { from: d, to: d }
    case 'Ontem':
      return { from: y, to: y }
    case 'Últimos 7 dias':
      return { from: shift(d, -6), to: d }
    case 'Últimos 30 dias':
      return { from: shift(d, -29), to: d }
    case 'Mês anterior':
      return { from: month(d, -1), to: shift(month(d), -1) }
    case 'Ano atual':
      return { from: d.slice(0, 4) + '-01-01', to: d.slice(0, 4) + '-12-31' }
    case 'Todo o histórico':
      return { from: '1900-01-01', to: '2199-12-31' }
    default:
      return { from: month(d), to: shift(month(d, 1), -1) }
  }
}
export function previous({ from, to }: Range) {
  if (from.endsWith('-01') && shift(to, 1).endsWith('-01')) {
    const n =
      (+to.slice(0, 4) - +from.slice(0, 4)) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7)) + 1
    return { from: month(from, -n), to: shift(from, -1) }
  }
  return { from: shift(from, (Date.parse(from) - Date.parse(to)) / 86400000 - 1), to: shift(from, -1) }
}
export function money(value: number, currency = 'BRL') {
  return (value / 100).toLocaleString('pt-BR', { style: 'currency', currency })
}
export const percent = (a: number, b: number) =>
  b ? ((100 * a) / b).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '0%'
export const variation = (a: number, b: number) =>
  !b ? (a ? 'Sem base' : '0%') : (a > b ? '+' : '') + percent(a - b, b)
export const active = (x: Expense) => !x.draft && !x.archived_at
export function sum(rows: Expense[]) {
  ensure(new Set(rows.map((r) => r.currency)).size <= 1, 'Selecione uma única moeda.')
  const total = rows.reduce((v, x) => v + x.amount_minor, 0)
  ensure(Number.isSafeInteger(total), 'Valor acumulado excede o limite. Reduza o período.')
  return total
}
export type Filter = Range & {
  currency: string
  manager_id?: string[]
  platform?: string[]
  account_id?: string[]
  category_id?: string[]
  source?: string[]
  tag?: string[]
}
export function filterRows(s: Catalog, rows: Expense[], f: Filter) {
  const accounts = new Map(s.accounts.map((a) => [a.id, a]))
  return rows.filter(
    (x) =>
      x.currency === f.currency &&
      x.date >= f.from &&
      x.date <= f.to &&
      (x.granularity !== 'monthly_snapshot' || shift(month(x.date, 1), -1) <= f.to) &&
      (!f.platform?.length || f.platform.includes(accounts.get(x.account_id)!.platform_id)) &&
      (!f.manager_id?.length ||
        f.manager_id.includes(accounts.get(x.account_id)?.manager_id || 'unassigned')) &&
      (!f.tag?.length || f.tag.some((t) => x.tag_ids.includes(t))) &&
      (['account_id', 'category_id', 'source'] as const).every(
        (k) => !f[k]?.length || f[k]?.includes(x[k] || ''),
      ),
  )
}
export const groups = [
  'Mensal',
  'Anual',
  'Plataforma',
  'Conta',
  'Categoria',
  'Operacionais',
  'Histórico',
  'Pendências',
  'Comparativo',
] as const
export function groupName(s: Catalog, x: Expense, g: string) {
  switch (g) {
    case 'Mensal':
      return x.date.slice(0, 7)
    case 'Anual':
      return x.date.slice(0, 4)
    case 'Plataforma':
      return find(s.platforms, find(s.accounts, x.account_id)?.platform_id)?.name || '—'
    case 'Conta': {
      const a = find(s.accounts, x.account_id)!
      return a.name + ' · ' + a.external_id + ' · ' + find(s.platforms, a.platform_id)?.name
    }
    case 'Categoria':
    case 'Operacionais':
      return find(s.categories, x.category_id)?.name || '—'
    case 'Comparativo':
      return 'Investimento total'
    default:
      return x.granularity === 'monthly_snapshot' ? x.date.slice(0, 7) : x.date
  }
}
export function report(s: Catalog, rows: Expense[], g: string) {
  const map = new Map<string, Expense[]>()
  for (const x of rows.filter(active)) {
    const role = find(s.categories, x.category_id)?.role
    if ((g === 'Pendências' && role !== 'pending') || (g === 'Operacionais' && role === 'sales'))
      continue
    const k = groupName(s, x, g)
    if (!map.has(k)) map.set(k, [])
    map.get(k)!.push(x)
  }
  return [...map]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, items]) => ({ name, amount_minor: sum(items), count: items.length }))
}
export function pace(
  period: Range,
  rows: Pick<Expense, 'date' | 'granularity' | 'amount_minor'>[],
  day: string,
) {
  const end = period.to < day ? period.to : day
  const elapsed = 1 + (Date.parse(end) - Date.parse(period.from)) / 86400000
  const last = shift(month(day, 1), -1)
  if (
    !rows.length ||
    elapsed < 1 ||
    period.from === '1900-01-01' ||
    rows.some(
      (r) =>
        r.date > day ||
        (r.granularity === 'monthly_snapshot' && month(r.date) === month(day) && day < last),
    )
  )
    return null
  const daily = rows.reduce((n, r) => n + r.amount_minor, 0) / elapsed
  const projected =
    period.from === month(day) && period.to === last && day < last && elapsed >= 2
      ? Math.round(daily * Number(last.slice(-2)))
      : null
  return { elapsed, daily: Math.round(daily), projected }
}
