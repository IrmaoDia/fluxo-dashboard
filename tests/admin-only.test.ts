import { expect, test, vi } from 'vitest'
import { POST } from '@/app/api/admin/route'
import { pages } from '@/config/pages'
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('@/components/panel', () => ({ default: () => null }))
vi.mock('@/components/access', () => ({ AccessScreen: () => null }))
vi.mock('@/components/personal', () => ({ Personal: () => null }))
vi.mock('@/components/password-recovery', () => ({ PasswordRecovery: () => null }))
test('endereço direto das páginas administrativas redireciona gestor', async () => {
  const { default: Page } = await import('@/app/[[...pagina]]/page')
  for (const p of pages.filter((p) => p.admin)) {
    await expect(
      Page({
        params: Promise.resolve({ pagina: [p.path.slice(1)] }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow(/NEXT_REDIRECT/)
  }
})
vi.mock('@/utils/supabase/access', () => ({
  panelAccess: async () => ({ profile: { kind: 'gestor', id: 'manager' } }),
}))
test('relatórios administrativos recusam requisições de gestor', async () => {
  for (const action of ['jobs', 'analyze', 'ledger', 'schedule', 'runJobs']) {
    const res = await POST(
      new Request('https://example.test/api/admin', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action }),
      }),
    )
    expect(res.ok).toBe(false)
    expect(await res.json()).toEqual({ error: 'Acesso restrito ao administrador.' })
  }
  expect(pages.find((p) => p.path === '/relatorios')?.admin).toBe(true)
  expect(pages.find((p) => p.path === '/financeiro')?.admin).toBe(true)
})
