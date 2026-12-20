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
import { analyze, frequencies, runJobs } from './jobs'
import { lookupAccount, previewAds, commitAds, connected } from './providers'
import { ledgerEntry } from '@/lib/ledger'
import { day, currency } from '@/lib/domain'
import { saveLinks } from './team'
import { mutate } from './expenses'
import { validate, commit, undo, deleteSync } from './imports'
import { ensure, text, uuid } from '@/lib/domain'
import avatars from '../../public/avatars/avatars.json'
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
    case 'avatar': {
      if (body.migrateFrom !== undefined)
        ensure(managerId && body.migrateFrom === managerId, 'Perfil diferente da sessão atual.')
      const id = body.id
      ensure(
        id === null || (typeof id === 'string' && avatars.some((a) => a.id === id)),
        'Avatar inválido.',
      )
      return write(actor, action, async ({ tx, s }) => {
        if (s.manager) {
          if (body.migrateFrom && s.manager.avatar) return { ok: true }
          await tx`update fluxo.members set settings=coalesce(settings, '{}'::jsonb) || ${tx.json({ avatar: id })}::jsonb
            where workspace_id=${workspace} and id=${s.manager.id}`
        } else {
          await tx`update fluxo.workspaces set settings=(settings - 'admin_avatar') || ${tx.json(id === null ? {} : { admin_avatar: id })}::jsonb where id=${workspace}`
        }
        return { ok: true }
      })
    }
    case 'analyze':
    case 'schedule':
    case 'jobs':
    case 'runJobs': {
      ensure(!managerId, 'Acesso restrito ao administrador.')
      if (action === 'analyze') return analyze(body.filter)
      if (action === 'runJobs') return runJobs(false)
      if (action === 'schedule') {
        const list = body.list
        ensure(
          Array.isArray(list) && list.every((x) => frequencies.includes(x)),
          'Frequência inválida.',
        )
        return write(actor, action, async ({ tx }) => {
          await tx`update fluxo.workspaces set frequencies=${list} where id=${workspace}`
          return { ok: true }
        })
      }
      const [w] = await db()`select frequencies from fluxo.workspaces where id=${workspace}`
      const jobs =
        await db()`select key,status,result,created_at from fluxo.jobs where workspace_id=${workspace} order by created_at desc limit 40`
      return {
        list: w.frequencies,
        jobs,
        ai: !!(process.env.ANTHROPIC_API_KEY && process.env.CLAUDE_MODEL),
      }
    }
    case 'lookupAccount':
      ensure(!managerId, 'Acesso restrito ao administrador.')
      return lookupAccount(body.platform, body.external)
    case 'providers':
    case 'previewAds':
    case 'commitAds':
      ensure(!managerId, 'Acesso restrito ao administrador.')
      return action === 'providers'
        ? connected()
        : action === 'previewAds'
          ? previewAds(body.id, body.from, body.to)
          : commitAds(body.id)
    case 'productMap':
      ensure(!managerId, 'Acesso restrito ao administrador.')
      return db()`select a.id,p.name from fluxo.accounts a join fluxo.products p on a.workspace_id=p.workspace_id and p.id=a.product_id where a.workspace_id=${workspace}`
    case 'productLink': {
      ensure(!managerId, 'Acesso restrito ao administrador.')
      const id = uuid.parse(body.id),
        name = body.name === '' ? null : text.parse(body.name)
      return write(actor, action, async ({ tx }) => {
        const [product] = name
          ? await tx`insert into fluxo.products(workspace_id,name,color) values(${workspace},${name},'#8114ed') on conflict (workspace_id,lower(name)) do update set archived_at=null returning id`
          : []
        const [a] =
          await tx`update fluxo.accounts set product_id=${product?.id ?? null} where workspace_id=${workspace} and id=${id} returning id`
        ensure(a, 'Conta indisponível.')
        return a
      })
    }
    case 'ledger': {
      ensure(!managerId, 'Acesso restrito ao administrador.')
      return db()`select * from fluxo.ledger where workspace_id=${workspace} and currency=${currency.parse(body.currency)} and date between ${day.parse(body.from)} and ${day.parse(body.to)} order by date desc,created_at desc`
    }
    case 'ledgerAdd':
    case 'ledgerArchive': {
      ensure(!managerId, 'Acesso restrito ao administrador.')
      return write(actor, action, async ({ tx, s }) => {
        if (action === 'ledgerArchive') {
          const [r] =
            await tx`update fluxo.ledger set archived_at=case when archived_at is null then now() else null end where workspace_id=${workspace} and id=${uuid.parse(body.id)} returning id`
          ensure(r, 'Registro indisponível.')
          return r
        }
        const row = ledgerEntry.parse(body.data)
        ensure(!row.account_id || s.accounts.some((a) => a.id === row.account_id), 'Conta inválida.')
        ensure(
          row.kind === 'Faturamento' || !(row.sales || row.visits || row.customers),
          'Métricas exigem faturamento.',
        )
        const [r] =
          await tx`insert into fluxo.ledger ${tx({ ...row, workspace_id: workspace })} returning id`
        return r
      })
    }
    case 'permission': {
      ensure(!managerId && typeof body.readOnly === 'boolean', 'Acesso restrito ao administrador.')
      const id = uuid.parse(body.id),
        flag = body.readOnly
      return write(actor, action, async ({ tx }) => {
        const [m] =
          await tx`update fluxo.members set read_only=${flag} where workspace_id=${workspace} and id=${id} and kind='gestor' returning id`
        ensure(m, 'Gestor indisponível.')
        return m
      })
    }
    case 'activities': {
      ensure(!managerId, 'Acesso restrito ao administrador.')
      const offset = Number(body.offset ?? 0)
      ensure(Number.isSafeInteger(offset) && offset >= 0, 'Página inválida.')
      const id = body.id ? uuid.parse(body.id) : null
      const sql = db()
      return sql`select actor,action,created_at from fluxo.events where workspace_id=${workspace}
        ${id ? sql`and actor in (${'gestor:' + id},${'oauth:gestor:' + id})` : sql``}
        order by created_at desc,id desc limit 51 offset ${offset}`
    }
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
        const [optional] = await tx`select to_regclass('fluxo.ledger') is not null as ledger,
          to_regclass('fluxo.jobs') is not null as jobs`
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
          ...(optional.ledger ? ['ledger'] : []),
          ...(optional.jobs ? ['jobs'] : []),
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
    if (size > 4194304) {
      await reader.cancel()
      throw new RangeError()
    }
    parts.push(value)
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'))
}
