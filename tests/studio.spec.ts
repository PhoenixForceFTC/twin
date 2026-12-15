import { expect, test, type Page } from '@playwright/test'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).first()
const press = (p: Page, name: string) => button(p, name).click()
test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#orientation line').first()).toHaveAttribute('x2', /\d/)
  await page.evaluate(() => document.fonts.ready)
})
test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([])
})
test('drive, pause, step, change speed and reset', async ({ page }) => {
  const time = page.locator('time')
  const y = page.getByTestId('Position Y')
  await expect(y).toHaveText('0.000')
  await expect(page.getByRole('status')).toHaveText('Ready')
  await page.keyboard.down('w')
  await expect(page.getByRole('status')).toHaveText('Running')
  await expect(y).not.toHaveText('0.000')
  await expect(page.getByText('36.0', { exact: true }).first()).toBeVisible()
  await page.keyboard.press('Space')
  await page.keyboard.up('w')
  await expect(page.getByRole('status')).toHaveText('Paused')
  const before = await time.innerText()
  await page.getByLabel('Playback speed').last().selectOption('2')
  await expect(page.getByLabel('Playback speed').first()).toHaveValue('2')
  await expect(time).toHaveText(before)
  await press(page, 'Step one tick')
  await expect(time).not.toHaveText(before)
  await press(page, 'Reset (R)')
  await expect(time).toHaveText('00:00.000')
  await expect(y).toHaveText('0.000')
  await press(page, 'Step one tick')
  await page.keyboard.down('d')
  await press(page, 'Step one tick')
  await page.keyboard.up('d')
  // The first step ramps to 4/120 m/s. Travel is 4/120² m.
  await expect(page.getByTestId('Linear')).toHaveText('0.03')
  await expect(page.getByTestId('Position X')).toHaveText('0.000')
  await expect(time).toHaveText('00:00.016')
  await press(page, 'Reset (R)')
  await press(page, 'Step one tick')
  await page.keyboard.down('q')
  await press(page, 'Step one tick')
  await page.keyboard.up('q')
  await expect(page.getByTestId('Heading')).toHaveText('0.05')
  await press(page, 'Play')
  await press(page, 'Pause')
  await expect(page.getByRole('status')).toHaveText('Paused')
})
test('panels, selection and validation', async ({ page }) => {
  const inspector = page.getByRole('complementary', { name: 'Inspector' })
  expect(
    await inspector
      .locator('div')
      .first()
      .evaluate((e) => e.scrollHeight - e.clientHeight),
  ).toBe(0)
  for (const el of await page.getByRole('complementary').all())
    await expect(el).toBeInViewport({ ratio: 1 })
  const width = page.getByLabel('width', { exact: true })
  await width.fill('8')
  await expect(page.getByRole('alert')).toBeVisible()
  await width.blur()
  await expect(width).toHaveValue('0.450')
  await width.fill('0.385')
  await width.press('Enter')
  await page.keyboard.press('r')
  await expect(width).toHaveValue('0.385')
  await press(page, 'Front Left')
  await expect(inspector).toContainText('Wheel spin')
  await expect(page.getByTestId('Position X')).toHaveText('-0.161')
  await press(page, 'FTC Field')
  await expect(inspector).toContainText('3.658')
  await press(page, 'Collapse telemetry')
  await expect(page.locator('time')).toBeHidden()
  await press(page, 'Expand telemetry')
  await press(page, 'Toggle inspector')
  await expect(inspector).toBeHidden()
  await press(page, 'Workspace settings')
  await page.getByRole('checkbox', { name: 'Ground grid' }).uncheck()
  await press(page, 'Close settings')
  await expect(button(page, 'Ground grid')).toHaveAttribute('aria-pressed', 'false')
})
test('camera controls, picking and moving geometry', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const canvas = page.locator('canvas')
  const bounds = await canvas.boundingBox()
  if (!bounds) throw new Error('Missing 3D canvas')
  const x = bounds.x + bounds.width / 2,
    y = bounds.y + bounds.height / 2
  const screenshot = () => canvas.screenshot()
  const original = await screenshot()
  const xAxis = page.locator('#orientation line').first()
  const initialAxis = await xAxis.getAttribute('x2')
  await page.screenshot({ path: info.outputPath('workspace.png') })
  await page.keyboard.press('f')
  await expect.poll(async () => !(await screenshot()).equals(original)).toBe(true)
  await page.mouse.click(x, y)
  await expect(button(page, 'Chassis')).toHaveAttribute('aria-pressed', 'true')
  await press(page, 'Mecanum Bot')
  await page.screenshot({ path: info.outputPath('robot.png') })
  await page.getByLabel('Projection').selectOption('ortho')
  await press(page, 'Top view')
  const top = await screenshot()
  await page.keyboard.down('a')
  await expect(page.getByTestId('Position X')).not.toHaveText('0.000')
  await page.keyboard.press('Space')
  await page.keyboard.up('a')
  await expect.poll(async () => !(await screenshot()).equals(top)).toBe(true)
  await page.keyboard.press('r')
  await press(page, 'Reset camera (Home)')
  await press(page, 'Zoom in')
  const zoomed = await screenshot()
  await press(page, 'Zoom out')
  await expect.poll(async () => !(await screenshot()).equals(zoomed)).toBe(true)
  for (const mouseButton of ['left', 'right'] as const) {
    const before = await screenshot()
    await page.mouse.move(x, y)
    await page.mouse.down({ button: mouseButton })
    await page.mouse.move(x + 60, y - 60, { steps: 6 })
    await page.mouse.up({ button: mouseButton })
    await expect.poll(async () => !(await screenshot()).equals(before)).toBe(true)
  }
  await page.getByLabel('Projection').selectOption('perspective')
  await press(page, 'Reset camera (Home)')
  await page.mouse.click(x - 110, y)
  await expect
    .poll(async () => Number(await xAxis.getAttribute('x2')))
    .toBeCloseTo(Number(initialAxis), 3)
  await expect(button(page, 'FTC Field')).toHaveAttribute('aria-pressed', 'true')
})

