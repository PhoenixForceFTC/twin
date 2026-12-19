import { expect, test } from '@playwright/test'
import { definition, defaults, starter } from '../packages/core/src/index.ts'
import { activeLinks, daisyFeed, daisySolids, envelope } from '../apps/studio/src/daisy.ts'

test('drives the linked stage and wheel from the Physics panel', async ({ page }, info) => {
  test.setTimeout(90000)
  const doc = definition('rollers', { ...starter, ...envelope, name: 'DAISY FORM' })
  doc.physics = {
    ...defaults(doc.config),
    objects: [],
    links: activeLinks(),
    colliders: daisySolids(),
    rollers: daisyFeed(),
  }
  const json = Buffer.from(JSON.stringify(doc)),
    header = Buffer.alloc(12)
  header.write('TWINROB2')
  header.writeUInt32LE(json.length, 8)
  const press = (name: string) => page.getByRole('button', { name, exact: true }).first().click()
  await page.goto('/')
  await press('Build')
  await page.getByLabel('Robot file').setInputFiles(
    process.env.TWIN_F3_ROBOT ?? {
      name: 'roller.twin',
      mimeType: 'application/octet-stream',
      buffer: Buffer.concat([header, json]),
    },
  )
  await expect(page.getByLabel('Robot name')).toHaveValue('DAISY FORM', { timeout: 30000 })
  await page
    .getByRole('button', { name: /Validate/ })
    .first()
    .click()
  await press('Apply & simulate')
  if (process.env.TWIN_F3_SCENARIO) {
    await press('Choose environment')
    await page.getByLabel('Field or scenario file').setInputFiles(process.env.TWIN_F3_SCENARIO)
    await expect(
      page.getByRole('combobox', { name: 'Environment', exact: true }).locator('option:checked'),
    ).toHaveText('BIOBUZZ · local')
    await press('Load field')
  }
  await press('Physics')
  await page.getByLabel('intake command').press('End')
  await page.getByLabel('Transfer power').press('End')
  await page.getByLabel('Target RPM').press('End')
  await page.getByLabel('Gate open').press('End')
  await press('Play')
  await expect(page.getByText(/Wheel 4\d{3} RPM/)).toBeVisible({ timeout: 15000 })
  await expect(page.getByText(/Gate 100%/)).toBeVisible()
  await press('Pause')
  await expect(page.getByLabel('Target RPM')).toHaveValue('0')
  await expect(page.getByLabel('intake command')).toHaveValue('0')
  await page.getByLabel('Target RPM').scrollIntoViewIfNeeded()
  if (process.env.TWIN_F3_SCENARIO) {
    await press('Practice')
    await expect(page.getByText(/1 launched/)).toBeVisible()
    await press('Physics')
  }
  await page.screenshot({ path: info.outputPath('actuate.png') })
  await press('Reset (R)')
  await expect(page.getByText(/Wheel 0 RPM/)).toBeVisible()
  expect(await page.pageErrors()).toEqual([])
})
