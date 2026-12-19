import { expect, test, type Page } from '@playwright/test'
const press = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).first().click()
const model = 'apps/studio/public/examples/'
async function entry(page: Page) {
  await page.goto('/')
  await expect(page.locator('#orientation line').first()).toHaveAttribute('x2', /\d/)
  await press(page, 'Build')
}
async function fill(page: Page, label: string, value: string) {
  const field = page.getByLabel(label, { exact: true }).first()
  await field.fill(value)
  await field.press('Enter')
}
test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([])
})
test('import, align, bind wheels, save, run, restore and transfer', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(80000)
  await entry(page)
  await page.screenshot({ path: info.outputPath('entry.png') })
  await page.getByLabel('Robot file').setInputFiles(`${model}millimetres.glb`)
  await expect(page.getByLabel('Scale', { exact: true })).toBeVisible()
  await fill(page, 'Scale', '0.001')
  await press(page, 'Center & ground model')
  await fill(page, 'Robot name', 'Workshop')
  await press(page, 'Use measured dimensions')
  await page.waitForTimeout(650)
  await page.screenshot({ path: info.outputPath('align.png') })
  await press(page, 'Next · Configure')
  for (const role of ['chassis', 'fl', 'fr', 'rl', 'rr']) {
    await page
      .getByTitle(role === 'chassis' ? 'Frame' : `Hub_${role.toUpperCase()}`, { exact: true })
      .click()
    await page.getByLabel('Assign part').selectOption(role)
    if (role !== 'chassis') await press(page, 'Use mesh center')
  }
  await fill(page, 'Hardware name', 'frontLeft')
  await press(page, 'Next · Validate')
  await expect(page.getByText(/unique motor/)).toBeVisible()
  await page.getByTitle('Undo', { exact: true }).click()
  await expect(page.getByText('Definition valid')).toBeVisible()
  await page.getByTitle('Hub_RR', { exact: true }).click()
  await press(page, 'Next · Configure')
  await fill(page, 'Hardware name', 'rearRightDrive')
  await page.screenshot({ path: info.outputPath('configure.png') })
  await press(page, 'Next · Validate')
  await expect(page.getByText('Definition valid')).toBeVisible()
  await press(page, 'Save')
  await expect(page.getByText('Saved in this browser.')).toBeVisible()
  const pending = page.waitForEvent('download')
  await press(page, 'Export')
  const file = await (await pending).path()
  await press(page, 'Apply & simulate')
  await page.keyboard.down('w')
  await expect(page.getByTestId('Position Y')).not.toHaveText('0.000')
  await page.keyboard.up('w')
  await page.keyboard.press('Space')
  await press(page, 'Motors')
  await expect(page.getByText('rearRightDrive').first()).toBeVisible()
  await page.keyboard.press('f')
  await page.waitForTimeout(700)
  await page.screenshot({ path: info.outputPath('driving.png') })
  await page.reload()
  await press(page, 'Build')
  await press(page, 'Library')
  await page.getByRole('button', { name: /Workshop.*millimetres/ }).click()
  await expect(page.getByLabel('Robot name')).toHaveValue('Workshop')
  await press(page, 'Simulate')
  await expect(page.getByText('rearRightDrive')).toBeVisible()
  const other = await browser.newPage({ baseURL: String(info.project.use.baseURL) })
  try {
    await entry(other)
    await other.getByLabel('Robot file').setInputFiles({
      name: 'transfer.twin',
      mimeType: 'application/octet-stream',
      buffer: await (await import('node:fs/promises')).readFile(file),
    })
    await expect(other.getByLabel('Robot name')).toHaveValue('Workshop')
    await press(other, 'Simulate')
    await press(other, 'Apply & simulate')
    await expect(other.getByTestId('Position Y')).toHaveText('0.000')
    expect(await other.pageErrors()).toEqual([])
  } finally {
    await other.close()
  }
})

