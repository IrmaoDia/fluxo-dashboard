import { z } from 'zod'
import { active, month, shift } from '@/lib/finance'
import {
  Catalog,
  Entity,
  entities,
  entry,
  Expense,
  ensure,
  find,
  classify,
  uuid,
  settings,
  day,
} from '@/lib/domain'
import { Context, json, workspace } from './db'
export function available(
  items: { id: string; archived_at: string | null }[],
  id: string,
  old?: string | null,
) {
  const item = find(items, id)
  ensure(item && (!item.archived_at || id === old), 'Seleção inexistente ou arquivada.')
}
async function checkCatalog({ tx, s }: Context, key: Entity, id?: string) {
  if (!s.manager) return
  ensure(key !== 'platforms', 'Acesso restrito ao administrador.')
  if (id && key !== 'accounts') {
    const item = s[key].find((x) => x.id === id)
    ensure(item?.owner_id === s.manager.id, 'Somente seus cadastros podem ser alterados.')
    if (key === 'tags' || key === 'categories') {
      const [shared] = await tx`select 1 from fluxo.expenses e join fluxo.accounts a
        on a.id=e.account_id and a.workspace_id=e.workspace_id
        where e.workspace_id=${workspace} and a.manager_id is distinct from ${s.manager.id}
        and ${key === 'tags' ? tx`${id}=any(e.tag_ids)` : tx`e.category_id=${id}`} limit 1`
      ensure(!shared, 'Cadastro compartilhado. Solicite a alteração ao administrador.')
    }
  }
}
export async function saveEntity<K extends Entity>(
  c: Context,
  key: K,
  input: unknown,
  id?: string,
  locate = false,
): Promise<Catalog[K][number]> {
  ensure(Object.hasOwn(entities, key), 'Tipo inválido.')
  const { tx, s } = c
  await checkCatalog(c, key, id)
  const data = entities[key].parse(input)
  const old = id ? find(s[key] as { id: string }[], uuid.parse(id)) : null
  ensure(!id || old, 'Cadastro inexistente.')
  if ('platform_id' in data && data.platform_id) available(s.platforms, data.platform_id)
  if ('category_id' in data) available(s.categories, data.category_id)
  if ('external_id' in data) {
    const existing = find(s.accounts, id)
    if (existing?.portfolio_id || existing?.manager_id)
      ensure(
        existing.platform_id === data.platform_id,
        'Remova os vínculos antes de mudar a plataforma.',
      )
    const same = s.accounts.find(
      (a) => a.external_id === data.external_id && a.platform_id === data.platform_id,
    )
    if (locate && same) return same as unknown as Catalog[K][number]
    if (id && s.expenses.some((e) => e.account_id === id))
      ensure(same?.id === id, 'Não altere a plataforma ou o ID de uma conta com histórico.')
  }
  const owner =
    !id && s.manager
      ? key === 'accounts'
        ? { manager_id: s.manager.id }
        : { owner_id: s.manager.id }
      : {}
  const values = { ...data, workspace_id: workspace, ...owner }
  const [row] = id
    ? await tx`update fluxo.${tx(key)} set ${tx(values)},updated_at=clock_timestamp() where id=${id} and workspace_id=${workspace} returning *`
    : await tx`insert into fluxo.${tx(key)} ${tx(values)} returning *`
  Object.assign(s, { [key]: [...s[key].filter((x) => x.id !== id), row] })
  return row as Catalog[K][number]
}
export function overlap(rows: Expense[], next: z.infer<typeof entry>, id?: string) {
  if (next.draft) return
  for (const x of rows) {
    if (
      !active(x) ||
      x.id === id ||
      x.account_id !== next.account_id ||
      x.currency !== next.currency ||
      x.date.slice(0, 7) !== next.date.slice(0, 7)
    )
      continue
    const same = x.campaign_external_id === next.campaign_external_id
    if (!same && x.campaign_external_id && next.campaign_external_id) continue
    ensure(
      x.granularity === next.granularity,
      'Conflito entre gasto diário e acumulado mensal. Revise a competência.',
    )
    if (next.granularity === 'monthly_snapshot')
      ensure(false, 'Já existe um acumulado sobreposto nesta competência.')
    if (same && next.campaign_external_id && x.date === next.date)
      ensure(false, 'Lançamento duplicado para esta campanha e data.')
  }
}
export async function saveExpense(
  c: Context,
  input: unknown,
  old?: Expense,
  options: {
    batch?: string
    source?: Expense['source']
    manual?: boolean
    archived?: boolean
    restore?: boolean
  } = {},
) {
  const { s, tx, actor } = c
  const data = entry.parse(input)
  if (data.granularity === 'monthly_snapshot') data.date = month(data.date)
  const account = find(s.accounts, data.account_id)
  ensure(account, 'Selecione uma conta.')
  available(s.accounts, data.account_id, old?.account_id)
  for (const id of data.tag_ids)
    available(
      s.tags,
      id,
      old?.tag_ids.find((t) => t === id),
    )
  const category_id =
    data.category_id ||
    (s.settings.auto_classify
      ? classify(s, data.campaign_name, account.platform_id, account.manager_id)
      : s.categories.find((x) => x.role === 'pending')!.id)
  available(s.categories, category_id, old?.category_id)
  if (old && old.source !== 'manual' && !options.restore)
    ensure(
      old.account_id === data.account_id &&
        old.campaign_external_id === data.campaign_external_id &&
        old.date === data.date &&
        old.currency === data.currency &&
        old.granularity === data.granularity &&
        !data.draft,
      'A chave financeira de uma importação não pode ser alterada.',
    )
  const archived_at = options.archived ? new Date().toISOString() : null
  if (!archived_at) overlap(s.expenses, data, old?.id)
  const values = {
    ...data,
    category_id,
    manual_category: options.manual ?? !!data.category_id,
    version: (old?.version || 0) + 1,
    archived_at,
    source: options.source || old?.source || 'manual',
    workspace_id: workspace,
  }
  const [row] = old
    ? await tx<
        Expense[]
      >`update fluxo.expenses set ${tx(values)},updated_at=clock_timestamp() where workspace_id=${workspace} and id=${old.id} and version=${old.version} returning *`
    : await tx<Expense[]>`insert into fluxo.expenses ${tx(values)} returning *`
  ensure(row, 'Registro modificado. Atualize o painel.')
  await tx`insert into fluxo.revisions(workspace_id,expense_id,before_data,after_data,batch_id,actor) values(${workspace},${row.id},${old ? json(tx, old) : null},${json(tx, row)},${options.batch || null},${actor})`
  if (old) s.expenses[s.expenses.indexOf(old)] = row
  else s.expenses.push(row)
  return row
}
export const actionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('save'),
    key: z.enum(Object.keys(entities) as Entity[]),
    id: uuid.optional(),
    data: z.unknown(),
  }),
  z.object({
    action: z.literal('archive'),
    key: z.enum(Object.keys(entities) as Entity[]),
    id: uuid,
    archive: z.boolean(),
  }),
  z.object({ action: z.literal('merge'), id: uuid, target: uuid }),
  z.object({
    action: z.literal('expense'),
    id: uuid.optional(),
    version: z.number().optional(),
    data: entry,
  }),
  z.object({
    action: z.literal('bulk'),
    ids: z.array(uuid).min(1),
    archive: z.boolean().optional(),
    category_id: uuid.optional(),
  }),
  z.object({ action: z.literal('copy'), from: day, to: day }),
  z.object({ action: z.literal('settings'), data: settings }),
  z.object({ action: z.literal('revoke'), value: z.boolean() }),
])
export async function mutate(c: Context, input: unknown) {
  const a = actionSchema.parse(input),
    { tx, s } = c
  switch (a.action) {
    case 'save':
      return saveEntity(c, a.key, a.data, a.id)
    case 'expense': {
      const old = find(s.expenses, a.id)
      ensure(
        !a.id || (old && old.version === a.version && !old.archived_at),
        'Registro alterado ou arquivado. Atualize os dados.',
      )
      return saveExpense(c, a.data, old, {
        manual:
          old && old.category_id === a.data.category_id ? old.manual_category : !!a.data.category_id,
      })
    }
    case 'copy': {
      ensure(month(a.from) < month(a.to), 'Escolha um mês de destino posterior.')
      const items = s.expenses.filter((x) => active(x) && month(x.date) === month(a.from))
      ensure(items.length, 'Não há lançamentos no mês de origem.')
      const last = shift(month(a.to, 1), -1)
      for (const x of items) {
        const sameDay = month(a.to).slice(0, 8) + x.date.slice(8)
        await saveExpense(c, {
          ...x,
          date: sameDay > last ? last : sameDay,
          amount_minor: 0,
          draft: true,
        })
      }
      return { count: items.length }
    }
    case 'bulk': {
      if (a.category_id) available(s.categories, a.category_id)
      for (const id of new Set(a.ids)) {
        const old = find(s.expenses, id)
        ensure(old, 'Lançamento inexistente.')
        await saveExpense(c, { ...old, ...a }, old, {
          archived: a.archive ?? !!old.archived_at,
          manual: !!a.category_id || old.manual_category,
        })
      }
      break
    }
    case 'merge':
    case 'archive': {
      const key = a.action === 'merge' ? 'categories' : a.key
      await checkCatalog(c, key, a.id)
      const item = (s[key] as { id: string; role?: string }[]).find((x) => x.id === a.id)
      ensure(item && item.role !== 'pending', 'Cadastro protegido ou inexistente.')
      if (a.action === 'merge') {
        ensure(a.id !== a.target && !item.role, 'Preserve as categorias usadas nos indicadores.')
        available(s.categories, a.target)
        for (const x of s.expenses.filter((x) => x.category_id === a.id))
          await saveExpense(c, { ...x, category_id: a.target }, x, {
            archived: !!x.archived_at,
            manual: x.manual_category,
          })
        await tx`update fluxo.rules set category_id=${a.target},updated_at=now() where category_id=${a.id} and workspace_id=${workspace} ${s.manager ? tx`and owner_id=${s.manager.id}` : tx``}`
      }
      await tx`update fluxo.${tx(key)} set archived_at=${a.action === 'merge' || a.archive ? new Date().toISOString() : null},updated_at=now() where id=${a.id} and workspace_id=${workspace}`
      break
    }
    case 'settings':
      if (s.manager) {
        await tx`update fluxo.members set settings=coalesce(settings, '{}'::jsonb) || ${json(tx, a.data)}::jsonb where workspace_id=${workspace} and id=${s.manager.id}`
        break
      }
      await tx`update fluxo.workspaces set settings=settings || ${json(tx, a.data)}::jsonb where id=${workspace}`
      break
    case 'revoke':
      if (s.manager) {
        await tx`update fluxo.members set revoked=${a.value},last_call=null where workspace_id=${workspace} and id=${s.manager.id}`
        break
      }
      await tx`update fluxo.workspaces set revoked=${a.value},last_call=null where id=${workspace}`
  }
  return { ok: true }
}