test('10100 Labs themes and live signal', async ({ page }, info) => {
  const theme = page.getByRole('combobox', { name: 'Theme' })
  await expect(page.locator('header')).toHaveCSS('background-color', 'rgb(242, 239, 232)')
  await expect(button(page, 'Play')).toHaveCSS('background-color', 'rgb(255, 79, 0)')
  await press(page, 'Workspace settings')
  await theme.selectOption('ink')
  await press(page, 'Close settings')
  await page.reload()
  await expect(page.locator('header')).toHaveCSS('background-color', 'rgb(17, 17, 16)')
  await expect(page.locator('#orientation line').first()).toHaveAttribute('x2', /\d/)
  await press(page, 'Play')
  await expect(page.getByRole('status')).toHaveCSS('background-color', 'rgb(255, 79, 0)')
  await expect(button(page, 'Pause')).toHaveCSS('background-color', 'rgb(242, 239, 232)')
  await page.screenshot({ path: info.outputPath('ink.png') })
})

test('local configuration validates, saves and restores a custom robot', async ({ page }, info) => {
  await press(page, 'Configuration')
  const name = page.getByLabel('Robot name')
  await name.fill('Bench 7')
  const ratio = page.getByLabel('Reduction (motor / wheel)')
  await ratio.fill('0')
  await press(page, 'Apply')
  await expect(page.getByRole('alert')).toContainText('Reduction')
  await ratio.fill('12')
  await page.getByLabel('fl direction').selectOption('-1')
  await press(page, 'Save locally')
  await expect(button(page, 'Bench 7')).toBeVisible()
  await page.screenshot({ path: info.outputPath('configuration.png') })
  await page.reload()
  await press(page, 'Configuration')
  await press(page, 'Load saved')
  await expect(name).toHaveValue('Bench 7')
  await expect(ratio).toHaveValue('12')
  await press(page, 'Motors')
  await expect(page.getByRole('cell', { name: 'Reverse' })).toBeVisible()
  await page.keyboard.down('w')
  await expect(page.locator('tbody tr').first().locator('td').last()).toHaveText(/^-/)
  await page.keyboard.up('w')
})
test('standard controller mapping, disconnect, blur and neutral restart', async ({
  page,
}, info) => {
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () =>
        document.body.dataset.pad === 'gone'
          ? []
          : [
              {
                index: 0,
                id: 'Test standard pad',
                connected: true,
                mapping: 'standard',
                axes: [0, Number(document.body.dataset.pad || 0), 0, 0],
                buttons: [],
              },
            ],
    })
  })
  await press(page, 'Driver Station')
  await expect(page.getByText('Test standard pad')).toBeVisible()
  await expect(page.getByText('Standard mapping · connected')).toBeVisible()
  await press(page, 'Robot-centric')
  await press(page, 'Slow mode')
  await page.evaluate(() => {
    document.body.dataset.pad = '-1'
  })
  await expect(page.getByTestId('Linear')).toHaveText('0.54')
  await page.screenshot({ path: info.outputPath('driver.png') })
  await page.evaluate(() => {
    document.body.dataset.pad = 'gone'
  })
  await expect(page.getByRole('status')).toHaveText('Paused')
  await expect(page.getByText('Test standard pad')).toBeHidden()
  await press(page, 'Play')
  await expect(page.getByTestId('Linear')).toHaveText('0.00')
  await page.keyboard.down('d')
  await expect(page.getByTestId('Linear')).not.toHaveText('0.00')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect(page.getByRole('status')).toHaveText('Paused')
  await page.keyboard.up('d')
  await press(page, 'Play')
  await expect(page.getByTestId('Linear')).toHaveText('0.00')
})
test('scripted motion, diagnostic layers, telemetry and CSV', async ({ page }, info) => {
  await press(page, 'Diagnostic layers')
  for (const name of [
    'Wheel rates',
    'Actual velocity',
    'Command velocity',
    'Heading',
    'Field scale',
    'Bounding box',
    'Robot axes',
    'World axes',
  ]) {
    await page.getByRole('checkbox', { name, exact: true }).check()
  }
  await press(page, 'Diagnostic layers')
  await expect(page.getByText('1 m', { exact: true })).toBeVisible()
  await press(page, 'Clean view')
  await expect(page.getByText('1 m', { exact: true })).toBeHidden()
  await press(page, 'Clean view')
  await press(page, 'Trajectory')
  await page.getByLabel('Scenario').selectOption('Combined motion')
  await press(page, 'Run')
  await expect(page.getByTestId('Heading')).not.toHaveText('0.00')
  await press(page, 'Pause')
  await press(page, 'Telemetry')
  await page.getByLabel('Time range').selectOption('2')
  await page.getByLabel('Left channel').selectOption('World X')
  await page.screenshot({ path: info.outputPath('vectors.png') })
  await press(page, 'Play')
  await expect(page.getByRole('status')).toHaveText('Paused', { timeout: 12000 })
  await press(page, 'Trajectory')
  await expect(page.getByText('Combined motion · Complete')).toBeVisible()
  await page.screenshot({ path: info.outputPath('trajectory.png') })
  const download = page.waitForEvent('download')
  await press(page, 'CSV')
  const file = await download
  const { readFile } = await import('node:fs/promises')
  const rows = (await readFile(await file.path(), 'utf8')).trim().split('\n')
  expect(rows[0]).toContain('target_x_mps')
  expect(rows).toHaveLength(51)
  expect(rows.at(-1)).toMatch(/^2.5,/)
  await press(page, 'Clear history')
  await expect(button(page, 'CSV')).toBeDisabled()
})
