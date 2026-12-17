import {
  db,
  read,
  workspace,
  write,
  batchScope,
  ownsBatch,
  snapshot,
  supabaseOAuth,
  type Tx,
} from './db'
import { saveLinks } from './team'
import { mutate } from './expenses'
import { validate, commit, undo, deleteSync } from './imports'
import { ensure, text, uuid } from '@/lib/domain'
export async function detail(id: string, managerId?: string) {
  return db().begin('read only', async (tx) => {
    const [row] =
      await tx`select b.id,b.created_at,b.status,b.summary,v.preview,v.payload,${managerId ? ownsBatch(tx, managerId) : tx`true`} as editable from fluxo.batches b join fluxo.validations v on b.validation_id=v.id and b.workspace_id=v.workspace_id where b.id=${id} and b.workspace_id=${workspace} ${batchScope(tx, managerId)}`
    ensure(row, 'Importação inexistente.')
    if (!row.editable) {
      row.payload = {
        records: row.payload.records.map(
          ({ date, campaign_name, account_external_id, currency }: Record<string, unknown>) => ({
            date,
            campaign_name,
            account_external_id,
            currency,
          }),
        ),
      }
    }
    return row
  })
}

function history(tx: Tx, managerId: string, expenseId?: string) {
  // Uma revisão pode registrar a mudança de uma conta para outra.
  return tx`select r.id,r.expense_id,r.created_at,r.before_data,r.after_data
    from fluxo.revisions r join fluxo.expenses e on e.id=r.expense_id and e.workspace_id=r.workspace_id
    where r.workspace_id=${workspace} ${expenseId ? tx`and e.id=${expenseId}` : tx``}
      and not exists (
        select 1 from unnest(array[e.account_id,(r.before_data->>'account_id')::uuid,
          (r.after_data->>'account_id')::uuid]) ref
        where ref is not null and not exists (select 1 from fluxo.accounts a
          where a.workspace_id=r.workspace_id and a.id=ref and a.manager_id=${managerId})
      ) order by r.created_at desc`
}
export async function admin(body: Record<string, unknown>, managerId?: string) {
  const action = text.parse(body.action)
  const actor = managerId ? { managerId } : 'admin'
  switch (action) {
    case 'managerConnections':
      ensure(!managerId, 'Acesso restrito ao administrador.')
      if (!supabaseOAuth() || !process.env.OAUTH_CLIENT_ID) return []
      return db()`select m.id,m.name,m.email,m.kind,m.platform_id,c.authorized_at,m.last_call
        from fluxo.claude_connections(${process.env.OAUTH_CLIENT_ID}::uuid) c
        join fluxo.members m on m.id=c.member_id
        where m.workspace_id=${workspace} order by c.authorized_at desc,m.name`
    case 'manager':
    case 'portfolio':
      return write(actor, action, (c) => saveLinks(c, body))
    case 'history':
      if (managerId) return db().begin('read only', (tx) => history(tx, managerId, uuid.parse(body.id)))
      return db()`select * from fluxo.revisions where workspace_id=${workspace} and expense_id=${uuid.parse(body.id)} order by created_at desc`
    case 'detail':
      return detail(uuid.parse(body.id), managerId)
    case 'backup':
      return db().begin('isolation level repeatable read read only', async (tx) => {
        if (managerId) {
          const s = await snapshot(tx, false, managerId)
          const revisions = await history(tx, managerId)
          const validations =
            await tx`select v.id,v.created_at,v.payload,v.preview from fluxo.validations v
            join fluxo.batches b on b.workspace_id=v.workspace_id and b.validation_id=v.id
            where v.workspace_id=${workspace} and ${ownsBatch(tx, managerId)} ${batchScope(tx, managerId)}`
          return { ...s, revisions, validations }
        }
        const data: Record<string, unknown> = {}
        for (const key of [
          'workspaces',
          'platforms',
          'products',
          'members',
          'portfolios',
          'accounts',
          'categories',
          'rules',
          'tags',
          'expenses',
          'batches',
          'validations',
          'revisions',
          'events',
        ])
          data[key] =
            await tx`select * from fluxo.${tx(key)} where ${tx(key === 'workspaces' ? 'id' : 'workspace_id')}=${workspace}`
        return data
      })
    case 'validate':
      return write(actor, action, (c) => validate(c, body.data))
    case 'commit':
      return write(actor, action, (c) => commit(c, uuid.parse(body.id), text.parse(body.key)))
    case 'undo':
      return write(actor, action, (c) => undo(c, uuid.parse(body.id)))
    case 'deleteSync':
      return write(actor, action, (c) => deleteSync(c, uuid.parse(body.id)))
    default:
      return write(actor, action, (c) => mutate(c, body))
  }
}
export async function state(version: string | null, managerId?: string) {
  if (version) {
    const [w] = managerId
      ? await db()`select w.version,m.last_call from fluxo.workspaces w
       join fluxo.members m on w.id=m.workspace_id where w.id=${workspace} and m.id=${managerId} and m.kind='gestor'`
      : await db()`select version,last_call from fluxo.workspaces where id=${workspace}`
    if (
      w &&
      (managerId ? managerId + '-' : '') +
        String(w.version) +
        '-' +
        (w.last_call ? Date.parse(w.last_call) : 0) ===
        version
    )
      return null
  }
  return read(managerId)
}
export async function limitedBody(req: Request) {
  ensure(req.headers.get('content-type')?.toLowerCase().startsWith('application/json'), 'Envie JSON.')
  const reader = req.body?.getReader()
  ensure(reader, 'Corpo ausente.')
  const parts: Uint8Array[] = []
  let size = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.length
    if (size > 1048576) {
      await reader.cancel()
      throw new RangeError()
    }
    parts.push(value)
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'))
}
