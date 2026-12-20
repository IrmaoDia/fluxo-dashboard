import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import {
  amount,
  day,
  currency,
  currencies,
  entities,
  ensure,
  find,
  uuid,
  batchSchema,
  recordSchema,
  message,
  text,
} from '@/lib/domain'
import { queryExpenses } from '@/services/query'
import { summary } from '@/lib/summary'
import { active, filterRows, groups, report, variation } from '@/lib/finance'
import { read, write } from '@/services/db'
import { saveEntity, saveExpense } from '@/services/expenses'
import { validate, commit } from '@/services/imports'
import { detail } from '@/services/admin'
import { brand } from '@/config/brand'
export const scopes = [
  'expenses:read',
  'expenses:write',
  'reports:read',
  'categories:read',
  'categories:write',
  'accounts:read',
  'accounts:write',
  'imports:read',
]
export type Identity = { managerId?: string; actor: string; permissions: string[] }
const paging = {
  page: z.number().int().min(1).default(1),
  page_size: z.number().int().min(1).max(100).default(50),
}
const filters = {
  from: day,
  to: day,
  currency,
  platform: z.array(uuid).optional(),
  account_id: z.array(uuid).optional(),
  category_id: z.array(uuid).optional(),
  tag: z.array(uuid).optional(),
  source: z.array(z.enum(['manual', 'arquivo', 'claude_mcp', 'ads'])).optional(),
}
const importScopes = ['expenses:write', 'accounts:write', 'categories:write', 'imports:read']
const allowed = (identity: Identity, list: string[]) =>
  list.every((p) => identity.permissions.includes(p))
