import { randomUUID } from 'node:crypto'
import {
  Batch,
  batchSchema,
  recordSchema,
  ensure,
  find,
  Expense,
  Summary,
  classify,
  message,
  entities,
  Base,
} from '@/lib/domain'
import { active, month } from '@/lib/finance'
import { Context, workspace, json } from './db'
import { overlap, saveExpense, saveEntity } from './expenses'
const byName = <T extends Base & { name: string; owner_id?: string | null }>(
  items: T[],
  name: string,
  owner?: string | null,
) => {
  const matches = items.filter((x) => x.name.toLowerCase() === name.toLowerCase())
  return (owner && matches.find((x) => x.owner_id === owner)) || matches.find((x) => !x.owner_id)
}
type Item = {
  index: number
  status: string
  previous?: number
  amount_minor?: number
  error?: string
  pending?: boolean
  expense_id?: string
}
const blank = (): Summary => ({
  received: 0,
  created: 0,
  updated: 0,
  unchanged: 0,
  errors: 0,
  pending_classification: 0,
  duplicates: 0,
  totals: {},
})
async function plan(c: Context, b: Batch, batch?: string, overwrite = false) {
  const s = batch ? c.s : structuredClone(c.s)
  const summary = blank(),
    items: Item[] = [],
    keys = new Set<string>()
  const pending = s.categories.find((x) => x.role === 'pending')!.id
  const fake = { created_at: '', updated_at: '', archived_at: null }
  const platforms = new Set<string>()
  ensure(b.period_end >= b.period_start, 'Período inválido.')
  for (const [idx, row] of b.records.entries()) {
    const index = idx + 1
    try {
      const r = recordSchema.parse(row)
      ensure(r.date >= b.period_start && r.date <= b.period_end, 'Data fora do período.')
      ensure(r.currency === b.currency, 'Divida o lote por moeda.')
      const p = s.platforms.find((x) => x.code === r.platform && !x.archived_at)
      ensure(p, 'Plataforma desconhecida.')
      platforms.add(p.name)
      ensure(
        r.campaign_external_id || b.granularity === 'monthly_snapshot',
        'ID da campanha obrigatório para gastos diários.',
      )
      const date = b.granularity === 'daily_campaign' ? r.date : month(r.date)
      let a = s.accounts.find((x) => x.platform_id === p.id && x.external_id === r.account_external_id)
      if (!a) {
        ensure(r.account_name, 'Informe o nome da nova conta.')
        const data = entities.accounts.parse({
          name: r.account_name,
          external_id: r.account_external_id,
          platform_id: p.id,
          currency: r.currency,
          timezone: b.timezone,
        })
        a = batch
          ? await saveEntity(c, 'accounts', data)
          : { ...fake, ...data, manager_id: s.manager?.id, id: randomUUID() }
        if (!batch) s.accounts.push(a)
      }
      ensure(!a.archived_at, 'Conta arquivada.')
      const campaign = r.campaign_external_id || null
      const key = JSON.stringify([date, a.id, campaign, b.currency])
      if (keys.has(key)) {
        summary.duplicates++
        ensure(false, 'Duplicidade dentro do lote.')
      }
      keys.add(key)
      const matching = s.expenses.filter(
        (x) =>
          !x.draft &&
          x.account_id === a.id &&
          x.campaign_external_id === campaign &&
          x.date === date &&
          x.currency === b.currency &&
          x.granularity === b.granularity,
      )
      const old = matching.find((x) => !x.archived_at) || matching[0]
      ensure(!old?.archived_at, 'Registro arquivado. Revise antes de reimportar.')
      ensure(
        !s.expenses.some(
          (x) =>
            active(x) &&
            x.account_id === a.id &&
            x.date === date &&
            x.currency === r.currency &&
            !x.campaign_external_id &&
            x.granularity === 'daily_campaign',
        ),
        'Gasto manual sem ID na mesma data. Revise a possível duplicidade.',
      )
      const tags = new Set(old?.tag_ids || [])
      for (const name of r.tags) {
        let tag = byName(s.tags, name, a.manager_id)
        if (!tag) {
          const data = entities.tags.parse({ name })
          tag = batch ? await saveEntity(c, 'tags', data) : { ...data, id: randomUUID(), ...fake }
          if (!batch) s.tags.push(tag)
        }
        ensure(!tag.archived_at, 'Tag arquivada.')
        tags.add(tag.id)
      }
      ensure(tags.size <= 30, 'Máximo de 30 tags por lançamento.')
      const manual = !!old?.manual_category && !overwrite
      const supplied = r.category ? byName(s.categories, r.category, a.manager_id) : null
      const category_id = manual
        ? old!.category_id
        : r.category
          ? supplied && !supplied.archived_at
            ? supplied.id
            : pending
          : s.settings.auto_classify
            ? classify(s, r.campaign_name, p.id, a.manager_id)
            : pending
      const data = {
        date,
        account_id: a.id,
        category_id,
        tag_ids: [...tags],
        campaign_external_id: campaign,
        campaign_name: r.campaign_name,
        granularity: b.granularity,
        currency: r.currency,
        amount_minor: r.amount_minor,
        notes: old?.notes || '',
        draft: false,
      }
      overlap(s.expenses, data, old?.id)
      const changed =
        old &&
        Object.entries(data).some(
          ([k, v]) => JSON.stringify(old[k as keyof Expense]) !== JSON.stringify(v),
        )
      const status = !old ? 'created' : changed ? 'updated' : 'unchanged'
      let expense_id = old?.id
      if (status !== 'unchanged') {
        if (batch)
          expense_id = (await saveExpense(c, data, old, { batch, source: b.source, manual })).id
        else if (!old)
          s.expenses.push({
            ...fake,
            ...data,
            manual_category: manual,
            source: b.source,
            id: randomUUID(),
            version: 1,
          })
      }
      summary[status]++
      if (category_id === pending) summary.pending_classification++
      summary.totals[r.currency] = (summary.totals[r.currency] || 0) + r.amount_minor
      items.push({
        index,
        status,
        previous: old?.amount_minor,
        amount_minor: r.amount_minor,
        pending: category_id === pending,
        expense_id,
      })
    } catch (e) {
      if (batch) throw e
      summary.errors++
      items.push({ index, status: 'error', error: message(e) })
    }
  }
  summary.received = b.records.length
  return { ...summary, items, platform: [...platforms].join(', ') }
}
export async function validate(c: Context, input: unknown, overwrite = false) {
  const start = Date.now()
  const b = batchSchema.parse(input)
  ensure(
    b.source === (c.actor === 'ads' ? 'ads' : c.actor.startsWith('oauth:') ? 'claude_mcp' : 'arquivo'),
    'Origem inválida.',
  )
  const result = await plan(c, b, undefined, overwrite)
  const { tx, s } = c
  const [v] =
    await tx`insert into fluxo.validations(workspace_id,owner,payload,preview,revision) values(${workspace},${c.actor},${json(tx, { ...b, overwrite })},${json(tx, result)},${Number(s.version)}) returning id`
  if (result.errors) {
    const summary = {
      ...blank(),
      received: result.received,
      duplicates: result.duplicates,
      errors: result.errors,
      pending_classification: result.pending_classification,
    }
    await tx`insert into fluxo.batches(workspace_id,validation_id,request_key,summary,period_start,period_end,source,status,platform,duration) values(${workspace},${v.id},${randomUUID()},${json(tx, summary)},${b.period_start},${b.period_end},${b.source},'Aguardando revisão',${result.platform || b.external_source},${Date.now() - start})`
  }
  return {
    ...result,
    validation_id: v.id as string,
    valid: result.received - result.errors,
    existing: result.updated + result.unchanged,
    success: !result.errors,
  }
}
export async function commit(c: Context, id: string, key: string) {
  const start = Date.now(),
    { tx, s } = c
  const [v] =
    await tx`select *,created_at>now()-interval '30 minutes' as fresh from fluxo.validations where id=${id} and workspace_id=${workspace} and owner=${c.actor}`
  ensure(v, 'Validação não encontrada.')
  ensure(!v.preview.errors, 'Corrija todos os erros antes de confirmar.')
  const [existing] =
    await tx`select * from fluxo.batches where workspace_id=${workspace} and (validation_id=${id} or request_key=${key})`
  if (existing) {
    ensure(!s.manager || find(s.batches, existing.id), 'Importação indisponível.')
    ensure(
      existing.validation_id === id && existing.request_key === key,
      'Chave ou validação já utilizada em outra operação.',
    )
    return {
      ...existing.summary,
      import_id: existing.id,
      success: existing.status.startsWith('Concluído'),
      status: existing.status,
    }
  }
  ensure(
    v.fresh && v.revision === Number(s.version),
    'A base mudou ou a prévia expirou. Valide novamente.',
  )
  ensure(!v.preview.errors, 'Corrija todos os erros antes de confirmar.')
  const b = batchSchema.parse(v.payload)
  const [batch] =
    await tx`insert into fluxo.batches(workspace_id,validation_id,request_key,summary,period_start,period_end,source,status,platform) values(${workspace},${id},${key},'{}',${b.period_start},${b.period_end},${b.source},'Processando',${v.preview.platform}) returning id`
  let processed
  try {
    processed = await tx.savepoint((inner) =>
      plan({ ...c, tx: inner }, b, batch.id, v.payload.overwrite),
    )
  } catch (e) {
    const error = message(e)
    const summary = { ...blank(), received: b.records.length, errors: 1 }
    await tx`update fluxo.batches set summary=${json(tx, summary)},status='Falha',duration=${Date.now() - start} where id=${batch.id} and workspace_id=${workspace}`
    await tx`update fluxo.validations set preview=${json(tx, { ...v.preview, error })} where id=${id} and workspace_id=${workspace}`
    return { ...summary, success: false, import_id: batch.id, status: 'Falha', error }
  }
  const { items, platform, ...summary } = processed
  const status = summary.pending_classification ? 'Concluído com pendências' : 'Concluído'
  await tx`update fluxo.validations set preview=${json(tx, { ...summary, items, platform })} where id=${id} and workspace_id=${workspace}`
  await tx`update fluxo.batches set summary=${json(tx, summary)},status=${status},duration=${Date.now() - start} where id=${batch.id} and workspace_id=${workspace}`
  return { ...summary, import_id: batch.id, success: true, status }
}
export async function undo(c: Context, id: string) {
  const { tx, s } = c
  const batch = find(s.batches, id)
  ensure(batch?.editable && batch.status.startsWith('Concluído'), 'Importação indisponível.')
  const versions =
    await tx`select * from fluxo.revisions where workspace_id=${workspace} and batch_id=${id}`
  for (const v of versions) {
    const current = find(s.expenses, v.expense_id)
    ensure(
      current && current.version === v.after_data.version,
      'Há alterações posteriores. Nenhum valor foi revertido.',
    )
    const old = v.before_data as Expense | null
    await saveExpense(c, old || current, current, {
      restore: true,
      archived: !old,
      manual: (old || current).manual_category,
      source: (old || current).source,
    })
  }
  await tx`update fluxo.batches set status='Desfeito',updated_at=now() where id=${id} and workspace_id=${workspace}`
  return { count: versions.length }
}

