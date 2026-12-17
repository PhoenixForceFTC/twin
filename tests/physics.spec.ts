import { expect, test, type Page } from '@playwright/test'
const click = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).first().click()
async function open(page: Page) {
  await page.goto('/')
  await expect(page.locator('#orientation line').first()).toHaveAttribute('x2', /\d/)
}
test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([])
})
test('builds physical geometry for Atlas and pushes the cube to the wall', async ({
  page,
}, info) => {
  await open(page)
  await click(page, 'Build')
  await click(page, 'Open Atlas example')
  await expect(page.getByLabel('Robot name')).toHaveValue('Atlas')
  await page.getByRole('button', { name: /04\s*Physics/i }).click()
  await click(page, 'Enable Dynamic mode')
  await click(page, '+ Collider')
  await page.getByLabel('Shape').selectOption('sphere')
  await page.getByLabel('Sensor only').check()
  await page.waitForTimeout(800)
  await page.screenshot({ path: info.outputPath('collision-editor.png') })
  await click(page, 'Next · Validate')
  await click(page, 'Apply & simulate')
  await expect(page.getByLabel('Simulation mode')).toHaveValue('Dynamic')
  await click(page, 'Diagnostic layers')
  for (const name of [
    'Collider wireframes',
    'Rigid-body bounds',
    'Collision events',
    'Contact points',
    'Center of mass',
  ])
    await page.getByLabel(name).check()
  await click(page, 'Diagnostic layers')
  await page.keyboard.down('w')
  await expect(page.getByTestId('Position Y')).toHaveText(/^1\.4[23]/, { timeout: 7000 })
  await page.keyboard.press('Space')
  await page.keyboard.up('w')
  await expect(page.getByText(/cube.*hull|hull.*cube/).first()).toBeVisible()
  await page.screenshot({ path: info.outputPath('contacts.png') })
  await click(page, 'Reset (R)')
  await expect(page.getByTestId('Position Y')).toHaveText('0.000')
  await page.getByLabel('Simulation mode').selectOption('Kinematic')
  await expect(page.getByLabel('Simulation mode')).toHaveValue('Kinematic')
})

