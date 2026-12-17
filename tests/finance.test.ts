import { expect, it } from 'vitest'
import { range, previous, variation, percent, active, today, money, sum } from '@/lib/finance'
import { Expense } from '@/lib/domain'
import { db, read, write } from '@/services/db'
import { admin } from '@/services/admin'
import { validate, commit, undo } from '@/services/imports'
import { saveExpense, saveEntity } from '@/services/expenses'
import { randomUUID } from 'node:crypto'
it('calcula valores e períodos sem misturar moedas', () => {
  expect(sum([])).toBe(0)
  expect(sum([{ amount_minor: 10 }, { amount_minor: 23 }] as Expense[])).toBe(33)
  expect(() => sum([{ currency: 'BRL' }, { currency: 'USD' }] as Expense[])).toThrow()
  expect(money(125050).replace(/\s/g, '')).toBe('R$1.250,50')
  expect(variation(10, 0)).toBe('Sem base')
  expect(percent(25, 100)).toBe('25%')
  expect(previous(range('Mês atual', '2024-03-04'))).toEqual({ from: '2024-02-01', to: '2024-02-29' })
  expect(today('America/Sao_Paulo', new Date('2026-02-01T01:00Z'))).toBe('2026-01-31')
  expect(active({ archived_at: 'hoje' } as Expense)).toBe(false)
  expect(active({ draft: true } as Expense)).toBe(false)
})
const batch = (id = randomUUID(), amount_minor = 1000000) => ({
  source: 'arquivo',
  external_source: 'meta_ads',
  granularity: 'monthly_snapshot',
  period_start: '2026-11-01',
  period_end: '2026-11-30',
  currency: 'BRL',
  timezone: 'America/Sao_Paulo',
  records: [
    {
      date: '2026-11-01',
      account_name: 'Teste',
      platform: 'meta_ads',
      account_external_id: id,
      campaign_name: 'Teste',
      campaign_external_id: '01',
      amount_minor,
      currency: 'BRL',
    },
  ],
})
const check = (b: unknown) => write('admin', 'validate', (c) => validate(c, b))
const send = (id: string, key = randomUUID()) => write('admin', 'commit', (c) => commit(c, id, key))
const remove = (id: string) => admin({ action: 'deleteSync', id })
it('apaga a sincronização, restaura o acumulado e permite reimportar', async () => {
  const key = randomUUID()
  const input = batch(key, 100)
  const first = await send((await check(input)).validation_id)
  const change = batch(key, 200)
  change.records.push({ ...change.records[0], campaign_external_id: '02' })
  const next = await check(change)
  const second = await send(next.validation_id)
  expect(second.updated).toBe(1)
  expect(second.created).toBe(1)
  await expect(remove(first.import_id)).rejects.toThrow(/posteriores/)
  expect(await remove(second.import_id)).toEqual({ deleted: 1, restored: 1 })
  const state = await read()
  const account = state.accounts.find((x) => x.external_id === key)!
  const rows = state.expenses.filter((x) => x.account_id === account.id)
  expect(rows.map((x) => x.amount_minor)).toEqual([100])
  expect(state.batches.some((x) => x.id === second.import_id)).toBe(false)
  expect(await db()`select id from fluxo.validations where id=${next.validation_id}`).toHaveLength(0)
  await remove(first.import_id)
  expect((await read()).expenses.some((x) => x.account_id === account.id)).toBe(false)
  const reimport = await check(input)
  expect(reimport.created).toBe(1)
  const third = await send(reimport.validation_id)
  await admin({ action: 'undo', id: third.import_id })
  await remove(third.import_id)
  expect((await read()).expenses.some((x) => x.account_id === account.id)).toBe(false)
})
it('preserva edições posteriores e permite apagar uma prévia inválida', async () => {
  const key = randomUUID()
  const input = batch(key)
  const original = await send((await check(input)).validation_id)
  const s = await read()
  const account = s.accounts.find((a) => a.external_id === key)!
  const row = s.expenses.find((x) => x.account_id === account.id)!
  await admin({
    action: 'expense',
    id: row.id,
    version: row.version,
    data: { ...row, amount_minor: 9876 },
  })
  await expect(remove(original.import_id)).rejects.toThrow(/posteriores/)
  const invalid = await check({ ...input, records: [{}] })
  const [failed] = await db()`select id from fluxo.batches where validation_id=${invalid.validation_id}`
  await remove(failed.id)
  expect((await read()).expenses.find((x) => x.id === row.id)?.amount_minor).toBe(9876)
})
it('substitui acumulados, preserva correção, rejeita sobreposição e reversão insegura', async () => {
  const id = randomUUID(),
    key = randomUUID()
  const v = await check(batch(id))
  expect(v.errors).toBe(0)
  const [a, b] = await Promise.all([send(v.validation_id, key), send(v.validation_id, key)])
  expect(a.import_id).toBe(b.import_id)
  const again = await check(batch(id))
  expect(again.unchanged).toBe(1)
  await send(again.validation_id)
  const s = await read(),
    account = s.accounts.find((a) => a.external_id === id)!
  const old = s.expenses.find((x) => x.account_id === account.id)!
  const category_id = s.categories.find((x) => x.role === 'sales')!.id
  await write('admin', 'edit', (c) =>
    saveExpense(
      c,
      { ...old, category_id },
      c.s.expenses.find((x) => x.id === old.id),
    ),
  )
  for (const n of [1500000, 2200000]) await send((await check(batch(id, n))).validation_id)
  const rows = (await read()).expenses.filter((x) => x.account_id === account.id && active(x))
  expect(rows.length).toBe(1)
  expect(rows[0].category_id).toBe(category_id)
  expect(sum(rows)).toBe(2200000)
  expect((await check({ ...batch(id), granularity: 'daily_campaign' })).errors).toBe(1)
  await expect(write('admin', 'undo', (c) => undo(c, a.import_id))).rejects.toThrow(/posteriores/)
})
it('recusa duplicatas, IDs ausentes e reverte falhas', async () => {
  const b = batch()
  b.records.push(b.records[0])
  expect((await check(b)).duplicates).toBe(1)
  expect((await check({ ...b, records: [{}] })).errors).toBe(1)
  const name = randomUUID()
  await expect(
    write('admin', 'rollback', async (c) => {
      await saveEntity(c, 'tags', { name })
      throw Error('falha')
    }),
  ).rejects.toThrow()
  expect((await read()).tags.some((t) => t.name === name)).toBe(false)
})
