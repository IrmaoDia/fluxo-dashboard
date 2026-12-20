import { expect, test } from '@playwright/test'

test('login por link, senha e criação de conta mantêm o e-mail', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.route('**/auth/v1/otp**', (route) => route.fulfill({ json: {} }))
  await page.goto('/login')
  await expect(page.locator('.accessBrand')).toHaveText('Fluxo')
  const email = page.getByLabel('E-mail', { exact: true })
  await email.fill('teste@example.test')
  const request = page.waitForRequest('**/auth/v1/otp**')
  await page.getByText('Enviar link de acesso').click()
  expect((await request).postDataJSON()).toMatchObject({
    create_user: false,
    email: 'teste@example.test',
  })
  await expect(page.getByRole('status')).toContainText('neste navegador')
  await page.getByText('Entrar com senha').click()
  await expect(page.getByLabel('Senha', { exact: true })).toBeVisible()
  await expect(page.getByText('Esqueci minha senha')).toHaveAttribute('href', '/recuperar-senha')
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(email).toHaveValue('teste@example.test')
  await expect(page.getByLabel('Plataforma')).toBeVisible()
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
})

test('Google informa indisponibilidade ou inicia OAuth', async ({ page }) => {
  let enabled = false
  await page.route('**/auth/v1/settings', (route) =>
    route.fulfill({ json: { external: { google: enabled } } }),
  )
  await page.route('**/auth/v1/authorize**', (route) => route.fulfill({ body: 'Google' }))
  await page.goto('/login')
  const google = page.getByRole('button', { name: 'Continuar com Google' })
  await google.click()
  await expect(page.locator('form').getByRole('alert')).toContainText('ainda não está disponível')
  enabled = true
  const auth = page.waitForRequest('**/auth/v1/authorize**')
  await google.click()
  const url = new URL((await auth).url())
  expect(url.searchParams.get('provider')).toBe('google')
  expect(url.searchParams.get('redirect_to')).toBe('http://127.0.0.1:3101/')
  expect(url.searchParams.has('code_challenge')).toBe(true)
})
