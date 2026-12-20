import { z } from 'zod'
z.config(z.locales.pt())
export const currencies = ['BRL', 'USD', 'EUR'] as const
export const statuses = [
  'Ativa',
  'Em aquecimento',
  'Disponível',
  'Bloqueada',
  'Em análise',
  'Desativada',
  'Aguardando substituição',
] as const
export const modes = ['Contém', 'Começa com', 'Termina com', 'Exata'] as const
export const origins = {
  manual: 'Manual',
  claude_mcp: 'Claude',
  arquivo: 'Arquivo',
  ads: 'Plataforma de anúncios',
}
export const text = z.string().trim().min(1).max(160)
export const uuid = z.uuid()
export const currency = z.enum(currencies)
export const zone = text.refine((s) => {
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: s })
    return true
  } catch {
    return false
  }
}, 'Fuso horário inválido')
export const day = z.iso
  .date()
  .refine((d) => d >= '1900-01-01' && d < '2200-01-01', 'Data fora do intervalo')
export const amount = z.number().int().nonnegative().max(999999999999)
export const gran = z.enum(['daily_campaign', 'monthly_snapshot'])
const note = z.string().trim().max(2000).default('')
const name = { name: text }
const label = {
  ...name,
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .default('#8114ed'),
  description: note,
}
export const entities = {
  platforms: z.object({ ...name, code: text.regex(/^[a-z][a-z0-9_]+$/) }),
  categories: z.object(label),
  tags: z.object(label),
  accounts: z.object({
    ...name,
    external_id: text,
    platform_id: uuid,
    currency: currency.default('BRL'),
    timezone: zone.default('America/Sao_Paulo'),
    provider: note,
    status: z.enum(statuses).default('Ativa'),
    notes: note,
  }),
  rules: z.object({
    pattern: text,
    mode: z.enum(modes),
    priority: z.number().int().min(0).max(9999),
    category_id: uuid,
    platform_id: uuid.nullable(),
    enabled: z.boolean(),
    ignore_case: z.boolean(),
  }),
}
export const settings = z.object({
  ...name,
  currency,
  timezone: zone,
  date_format: z.enum(['DD/MM/AAAA', 'AAAA-MM-DD']),
  page_size: z.number().int().min(5).max(100),
  auto_classify: z.boolean(),
  chart: z.enum(['Linha', 'Barras']),
  period: text,
  compact: z.boolean(),
})
export const entry = z.object({
  date: day,
  account_id: uuid,
  campaign_name: text,
  campaign_external_id: text.nullish().default(null),
  category_id: uuid.nullable(),
  tag_ids: z.array(uuid).max(30).default([]),
  amount_minor: amount,
  currency,
  notes: note,
  granularity: gran.default('daily_campaign'),
  draft: z.boolean().default(false),
})
export const recordSchema = z.object({
  date: day,
  platform: text,
  account_external_id: text,
  account_name: text.optional(),
  campaign_external_id: text.optional(),
  campaign_name: text,
  category: text.optional(),
  amount_minor: amount,
  currency,
  tags: z.array(text).max(30).default([]),
})
export const batchSchema = z.object({
  source: z.enum(['claude_mcp', 'arquivo', 'ads']),
  external_source: text,
  granularity: gran,
  period_start: day,
  period_end: day,
  currency,
  timezone: zone,
  records: z.array(z.unknown()).min(1).max(2000),
})
export type Batch = z.infer<typeof batchSchema>
export type Entity = keyof typeof entities
export type Base = { id: string; created_at: string; updated_at: string; archived_at: string | null }
export type Catalog = {
  [K in Entity]: (Base &
    z.infer<(typeof entities)[K]> & { role?: string; owner_id?: string | null } & (K extends 'accounts'
      ? { manager_id?: string | null; portfolio_id?: string | null }
      : {}))[]
}
export type Member = {
  avatar?: string | null
  read_only?: boolean
  last_call?: string | null
  revoked?: boolean
  created_at?: string
  id: string
  name: string
  email: string
  kind: 'gestor' | 'outro'
  platform_id: string
}
export type Portfolio = {
  owner_id?: string | null
  id: string
  name: string
  external_id: string | null
}
export type Expense = Base &
  z.infer<typeof entry> & {
    category_id: string
    source: keyof typeof origins
    manual_category: boolean
    version: number
  }
export type Sync = {
  editable: boolean
  id: string
  created_at: string
  source: keyof typeof origins
  period_start: string
  period_end: string
  platform: string
  status: string
  duration: number
  summary: Summary
}
export type Summary = {
  received: number
  created: number
  updated: number
  unchanged: number
  errors: number
  pending_classification: number
  duplicates: number
  totals: Record<string, number>
}
export type State = Catalog & {
  adminAvatar?: string
  manager?: Member
  members: Member[]
  portfolios: Portfolio[]
  expenses: Expense[]
  settings: z.infer<typeof settings>
  batches: Sync[]
  version: string
  integration: {
    url: string
    configured: boolean
    last: string | null
    revoked: boolean
    clientId?: string
  }
}
export class Problem extends Error {}
export function ensure(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Problem(message)
}
export function message(e: unknown) {
  if (e instanceof Problem) return e.message
  if (e instanceof z.ZodError)
    return e.issues
      .slice(0, 3)
      .map((i) => i.path.join('.') + ' ' + i.message)
      .join(' • ')
  const code = (e as { code?: string })?.code
  if (code === '42P01' || code === '42703')
    return 'Recurso indisponível. Verifique se as migrações do banco de dados foram aplicadas.'
  if (code === '23505') return 'Já existe um registro com essa identificação.'
  if (code === '23503') return 'Confira os vínculos do registro.'
  if (code === 'ECONNREFUSED') return 'Banco indisponível. Verifique a conexão.'
  return 'Não foi possível concluir a operação. Confira os dados e tente novamente.'
}
export function find<T extends { id: string }>(items: T[], id?: string | null) {
  return items.find((x) => x.id === id)
}
export function classify(s: Catalog, name: string, platform: string, managerId?: string | null) {
  const matches = s.rules
    .filter((r) => {
      if (
        (r.owner_id && r.owner_id !== managerId) ||
        r.archived_at ||
        !r.enabled ||
        (r.platform_id && r.platform_id !== platform) ||
        find(s.categories, r.category_id)?.archived_at
      )
        return false
      const a = r.ignore_case ? name.toLowerCase() : name,
        b = r.ignore_case ? r.pattern.toLowerCase() : r.pattern
      return r.mode === 'Contém'
        ? a.includes(b)
        : r.mode === 'Exata'
          ? a === b
          : r.mode === 'Começa com'
            ? a.startsWith(b)
            : a.endsWith(b)
    })
    .sort((a, b) => b.priority - a.priority)
  const best = new Set(
    matches.filter((x) => x.priority === matches[0]?.priority).map((x) => x.category_id),
  )
  return best.size === 1 ? matches[0].category_id : s.categories.find((c) => c.role === 'pending')!.id
}
