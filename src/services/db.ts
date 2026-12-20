import postgres from 'postgres'
import { Catalog, ensure, State, Expense, Sync } from '@/lib/domain'
export type Tx = postgres.TransactionSql
export const workspace = '00000000-0000-4000-8000-000000000001'
let client: postgres.Sql
export function db() {
  const url = process.env.DATABASE_URL
  ensure(url, 'Configure DATABASE_URL para abrir o painel.')
  if (!client)
    client = postgres(url, {
      prepare: false,
      max: 4,
      idle_timeout: 15,
      connect_timeout: 6,
      ssl: ['127.0.0.1', 'localhost'].includes(new URL(url).hostname)
        ? false
        : { rejectUnauthorized: true, ca: process.env.DATABASE_CA?.replaceAll('\\n', '\n') },
      types: {
        dateOnly: { to: 1082, from: [1082], serialize: String, parse: String },
        int8: { to: 20, from: [20], serialize: String, parse: Number },
        timestamp: {
          to: 1184,
          from: [1184],
          serialize: String,
          parse: (s: string) => new Date(s).toISOString(),
        },
      },
    })
  return client
}
export const resource = () =>
  process.env.MCP_RESOURCE ||
  (process.env.APP_URL || 'http://127.0.0.1:3000').replace(/\/$/, '') + '/api/mcp'
export const supabaseOAuth = () =>
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
  process.env.OAUTH_ISSUER === process.env.NEXT_PUBLIC_SUPABASE_URL + '/auth/v1'
export const configured = () =>
  Boolean(
    process.env.OAUTH_ISSUER &&
    process.env.OAUTH_JWKS_URL &&
    process.env.OAUTH_CLIENT_ID &&
    process.env.OAUTH_SUBJECT &&
    resource().startsWith('https://') &&
    process.env.OAUTH_ISSUER.startsWith('https://') &&
    process.env.OAUTH_JWKS_URL.startsWith('https://'),
  )
export type Actor = string | { managerId: string; oauth?: boolean }
export function actorName(actor: Actor) {
  return typeof actor === 'string' ? actor : (actor.oauth ? 'oauth:' : '') + 'gestor:' + actor.managerId
}

