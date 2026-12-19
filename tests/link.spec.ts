import { expect, test } from '@playwright/test'
import { launch } from './launch.ts'

test('Link requires explicit local authorization', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Link', exact: true }).click()
  await page.getByLabel('Link token').fill('invalid')
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('64-character token')
  await expect(page.getByTestId('Position Y')).toHaveText('0.000')
})

if (process.env.TWIN_LINK_E2E === '1') {
  test('runs the authorized Java drive through Studio and releases on blur', async ({
    page,
  }, info) => {
    const runtime = await launch(undefined, undefined, 10101)
    try {
      await page.goto('/')
      await page.getByRole('button', { name: 'Link', exact: true }).click()
      const panel = page.getByRole('region', { name: 'Local Java runtime' })
      const button = (name: string) => panel.getByRole('button', { name, exact: true })
      const y = page.getByTestId('Position Y')
      async function start() {
        await panel.getByLabel('Link token').fill(runtime.token)
        await button('Connect').click()
        await expect(panel).toContainText('v0.4.0 · examples.Drive')
        await button('Init & reset').click()
        await expect(button('Start · 1 s')).toBeVisible()
        await expect(y).toHaveText('0.000')
        await button('Start · 1 s').click()
        await expect(y).not.toHaveText('0.000')
      }
      await start()
      await expect(panel).toContainText('Drive stopped', { timeout: 12000 })
      await expect(panel).toContainText('Encoders (ticks) = 697 697 697 697')
      await expect(page.getByRole('status')).toHaveText('Paused')
      await expect(page.getByText('00:01.000', { exact: true })).toBeVisible()
      expect(Number(await y.innerText())).toBeGreaterThan(0.7)
      await page.screenshot({ path: info.outputPath('link.png') })
      await start()
      await page.evaluate(() => window.dispatchEvent(new Event('blur')))
      await expect(panel).toContainText('Disconnected')
      const after = await y.innerText()
      await page.waitForTimeout(200)
      await expect(y).toHaveText(after)
      await page.getByRole('button', { name: 'Motors', exact: true }).click()
      await expect(page.locator('tbody tr td:nth-child(5)')).toHaveText(Array(4).fill('0.000'))
      await expect(page.getByRole('status')).toHaveText('Paused')
      expect(await page.pageErrors()).toEqual([])
    } finally {
      await runtime.close()
    }
  })
}