export const required: Record<string, string[]> = {}
export function serverFor(identity: Identity) {
  const server = new McpServer(
    { name: brand.name, version: '0.1.0' },
    {
      instructions:
        'Antes de importar, use validar_importacao e apresente o período, os totais por moeda, as contas e as pendências. Aguarde confirmação explícita do usuário antes de importar, alterar gastos ou criar cadastros.',
    },
  )
  const { managerId } = identity
  const actor = managerId ? { managerId, oauth: true } : identity.actor
  function tool<T extends z.ZodRawShape>(
    name: string,
    description: string,
    need: string[],
    shape: T,
    run: (data: z.output<z.ZodObject<T>>) => Promise<unknown>,
  ) {
    required[name] = need
    if (managerId && need.includes('reports:read')) return
    const schema = z.object(shape)
    server.registerTool(
      name,
      {
        description: description + ' Escopos: ' + need.join(', ') + '.',
        inputSchema: shape as z.ZodRawShape,
        annotations: {
          readOnlyHint: !need.some((x) => x.endsWith('write')),
          openWorldHint: false,
          destructiveHint: !need.every((x) => x.endsWith('read')),
        },
      },
      async (input: unknown) => {
        try {
          ensure(allowed(identity, need), 'Escopos insuficientes.')
          const value = await run(schema.parse(input))
          const structuredContent = JSON.parse(JSON.stringify(value))
          return {
            content: [{ type: 'text' as const, text: JSON.stringify(value) }],
            structuredContent,
          }
        } catch (e) {
          return { isError: true, content: [{ type: 'text' as const, text: message(e) }] }
        }
      },
    )
  }
  tool(
    'consultar_estrutura',
    'Descubra os IDs internos, formatos e moedas antes de consultar ou importar gastos.',
    ['accounts:read', 'categories:read'],
    {},
    async () => {
      const { accounts, platforms, categories, tags } = await read(managerId)
      return {
        accounts,
        platforms,
        categories,
        tags,
        currencies,
        date: 'AAAA-MM-DD',
        amount_minor: 'centavos inteiros',
        granularity: ['daily_campaign', 'monthly_snapshot'],
        max_records: 500,
      }
    },
  )
  for (const [key, label, scope, create] of [
    ['accounts', 'contas', 'accounts', 'cadastrar_conta'],
    ['categories', 'categorias', 'categories', 'criar_categoria'],
    ['tags', 'tags', 'categories', 'criar_tag'],
  ] as const) {
    tool(
      'listar_' + label,
      'Consulte ' + label + ' do workspace, incluindo o estado de arquivamento.',
      [scope + ':read'],
      {},
      async () => {
        const s = await read(managerId)
        return { [key]: s[key], ...(key === 'categories' ? { rules: s.rules } : {}) }
      },
    )
    tool(
      create,
      key === 'accounts'
        ? 'Localize ou cadastre uma conta por platform_id e external_id.'
        : 'Crie um cadastro reutilizável em ' + label + '.',
      [scope + ':write'],
      entities[key].shape,
      async (data) => ({
        item: await write(actor, create, (c) => saveEntity(c, key, data, undefined, true)),
      }),
    )
  }
  tool(
    'validar_importacao',
    'Envie até 500 gastos de uma moeda, em centavos. Use código de plataforma e IDs externos textuais. Totais acumulados mensais substituem a competência. Não grava gastos. Revise os erros antes de confirmar.',
    importScopes,
    {
      ...batchSchema.shape,
      source: z.literal('claude_mcp'),
      records: z
        .array(z.union([recordSchema, z.record(z.string(), z.unknown())]))
        .min(1)
        .max(500),
      overwrite_manual: z
        .boolean()
        .default(false)
        .describe('Só use true após autorização explícita para substituir categorias manuais.'),
    },
    async (data) => write(actor, 'validar_importacao', (c) => validate(c, data, data.overwrite_manual)),
  )
  tool(
    'importar_gastos',
    'Somente após aprovação explícita do usuário para a prévia apresentada. Repita o mesmo identificador e chave em tentativas do mesmo envio.',
    importScopes,
    { validation_id: uuid, idempotency_key: text },
    async (data) =>
      write(actor, 'importar_gastos', (c) => commit(c, data.validation_id, data.idempotency_key)),
  )
  for (const pending of [false, true]) {
    tool(
      pending ? 'listar_pendencias' : 'consultar_gastos',
      pending
        ? 'Liste gastos com classificação pendente no período.'
        : 'Consulte gastos ativos por intervalo inclusivo e moeda. Referências são listas de UUIDs internos.',
      ['expenses:read'],
      { ...filters, ...paging },
      async (data) => {
        ensure(data.from <= data.to, 'Período inválido.')
        const { records, count } = await queryExpenses(data, managerId, pending, data)
        return { count, page: data.page, records }
      },
    )
  }
  tool(
    'atualizar_gasto',
    'Atualize somente os campos indicados de um gasto ativo, informando a versão consultada. Não remove lançamentos.',
    ['expenses:write'],
    {
      id: uuid,
      version: z.number().int().positive(),
      amount_minor: amount.optional(),
      category_id: uuid.optional(),
      campaign_name: text.optional(),
      notes: z.string().max(2000).optional(),
      tag_ids: z.array(uuid).max(30).optional(),
    },
    async (data) =>
      write(actor, 'atualizar_gasto', async (c) => {
        const old = find(c.s.expenses, data.id)
        ensure(
          old && active(old) && old.version === data.version,
          'Consulte a versão atual deste lançamento.',
        )
        return {
          expense: await saveExpense(c, { ...old, ...data }, old, {
            manual: !!data.category_id || old.manual_category,
          }),
        }
      }),
  )
  tool(
    'consultar_relatorio',
    'Consolide investimentos em uma moeda por período ou dimensão. Operacionais exclui vendas.',
    ['reports:read'],
    { ...filters, group: z.enum(groups).default('Mensal') },
    async (data) => {
      ensure(data.from <= data.to, 'Período inválido.')
      const s = await read(managerId),
        rows = filterRows(s, s.expenses.filter(active), data)
      const items = report(s, rows, data.group),
        total = items.reduce((a, v) => a + v.amount_minor, 0)
      ensure(Number.isSafeInteger(total), 'Reduza o período.')
      return {
        currency: data.currency,
        total_minor: total,
        items,
        ...(!managerId && data.group === 'Mensal' ? { analysis: summary(s, data) } : {}),
      }
    },
  )
  tool(
    'comparar_periodos',
    'Compare dois intervalos inclusivos na mesma moeda, com os mesmos filtros.',
    ['reports:read'],
    { ...filters, previous_from: day, previous_to: day },
    async (data) => {
      ensure(data.from <= data.to && data.previous_from <= data.previous_to, 'Período inválido.')
      const { total: a } = await queryExpenses(data, managerId)
      const { total: b } = await queryExpenses(
        { ...data, from: data.previous_from, to: data.previous_to },
        managerId,
      )
      return {
        currency: data.currency,
        current_minor: a,
        previous_minor: b,
        variation: variation(a, b),
      }
    },
  )
  tool(
    'consultar_importacao',
    'Consulte o status e o resumo de uma importação confirmada pelo UUID.',
    ['imports:read'],
    { import_id: uuid },
    async (data) => {
      const { id, status, summary, created_at } = await detail(data.import_id, managerId)
      return { import_id: id, status, summary, created_at }
    },
  )
  return server
}
