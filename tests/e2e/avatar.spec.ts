import { expect, test } from '@playwright/test'
import avatars from '../../public/avatars/avatars.json'

test('administrador escolhe e troca o avatar sem upload de fotos', async ({ page, request }) => {
  const post = (id: string | null) =>
    request.post('/api/admin', {
      headers: { origin: 'http://127.0.0.1:3101' },
      data: { action: 'avatar', id },
    })
  expect((await post('/foto.png')).status()).toBe(400)
  expect((await post(null)).ok()).toBeTruthy()
  await page.goto('/configuracoes')
  const grid = page.locator('.avatarPicker')
  await expect(grid.getByRole('button')).toHaveText(avatars.map((a) => a.name))
  await expect
    .poll(() =>
      grid
        .locator('img')
        .evaluateAll(
          (images) => images.filter((img) => (img as HTMLImageElement).naturalWidth > 0).length,
        ),
    )
    .toBe(16)
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 840 })
    expect(
      await grid
        .locator('button')
        .evaluateAll(
          (buttons) => new Set(buttons.map((button) => button.getBoundingClientRect().x)).size,
        ),
    ).toBe(4)
    expect(await grid.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
  for (const avatar of [avatars[0], avatars[15]]) {
    const button = grid.getByRole('button', { name: avatar.name, exact: true })
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(button.locator('svg')).toBeVisible()
    await expect(page.getByAltText('Prévia do avatar')).toHaveAttribute('src', avatar.src)
    await page.getByRole('button', { name: 'Salvar avatar' }).click()
    await expect(page.locator('.user img')).toHaveAttribute('src', avatar.src)
    await page.evaluate(() => localStorage.clear())
    await page.reload()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    expect((await (await request.get('/api/admin')).json()).adminAvatar).toBe(avatar.id)
  }
  await expect(page.locator('input[type=file]')).toHaveCount(0)
  await expect(page.getByText('Remover foto')).toHaveCount(0)
  expect((await post(null)).ok()).toBeTruthy()
})
