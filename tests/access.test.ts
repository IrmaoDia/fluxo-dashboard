import { randomUUID } from 'node:crypto'
import { db, read } from '@/services/db'
import { admin as operation } from '@/services/admin'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GET, POST } from '@/app/api/admin/route'

const getUser = vi.hoisted(() => vi.fn())
vi.mock('next/headers', () => ({ cookies: async () => ({}) }))
const getClaims = vi.hoisted(() => vi.fn())
vi.mock('@/utils/supabase/server', () => ({ createClient: () => ({ auth: { getUser, getClaims } }) }))
vi.mock('@/utils/supabase/config', () => ({ authConfigured: () => true }))

const site = 'https://painel.test'
const admin = { id: 'admin-confirmado', email_confirmed_at: '2026-12-01T10:00:00Z' }
function request(method = 'GET', origin = site, host = 'painel.test') {
  return new Request(site + '/api/admin', {
    method,
    headers: { host, origin, 'content-type': 'application/json' },
    body: method === 'POST' ? JSON.stringify({ action: 'backup' }) : undefined,
  })
}
beforeEach(() => {
  vi.stubEnv('FLUXO_MODE', 'private')
  vi.stubEnv('SUPABASE_ADMIN_ID', admin.id)
  vi.stubEnv('APP_URL', site)
  getUser.mockResolvedValue({ data: { user: admin }, error: null })
  getClaims.mockResolvedValue({ data: { claims: { sub: admin.id, aud: 'authenticated' } } })
})
afterEach(() => {
  vi.unstubAllEnvs()
  getUser.mockReset()
  getClaims.mockReset()
})
it('exige uma sessão válida para consultar e exportar dados', async () => {
  getUser.mockResolvedValue({ data: { user: null }, error: new Error('expired') })
  expect((await GET(request())).status).toBe(401)
  expect((await POST(request('POST'))).status).toBe(401)
})
it('recusa outras contas, contas anônimas e e-mails não confirmados', async () => {
  for (const user of [
    { ...admin, id: 'outro' },
    { ...admin, is_anonymous: true },
    { ...admin, email_confirmed_at: null },
  ]) {
    getUser.mockResolvedValue({ data: { user }, error: null })
    expect((await GET(request())).status).toBe(403)
    expect((await POST(request('POST'))).status).toBe(403)
  }
})
it('uma sessão sem perfil cadastrado não recebe dados', async () => {
  const id = 'e03c4918-b82e-44b8-9cf1-0463d0c13829'
  getUser.mockResolvedValue({ data: { user: { ...admin, id, user_metadata: { role: 'admin' } } } })
  getClaims.mockResolvedValue({ data: { claims: { sub: id, aud: 'authenticated' } } })
  expect((await GET(request())).status).toBe(403)
  expect((await POST(request('POST'))).status).toBe(403)
})
it('não permite outros domínios, POST externo ou produção sem administrador', async () => {
  expect((await GET(request('GET', site, 'outro.test'))).status).toBe(403)
  expect((await POST(request('POST', 'https://outro.test'))).status).toBe(403)
  vi.stubEnv('SUPABASE_ADMIN_ID', '')
  expect((await GET(request())).status).toBe(403)
  expect(getUser).not.toHaveBeenCalled()
})
it('impede que um token delegado ao Claude abra o painel do administrador', async () => {
  getClaims.mockResolvedValue({
    data: { claims: { sub: admin.id, aud: 'authenticated', client_id: 'claude' } },
  })
  expect((await POST(request('POST'))).status).toBe(403)
})
it('permite que o administrador autenticado consulte o banco isolado', async () => {
  const result = await GET(request())
  expect(result.status).toBe(200)
  expect(result.headers.get('cache-control')).toContain('no-store')
  expect((await result.json()).settings).toBeDefined()
})
it('não permite modo local na Vercel nem acesso pelo conector', async () => {
  vi.stubEnv('VERCEL', '1')
  for (const mode of ['local', 'mcp']) {
    vi.stubEnv('FLUXO_MODE', mode)
    expect((await GET(request('GET', site, 'localhost'))).status).toBe(403)
  }
})

