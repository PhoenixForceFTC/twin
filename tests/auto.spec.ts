import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { launch } from './launch.ts'
import { parseRun, parseTrajectory } from '../packages/core/src/index.ts'

if (process.env.TWIN_LINK_E2E === '1')
  test('Pedro path preview, actual execution and comparison', async ({ page }, info) => {
    test.setTimeout(100000)
    const runtime = await launch(['examples/pedro'], undefined, 10101)
    const panel = page.getByRole('region', { name: 'Local Java runtime' })
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
    try {
      await page.goto('/')
      await page.getByLabel('Simulation mode').selectOption('Dynamic')
      await expect(page.getByLabel('Simulation mode')).toHaveValue('Dynamic')
      let first = ''
      for (const [i, name] of ['labs.PedroCurve', 'labs.PedroChain'].entries()) {
        if (!(await panel.isVisible())) await click('Link')
        await panel.getByLabel('Link token').fill(runtime.token)
        await click('Connect')
        await click('Authorize project')
        await panel.getByLabel('OpMode', { exact: true }).selectOption(name)
        await click('Plan view')
        if (i === 0) {
          const download = page.waitForEvent('download')
          await click('Export path')
          const buffer = await readFile(await (await download).path())
          expect(parseTrajectory(buffer.toString()).segments[0]?.controls.length).toBe(2)
          const file = panel.getByLabel('Trajectory file')
          await file.setInputFiles({
            name: 'bad.json',
            mimeType: 'application/json',
            buffer: Buffer.from('{}'),
          })
          await expect(panel.getByRole('alert')).toContainText('v1 TWIN trajectory')
          await file.setInputFiles({ name: 'curve.twinpath', mimeType: 'application/json', buffer })
          await expect(panel.getByRole('alert')).toHaveCount(0)
        } else await panel.getByLabel('Localization').selectOption('encoders')
        await click('Compile')
        await expect(panel.getByRole('button', { name: 'INIT' })).toBeEnabled()
        if (!i) await page.screenshot({ path: info.outputPath('preview.png') })
        await click('INIT')
        await click('START')
        if (i === 1) {
          await click('Pause')
          // Both actions in one turn exercise the paused command queue deterministically.
          await panel.getByRole('button', { name: 'Step', exact: true }).evaluate((step) => {
            const resume = Array.from(step.parentElement?.querySelectorAll('button') ?? []).find(
              (button) => button.textContent === 'Resume',
            )
            if (!(step instanceof HTMLButtonElement) || !resume)
              throw Error('Missing paused actions')
            step.click()
            resume.click()
          })
        }
        await expect(panel).toContainText('Completed', { timeout: 45000 })
        await click('Replay')
        await expect(page.getByText('Autonomous · full run')).toBeVisible()
        const dl = page.waitForEvent('download')
        await click('Export run')
        const file = await (await dl).path()
        const run = parseRun(await readFile(file, 'utf8'))
        expect(run.auto?.samples.length).toBeGreaterThan(100)
        if (i) {
          const events = run.java?.entries.filter((row) => row.event).map((row) => row.event)
          expect(events?.slice(2, 5)).toEqual(['PAUSE', 'STEP', 'RESUME'])
        }
        expect(run.auto?.localization).toBe(i ? 'encoders' : 'ideal')
        if (!i) {
          first = file
          await click('Simulate')
          await page.reload()
          await expect(page.getByLabel('Simulation mode')).toBeVisible()
          await page.getByLabel('Simulation mode').selectOption('Dynamic')
        }
      }
      await page.getByLabel('Comparison recording').setInputFiles(first)
      await expect(page.getByText(/Different settings/)).toContainText('localization')
      await click('Plan view')
      await page.getByLabel('Replay timeline').press('End')
      await click('Run B')
      await expect(page.getByRole('button', { name: 'Run B', exact: true })).toHaveAttribute(
        'aria-pressed',
        'false',
      )
      await click('Run B')
      await page.waitForTimeout(650)
      await page.screenshot({ path: info.outputPath('comparison.png') })
      await click('Remove B')
      await expect(page.getByText(/Different settings/)).toHaveCount(0)
      expect(await page.pageErrors()).toEqual([])
    } finally {
      await runtime.close()
    }
  })

if (process.env.TWIN_LINK_E2E === '1')
  test('Pedro Relay runs in the selected timed competition scenario', async ({ page }, info) => {
    test.setTimeout(90000)
    const runtime = await launch(['examples/pedro'], undefined, 10101)
    const click = (name: string) => page.getByRole('button', { name, exact: true }).first().click()
    try {
      await page.goto('/')
      await click('Build')
      await click('Open Relay example')
      await click('Next · Validate')
      await click('Apply & simulate')
      await click('Practice')
      await click('Prepare trial')
      await click('Initialize match')
      await expect(page.getByRole('region', { name: 'Competition practice' })).toContainText(
        'Auto 00:30',
      )
      await click('Link')
      const panel = page.getByRole('region', { name: 'Local Java runtime' })
      await panel.getByLabel('Link token').fill(runtime.token)
      await click('Connect')
      await click('Authorize project')
      await panel.getByLabel('OpMode', { exact: true }).selectOption('labs.PedroRelay')
      await click('Plan view')
      await click('Compile')
      await click('INIT')
      await click('START')
      await expect(panel).toContainText('Completed', { timeout: 50000 })
      await click('Replay')
      await page
        .getByRole('button', { name: /launch · garden-red-4/ })
        .first()
        .click()
      await expect(page.getByText('Autonomous · full run')).toBeVisible()
      const pending = page.waitForEvent('download')
      await click('Export run')
      const run = parseRun(await readFile(await (await pending).path(), 'utf8'))
      expect(run.environment?.scenario.id).toBe('relay')
      expect(run.auto?.samples.at(-1)).toMatchObject({
        launched: 1,
        collected: 1,
        score: 0,
        provisional: 4,
      })
      expect(run.frames.at(-1)?.tick).toBe(310)
      expect(run.stride).toBe(12)
      await page.waitForTimeout(550)
      await page.screenshot({ path: info.outputPath('relay-auto.png') })
      expect(await page.pageErrors()).toEqual([])
    } finally {
      await runtime.close()
    }
  })