test('controls an arm, slide and roller and sees actual range', async ({ page }, info) => {
  await open(page)
  await click(page, 'Physics')
  await click(page, 'Edit physics')
  await click(page, 'Load mechanism bench')
  await click(page, 'Next · Validate')
  await click(page, 'Apply & simulate')
  await expect(page.getByText(/range · 0.155 m/)).toBeVisible()
  await page.getByLabel('slide command').press('End')
  await page.getByLabel('roller command').press('End')
  await click(page, 'Diagnostic layers')
  for (const name of ['Joint anchors and axes', 'Joint limits', 'Distance rays'])
    await page.getByLabel(name).check()
  await click(page, 'Diagnostic layers')
  await page.keyboard.press('f')
  await click(page, 'Play')
  await expect(page.getByText(/0.310 m ·/)).toBeVisible()
  await click(page, 'Pause')
  await page.screenshot({ path: info.outputPath('bench.png') })
  await click(page, 'Reset (R)')
  await expect(page.getByText(/range · 0.155 m/)).toBeVisible()
})
test('exports and reviews contacts without advancing the live simulation', async ({
  page,
}, info) => {
  await open(page)
  await page.getByLabel('Simulation mode').selectOption('Dynamic')
  await expect(page.getByLabel('Simulation mode')).toHaveValue('Dynamic')
  await click(page, 'Record')
  await page.keyboard.down('w')
  await expect(page.getByTestId('Position Y')).toHaveText(/^1\.4[23]/)
  await page.keyboard.press('Space')
  await page.keyboard.up('w')
  await click(page, 'Stop recording')
  const original = await page.locator('time').innerText()
  await click(page, 'Replay')
  const slider = page.getByLabel('Replay timeline')
  await expect(slider).toHaveValue('0')
  await click(page, 'Next tick')
  await expect(slider).toHaveValue('1')
  await page.getByLabel('Replay speed').selectOption('2')
  await click(page, 'Play replay')
  await expect(slider).not.toHaveValue('1')
  await click(page, 'Pause replay')
  await page
    .getByRole('button', { name: /cube.*hull|hull.*cube/ })
    .first()
    .click()
  await page.getByLabel('Inspect body').selectOption('cube')
  await page.waitForTimeout(650)
  await page.screenshot({ path: info.outputPath('replay.png') })
  const pending = page.waitForEvent('download')
  await click(page, 'Export run')
  const file = await (await pending).path()
  await click(page, 'Simulate')
  await expect(page.locator('time')).toHaveText(original)
  await page.getByLabel('Recording file').setInputFiles(file)
  await expect(slider).toHaveValue('0')
  await slider.press('End')
  await expect(page.getByText('Recorded state')).toBeVisible()
  await click(page, 'Simulate')
  await expect(page.locator('time')).toHaveText(original)
})
test('restores a calibration reference and checks rendered frames after world swaps', async ({
  page,
}) => {
  test.setTimeout(60000)
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype,
      clear = gl.clear
    let frames = 0,
      submitted = false
    gl.clear = function (mask) {
      submitted = true
      clear.call(this, mask)
    }
    function measure() {
      if (submitted) frames++
      submitted = false
      requestAnimationFrame(measure)
    }
    requestAnimationFrame(measure)
    Object.assign(window, { framesDrawn: () => frames })
  })
  await open(page)
  await click(page, 'Build')
  await page.getByRole('button', { name: /04\s*Physics/i }).click()
  await page.getByRole('button', { name: /reference.*calibration/i }).click()
  await page.getByLabel('Trial notes').fill('Synthetic browser test')
  await page.getByLabel('Time to 95%').fill('.42')
  await page.getByLabel('Time to 95%').press('Enter')
  await page.getByRole('button', { name: /Chassis.*Body/i }).click()
  await click(page, 'Load mechanism bench')
  await click(page, 'Save')
  await expect(page.getByText('Saved in this browser.')).toBeVisible()
  await page.reload()
  await click(page, 'Build')
  await click(page, 'Library')
  await page.getByRole('button', { name: /Mecanum Bot.*Procedural/ }).click()
  await expect(page.getByText('Loaded from this browser.')).toBeVisible()
  await click(page, 'Assembly')
  await page.getByRole('button', { name: /04\s*Physics/i }).click()
  await page.getByRole('button', { name: /reference.*calibration/i }).click()
  await expect(page.getByLabel('Time to 95%')).toHaveValue('0.42')
  await click(page, 'Next · Validate')
  await click(page, 'Apply & simulate')
  for (let i = 0; i < 3; i++) {
    for (const name of ['Kinematic', 'Dynamic']) {
      await page.getByLabel('Simulation mode').selectOption(name)
      await expect(page.getByLabel('Simulation mode')).toHaveValue(name)
    }
  }
  await click(page, 'Record')
  await page.keyboard.down('q')
  await page.waitForTimeout(450)
  const sample = () =>
    page.evaluate(() => ({
      t: performance.now(),
      frames: (window as unknown as { framesDrawn: () => number }).framesDrawn(),
    }))
  const a = await sample()
  await page.waitForTimeout(2000)
  const b = await sample()
  console.log('Dynamic bench rendered frames/s', ((b.frames - a.frames) * 1000) / (b.t - a.t))
  expect(b.frames).toBeGreaterThan(a.frames)
  await page.keyboard.up('q')
  await click(page, 'Stop recording')
  await click(page, 'Replay')
  await expect(page.getByLabel('Replay timeline')).toBeVisible()
})

test('records a scripted run from reset and retains live time when an import is invalid', async ({
  page,
}) => {
  await open(page)
  await click(page, 'Trajectory')
  await page.getByLabel('Scenario').selectOption('Combined motion')
  await click(page, 'Record')
  await click(page, 'Run')
  await expect(page.getByText('Combined motion · Complete')).toBeVisible({ timeout: 12000 })
  await click(page, 'Stop recording')
  await click(page, 'Replay')
  await expect(page.getByLabel('Replay timeline')).toHaveAttribute('max', '300')
  await click(page, 'Simulate')
  await click(page, 'Telemetry')
  const original = await page.locator('time').innerText()
  await page.getByLabel('Recording file').setInputFiles({
    name: 'invalid.twinrun',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  })
  await expect(page.getByRole('alert')).toContainText('Cannot load run')
  await expect(page.locator('time')).toHaveText(original)
})

test('keeps the kinematic workspace usable when the engine cannot load', async ({ page }) => {
  await open(page)
  await page.route('**/*.js', (route) => route.abort())
  await page.getByLabel('Simulation mode').selectOption('Dynamic')
  await expect(page.getByRole('alert')).toContainText('Could not start physics')
  await expect(page.getByLabel('Simulation mode')).toHaveValue('Kinematic')
  await click(page, 'Dismiss')
  await click(page, 'Play')
  await page.keyboard.down('w')
  await expect(page.getByTestId('Position Y')).not.toHaveText('0.000')
  await page.keyboard.up('w')
})
