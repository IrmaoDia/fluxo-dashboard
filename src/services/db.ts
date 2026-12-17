import postgres from 'postgres'
import { Catalog, entities, ensure, State, Expense, Sync } from '@/lib/domain'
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
export async function snapshot(tx: Tx, write = false): Promise<State> {
  const [w] =
    await tx`select * from fluxo.workspaces where id=${workspace} ${write ? tx`for update` : tx``}`
  const catalog = {} as Catalog
  // Regras antigas restritas a um produto não devem classificar todas as campanhas.
  for (const key of Object.keys(entities))
    Object.assign(catalog, {
      [key]:
        await tx`select * from fluxo.${tx(key)} where workspace_id=${workspace} ${key === 'rules' ? tx`and product_id is null` : tx``} order by created_at,ctid`,
    })
  const expenses = await tx<
    Expense[]
  >`select * from fluxo.expenses where workspace_id=${workspace} order by date desc,created_at desc`
  const batches = await tx<
    Sync[]
  >`select * from fluxo.batches where workspace_id=${workspace} order by created_at desc`
  const members = await tx<
    State['members']
  >`select id,name,email,kind,platform_id from fluxo.members where workspace_id=${workspace} order by created_at desc`
  const portfolios = await tx<
    State['portfolios']
  >`select id,name,external_id from fluxo.portfolios where workspace_id=${workspace} order by name`
  return {
    ...catalog,
    members,
    portfolios,
    expenses,
    batches,
    version: String(w.version),
    settings: w.settings,
    integration: {
      url: resource(),
      configured: configured(),
      last: w.last_call,
      revoked: w.revoked,
      clientId: configured() && supabaseOAuth() ? process.env.OAUTH_CLIENT_ID : undefined,
    },
  }
}
export const read = () => db().begin('isolation level repeatable read read only', (tx) => snapshot(tx))
export type Context = { tx: Tx; s: State; actor: string }
export async function audit(tx: Tx, actor: string, action: string, detail: object = {}) {
  await tx`insert into fluxo.events(workspace_id,actor,action,detail) values(${workspace},${actor},${action},${tx.json(detail as postgres.JSONValue)})`
}
export async function write<T>(actor: string, action: string, fn: (c: Context) => Promise<T>) {
  return db().begin(async (tx) => {
    const s = await snapshot(tx, true)
    ensure(actor === 'admin' || !s.integration.revoked, 'Acesso revogado.')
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
