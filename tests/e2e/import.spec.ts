import { test, expect } from '@playwright/test'
test('prévia de arquivo, sincronização, exportações e reversão', async ({ page: p }) => {
  const id = String(Date.now()),
    date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  const button = (name: string) => p.getByRole('button', { name, exact: true })
  await p.goto('/lancamentos')
  await button('Importar arquivo').click()
  await p.locator('input[type=file]').setInputFiles({
    name: 'teste.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'date;platform;account_external_id;account_name;campaign_external_id;campaign_name;category;amount_minor;currency;tags\n' +
        date +
        ';google_ads;' +
        id +
        ';Arquivo ' +
        id +
        ';001;Teste ' +
        id +
        ';Vendas;45600;BRL;Arquivo',
    ),
  })
  await expect(p.getByText(/1 novos/)).toBeVisible()
  await button('Confirmar importação').click()
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await p.getByPlaceholder('Pesquisar').fill(id)
  await expect(p.locator('tbody')).toContainText('456,00')
  for (const format of ['csv', 'xlsx']) {
    const [download] = await Promise.all([
      p.waitForEvent('download', { timeout: 8000 }),
      p.getByLabel('Exportar', { exact: true }).selectOption(format),
    ])
    expect(download.suggestedFilename()).toContain('.' + format)
  }
  await p.goto('/sincronizacoes')
  await p.locator('tbody tr').first().getByTitle('Detalhes').click()
  await expect(p.getByRole('dialog')).toContainText('Teste ' + id)
  p.once('dialog', (d) => d.accept())
  await button('Desfazer importação').click()
  await expect(p.locator('tbody tr').first()).toContainText('Desfeito')
  await p.goto('/lancamentos')
  await p.getByPlaceholder('Pesquisar').fill(id)
  await expect(p.locator('.emptyRow')).toBeVisible()
})
test('abre o calendário pelo campo, seleciona dia e competência e mantém o formulário', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await p.goto('/lancamentos')
  await p.getByText('Mais ações', { exact: true }).click()
  await p.getByRole('button', { name: 'Novo lançamento' }).click()
  await expect(p.getByRole('dialog')).not.toContainText('Produto')
  const date = p.locator('.dateTrigger')
  await date.click({ position: { x: 9, y: 17 } })
  const picker = p.locator('.datePopover')
  await expect(picker).toBeVisible()
  const box = await picker.boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(390)
  await picker.getByLabel('Ano', { exact: true }).selectOption('2024')
  await picker.getByLabel('Mês', { exact: true }).selectOption({ label: 'Fevereiro' })
  await picker.getByRole('button', { name: '29/02/2024' }).click()
  await expect(date).toHaveText('29/02/2024')
  await expect(p.locator('input[name=date]')).toHaveValue('2024-02-29')
  await date.click()
  await p.keyboard.press('Escape')
  await expect(picker).toHaveCount(0)
  await p.getByLabel('Granularidade').selectOption('m')
  await date.click()
  await picker.getByRole('button', { name: 'Março de 2024' }).click()
  await expect(p.locator('input[name=date]')).toHaveValue('2024-03')
})
test('exclui a sincronização após confirmar, inclusive os gastos no banco', async ({ page: p }) => {
  const id = 'sync-' + Date.now()
  const d = '2026-10-10'
  const post = async (data: object) => {
    const result = await p.request.post('/api/admin', {
      headers: { origin: 'http://127.0.0.1:3101' },
      data,
    })
    expect(result.ok()).toBeTruthy()
    return result.json()
  }
  const preview = await post({
    action: 'validate',
    data: {
      source: 'arquivo',
      external_source: 'meta_ads',
      period_start: d,
      period_end: d,
      timezone: 'America/Sao_Paulo',
      currency: 'BRL',
      granularity: 'daily_campaign',
      records: [
        {
          date: d,
          platform: 'meta_ads',
          account_external_id: id,
          account_name: id,
          campaign_external_id: id,
          campaign_name: id,
          amount_minor: 234,
          currency: 'BRL',
        },
      ],
    },
  })
  const batch = await post({ action: 'commit', id: preview.validation_id, key: id })
  await p.goto('/sincronizacoes')
  const first = p.locator('tbody tr').first()
  const rowButton = first.getByRole('button', { name: 'Excluir sincronização' })
  await rowButton.click()
  const dialog = p.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Cancelar' }).click()
  await expect(dialog).toHaveCount(0)
  await rowButton.click()
  await dialog.getByRole('button', { name: 'Excluir sincronização' }).click()
  await expect(dialog).toHaveCount(0)
  const state = await (await p.request.get('/api/admin')).json()
  expect(state.batches.some((b: { id: string }) => b.id === batch.import_id)).toBe(false)
  expect(state.expenses.some((e: { campaign_name: string }) => e.campaign_name === id)).toBe(false)
})