test('imports STEP, keeps its original bytes, and restores named parts', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(80000)
  await entry(page)
  const picker = page.getByLabel('Robot file')
  await expect(picker).toHaveAttribute('accept', /\.step,\.stp/)
  const original = 'apps/studio/fixtures/workbench.step'
  const fs = await import('node:fs/promises')
  const source = await fs.readFile(original)
  await picker.setInputFiles({
    name: 'Workbench.STEP',
    mimeType: 'application/step',
    buffer: source,
  })
  await expect(page.getByTitle('Fixture Rail', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('0.4000 × 0.5000 × 0.1000 m')).toBeVisible()
  await page.getByTitle('Fixture Rail', { exact: true }).first().click()
  await fill(page, 'Part name', 'Top rail')
  await page.screenshot({ path: info.outputPath('step-align.png') })

  page.once('dialog', (dialog) => dialog.accept())
  await picker.setInputFiles('apps/studio/fixtures/invalid.step')
  await expect(page.getByRole('alert')).toContainText('Invalid STEP header')
  await expect(page.getByTitle('Top rail', { exact: true })).toBeVisible()

  await press(page, 'Save')
  await expect(page.getByText('Saved in this browser.')).toBeVisible()
  const download = page.waitForEvent('download')
  await press(page, 'Export')
  const archive = await fs.readFile(await (await download).path())
  expect(archive.subarray(12 + archive.readUInt32LE(8))).toEqual(source)

  await press(page, 'Simulate')
  await press(page, 'Apply & simulate')
  await page.keyboard.down('w')
  await expect(page.getByTestId('Position Y')).not.toHaveText('0.000')
  await page.keyboard.up('w')

  await page.reload()
  await press(page, 'Build')
  await press(page, 'Library')
  await page.getByRole('button', { name: /Workbench\.STEP/ }).click()
  await expect(page.getByText('Loaded from this browser.')).toBeVisible()
  await press(page, 'Assembly')
  await expect(page.getByTitle('Top rail', { exact: true })).toBeVisible()

  const other = await browser.newPage({ baseURL: String(info.project.use.baseURL) })
  try {
    await entry(other)
    const drop = await other.evaluateHandle(
      (bytes) => {
        const data = new DataTransfer()
        data.items.add(new File([new Uint8Array(bytes)], 'workbench.stp'))
        return data
      },
      [...source],
    )
    await other.locator('main').dispatchEvent('drop', { dataTransfer: drop })
    await expect(other.getByTitle('Fixture Rail', { exact: true }).first()).toBeVisible()
    other.once('dialog', (dialog) => dialog.accept())
    await other.getByLabel('Robot file').setInputFiles({
      name: 'transfer.twin',
      mimeType: 'application/octet-stream',
      buffer: archive,
    })
    await expect(other.getByTitle('Top rail', { exact: true })).toBeVisible()
    expect(await other.pageErrors()).toEqual([])
  } finally {
    await other.close()
  }
})

test('inspects, edits and discards an assembly without changing the running robot', async ({
  page,
}, info) => {
  await entry(page)
  await press(page, 'Open Atlas example')
  await expect(page.getByTitle('Hub_FL', { exact: true })).toBeVisible()
  await page.waitForTimeout(800)
  const box = await page.locator('canvas').first().boundingBox()
  if (!box) throw Error('Canvas missing')
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.46)
  await expect(page.getByLabel('Part name')).toBeVisible()
  await page.getByTitle('Hub_FR', { exact: true }).click()
  await fill(page, 'Part name', 'Bearing')
  await page.getByTitle('Hide Bearing').click()
  await page.getByTitle('Show Bearing').click()
  await page.getByPlaceholder('Find part or role').fill('Bearing')
  await expect(page.getByTitle('Hub_FL', { exact: true })).toHaveCount(0)
  await page.getByPlaceholder('Find part or role').fill('')
  await press(page, 'translate')
  await press(page, 'Snap')
  await page.waitForTimeout(300)
  await page.screenshot({ path: info.outputPath('gizmo.png') })
  if (info.project.name === 'laptop') {
    // Drag the visible red X handle on the 1280 × 800 reference view.
    await page.mouse.move(872, 416)
    await page.mouse.down()
    await page.mouse.move(916, 430, { steps: 8 })
    await page.mouse.up()
    await expect(page.getByLabel('X', { exact: true }).first()).not.toHaveValue('0')
    await page.getByTitle('Undo', { exact: true }).click()
  }
  await fill(page, 'X', '0.035')
  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('X', { exact: true }).first()).toHaveValue('0')
  await page.keyboard.press('Control+Shift+z')
  await expect(page.getByLabel('X', { exact: true }).first()).toHaveValue('0.035')
  await press(page, 'rotate')
  await press(page, 'World')
  await page.keyboard.press('f')
  await page.waitForTimeout(600)
  await page.screenshot({ path: info.outputPath('rotation.png') })
  await page.keyboard.press('w')
  await page.keyboard.press('Space')
  page.once('dialog', (d) => d.accept())
  await press(page, 'Close')
  await expect(page.getByTestId('Position Y')).toHaveText('0.000')
  await expect(page.getByRole('status')).toHaveText('Paused')
})

