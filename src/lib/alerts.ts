import { State } from './domain'
import { active, shift, today, sum } from './finance'
export function alerts(s: State, currency: string) {
  const day = today(s.settings.timezone)
  const weekStart = shift(day, -7)
  const list: { text: string; href: string }[] = []
  const add = (text: string, href: string) => list.push({ text, href })
  const pending = s.categories.find((c) => c.role === 'pending')?.id
  const rows = s.expenses.filter(active)
  const n = rows.filter((r) => r.category_id === pending).length
  if (n) add(n + ' lançamento(s) aguardando classificação, em todas as moedas', '/lancamentos')
  if (!s.manager) {
    const free = s.accounts.filter((a) => !a.archived_at && !a.manager_id).length
    if (free) add(free + ' conta(s) sem gestor', '/contas')
    const owner = new Map(s.accounts.map((a) => [a.id, a.manager_id]))
    const cutoff = shift(day, -2)
    const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: s.settings.timezone })
    const recent = new Set(
      rows
        .filter((r) => localDate.format(new Date(r.updated_at)) >= cutoff)
        .map((r) => owner.get(r.account_id)),
    )
    for (const m of s.members.filter((m) => m.kind === 'gestor')) {
      if (m.created_at && localDate.format(new Date(m.created_at)) >= cutoff)
        add('Novo gestor · ' + m.name, '/gestores')
      else if (!recent.has(m.id) && s.accounts.some((a) => a.manager_id === m.id && !a.archived_at))
        add(m.name + ' · sem atualização nos últimos 3 dias', '/gestores')
    }
  }
  const daily = rows.filter(
    (r) =>
      r.currency === currency &&
      r.granularity === 'daily_campaign' &&
      r.date >= weekStart &&
      r.date <= day,
  )
  const last = daily.filter((r) => r.date < day)
  if (
    new Set(last.map((r) => r.date)).size === 7 &&
    sum(last) > 0 &&
    sum(daily.filter((r) => r.date === day)) > (sum(last) * 1.5) / 7
  )
    add(
      'Gasto de hoje em ' + currency + ' mais de 50% acima da média dos sete dias anteriores',
      s.manager ? '/lancamentos' : '/relatorios',
    )
  const batch = s.batches[0]
  if (batch)
    add(
      'Última importação · ' + batch.status + ' · ' + batch.summary.errors + ' erro(s)',
      '/sincronizacoes',
    )
  if (s.integration.revoked) add('Acesso do Claude revogado', '/integracoes')
  return list
}
