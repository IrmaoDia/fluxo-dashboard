import { db, workspace, read, json, audit } from './db'
import { ensure } from '@/lib/domain'
import { deliver } from './delivery'
import { today, shift, money } from '@/lib/finance'
import { summary, closing } from '@/lib/summary'
import { previewAds, commitAds } from './providers'
export const frequencies = ['Diário', 'Semanal', 'Mensal']
export async function runJobs(includeAds = true) {
  const sql = db()
  const state = await read()
  const now = today(state.settings.timezone)
  const results: string[] = []
  async function once(key: string, task: () => Promise<unknown>) {
    const [created] =
      await sql`insert into fluxo.jobs(workspace_id,key) values(${workspace},${key}) on conflict do nothing returning key`
    if (!created) return
    let data: unknown = null,
      status = 'Concluído'
    try {
      data = await task()
    } catch {
      status = 'Falha'
    }
    await sql.begin(async (tx) => {
      await tx`update fluxo.jobs set status=${status},result=${json(tx, data)} where workspace_id=${workspace} and key=${key}`
      await audit(tx, 'system', key.split('/')[0] + ' · ' + status)
      await tx`update fluxo.workspaces set version=version+1 where id=${workspace}`
    })
    results.push(key + ' · ' + status)
  }
  const allowed = ((includeAds && process.env.ADS_AUTO_ACCOUNTS) || '').split(',').map((x) => x.trim())
  for (const a of state.accounts.filter((a) => allowed.includes(a.id) && !a.archived_at)) {
    const date = shift(today(a.timezone), -1)
    await once('Anúncios/' + a.id + '/' + date, async () => {
      const p = await previewAds(a.id, date, date)
      ensure(!p.errors && !p.updated, 'Exige revisão manual.')
      if (p.created) {
        const r = await commitAds(p.validation_id)
        ensure(r.success, 'Falha na importação.')
      }
      return { created: p.created, unchanged: p.unchanged }
    })
  }
  const s = results.length ? await read() : state
  const [w] = await sql`select frequencies from fluxo.workspaces where id=${workspace}`
  for (const freq of frequencies.filter((x) => w.frequencies.includes(x))) {
    const period = closing(now, freq)
    for (const unit of new Set([s.settings.currency, ...s.expenses.map((e) => e.currency)])) {
      const key = freq + '/' + period.to + '/' + unit
      await once(key, async () => {
        const filter = { ...period, currency: unit }
        return {
          ...summary(s, filter),
          managers: s.members
            .filter((m) => m.kind === 'gestor')
            .map((m) => ({ name: m.name, ...summary(s, { ...filter, manager_id: [m.id] }) })),
        }
      })
      if (includeAds && process.env.REPORT_DELIVERY_ENABLED === 'true') {
        const [job] =
          await sql`select result from fluxo.jobs where workspace_id=${workspace} and key=${key} and status='Concluído'`
        if (job?.result) {
          const r = job.result
          const body =
            s.settings.name +
            ' · ' +
            period.from +
            ' a ' +
            period.to +
            ' · Investimento ' +
            money(r.total_minor, unit) +
            ' · Variação ' +
            r.change +
            ' · A classificar ' +
            money(r.pending_minor, unit)
          if (process.env.REPORT_EMAIL)
            await once('E-mail/' + key, () =>
              deliver(
                'email',
                key,
                body +
                  '\n' +
                  r.managers
                    .map(
                      (m: { name: string; total_minor: number }) =>
                        m.name + ' · ' + money(m.total_minor, unit),
                    )
                    .join('\n'),
              ),
            )
          if (process.env.WHATSAPP_TO)
            await once('WhatsApp/' + key, () => deliver('whatsapp', key, body))
        }
      }
    }
  }
  return results
}
