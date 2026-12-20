import { test, expect } from '@playwright/test'
import postgres from 'postgres'
import { randomUUID } from 'node:crypto'

test('admin consulta os gestores vinculados ao Claude no computador e no celular', async ({ page }) => {
  await page.goto('/integracoes')
  const tabs = page.getByRole('group', { name: 'Integrações' }).getByRole('button')
  await expect(tabs).toHaveText(['Claude', 'Gestores vinculados', 'Sincronizações'])
  await page.getByRole('button', { name: 'Sincronizações', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Importações', exact: true })).toBeVisible()
  const managers = page.getByRole('button', { name: 'Gestores vinculados' })
  await managers.click()
  await expect(page.getByText('Nenhum gestor tem uma autorização ativa do Claude.')).toBeVisible()
  const claude = page.getByRole('button', { name: 'Claude', exact: true })
  await claude.click()
  await expect(page.getByText('Configurar integração')).toBeVisible()
  await page.route('**/api/admin', async (route) => {
    const req = route.request()
    if (req.method() !== 'POST' || req.postDataJSON().action !== 'managerConnections')
      return route.continue()
    return route.fulfill({
      json: [
        {
          id: randomUUID(),
          name: 'Maria Souza',
          kind: 'gestor',
          platform_id: randomUUID(),
          email: 'maria.souza@example.test',
          authorized_at: '2026-12-17T12:00:00Z',
          last_call: null,
        },
      ],
    })
  })
  await managers.click()
  const row = page.locator('tbody tr')
  await expect(row).toContainText('Maria Souza')
  await expect(row).toContainText('Ainda sem uso')
  await page.getByPlaceholder('Pesquisar').fill('outro')
  await expect(page.getByText('Nenhum gestor encontrado.')).toBeVisible()
  await page.getByPlaceholder('Pesquisar').fill('maria.souza@')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(row).toBeVisible()
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
})

test('vincula gestor, filtra gastos e edita a BM sem afetar o responsável', async ({
  page: p,
  request,
}) => {
  process.loadEnvFile('.env.local')
  const url = new URL(process.env.DATABASE_URL!)
  if (url.host !== '127.0.0.1:55437' || process.env.MIGRATION_URL)
    throw Error('Teste somente no banco isolado')
  url.pathname = '/fluxo_test'
  const db = postgres(url.href)
  const name = 'Gestor ' + Date.now()
  const id = randomUUID()
  const post = async (data: object) => {
    const result = await request.post('/api/admin', {
      headers: { origin: 'http://127.0.0.1:3101' },
      data,
    })
    expect(result.ok()).toBeTruthy()
    return result.json()
  }
  try {
    await db.begin(async (tx) => {
      await tx`create temp table signup_fixture(id uuid, email text,raw_user_meta_data jsonb) on commit drop`
      await tx`create trigger signup after insert on signup_fixture for each row execute function fluxo.register_member()`
      await tx`insert into signup_fixture values(${id},${id + '@example.test'},${tx.json({ fluxo_name: name, fluxo_kind: 'gestor', fluxo_platform: 'meta_ads' })})`
      await tx`update fluxo.members set settings=${tx.json({ avatar: 'gestor-ia' })} where auth_id=${id}`
    })
  } finally {
    await db.end()
  }
  const state = await (await request.get('/api/admin')).json()
  const platform = state.platforms.find((x: { code: string }) => x.code === 'meta_ads')
  const a = await post({
    action: 'save',
    key: 'accounts',
    data: { external_id: id, platform_id: platform.id, name: 'Conta ' + id },
  })
  await post({
    action: 'expense',
    data: {
      date: new Intl.DateTimeFormat('sv-SE', { timeZone: state.settings.timezone }).format(new Date()),
      account_id: a.id,
      category_id: null,
      amount_minor: 7744,
      currency: 'BRL',
      campaign_name: 'Inicial',
    },
  })
  await p.goto('/')
  const rank = p.locator('.bottomGrid .tableCard')
  await rank.getByPlaceholder('Pesquisar').fill(name)
  await expect(rank.locator('tbody')).toContainText('0,00')
  const avatar = rank.locator('.managerAvatar')
  await expect(avatar.locator('img')).toHaveAttribute('src', '/avatars/gestor-ia.png')
  await expect(avatar.getByTitle('Meta Ads').locator('svg')).toBeVisible()
  await expect(rank.locator('thead th')).toHaveText([
    'Gestor',
    'Plataforma',
    'Vendas',
    'Aquecimento',
    'Outros',
    'Total',
    'Part.',
    'Ações',
  ])
  for (const width of [390, 1280, 1474]) {
    await p.setViewportSize({ width, height: 850 })
    await expect(rank.locator('thead')).toBeVisible()
    await expect(rank.locator('tbody tr').first()).toHaveCSS('display', 'table-row')
    await expect(rank.locator('.memberName').first()).toHaveCSS('white-space', 'nowrap')
    expect(await p.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await rank.getByTitle('Vincular contas').click()
  const dialog = p.getByRole('dialog')
  const check = dialog.locator('.linkList label').filter({ hasText: id }).getByRole('checkbox')
  const save = async () => {
    await dialog.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect(dialog).toHaveCount(0)
  }
  await check.check()
  await dialog.getByLabel(/Conferi a identidade/).check()
  await save()
  await expect(rank.locator('tbody')).toContainText('77,44')
  await p.getByRole('button', { name: 'Filtros', exact: true }).click()
  await dialog.locator('summary').click()
  await dialog.getByText(name, { exact: true }).click()
  await dialog.getByText('Aplicar filtros').click()
  await expect(p.locator('.stat0')).toContainText('77,44')
  await expect(p.locator('.tableCard').last().locator('tbody')).toContainText(name)
  await p.goto('/gestores')
  await p.getByPlaceholder('Pesquisar').fill(name)
  const manager = p.getByRole('table').getByRole('button', { name, exact: true })
  await expect(manager.locator('.managerAvatar img')).toHaveAttribute('src', '/avatars/gestor-ia.png')
  await expect(manager.getByTitle('Meta Ads').locator('svg')).toBeVisible()
  await manager.click()
  await expect(p.locator('h2 .managerAvatar img')).toHaveAttribute('src', '/avatars/gestor-ia.png')
  await p.goto('/configuracoes')
  await p.getByText('Novo portfólio').click()
  await dialog.getByLabel('Nome da BM').fill(name)
  await dialog.getByLabel('ID da BM').fill('00' + Date.now())
  await check.check()
  await save()
  const bms = p.locator('.tableCard').first()
  await bms.getByPlaceholder('Pesquisar').fill(name)
  const count = bms.locator('tbody tr td').nth(2)
  await expect(count).toHaveText('1')
  await bms.getByTitle('Editar portfólio').click()
  await expect(check).toBeChecked()
  await check.uncheck()
  await save()
  await expect(count).toHaveText('0')
  await p.goto('/')
  await expect(p.locator('.stat0')).toContainText('77,44')
})