// write() mantém o workspace bloqueado até a conclusão de toda a operação.
export async function deleteSync({ tx, s, actor }: Context, id: string) {
  ensure(actor === 'admin' || actor === `gestor:${s.manager?.id}`, 'Acesso negado.')
  const batch = find(s.batches, id)
  ensure(batch?.editable && batch.status !== 'Processando', 'Sincronização indisponível.')
  const undone = batch.status === 'Desfeito'
  const revisions = await tx`
    select r.expense_id, r.before_data is null as created,
           (r.after_data->>'version')::int as imported, e.version as current_version
    from fluxo.revisions r join fluxo.expenses e on e.workspace_id=r.workspace_id and e.id=r.expense_id
    where r.workspace_id=${workspace} and r.batch_id=${id}
    for update of e`
  if (s.manager)
    ensure(
      revisions.every((r) => find(s.expenses, r.expense_id)),
      'Sincronização indisponível.',
    )
  const created = revisions.filter((r) => r.created).map((r) => r.expense_id)
  const updated = revisions.length - created.length
  ensure(
    created.length === batch.summary.created && updated === batch.summary.updated,
    'Histórico incompleto. Nenhum dado foi excluído.',
  )
  ensure(
    revisions.every((r) => r.current_version === r.imported + (undone ? 1 : 0)),
    'Há alterações posteriores. Exclua primeiro a sincronização mais recente desses lançamentos. Nenhum dado foi excluído.',
  )

  // Restaura o estado exato anterior, inclusive a versão, para permitir excluir lotes em ordem inversa.
  if (updated) {
    const restored = await tx`
      update fluxo.expenses e set
        campaign_name=p.campaign_name, category_id=p.category_id, product_id=p.product_id,
        tag_ids=p.tag_ids, amount_minor=p.amount_minor, source=p.source, notes=p.notes,
        manual_category=p.manual_category, version=p.version, updated_at=p.updated_at,
        archived_at=p.archived_at, draft=p.draft
      from fluxo.revisions r
      cross join lateral jsonb_populate_record(null::fluxo.expenses,r.before_data) p
      where r.workspace_id=${workspace} and r.batch_id=${id} and r.before_data is not null
        and e.workspace_id=r.workspace_id and e.id=r.expense_id and p.id=e.id`
    ensure(restored.count === updated, 'Não foi possível restaurar os valores anteriores.')
  }
  if (undone) {
    const reversal = await tx`
      delete from fluxo.revisions u using fluxo.revisions r
      where r.workspace_id=${workspace} and r.batch_id=${id} and u.workspace_id=r.workspace_id
        and u.expense_id=r.expense_id and u.batch_id is null and (u.actor='admin' or u.actor like 'gestor:%')
        and (u.after_data->>'version')::int=(r.after_data->>'version')::int+1`
    ensure(reversal.count === revisions.length, 'Não foi possível conferir a reversão anterior.')
  }
  await tx`delete from fluxo.revisions where workspace_id=${workspace} and batch_id=${id}`
  if (created.length) {
    const removed =
      await tx`delete from fluxo.expenses where workspace_id=${workspace} and id in ${tx(created)}`
    ensure(removed.count === created.length, 'Não foi possível excluir todos os lançamentos.')
  }
  const [removed] =
    await tx`delete from fluxo.batches where workspace_id=${workspace} and id=${id} returning validation_id`
  ensure(removed, 'Sincronização não encontrada.')
  const validation =
    await tx`delete from fluxo.validations where workspace_id=${workspace} and id=${removed.validation_id}`
  ensure(validation.count === 1, 'Não foi possível excluir a prévia da sincronização.')
  return { deleted: created.length, restored: updated }
}
