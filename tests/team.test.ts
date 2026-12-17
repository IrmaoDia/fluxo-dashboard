import { it, expect } from 'vitest'
import { randomUUID } from 'node:crypto'
import { db, write, read } from '@/services/db'
import { saveEntity, saveExpense } from '@/services/expenses'
import { admin } from '@/services/admin'
import { personalView } from '@/services/team'
import { filterRows } from '@/lib/finance'

it('o cadastro alimenta o ranking, separa gastos e impede perfis forjados', async () => {
  const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
  const kinds = ['gestor', 'gestor', 'outro', 'admin']
  await db().begin(async (tx) => {
    await tx`create temp table users_fixture(id uuid, email text,raw_user_meta_data jsonb) on commit drop`
    await tx`create trigger simulate_signup after insert on users_fixture for each row execute function fluxo.register_member()`
    for (const [i, id] of ids.entries()) {
      await tx`insert into users_fixture values(${id},${id + '@example.test'},${tx.json({ fluxo_kind: kinds[i], fluxo_platform: 'meta_ads', fluxo_name: 'Perfil ' + id.slice(0, 6), manager_id: ids[0] })})`
    }
  })
  const [a, b, other, invalid] = await Promise.all(ids.map(personalView))
  expect(invalid).toBeNull()
  expect(a?.expenses).toHaveLength(0)
  expect(other?.profile.kind).toBe('outro')
  const accountIds = await write('admin', 'test', async (c) => {
    const result = []
    for (const [i, id] of ids.slice(0, 2).entries()) {
      const account = await saveEntity(c, 'accounts', {
        external_id: id,
        platform_id: c.s.platforms.find((p) => p.code === 'meta_ads')!.id,
        name: 'Anúncio ' + id,
      })
      result.push(account.id)
      for (const draft of [false, true]) {
        await saveExpense(c, {
          account_id: account.id,
          date: '2026-12-14',
          campaign_name: id,
          category_id: null,
          currency: 'BRL',
          amount_minor: 100 + i,
          draft,
        })
      }
    }
    return result
  })
  const link = (id: string, accounts: string[], previous: string[] = []) =>
    admin({ action: 'manager', id, accounts, previous })
  const aId = a!.profile.id,
    bId = b!.profile.id
  await expect(link(other!.profile.id, [accountIds[0]])).rejects.toThrow()
  await link(aId, [accountIds[0]])
  await expect(link(bId, accountIds)).rejects.toThrow()
  await link(bId, [accountIds[1]])
  const first = await personalView(ids[0])
  expect(first!.expenses.map((x) => x.amount_minor)).toEqual([100])
  expect(JSON.stringify(first)).not.toContain(ids[1])
  expect((await personalView(ids[1]))!.expenses.map((x) => x.amount_minor)).toEqual([101])
  expect((await personalView(ids[2]))!.expenses).toHaveLength(0)
  const s = await read()
  expect(
    filterRows(
      s,
      s.expenses.filter((x) => !x.draft),
      { currency: 'BRL', from: '2026-12-01', to: '2026-12-31', manager_id: [aId] },
    ).map((x) => x.amount_minor),
  ).toEqual([100])
  const bm = {
    action: 'portfolio',
    accounts: accountIds,
    previous: [],
    name: 'BM ' + ids[0],
    external_id: '00' + Date.now(),
  }
  const { id } = (await admin(bm)) as { id: string }
  await admin({ ...bm, id, accounts: [accountIds[1]], previous: accountIds })
  const state = await read()
  expect(state.accounts.filter((x) => x.portfolio_id === id).map((x) => x.id)).toEqual([accountIds[1]])
  expect(state.portfolios.find((x) => x.id === id)?.external_id).toBe(bm.external_id)
  expect((await personalView(ids[0]))!.expenses).toHaveLength(1)
  await expect(link(aId, [])).rejects.toThrow(/vínculos mudaram/)
  await link(aId, [], [accountIds[0]])
  await link(bId, accountIds, [accountIds[1]])
  expect((await personalView(ids[0]))!.expenses).toHaveLength(0)
  expect((await personalView(ids[1]))!.expenses).toHaveLength(2)
})
