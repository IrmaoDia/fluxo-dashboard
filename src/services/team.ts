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
  const a = link.parse(input)
  const owner = s.manager?.id
  ensure(
    actor === 'admin' || (owner && a.action === 'portfolio' && s.platforms[0]?.code === 'meta_ads'),
    'Acesso restrito ao administrador.',
  )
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
      const bm = find(s.portfolios, id)
      ensure(bm && (!owner || bm.owner_id === owner), 'Portfólio não encontrado.')
      if (owner) {
        const [other] =
          await tx`select 1 from fluxo.accounts where workspace_id=${workspace} and portfolio_id=${id} and manager_id is distinct from ${owner} limit 1`
        ensure(
          !other,
          'Este portfólio também está vinculado a outras contas. Solicite a alteração ao administrador.',
        )
      }
      await tx`update fluxo.portfolios set name=${a.name},external_id=${a.external_id} where workspace_id=${workspace} and id=${id}`
    } else {
      const [item] =
        await tx`insert into fluxo.portfolios(workspace_id,name,external_id,owner_id) values(${workspace},${a.name},${a.external_id},${owner ?? null}) returning id`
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

export async function memberProfile(authId: string) {
  if (!uuid.safeParse(authId).success) return null
  const [profile] = await db()<
    (import('@/lib/domain').Member & { platform: string; code: string; revoked: boolean })[]
  >`
    select m.id,m.name,m.email,m.kind,m.platform_id,m.revoked,p.name as platform,p.code
    from fluxo.members m join fluxo.platforms p on p.workspace_id=m.workspace_id and p.id=m.platform_id
    where m.auth_id=${authId} and m.workspace_id=${workspace}`
  return profile ?? null
}
