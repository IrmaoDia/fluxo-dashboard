import { test, expect } from '@playwright/test'
test('navegação, cadastros, inclusão, edição, filtros e gráficos', async ({ page: p }) => {
  const name = 'E2E ' + Date.now(),
    errors: string[] = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('response', async (r) => {
    if (!r.ok() && r.url().includes('/api/admin')) console.log(await r.text())
  })
  const button = (name: string) => p.getByRole('button', { name, exact: true })
  const go = async (name: string) => {
    await p.getByRole('link', { name, exact: true }).first().click()
    await expect(p.getByRole('heading', { level: 1, name })).toBeVisible()
  }
  await p.goto('/')
  await expect(p.locator('.stats')).toBeVisible()
  await expect(p.getByRole('link', { name: 'Produtos' })).toHaveCount(0)
  await go('Classificações')
  await button('Tags').click()
  await button('Nova tag').click()
  await p.locator('input[name=name]').fill(name)
  await button('Salvar').click()
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await go('Contas de anúncios')
  await button('Nova conta').click()
  await p.locator('input[name=name]').fill(name)
  await p.locator('input[name=external_id]').fill(name)
  await button('Salvar').click()
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await expect(p.locator('header')).not.toContainText('Novo lançamento')
  await go('Lançamentos')
  await p.getByText('Mais ações', { exact: true }).click()
  await button('Novo lançamento').click()
  const select = p.locator('select[aria-label="Conta de anúncios"]')
  await select.selectOption({ index: (await select.locator('option').count()) - 1 })
  await p.locator('[name=campaign_name]').fill(name)
  await p.locator('select[name=category_id]').selectOption({ label: 'Vendas' })
  await p.locator('input[inputmode=numeric]').fill('12340')
  await button('Salvar lançamento').click()
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await p.getByPlaceholder('Pesquisar').fill(name)
  await expect(p.locator('tbody')).toContainText('123,40')
  await p.getByTitle('Editar', { exact: true }).first().click()
  await p.locator('input[inputmode=numeric]').fill('54321')
  await button('Salvar lançamento').click()
  await expect(p.locator('tbody')).toContainText('543,21')
  await go('Visão geral')
  await expect(p.locator('.plot svg').first()).toBeVisible()
  await button('Filtros').click()
  await expect(p.locator('.chart .segments')).toHaveCount(0)
  await expect(p.getByText('Investimento por gestor', { exact: true })).toBeVisible()
  await expect(p.getByRole('dialog').locator('legend')).toHaveText([
    'Gestor',
    'Categoria',
    'Origem',
    'Tag',
  ])
  await expect(p.getByRole('dialog').locator('[name=platform], [name=account_id]')).toHaveCount(0)
  await p.locator('.memberPicker summary').click()
  await p.locator('.memberPicker').getByText('Sem gestor', { exact: true }).click()
  await button('Aplicar filtros').click()
  await expect(p.locator('.chips')).toContainText('Sem gestor')
  await expect(p.locator('.bottomGrid tbody')).toContainText('Sem gestor')
  await button('Limpar filtros').click()
  await p.locator('[aria-label="Período"]').selectOption({ label: 'Personalizado' })
  await p.locator('.custom input').last().fill('2190-12-31')
  await p.locator('.custom input').first().fill('2190-12-01')
  await expect(p.locator('.emptyChart')).toBeVisible()
  expect(errors).toEqual([])
})
test('rotas e layout responsivo', async ({ page: p }) => {
  for (const width of [1920, 1440, 1366, 1280, 768, 390]) {
    await p.setViewportSize({ width, height: 850 })
    await p.goto('/')
    await expect(p.locator('.stats')).toBeVisible()
    expect(await p.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await p.getByRole('button', { name: 'Menu', exact: true }).click()
  await p.getByRole('link', { name: 'Relatórios', exact: true }).click()
  await expect(p.locator('h1')).toHaveText('Relatórios')
  await expect(p.locator('.reports')).not.toContainText('Claude')
  await expect(p.locator('.reports .chart')).toBeVisible()
  await expect(
    p.locator('.reports table, .reports .segments, .reports option[value=Tabela]'),
  ).toHaveCount(0)
  await expect(
    p.locator('.reports select option').filter({ hasText: /Gráfico|Tabela|Produto/ }),
  ).toHaveCount(0)
  for (const path of [
    'contas',
    'relatorios',
    'integracoes',
    'sincronizacoes',
    'configuracoes',
    'tags',
    'lancamentos',
  ]) {
    await p.goto('/' + path)
    await expect(p.locator('.content')).toBeVisible()
    expect(await p.evaluate(() => document.body.scrollWidth), path).toBeLessThanOrEqual(390)
  }
})
test('contas mostram a criação e as ações sem sobreposição', async ({ page: p, request }) => {
  const state = await (await request.get('/api/admin')).json()
  const platform = state.platforms.find((v: { code: string }) => v.code === 'meta_ads')
  state.accounts = ['CC nv2', 'CC nv1'].map((name, i) => ({
    id: String(i),
    name,
    platform_id: platform.id,
    currency: 'BRL',
    status: 'Ativa',
    external_id: '123456789012345' + i,
    created_at: '2026-12-17T15:00:00Z',
  }))
  await p.route('**/api/admin*', (route) => route.fulfill({ json: state }))
  await p.goto('/contas')
  const rows = p.locator('tbody tr')
  const first = rows.first()
  await expect(first.getByTitle('Editar')).toBeVisible()
  for (const width of [1484, 1366, 1280, 768, 390, 320]) {
    await p.setViewportSize({ width, height: 850 })
    const scroll = p.locator('.scroll')
    expect(await scroll.evaluate((el) => el.scrollWidth <= el.clientWidth), String(width)).toBe(true)
    const date = await first.locator('[data-label="Criação"]').boundingBox()
    const actions = await first.locator('[data-label="Ações"]').boundingBox()
    expect(
      date && actions && (date.x + date.width <= actions.x + 1 || actions.y + actions.height <= date.y),
    ).toBeTruthy()
  }
  await p.getByLabel('Ordenar por').selectOption({ label: 'Nome ↑' })
  await expect(first).toContainText('CC nv1')
  await first.getByTitle('Editar').click()
  await expect(p.getByRole('dialog').locator('[name=name]')).toHaveValue('CC nv1')
})
test('API privada e MCP fechado sem configuração', async ({ request }) => {
  expect(
    (
      await request.post('/api/admin', {
        data: { action: 'backup' },
        headers: { origin: 'https://invalid.test' },
      })
    ).status(),
  ).toBe(403)
  expect((await request.get('/api/mcp')).status()).toBe(503)
})
