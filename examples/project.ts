import { createInterface } from 'node:readline/promises'
import { readFile } from 'node:fs/promises'
import {
  analyze,
  parseTrajectory,
  Simulation,
  simulationConfig,
  validateDefinition,
} from '../packages/core/src/index.ts'
import { initialize, RapierBackend } from '../packages/physics/src/index.ts'
import {
  reference,
  ProjectLink,
  projectDiagnostic,
  type Packet,
} from '../packages/protocol/src/index.ts'
import { linkRobot } from './link-robot.ts'

const [, , action = 'list', name = '', length = '120'] = process.argv
const ticks = Number(length)
if (
  !['list', 'inspect', 'compile', 'run'].includes(action) ||
  (!name && action !== 'list') ||
  !Number.isInteger(ticks) ||
  ticks < 1 ||
  ticks > 3600
)
  throw Error(
    'Usage: pnpm link:project list | inspect CLASS | compile CLASS | run CLASS [1..3600 ticks]',
  )

const output = (data: unknown) => console.log(JSON.stringify(data))
async function execute() {
  const doc = process.env.TWIN_ROBOT
    ? validateDefinition(JSON.parse(await readFile(process.env.TWIN_ROBOT, 'utf8')))
    : linkRobot()
  const prompt = createInterface({ input: process.stdin, output: process.stdout })
  const token = process.env.TWIN_LINK_TOKEN ?? (await prompt.question('Local Link token: '))
  prompt.close()
  if (doc.physics) await initialize()
  const sim = new Simulation(
    simulationConfig(doc),
    doc.physics ? new RapierBackend(doc.physics) : 'kinematic',
  )
  const link = new ProjectLink(sim, doc, token.trim(), Number(process.env.TWIN_LINK_PORT ?? 10100))
  const cancel = () => link.abort()
  process.once('SIGINT', cancel)
  const show = (reply: Packet) => {
    output({
      tick: sim.state.tick,
      phase: link.phase,
      ...reply,
      pose: sim.state.pose,
      joints: sim.hardware.joints,
    })
  }
  try {
    output(await link.connect())
    const catalog = await link.list()
    if (action === 'list') {
      output(catalog)
      return
    }
    const report = link.inspect(name)
    output(report)
    if (action === 'inspect') return
    output(await link.compile(name))
    if (action === 'compile') return
    const preset = reference(name, sim.startPose)
    if (preset) {
      const mode = process.env.TWIN_LOCALIZATION ?? 'ideal'
      if (mode !== 'ideal' && mode !== 'encoders') throw Error('Expected ideal or encoders')
      const plan = process.env.TWIN_PATH
        ? parseTrajectory(await readFile(process.env.TWIN_PATH, 'utf8'))
        : preset
      link.configurePedro(plan, mode)
    }
    show(await link.call('init'))
    if (link.phase === 'closed') return
    show(await link.call('init_loop'))
    if (link.termination) return
    show(await link.call('start'))
    for (let i = 0; i < ticks && !link.termination; i++) {
      const result = await link.call('loop', [
        { id: 1, leftY: -0.5 },
        { id: 2, rightTrigger: 1 },
      ])
      if (i === 0 || i === ticks - 1 || sim.state.tick % 30 === 0 || result.log || link.termination)
        show(result)
    }
    if (!link.termination) show(await link.call('stop'))
    output({
      termination: link.termination,
      autonomous: link.trace ? analyze(link.trace) : undefined,
      tick: sim.state.tick,
      yMeters: sim.state.pose.y,
      powers: sim.state.powers,
    })
  } finally {
    process.off('SIGINT', cancel)
    try {
      if (!link.termination) await link.disconnect()
    } finally {
      link.abort()
      sim.dispose()
    }
  }
}
execute().catch((e) => {
  console.error(JSON.stringify(projectDiagnostic(e)))
  process.exitCode = 1
})