test('rejects external files and supports drop, flat fallback, copies and deletion', async ({
  page,
}) => {
  const outside: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('example.invalid')) outside.push(r.url())
  })
  await entry(page)
  await page.getByLabel('Robot file').setInputFiles('apps/studio/fixtures/external.gltf')
  await expect(page.getByRole('alert')).toContainText('External resources')
  expect(outside).toEqual([])
  const data = await page.evaluateHandle(async () => {
    const drop = new DataTransfer()
    const blob = await (await fetch('/examples/flat.glb')).blob()
    drop.items.add(new File([blob], 'flat.glb'))
    return drop
  })
  await page.locator('main').dispatchEvent('drop', { dataTransfer: data })
  await expect(page.getByText(/One mesh/)).toBeVisible()
  await press(page, 'Next · Configure')
  await page.getByLabel('Generate missing wheels').check()
  await press(page, 'Save')
  await expect(page.getByText('Saved in this browser.')).toBeVisible()
  await page.getByTitle('Duplicate robot').click()
  await press(page, 'Save')
  await expect(page.getByText('Saved in this browser.')).toBeVisible()
  await press(page, 'Library')
  await expect(page.getByTitle(/^Delete /)).toHaveCount(2)
  page.on('dialog', (d) => d.accept())
  await page.getByTitle('Delete Mecanum Bot copy').click()
  await page.getByTitle('Delete Mecanum Bot', { exact: true }).click()
  await expect(page.getByTitle(/^Delete /)).toHaveCount(0)
})

test('repeated loads release GPU buffers and library assets', async ({ page }) => {
  test.setTimeout(70000)
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype
    const make = proto.createBuffer,
      drop = proto.deleteBuffer,
      clear = proto.clear
    let live = 0,
      frames = 0
    proto.createBuffer = function () {
      live++
      return make.call(this)
    }
    proto.deleteBuffer = function (b) {
      live--
      return drop.call(this, b)
    }
    proto.clear = function (mask) {
      frames++
      return clear.call(this, mask)
    }
    Object.assign(window, { sample: () => ({ live, frames, now: performance.now() }) })
  })
  const read = () =>
    page.evaluate(() =>
      (
        window as unknown as { sample: () => { live: number; frames: number; now: number } }
      ).sample(),
    )
  await entry(page)
  page.on('dialog', (d) => d.accept())
  const series = []
  for (let i = 0; i < 4; i++) {
    await press(page, 'Open Atlas example')
    await expect(page.getByLabel('Robot name')).toHaveValue('Atlas')
    await press(page, 'Save')
    await expect(page.getByText('Saved in this browser.')).toBeVisible()
    await press(page, 'Library')
    await page.getByTitle('Delete Atlas').click()
    await expect(page.getByTitle('Delete Atlas')).toHaveCount(0)
    await press(page, 'Assembly')
    await press(page, 'New')
    await expect(page.getByLabel('Robot name')).toHaveValue('Mecanum Bot')
    await page.waitForTimeout(350)
    series.push((await read()).live)
  }
  expect(series[3]).toBeLessThanOrEqual((series[1] ?? 0) + 4)
  const counts = await page.evaluate(async () => {
    const req = indexedDB.open('twin.robots')
    const db = await new Promise<IDBDatabase>((resolve) => {
      req.onsuccess = () => resolve(req.result)
    })
    const counts = await Promise.all(
      Array.from(
        db.objectStoreNames,
        (name) =>
          new Promise<number>((resolve) => {
            const q = db.transaction(name).objectStore(name).count()
            q.onsuccess = () => resolve(q.result)
          }),
      ),
    )
    db.close()
    return counts
  })
  expect(counts).toEqual([0, 0, 0])
  await press(page, 'Open Atlas example')
  await expect(page.getByLabel('Robot name')).toHaveValue('Atlas')
  await press(page, 'Simulate')
  await press(page, 'Apply & simulate')
  await page.waitForTimeout(1400)
  await page.keyboard.down('q')
  await page.waitForTimeout(450)
  const start = await read()
  await page.waitForTimeout(2000)
  const end = await read()
  await page.keyboard.up('q')
  await page.keyboard.press('Space')
  console.log(
    'Atlas WebGL buffer counts',
    series,
    'clears/s',
    ((end.frames - start.frames) * 1000) / (end.now - start.now),
  )
  expect(end.frames).toBeGreaterThan(start.frames)
})
