import { test, expect, vi, afterEach } from 'vitest'
import { deliver } from '@/services/delivery'
import { closing } from '@/lib/summary'
import { analyze } from '@/services/jobs'
import { batchSchema } from '@/lib/domain'
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})
test('períodos completos podem atravessar a virada do ano', () => {
  expect(closing('2026-01-01', 'Mensal')).toEqual({ from: '2025-12-01', to: '2025-12-31' })
  expect(closing('2026-01-05', 'Semanal')).toEqual({ from: '2025-12-29', to: '2026-01-04' })
})
test('limite do arquivo de importação', () => {
  expect(batchSchema.shape.records.safeParse(Array(2000).fill({})).success).toBe(true)
  expect(batchSchema.shape.records.safeParse(Array(2001).fill({})).success).toBe(false)
})
test('entregas e análise usam os serviços simulados sem dados de lançamentos individuais', async () => {
  const calls: string[] = []
  for (const key of [
    'ANTHROPIC_API_KEY',
    'CLAUDE_MODEL',
    'RESEND_API_KEY',
    'REPORT_FROM',
    'REPORT_EMAIL',
    'WHATSAPP_TEMPLATE',
    'WHATSAPP_TO',
    'WHATSAPP_TOKEN',
  ])
    vi.stubEnv(key, 'test')
  vi.stubEnv('WHATSAPP_VERSION', 'v23.0')
  vi.stubEnv('WHATSAPP_PHONE_ID', '123')
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push(url)
    expect(String(init.body)).not.toContain('campaign_name')
    return Response.json({ content: [{ type: 'text', text: 'Análise' }] })
  })
  await deliver('email', 'Diário', 'resumo')
  await deliver('whatsapp', 'Diário', 'resumo')
  expect(await analyze({ from: '2026-01-01', to: '2026-01-31', currency: 'BRL' })).toEqual({
    answer: 'Análise',
  })
  expect(calls).toHaveLength(3)
})
