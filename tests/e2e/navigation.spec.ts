import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('navegação interna mantém o painel e os filtros sem baixar novamente toda a base', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('.stats')).toBeVisible()
  await page.getByLabel('Período', { exact: true }).selectOption({ label: 'Últimos 7 dias' })
  const requests: string[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (
      r.isNavigationRequest() ||
      r.headers().rsc === '1' ||
      (r.method() === 'GET' && url.pathname === '/api/admin' && !url.searchParams.has('v'))
    )
      requests.push(url.pathname)
  })
  const go = async (path: string) => {
    const link = page.locator('nav a[href="' + path + '"]')
    await link.click()
    await expect(page.locator('h1')).toHaveText((await link.getAttribute('title'))!)
    await expect(link).toHaveAttribute('aria-current', 'page')
  }
  await go('/contas')
  await go('/lancamentos')
  await expect(page.getByLabel('Período', { exact: true })).toHaveValue('Últimos 7 dias')
  await page.goBack()
  await expect(page.locator('h1')).toHaveText('Contas de anúncios')
  await page.goForward()
  await expect(page.locator('h1')).toHaveText('Lançamentos')
  await page.keyboard.press('Control+k')
  await page.getByRole('dialog').getByRole('link', { name: 'Integrações' }).click()
  await expect(page.locator('h1')).toHaveText('Integrações')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('link', { name: 'Histórico de sincronizações' }).click()
  await expect(page.locator('h1')).toHaveText('Histórico de sincronizações')
  await go('/')
  await expect(page.getByLabel('Período', { exact: true })).toHaveValue('Últimos 7 dias')
  expect(requests).toEqual([])
})

test('lista paginada só monta todas as linhas ao imprimir e exporta a lista completa', async ({
  page,
  request,
}) => {
  const s = await (await request.get('/api/admin')).json()
  s.settings.page_size = 5
  s.expenses = []
  s.accounts = Array.from({ length: 23 }, (_, i) => ({
    id: String(i),
    external_id: String(i),
    name: 'Teste ' + i,
    status: 'Ativa',
    currency: 'BRL',
    created_at: '2026-12-01T12:00:00Z',
    platform_id: s.platforms[0].id,
  }))
  await page.route('**/api/admin', (r) => r.fulfill({ json: s }))
  await page.goto('/contas')
  await expect(page.locator('tbody tr')).toHaveCount(5)
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
  await expect(page.locator('.printRows tbody tr')).toHaveCount(23)
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
  await expect(page.locator('.printRows')).toHaveCount(0)
  const download = page.waitForEvent('download')
  await page.getByLabel('Exportar', { exact: true }).selectOption('csv')
  const csv = await readFile(await (await download).path(), 'utf8')
  expect(csv.trim().split(/\r?\n/)).toHaveLength(24)
  expect(csv).toContain('Teste 22')
})
