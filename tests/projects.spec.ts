import { expect, test, type Page } from '@playwright/test'
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch.ts'
import { parseRun } from '../packages/core/src/index.ts'

const panel = (p: Page) => p.getByRole('region', { name: 'Local Java runtime' })
const click = (p: Page, name: string) => panel(p).getByRole('button', { name, exact: true }).click()
async function open(page: Page, token: string) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Link', exact: true }).click()
  await panel(page).getByLabel('Link token').fill(token)
  await click(page, 'Connect')
}
async function authorize(page: Page, name: string) {
  await click(page, 'Authorize project')
  await panel(page).getByLabel('OpMode', { exact: true }).selectOption(name)
}
async function start(page: Page) {
  await click(page, 'Compile')
  await click(page, 'INIT')
  await click(page, 'START')
}
if (process.env.TWIN_LINK_E2E === '1') {
  test('rejects a companion without project identification before authorization', async ({
    page,
  }) => {
    const runtime = await launch(['examples/ftc'], undefined, 10101)
    try {
      // Fault injection only. Remove the new capability from the actual supervisor handshake.
      await page.route('http://127.0.0.1:10101/link', async (route) => {
        if (route.request().postData() !== '2 - 0 hello 0') return route.continue()
        const response = await route.fetch()
        await route.fulfill({ response, body: (await response.text()).replace(',describe', '') })
      })
      await open(page, runtime.token)
      await expect(panel(page)).toContainText('Incompatible project runtime')
      await expect(panel(page).getByRole('button', { name: 'Authorize project' })).toHaveCount(0)
      await page.unrouteAll()
      await open(page, runtime.token)
      await authorize(page, 'labs.Timed')
    } finally {
      await runtime.close()
    }
  })
  test('trusted project · mapping, compiled movement, telemetry and state-only review', async ({
    page,
  }, info) => {
    test.setTimeout(60000)
    const runtime = await launch(['examples/ftc'], undefined, 10101)
    try {
      await page.goto('/')
      await page.getByRole('button', { name: 'Link', exact: true }).click()
      await expect(page.locator('#orientation line').first()).toHaveAttribute('x2', /\d/)
      await page.screenshot({ path: info.outputPath('setup.png') })
      await panel(page).getByLabel('Link token').fill(runtime.token)
      await click(page, 'Connect')
      await expect(panel(page)).toContainText('ftc/TeamCode/src/main/java')
      await expect(panel(page).getByLabel('OpMode', { exact: true })).toHaveCount(0)
      await authorize(page, 'labs.Arm')
      await click(page, 'Resolve devices')
      await click(page, 'Load example bench')
      await panel(page)
        .getByRole('button', { name: /frontLeft.*motor:fl/ })
        .click()
      await panel(page).getByLabel('Swap names with').selectOption('motor:fr')
      await panel(page)
        .getByRole('button', { name: /frontLeft.*motor:fr/ })
        .click()
      await panel(page).getByLabel('Swap names with').selectOption('motor:fl')
      await expect(panel(page).getByRole('button', { name: /frontLeft.*motor:fl/ })).toBeVisible()
      await panel(page)
        .getByRole('button', { name: /arm.*Servo/ })
        .click()
      await panel(page).getByLabel('FTC hardware name').fill('frontLeft')
      await click(page, 'Apply name')
      await expect(panel(page).getByRole('alert')).toBeVisible()
      await click(page, 'Clear mapping')
      await panel(page).getByLabel('Assign arm').selectOption('joint:arm')
      await panel(page)
        .getByRole('button', { name: /arm.*Servo/ })
        .click()
      await click(page, 'Save robot copy')
      await expect(panel(page)).toContainText('Robot copy saved')
      await panel(page)
        .getByRole('button', { name: /arm.*Servo/ })
        .scrollIntoViewIfNeeded()
      await page.screenshot({ path: info.outputPath('mapping.png') })
      await click(page, 'Program')
      await panel(page).getByLabel('OpMode', { exact: true }).selectOption('labs.Mecanum')
      await panel(page).getByLabel('Java input').selectOption('Example')
      await start(page)
      await expect(panel(page)).toContainText('Speed (ticks/s)')
      await expect(page.getByTestId('Position Y')).not.toHaveText('0.000')
      await expect(page.getByLabel('Playback speed')).toHaveCount(0)
      await expect(panel(page)).toContainText('Control · Java OpMode')
      await expect
        .poll(async () => Number(await page.getByTestId('Position Y').innerText()))
        .toBeGreaterThan(0.16)
      await page.screenshot({ path: info.outputPath('java.png') })
      await click(page, 'Pause')
      await expect(panel(page)).toContainText('Link · Paused')
      const before = await page.getByTestId('inline-clock').first().innerText()
      await click(page, 'Step')
      await expect(page.getByTestId('inline-clock').first()).not.toHaveText(before)
      await click(page, 'Resume')
      await click(page, 'STOP')
      await expect(panel(page)).toContainText('Link · Stopped')
      await runtime.close()
      await page.getByRole('button', { name: 'Replay', exact: true }).click()
      await expect(page.getByText('Java · recorded only')).toBeVisible()
      await expect(page.getByText('labs.Mecanum', { exact: true })).toBeVisible()
      await page.getByRole('button', { name: /s STOP · control/ }).click()
      await page.screenshot({ path: info.outputPath('review.png'), animations: 'disabled' })
      const down = page.waitForEvent('download')
      await page.getByRole('button', { name: 'Export run' }).click()
      const text = await readFile(await (await down).path(), 'utf8')
      const run = parseRun(text)
      console.log('Recorded Java frames and bytes', run.frames.length, Buffer.byteLength(text))
      expect(run.java?.runtime).toBe('0.5.3')
      expect(run.java?.compatibility).toBe('0.4.1')
      expect(run.java?.entries.some((row) => row.telemetry?.length)).toBeTruthy()
      expect(run.frames.some((f) => f.pose.y > 0 && f.powers[0] === 0.5)).toBeTruthy()
      expect(text).not.toContain(runtime.token)
      expect(text).not.toContain('public class')
      expect(await page.pageErrors()).toEqual([])
    } finally {
      await runtime.close()
    }
  })
  test('timed autonomous completes, recompile is explicit and changing workspace releases Java', async ({
    page,
  }) => {
    const runtime = await launch(['examples/ftc'], undefined, 10101)
    try {
      await open(page, runtime.token)
      await authorize(page, 'labs.Timed')
      await click(page, 'Compile')
      await click(page, 'Recompile')
      await click(page, 'INIT')
      await expect(panel(page)).toContainText('Waiting')
      await click(page, 'START')
      await expect(panel(page)).toContainText('Link · Completed')
      await expect(panel(page)).toContainText('Drive time (s)')
      await expect(page.getByTestId('inline-clock')).toHaveText('00:00.500')
      await click(page, 'Reconnect')
      await authorize(page, 'labs.Mecanum')
      await panel(page).getByLabel('Java input').selectOption('Example')
      await start(page)
      await expect(page.getByTestId('Position Y')).not.toHaveText('0.000')
      await page.getByRole('button', { name: 'Build', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Emergency stop' })).toHaveCount(0)
      await page.getByTitle('Discard draft').click()
      await page.getByRole('button', { name: 'Motors', exact: true }).click()
      await expect(page.locator('tbody tr td:nth-child(5)')).toHaveText(Array(4).fill('0.000'))
    } finally {
      await runtime.close()
    }
  })
  test('authentication, source refresh, diagnostics, exception, watchdog and reconnection', async ({
    page,
  }, info) => {
    test.setTimeout(60000)
    const root = await mkdtemp(join(tmpdir(), 'twin-studio-'))
    const file = join(root, 'Driver.java')
    const source = (code: string) => `import com.qualcomm.robotcore.eventloop.opmode.*;
 import com.qualcomm.robotcore.hardware.*;
 @TeleOp public class Driver extends OpMode {
 DcMotor m;
 public void init(){ m=hardwareMap.get(DcMotor.class,"frontLeft"); }
 public void loop(){ m.setPower(0.5); ${code} }
 }`
    await writeFile(file, source('m.setTargetPosition(50);'))
    const runtime = await launch([root], undefined, 10101)
    try {
      await open(page, '0'.repeat(64))
      await expect(panel(page)).toContainText('401')
      await open(page, runtime.token)
      await authorize(page, 'Driver')
      await click(page, 'Compile')
      await expect(panel(page)).toContainText('setTargetPosition')
      await page.screenshot({ path: info.outputPath('console.png') })
      await panel(page).getByPlaceholder('Search console').fill('javac')
      await expect(panel(page)).toContainText('javac')
      await click(page, 'Reconnect')
      await authorize(page, 'Driver')
      await writeFile(
        file,
        source('if(time>0.02)throw new IllegalStateException("Driver failure");'),
      )
      await click(page, 'Refresh sources')
      await expect(panel(page)).toContainText('Sources changed')
      await start(page)
      await expect(panel(page)).toContainText('Driver failure')
      await expect(panel(page)).toContainText('Driver.loop')
      await panel(page).getByLabel('Severity').selectOption('Error')
      await expect(panel(page)).toContainText('Driver failure')
      await click(page, 'Clear')
      await expect(panel(page)).toContainText('No matching entries')
      await expect(panel(page)).toContainText('Manual Driver Station')
      await writeFile(file, source('').replace('"frontLeft"', 'new String("motorA")'))
      await click(page, 'Reconnect')
      await authorize(page, 'Driver')
      await click(page, 'Compile')
      await click(page, 'INIT')
      await expect(panel(page)).toContainText('Missing drive motor motorA')
      await expect(panel(page).getByLabel('Assign motorA')).toBeVisible()
      await writeFile(file, source('while(true)Thread.onSpinWait();'))
      await click(page, 'Reconnect')
      await authorize(page, 'Driver')
      await start(page)
      await expect(panel(page)).toContainText('watchdog')
      await writeFile(file, source(''))
      await click(page, 'Reconnect')
      await authorize(page, 'Driver')
      await start(page)
      await expect(page.getByTestId('Position Y')).not.toHaveText('0.000')
      await runtime.close()
      await expect(panel(page)).toContainText('Failed')
      await page.getByRole('button', { name: 'Motors', exact: true }).click()
      await expect(page.locator('tbody tr td:nth-child(5)')).toHaveText(Array(4).fill('0.000'))
      await open(page, runtime.token)
      await expect(panel(page)).toContainText('Check JDK 21')
      expect(await page.pageErrors()).toEqual([])
    } finally {
      await runtime.close()
      await rm(root, { recursive: true, force: true })
    }
  })
}
