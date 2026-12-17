import { z } from 'zod'
import { ensure, find, text, uuid } from '@/lib/domain'
import { db, workspace, type Context } from './db'

const choices = { accounts: z.array(uuid), previous: z.array(uuid) }
const link = z.discriminatedUnion('action', [
  z.object({ action: z.literal('manager'), id: uuid, ...choices }),
  z.object({
    action: z.literal('portfolio'),
    id: uuid.optional(),
    name: text,
    external_id: text.regex(/^[0-9]+$/, 'Informe apenas os números do ID da BM.').nullable(),
    ...choices,
  }),
])

export async function saveLinks({ tx, s, actor }: Context, input: unknown) {
  ensure(actor === 'admin', 'Acesso restrito ao administrador.')
  const a = link.parse(input)
  const manager = a.action === 'manager'
  const key = manager ? 'manager_id' : 'portfolio_id'
  const member = manager ? find(s.members, a.id) : null
  const meta = s.platforms.find((p) => p.code === 'meta_ads')
  if (manager) ensure(member?.kind === 'gestor', 'Gestor não encontrado.')
  const current = s.accounts.filter((x) => a.id && x[key] === a.id)
  ensure(
    current.length === a.previous.length && current.every((x) => a.previous.includes(x.id)),
    'Os vínculos mudaram. Reabra o formulário.',
  )
  for (const id of a.accounts) {
    const item = find(s.accounts, id)
    ensure(
      item &&
        (!item.archived_at || (a.id && item[key] === a.id)) &&
        item.platform_id === (manager ? member?.platform_id : meta?.id),
      'Conta indisponível ou de outra plataforma.',
    )
    ensure(
      !item[key] || item[key] === a.id,
      'Esta conta já está vinculada. Desvincule-a antes de transferir.',
    )
  }
  let id = a.id
  if (a.action === 'portfolio') {
    if (id) {
      ensure(find(s.portfolios, id), 'Portfólio não encontrado.')
      await tx`update fluxo.portfolios set name=${a.name},external_id=${a.external_id} where workspace_id=${workspace} and id=${id}`
    } else {
      const [item] =
        await tx`insert into fluxo.portfolios(workspace_id,name,external_id) values(${workspace},${a.name},${a.external_id}) returning id`
      id = item.id
    }
  }
  ensure(id, 'Vínculo inválido.')
  const added = a.accounts.filter((x) => !a.previous.includes(x))
  const removed = a.previous.filter((x) => !a.accounts.includes(x))
  if (removed.length)
    await tx`update fluxo.accounts set ${tx(key)}=null,updated_at=now() where workspace_id=${workspace} and ${tx(key)}=${id} and id in ${tx(removed)}`
  if (added.length)
    await tx`update fluxo.accounts set ${tx(key)}=${id},updated_at=now() where workspace_id=${workspace} and ${tx(key)} is null and id in ${tx(added)}`
  return { id }
}

// Deliberadamente não usa o snapshot administrativo. A identidade vem somente da sessão verificada.
export function personalView(authId: string) {
  return db().begin('isolation level repeatable read read only', async (tx) => {
    const [profile] = await tx<
      {
        id: string
        name: string
        kind: 'gestor' | 'outro'
        platform: string
        code: string
        timezone: string
      }[]
    >`
      select m.id,m.name,m.kind,p.name as platform,p.code,w.settings->>'timezone' as timezone
      from fluxo.members m join fluxo.platforms p on p.workspace_id=m.workspace_id and p.id=m.platform_id
      join fluxo.workspaces w on w.id=m.workspace_id
      where m.auth_id=${uuid.parse(authId)} and m.workspace_id=${workspace}`
    if (!profile) return null
    const expenses = await tx<
      {
        date: string
        account: string
        campaign: string
        currency: string
        amount_minor: number
        granularity: string
      }[]
    >`
      select e.date,a.name as account,e.campaign_name as campaign,e.currency,e.amount_minor,e.granularity
      from fluxo.expenses e
      join fluxo.accounts a on a.workspace_id=e.workspace_id and a.id=e.account_id
      join fluxo.members m on m.workspace_id=a.workspace_id and m.id=a.manager_id and a.platform_id=m.platform_id
      where e.workspace_id=${workspace} and m.auth_id=${authId} and m.kind='gestor'
        and e.archived_at is null and not e.draft
      order by e.date desc,e.created_at desc`
    return { profile, expenses }
  })
}