it('usa o perfil da sessão para os cadastros, importações, histórico e backup do gestor', async () => {
  const original = await read()
  const platform = original.platforms.find((p) => p.code === 'meta_ads')!
  const members = await Promise.all(
    ['gestor', 'gestor', 'outro'].map(async (kind) => {
      const authId = randomUUID()
      const [member] = await db()`insert into fluxo.members(auth_id,name,email,kind,platform_id)
      values(${authId},${authId},${authId + '@example.test'},${kind},${platform.id}) returning id,auth_id`
      return member
    }),
  )
  const [a, b, other] = members
  const login = (id: string) => {
    getUser.mockResolvedValue({ data: { user: { ...admin, id, user_metadata: { role: 'admin' } } } })
    getClaims.mockResolvedValue({ data: { claims: { sub: id, aud: 'authenticated' } } })
  }
  const post = async (data: object, ok = true) => {
    const response = await POST(
      new Request(site + '/api/admin', {
        method: 'POST',
        headers: { host: 'painel.test', origin: site, 'content-type': 'application/json' },
        body: JSON.stringify(data),
      }),
    )
    const json = await response.json()
    expect(response.ok, JSON.stringify(json.error)).toBe(ok)
    return json
  }
  login(other.auth_id)
  expect((await GET(request())).status).toBe(403)
  expect((await POST(request('POST'))).status).toBe(403)
  login(a.auth_id)
  const empty = await (await GET(request())).json()
  expect(empty.manager.id).toBe(a.id)
  expect(empty.members).toEqual([])
  expect(empty.accounts).toEqual([])
  await post({ action: 'avatar', id: 'gestor-ia', migrateFrom: a.id })
  await post({ action: 'avatar', id: 'editor', managerId: b.id })
  await post({ action: 'avatar', id: 'gestor-ia', migrateFrom: a.id })
  await post({ action: 'avatar', id: 'editor', migrateFrom: b.id }, false)
  await post({ action: 'avatar', id: '/foto.jpg' }, false)
  const updated = await read()
  expect(updated.members.find((m) => m.id === a.id)?.avatar).toBe('editor')
  expect(updated.members.find((m) => m.id === b.id)?.avatar).toBeNull()
  expect(updated.adminAvatar).toBe(original.adminAvatar)
  expect((await read(a.id)).settings).toEqual(original.settings)
  const account = await post({
    action: 'save',
    key: 'accounts',
    managerId: b.id,
    data: {
      name: a.auth_id,
      platform_id: platform.id,
      external_id: a.auth_id,
      manager_id: b.id,
    },
  })
  expect(account.manager_id).toBe(a.id)
  const category = await post({ action: 'save', key: 'categories', data: { name: a.auth_id } })
  await post({
    action: 'save',
    key: 'rules',
    data: {
      pattern: a.auth_id,
      mode: 'Contém',
      priority: 1,
      category_id: category.id,
      platform_id: null,
      enabled: true,
      ignore_case: true,
    },
  })
  await post({
    action: 'settings',
    data: { ...original.settings, name: a.auth_id, auto_classify: true },
  })
  await post({
    action: 'portfolio',
    name: a.auth_id,
    accounts: [account.id],
    previous: [],
    external_id: null,
  })
  const d = '2026-12-11'
  const input = {
    source: 'arquivo',
    external_source: 'arquivo',
    currency: 'BRL',
    timezone: 'America/Sao_Paulo',
    granularity: 'daily_campaign',
    period_start: d,
    period_end: d,
    records: [
      {
        date: d,
        platform: 'meta_ads',
        account_name: 'Nova',
        account_external_id: randomUUID(),
        campaign_name: a.auth_id,
        campaign_external_id: '1',
        currency: 'BRL',
        amount_minor: 350,
        tags: [a.auth_id],
      },
    ],
  }
  const { validation_id } = await post({ action: 'validate', data: input })
  const commit = { action: 'commit', key: validation_id, id: validation_id }
  login(b.auth_id)
  await post(commit, false)
  login(a.auth_id)
  const { import_id } = await post(commit)
  const mine = await (await GET(request())).json()
  expect(mine.accounts).toHaveLength(2)
  expect(mine.expenses[0].category_id).toBe(category.id)
  expect(mine.settings.name).toBe(a.auth_id)
  expect(mine.manager.avatar).toBe('editor')
  expect(mine.batches[0].editable).toBe(true)
  const id = mine.expenses[0].id
  expect(await post({ action: 'history', id })).toHaveLength(1)
  expect((await post({ action: 'backup' })).validations).toHaveLength(1)
  const all = await read()
  expect(all.settings).toEqual(original.settings)
  expect(all.expenses.some((e) => e.id === id)).toBe(true)
  login(b.auth_id)
  expect(JSON.stringify(await (await GET(request())).json())).not.toContain(a.auth_id)
  expect(JSON.stringify(await post({ action: 'backup', managerId: a.id }))).not.toContain(a.auth_id)
  expect(await post({ action: 'history', id })).toEqual([])
  for (const data of [
    { action: 'archive', key: 'accounts', id: account.id, archive: true },
    { action: 'bulk', ids: [id], archive: true },
    { action: 'expense', data: mine.expenses[0] },
    { action: 'manager', id: b.id, accounts: [account.id], previous: [] },
    { action: 'archive', key: 'categories', id: category.id, archive: true },
    { action: 'save', key: 'categories', id: original.categories[0].id, data: { name: 'alterada' } },
    ...['detail', 'undo', 'deleteSync'].map((action) => ({ action, id: import_id })),
  ])
    await post(data, false)
  login(a.auth_id)
  const importedAccount = mine.expenses[0].account_id
  await operation({
    action: 'manager',
    id: a.id,
    accounts: [account.id],
    previous: [account.id, importedAccount],
  })
  await post({ action: 'deleteSync', id: import_id }, false)
  await post({ action: 'detail', id: import_id }, false)
  expect((await post({ action: 'backup' })).validations).toHaveLength(0)
  await operation({ action: 'manager', id: b.id, accounts: [importedAccount], previous: [] })
  login(b.auth_id)
  expect((await post({ action: 'detail', id: import_id })).editable).toBe(false)
  await post({ action: 'undo', id: import_id }, false)
  await operation({ action: 'manager', id: b.id, accounts: [], previous: [importedAccount] })
  await operation({
    action: 'manager',
    id: a.id,
    accounts: [account.id, importedAccount],
    previous: [account.id],
  })
  login(a.auth_id)
  await post({ action: 'undo', id: import_id })
  await post({ action: 'deleteSync', id: import_id })
  expect((await read(a.id)).expenses).toHaveLength(0)
  await operation({
    action: 'manager',
    id: a.id,
    accounts: [],
    previous: mine.accounts.map((x: { id: string }) => x.id),
  })
  expect((await read(a.id)).accounts).toHaveLength(0)
})
