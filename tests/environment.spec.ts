import { expect, test } from '@playwright/test'
import { launch } from './launch.ts'
import { biobuzz } from '../apps/studio/src/courses.ts'
test('Atlas drives into the BIOBUZZ frame, resets and returns to the sandbox', async ({
  page,
}, info) => {
  test.setTimeout(60000)
  await page.goto('/')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).first().click()
  await click('Build')
  await click('Open Atlas example')
  await expect(page.getByLabel('Robot name')).toHaveValue('Atlas')
  await page
    .getByRole('button', { name: /Validate/ })
    .first()
    .click()
  await click('Apply & simulate')
  await click('Choose environment')
  const field = page.getByRole('combobox', { name: 'Environment', exact: true })
  await field.selectOption({ label: 'BIOBUZZ' })
  await page.waitForTimeout(550)
  await page.screenshot({ path: info.outputPath('setup.png') })
  await click('Perspective')
  const pending = page.waitForEvent('download')
  await click('Save scenario')
  const saved = await (await pending).path()
  await click('Load field')
  const x = page.getByTestId('Position X')
  await expect(x).toHaveText('1.570')
  await expect(page.getByLabel('Simulation mode')).toHaveValue('Dynamic')
  await expect(page.getByRole('button', { name: 'Atlas', exact: true })).toBeVisible()
  await page.waitForTimeout(650)
  await page.screenshot({ path: info.outputPath('field.png') })
  await click('Diagnostic layers')
  await page.getByLabel('Starts, zones and IDs').check()
  await page.getByLabel('Collider wireframes').check()
  await click('Diagnostic layers')
  await page.waitForTimeout(350)
  await page.screenshot({ path: info.outputPath('diagnostics.png') })
  await click('Diagnostic layers')
  await page.getByLabel('Hide robot meshes').check()
  await page.getByLabel('Wheel contacts and mounts').check()
  await click('Diagnostic layers')
  await page.waitForTimeout(250)
  await page.screenshot({ path: info.outputPath('form.png') })
  await click('Diagnostic layers')
  await page.getByLabel('Hide robot meshes').uncheck()
  await page.getByLabel('Wheel contacts and mounts').uncheck()
  await page.getByLabel('Starts, zones and IDs').uncheck()
  await page.getByLabel('Collider wireframes').uncheck()
  await click('Diagnostic layers')
  await click('Record')
  await page.keyboard.down('w')
  await expect(x).toHaveText('0.853', { timeout: 8000 })
  await page.keyboard.press('Space')
  await page.keyboard.up('w')
  await click('Stop recording')
  await click('Replay')
  await expect(
    page.getByRole('button', { name: /foot-red.*hull|hull.*foot-red/ }).first(),
  ).toBeVisible()
  await click('Simulate')
  await click('Reset (R)')
  await expect(x).toHaveText('1.570')
  await click('Choose environment')
  await field.selectOption({ label: 'Sandbox' })
  await click('Load field')
  await expect(x).toHaveText('0.000')
  await expect(page.getByRole('button', { name: 'Atlas', exact: true })).toBeVisible()
  await click('Choose environment')
  const file = page.getByLabel('Field or scenario file')
  await file.setInputFiles({
    name: 'local.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(biobuzz)),
  })
  await expect(field.locator('option:checked')).toHaveText('BIOBUZZ · local')
  await page.getByRole('combobox', { name: 'Alliance', exact: true }).selectOption('blue')
  await page.getByRole('spinbutton', { name: 'X m', exact: true }).fill('1.79')
  await click('Load field')
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('perimeter')
  await file.setInputFiles(saved)
  await expect(page.getByRole('spinbutton', { name: 'X m', exact: true })).toHaveValue('1.5701196')
  await click('Load field')
  await expect(x).toHaveText('1.570')
  expect(await page.pageErrors()).toEqual([])
})

if (process.env.TWIN_LINK_E2E === '1') {
  test('switching fields revokes a live Java session before it can drive the replacement', async ({
    page,
  }) => {
    const runtime = await launch(undefined, undefined, 10101)
    try {
      await page.goto('/')
      const click = (name: string) =>
        page.getByRole('button', { name, exact: true }).first().click()
      await click('Link')
      const panel = page.getByRole('region', { name: 'Local Java runtime' })
      await panel.getByLabel('Link token').fill(runtime.token)
      await click('Connect')
      await click('Init & reset')
      await click('Start · 1 s')
      await expect(page.getByTestId('Position Y')).not.toHaveText('0.000')
      await click('Choose environment')
      await expect(page.locator('section[aria-label="Local Java runtime"]')).toContainText(
        'Disconnected',
      )
      await page
        .getByRole('combobox', { name: 'Environment', exact: true })
        .selectOption({ label: 'BIOBUZZ' })
      await click('Load field')
      await expect(page.getByTestId('Position X')).toHaveText('1.570')
      await click('Telemetry')
      await page.waitForTimeout(450)
      await expect(page.locator('time')).toHaveText('00:00.000')
      await expect(page.getByTestId('Position Y')).toHaveText('0.000')
      expect(await page.pageErrors()).toEqual([])
    } finally {
      await runtime.close()
    }
  })
}
