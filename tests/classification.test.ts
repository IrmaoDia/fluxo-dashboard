import { expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { classify } from '@/lib/domain'
import { read, write } from '@/services/db'
import { validate, commit, undo } from '@/services/imports'

it('testa regras com escopo, empate e prioridade', async () => {
  const s = await read()
  const p = s.platforms[0].id
  const a = s.categories[0].id,
    b = s.categories[1].id,
    pending = s.categories.find((c) => c.role === 'pending')!.id
  const rule = {
    id: randomUUID(),
    category_id: a,
    pattern: '[VENDAS]',
    mode: 'Contém' as const,
    priority: 5,
    archived_at: null,
    enabled: true,
    ignore_case: true,
    platform_id: p,
    product_id: null,
    created_at: '',
    updated_at: '',
  }
  s.rules = [rule]
  expect(classify(s, '[vendas] curso', p, null)).toBe(a)
  expect(classify(s, '[vendas] curso', 'outra', null)).toBe(pending)
  s.rules.push({ ...rule, category_id: b })
  expect(classify(s, '[vendas] curso', p, null)).toBe(pending)
  s.rules[1].priority = 6
  expect(classify(s, '[vendas] curso', p, null)).toBe(b)
})
it('rejeita lote inválido inteiro e mantém alterações de origem fora da base', async () => {
  const id = randomUUID(),
    d = '2025-05-10'
  const record = {
    date: d,
    platform: 'google_ads',
    account_external_id: id,
    account_name: id,
    campaign_external_id: '1',
    campaign_name: 'Teste',
    currency: 'BRL',
    amount_minor: 123,
  }
  const b = {
    source: 'arquivo',
    external_source: 'google_ads',
    granularity: 'daily_campaign',
    period_start: d,
    period_end: d,
    timezone: 'America/Sao_Paulo',
    currency: 'BRL',
    records: [record, { ...record, amount_minor: -1 }],
  }
  const result = await write('admin', 'validate', (c) => validate(c, b))
  expect(result.errors).toBe(1)
  await expect(write('admin', 'commit', (c) => commit(c, result.validation_id, id))).rejects.toThrow()
  const s = await read()
  expect(s.accounts.find((a) => a.external_id === id)).toBeUndefined()
  expect(s.batches[0].status).toBe('Aguardando revisão')
})
it('importa, atualiza e desfaz recuperando o valor original', async () => {
  const id = randomUUID(),
    d = '2025-06-01'
  async function send(amount_minor: number) {
    const record = {
      date: d,
      platform: 'google_ads',
      account_external_id: id,
      account_name: id,
      campaign_external_id: '1',
      campaign_name: 'Teste',
      currency: 'BRL',
      amount_minor,
    }
    const b = {
      source: 'arquivo',
      external_source: 'google_ads',
      granularity: 'daily_campaign',
      period_start: d,
      period_end: d,
      timezone: 'America/Sao_Paulo',
      currency: 'BRL',
      records: [record],
    }
    const result = await write('admin', 'validate', (c) => validate(c, b))
    return write('admin', 'commit', (c) => commit(c, result.validation_id, randomUUID()))
  }
  await send(1000)
  const second = await send(2000)
  expect(second.updated).toBe(1)
  await write('admin', 'undo', (c) => undo(c, second.import_id))
  const s = await read()
  expect(
    s.expenses.find((x) => x.account_id === s.accounts.find((a) => a.external_id === id)?.id)
      ?.amount_minor,
  ).toBe(1000)
})
