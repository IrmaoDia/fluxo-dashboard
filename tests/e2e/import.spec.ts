import { test, expect } from '@playwright/test'
test('prévia de arquivo, sincronização, exportações e reversão', async ({ page: p }) => {
  const id = String(Date.now()),
    date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  const button = (name: string) => p.getByRole('button', { name, exact: true })
  await p.goto('/lancamentos')
  await button('Importar arquivo').click()
  await p
    .locator('input[type=file]')
    .setInputFiles({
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
test('criação de produto dentro do formulário preserva campos', async ({ page: p }) => {
  await p.goto('/')
  await p.getByRole('button', { name: 'Novo lançamento' }).click()
  await p.locator('[name=campaign_name]').fill('Cadastro contextual')
  await p.getByRole('button', { name: 'Produto', exact: true }).click()
  const name = 'Contexto ' + Date.now()
  await p.locator('[name=name]').fill(name)
  await p.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(p.locator('[name=campaign_name]')).toHaveValue('Cadastro contextual')
  await expect(p.locator('select[aria-label=Produto] option:checked')).toHaveText(name)
})
