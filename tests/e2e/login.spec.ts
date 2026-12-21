import { expect, test } from '@playwright/test'

test('login por senha e cadastro por e-mail permitem mostrar e ocultar a senha', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.route('**/auth/v1/signup**', (route) => route.fulfill({ json: { id: 'test' } }))
  await page.goto('/login')
  await expect(page.locator('.accessBrand')).toHaveText('Fluxo')
  const email = page.getByLabel('E-mail', { exact: true })
  await email.fill('teste@example.test')
  await expect(page.getByText(/link de acesso|receber link/i)).toHaveCount(0)
  const password = page.getByLabel('Senha', { exact: true })
  const toggle = async () => {
    await expect(password).toHaveAttribute('type', 'password')
    await password.fill('exemplo-123')
    await page.getByRole('button', { name: 'Mostrar senha' }).click()
    await expect(password).toHaveAttribute('type', 'text')
    await page.getByRole('button', { name: 'Ocultar senha' }).click()
    await expect(password).toHaveAttribute('type', 'password')
    await expect(password).toHaveValue('exemplo-123')
  }
  await toggle()
  await page.getByRole('button', { name: 'Mostrar senha' }).click()
  await expect(page.getByText('Esqueci minha senha')).toHaveAttribute('href', '/recuperar-senha')
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(email).toHaveValue('teste@example.test')
  await expect(password).toHaveValue('')
  await toggle()
  await page.getByLabel('Nome de usuário').fill('Teste')
  await page.getByLabel('Plataforma').selectOption('meta_ads')
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
  const request = page.waitForRequest('**/auth/v1/signup**')
  await page.getByRole('button', { name: 'Criar conta com e-mail' }).click()
  expect((await request).postDataJSON()).toMatchObject({
    email: 'teste@example.test',
    password: 'exemplo-123',
    data: { fluxo_platform: 'meta_ads' },
  })
  await expect(page.getByRole('status')).toContainText('Confira seu e-mail')
})

test('login usa apenas e-mail e senha', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible()
  await expect(page.getByText(/Continuar com Google|ou use seu e-mail/i)).toHaveCount(0)
})
