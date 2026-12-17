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
it('uma sessão válida de gestor nunca recebe o estado ou recursos administrativos', async () => {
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