export function ownsBatch(tx: Tx, managerId: string) {
  return tx`v.owner in (${actorName({ managerId })},${actorName({ managerId, oauth: true })})`
}
// Um lote deixa de estar disponível se qualquer lançamento sair das contas do gestor.
export function batchScope(tx: Tx, managerId?: string) {
  if (!managerId) return tx``
  return tx`and (${ownsBatch(tx, managerId)} or (
      b.status in ('Concluído','Concluído com pendências','Desfeito')
      and jsonb_array_length(v.preview->'items')>0
      and not exists (select 1 from jsonb_array_elements(v.preview->'items') item where item->>'expense_id' is null)
    ))
    and not exists (
      select 1 from jsonb_array_elements(v.preview->'items') item
      where item->>'expense_id' is not null and not exists (
        select 1 from fluxo.expenses e join fluxo.accounts a
          on a.workspace_id=e.workspace_id and a.id=e.account_id
        where e.workspace_id=v.workspace_id and e.id=(item->>'expense_id')::uuid
          and a.manager_id=${managerId}
      )
    )`
}
export async function snapshot(tx: Tx, write = false, managerId?: string): Promise<State> {
  const [w] =
    await tx`select * from fluxo.workspaces where id=${workspace} ${write ? tx`for update` : tx``}`
  const [profile] = managerId
    ? await tx`
    select id,name,email,kind,platform_id,settings,
      coalesce((to_jsonb(m)->>'read_only')::boolean,false) as read_only,revoked,last_call from fluxo.members m
    where workspace_id=${workspace} and id=${managerId} and kind='gestor'`
    : []
  ensure(!managerId || profile, 'Gestor indisponível.')
  const accounts = await tx<Catalog['accounts']>`
    select * from fluxo.accounts where workspace_id=${workspace}
    ${managerId ? tx`and manager_id=${managerId}` : tx``} order by created_at,ctid`
  const expenses = await tx<Expense[]>`
    select * from fluxo.expenses where workspace_id=${workspace}
    ${managerId ? tx`and account_id=any(${accounts.map((a) => a.id)}::uuid[])` : tx``}
    order by date desc,created_at desc`
  const catalog: Catalog = { accounts, platforms: [], categories: [], tags: [], rules: [] }
  const filters = {
    platforms: profile ? tx`and id=${profile.platform_id}` : tx``,
    rules: managerId ? tx`and owner_id=${managerId}` : tx``,
    categories: managerId
      ? tx`and (owner_id is null or owner_id=${managerId}
      or id=any(${[...new Set(expenses.map((e) => e.category_id))]}::uuid[]))`
      : tx``,
    tags: managerId
      ? tx`and (owner_id=${managerId}
      or id=any(${[...new Set(expenses.flatMap((e) => e.tag_ids))]}::uuid[]))`
      : tx``,
  }
  for (const key of Object.keys(filters) as (keyof typeof filters)[]) {
    const rows = await tx`select * from fluxo.${tx(key)} where workspace_id=${workspace}
      ${filters[key]} ${key === 'rules' ? tx`and product_id is null` : tx``} order by created_at,ctid`
    if (managerId)
      for (const row of rows) {
        if (row.owner_id && row.owner_id !== managerId) {
          row.owner_id = null
          row.description = ''
        }
      }
    Object.assign(catalog, { [key]: rows })
  }
  const batches = await tx<Sync[]>`
    select b.id,b.created_at,b.source,b.period_start,b.period_end,b.platform,b.status,b.duration,b.summary,
      ${managerId ? ownsBatch(tx, managerId) : tx`true`} as editable from fluxo.batches b join fluxo.validations v
      on v.workspace_id=b.workspace_id and v.id=b.validation_id
    where b.workspace_id=${workspace} ${batchScope(tx, managerId)} order by b.created_at desc`
  const members = managerId
    ? []
    : await tx<
        State['members']
      >`select id,name,email,kind,platform_id,settings->>'avatar' as avatar,coalesce((to_jsonb(m)->>'read_only')::boolean,false) as read_only,
        last_call,revoked,created_at from fluxo.members m where workspace_id=${workspace} order by created_at desc`
  const portfolios = await tx<State['portfolios']>`
    select id,name,external_id,owner_id from fluxo.portfolios where workspace_id=${workspace}
    ${
      managerId
        ? tx`and (owner_id=${managerId} or id in
      (select portfolio_id from fluxo.accounts where workspace_id=${workspace} and manager_id=${managerId}))`
        : tx``
    }
    order by name`
  if (managerId) for (const bm of portfolios) if (bm.owner_id !== managerId) bm.owner_id = null
  const { admin_avatar, ...defaults } = w.settings
  const { avatar, ...preferences } = profile?.settings ?? {}
  return {
    ...catalog,
    manager: profile
      ? {
          id: profile.id,
          avatar,
          name: profile.name,
          read_only: profile.read_only,
          email: profile.email,
          kind: profile.kind,
          platform_id: profile.platform_id,
        }
      : undefined,
    members,
    portfolios,
    expenses,
    batches,
    version: String(w.version),
    adminAvatar: managerId ? undefined : admin_avatar,
    settings: { ...defaults, ...preferences },
    integration: {
      url: resource(),
      configured: configured() && (!managerId || supabaseOAuth()),
      last: profile ? profile.last_call : w.last_call,
      revoked: profile ? profile.revoked : w.revoked,
      clientId: configured() && supabaseOAuth() ? process.env.OAUTH_CLIENT_ID : undefined,
    },
  }
}
export const read = (managerId?: string) =>
  db().begin('isolation level repeatable read read only', (tx) => snapshot(tx, false, managerId))
export type Context = { tx: Tx; s: State; actor: string }
export async function audit(tx: Tx, actor: string, action: string, detail: object = {}) {
  await tx`insert into fluxo.events(workspace_id,actor,action,detail) values(${workspace},${actor},${action},${tx.json(detail as postgres.JSONValue)})`
}
export async function write<T>(identity: Actor, action: string, fn: (c: Context) => Promise<T>) {
  return db().begin(async (tx) => {
    const actor = actorName(identity)
    const s = await snapshot(tx, true, typeof identity === 'string' ? undefined : identity.managerId)
    ensure(
      actor === 'admin' ||
        actor === 'ads' ||
        (typeof identity === 'object' && !identity.oauth) ||
        !s.integration.revoked,
      'Acesso revogado.',
    )
    ensure(
      !s.manager?.read_only || action === 'revoke' || action === 'settings' || action === 'avatar',
      'Seu acesso permite apenas consultar os dados.',
    )
    const result = await fn({ tx, s, actor })
    await audit(tx, actor, action, { version: s.version })
    if (!(
      ['validate', 'validar_importacao'].includes(action) &&
      result &&
      typeof result === 'object' &&
      'success' in result &&
      result.success
    ))
      await tx`update fluxo.workspaces set version=version+1,updated_at=now() where id=${workspace}`
    return result
  })
}
export function json(tx: Tx, value: unknown) {
  return tx.json(JSON.parse(JSON.stringify(value)))
}
