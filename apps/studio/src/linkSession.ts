import { HZ, type Trajectory, type Localization, type Requirement } from '@twin/core'
import {
  ProjectLink,
  reference,
  projectDiagnostic,
  buttons,
  type Mode,
  type Pads,
  type Packet,
} from '@twin/protocol'
import { createStore } from 'zustand'
import { withProfile } from './builder'
import {
  sim,
  update,
  takeControl,
  useStudio,
  startCapture,
  stopCapture,
  annotateJava,
} from './studio'
import { linkPort } from './linkPort'
import { filter } from './driver'

type Phase =
  | 'Disconnected'
  | 'Connecting'
  | 'Authorize'
  | 'Discovering'
  | 'Connected'
  | 'Compiling'
  | 'Ready'
  | 'Initializing'
  | 'Initialized'
  | 'Running'
  | 'Paused'
  | 'Stopping'
  | 'Stopped'
  | 'Completed'
  | 'Failed'
  | 'Incompatible'
type Command = 'list' | 'compile' | 'init' | 'start' | 'stop' | 'pause' | 'resume' | 'step'
export type Page = 'Program' | 'Hardware' | 'Compatibility' | 'Console'
export type Log = {
  id: number
  level: 'Info' | 'Warning' | 'Error' | 'Java'
  message: string
  stamp: string
}
interface View {
  plan: Trajectory | null
  localization: Localization
  phase: Phase
  page: Page
  runtime: string
  source: string
  features: string[]
  name: string
  modes: Mode[]
  digest: string
  build: string
  last: string
  error: string
  logs: Log[]
  values: [string, string][]
  stamp: string
  latency: number
  inputs: 'Neutral' | 'Example' | 'Gamepads'
  missing: Requirement[]
  record: boolean
}
const initial: View = {
  plan: null,
  localization: 'ideal',
  phase: 'Disconnected',
  page: 'Program',
  runtime: '',
  source: '',
  features: [],
  name: '',
  modes: [],
  digest: '',
  build: '',
  last: '',
  error: '',
  logs: [],
  values: [],
  stamp: '',
  latency: 0,
  inputs: 'Neutral',
  missing: [],
  record: true,
}

function safe(value: string) {
  return value
    .replace(/[a-fA-F0-9]{64}/g, '[private]')
    .replace(/(?:[A-Za-z]:)?[/\\](?:[^\s:/\\]+[/\\])+([^\s:/\\]+)/g, '…/$1')
    .slice(0, 5000)
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const stamp = () => `${(sim.state.tick / HZ).toFixed(3)} s`
export function robot() {
  return { ...withProfile(sim.size), physics: useStudio.getState().physical ?? undefined }
}

function inputs(mode: View['inputs'], armed: Set<number>): Pads {
  if (mode === 'Example')
    return [
      { id: 1, leftY: -0.5 },
      { id: 2, rightTrigger: 1 },
    ]
  if (mode === 'Neutral') return [null, null]
  const pads = navigator.getGamepads?.() ?? []
  const read = (i: number) => {
    const pad = pads[i]
    if (!pad?.connected || pad.mapping !== 'standard') {
      armed.delete(i)
      return null
    }
    const [leftX, leftY, rightX, rightY] = [0, 1, 2, 3].map((k) =>
      filter(pad.axes[k] ?? 0, useStudio.getState().zone),
    )
    if (!armed.has(i)) {
      if (
        leftX ||
        leftY ||
        rightX ||
        rightY ||
        pad.buttons.some((b) => b.pressed || b.value > 0.01)
      )
        return null
      armed.add(i)
    }
    const order = [0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 9, 8, 10, 11]
    return {
      id: pad.index,
      leftX,
      leftY,
      rightX,
      rightY,
      leftTrigger: pad.buttons[6]?.value ?? 0,
      rightTrigger: pad.buttons[7]?.value ?? 0,
      buttons: buttons.filter((_, k) => pad.buttons[order[k] ?? 0]?.pressed),
    }
  }
  return [read(0), read(1)]
}

// One serialized pump owns the HTTP lease. Each panel mount has an independent lifetime.
export class LinkSession {
  readonly store = createStore<View>(() => initial)
  readonly set = this.store.setState
  readonly get = this.store.getState
  #link?: ProjectLink
  #command?: Command | 'step-resume'
  #control?: ReturnType<typeof takeControl>
  #lines: Log[] = []
  #sequence = 0
  #lastPublish = 0
  #pending?: [string, string][]
  #record = false
  #armed = new Set<number>()
  log(message: string, level: Log['level'] = 'Info') {
    this.#lines.push({ level, message: safe(message), stamp: stamp(), id: ++this.#sequence })
    if (this.#lines.length > 200) this.#lines.shift()
    if (level !== 'Java') this.publish()
  }
  clear() {
    this.#lines = []
    this.set({ logs: [] })
  }
  private publish() {
    this.#lastPublish = performance.now()
    this.set({
      logs: [...this.#lines],
      ...(this.#pending ? { values: this.#pending, stamp: stamp() } : {}),
    })
    this.#pending = undefined
  }
  private event(message: string, level: Log['level'] = 'Info') {
    if (this.#record) annotateJava({ event: safe(message).slice(0, 2048) })
    this.log(message, level)
  }
  private take() {
    const next = this.#command
    if (next === 'step-resume') {
      this.#command = 'resume'
      return 'step'
    }
    this.#command = undefined
    return next
  }
  private packet(packet: Packet) {
    if (packet.log) this.log(packet.log, 'Java')
    if (packet.telemetry.length) {
      this.#pending = packet.telemetry.map(({ caption, value }) => [safe(caption), safe(value)])
      if (this.#record) annotateJava({ telemetry: this.#pending })
    }
  }
  private close(phase: Phase, message: string) {
    this.#link?.abort()
    this.#link = undefined
    this.#command = undefined
    this.event(message, phase === 'Failed' || phase === 'Incompatible' ? 'Error' : 'Info')
    if (this.#record && (!sim.state.practice || sim.state.practice.period === 'Free')) stopCapture()
    this.#record = false
    this.#control?.release()
    this.#control = undefined
    this.#armed.clear()
    this.set({ phase, build: '' })
    update({ snapshot: sim.state })
  }
  disconnect = () => {
    if (this.#link) this.close('Disconnected', 'Disconnected · control released')
    update({ highlight: '' })
  }
  select(name: string) {
    this.set({
      name,
      plan: null,
      phase: 'Connected',
      build: '',
      error: '',
      missing: [],
      values: [],
    })
  }
  request(command: Command) {
    if (!this.#link) return
    // Both clicks can arrive before the next pump. Preserve one step followed by
    // resume, while STOP can still replace either pending action.
    if (this.#command === 'step' && command === 'resume') {
      this.#command = 'step-resume'
      return
    }
    if (this.#command && command !== 'stop') return
    this.#command = command
    if (command === 'stop') {
      this.set({ phase: 'Stopping' })
      // Bound the grace period for a cooperative STOP if another callback is blocked.
      const active = this.#link
      setTimeout(() => {
        if (this.#link === active && this.get().phase === 'Stopping')
          this.close('Stopped', 'STOP · forced disconnect')
      }, 250)
    }
    if (command === 'list') this.set({ phase: 'Discovering' })
    if (command === 'compile') this.set({ phase: 'Compiling' })
    if (command === 'init') this.set({ phase: 'Initializing' })
  }
  async connect(token: string, legacy: () => void) {
    if (this.#link) return
    const previous = this.get()
    this.set({ ...initial, phase: 'Connecting', logs: previous.logs, record: previous.record })
    let link: ProjectLink | undefined
    try {
      link = new ProjectLink(sim, robot(), token, linkPort)
      this.#link = link
      const welcome = await link.connect()
      if (this.#link !== link) return
      if (
        !welcome.compatibility ||
        !['describe', 'linear', 'iterative', 'simulationTime'].every((feature) =>
          welcome.features.includes(feature),
        )
      )
        throw Error(
          'Incompatible project runtime. Rebuild with ./link --trust-project examples/ftc',
        )
      const source = await link.describe()
      if (this.#link !== link) return
      this.set({ source, runtime: welcome.runtime, features: welcome.features, phase: 'Authorize' })
      this.log(`Authenticated · protocol 2 · ${welcome.runtime}`)
      let lastPing = performance.now(),
        lastScan = 0
      while (this.#link === link) {
        const cmd = this.take()
        const state = this.get()
        const now = performance.now()
        let tick = false
        if (
          cmd === 'list' ||
          (!cmd && ['Connected', 'Ready'].includes(state.phase) && now - lastScan > 5000)
        ) {
          const catalog = await link.list()
          if (this.#link !== link) return
          lastScan = performance.now()
          if (catalog.digest !== state.digest || cmd === 'list') {
            const changed = !!state.digest && state.digest !== catalog.digest
            if (changed) this.#command = undefined
            const name =
              catalog.modes.find((m) => m.name === state.name && !m.disabled)?.name ??
              catalog.modes.find((m) => !m.disabled)?.name ??
              ''
            this.set({
              digest: catalog.digest,
              modes: catalog.modes,
              plan: name === state.name ? state.plan : null,
              name,
              phase: !changed && state.build ? 'Ready' : 'Connected',
              build: changed ? '' : state.build,
              error: changed
                ? 'Sources changed. Review edits and compile again.'
                : name
                  ? ''
                  : 'No enabled OpModes. Check the source root and annotations.',
            })
            this.log(
              changed
                ? 'Sources changed · build invalidated'
                : `${catalog.modes.length} candidates discovered`,
              changed ? 'Warning' : 'Info',
            )
          }
        } else if (cmd === 'compile') {
          this.log(`Compiling ${state.name}`)
          const result = await link.compile(state.name)
          if (this.#link !== link) return
          this.set({
            phase: 'Ready',
            build: result.digest,
            last: `${state.name} · ${new Date().toLocaleTimeString()}`,
            error: '',
          })
          this.log(`javac succeeded · ${state.name} · ${result.digest.slice(0, 10)}`)
        } else if (cmd === 'init') {
          if (
            sim.state.practice &&
            sim.state.practice.period !== 'Free' &&
            state.modes.find((m) => m.name === state.name)?.annotation !== 'Autonomous'
          )
            throw Error(
              'Timed practice starts in AUTO. Select Autonomous or return to free simulation.',
            )
          const doc = robot()
          link.bind(doc)
          this.#control = takeControl(this.disconnect)
          this.#control.reset()
          const plan = state.plan ?? reference(state.name, sim.startPose)
          if (plan) {
            link.configurePedro(plan, state.localization)
            update({ trace: link.trace ?? null })
          }
          this.#record = state.record
          if (this.#record)
            startCapture(
              doc,
              {
                version: 1,
                program: state.name,
                digest: state.build,
                protocol: 2,
                runtime: state.runtime,
                compatibility: welcome.compatibility,
                entries: [],
              },
              link.trace,
            )
          this.event(`INIT · ${state.name}`)
          const packet = await link.call('init')
          if (this.#link !== link) return
          this.packet(packet)
          this.set({ phase: 'Initialized', values: [] })
        } else if (cmd === 'start') {
          const packet = await link.call('start')
          if (this.#link !== link) return
          this.packet(packet)
          this.event('START')
          this.set({ phase: 'Running' })
          update({ status: 'Running' })
        } else if (cmd === 'stop') {
          const packet = await link.call('stop')
          if (this.#link !== link) return
          this.packet(packet)
          this.close('Stopped', 'STOP · control released')
          return
        } else if (cmd === 'pause' || cmd === 'resume') {
          const pause = cmd === 'pause'
          if (pause) link.pause()
          else link.resume()
          this.event(pause ? 'PAUSE' : 'RESUME')
          this.set({ phase: pause ? 'Paused' : 'Running' })
          update({ status: pause ? 'Paused' : 'Running', snapshot: sim.state })
        } else if (state.phase === 'Running' || cmd === 'step') {
          tick = true
          const result = await link.call(
            'loop',
            sim.state.practice?.period === 'Auto'
              ? [null, null]
              : inputs(state.inputs, this.#armed),
          )
          if (this.#link !== link) return
          if (result.status === 'active')
            this.#control?.recordTick(link.trace?.samples[sim.state.tick])
          this.packet(result)
          const exit = result.telemetry.find((t) => t.caption === 'Exit')
          if (exit && link.trace) this.event(exit.value)
          if (sim.state.practice?.period === 'Transition' && result.status === 'active') {
            this.event('AUTO complete · stopping Java')
            this.request('stop')
          }
          if (cmd === 'step') {
            update({ snapshot: sim.state })
            this.event('STEP')
          }
          if (performance.now() - this.#lastPublish >= 80) {
            this.set({ latency: performance.now() - now })
            this.publish()
          }
        } else if (state.phase === 'Initialized' && now - lastPing > 150) {
          const result = await link.call('init_loop')
          if (this.#link !== link) return
          this.packet(result)
          lastPing = now
          this.publish()
        } else if (now - lastPing > 1100) {
          await link.heartbeat()
          lastPing = now
        }
        if (this.#link !== link) return
        if (link.termination) {
          this.close('Completed', 'RETURN · completed')
          return
        }
        if (!tick && this.#pending) this.publish()
        await wait(tick ? Math.max(0, 1000 / HZ - (performance.now() - now)) : 40)
      }
    } catch (error) {
      if (link !== this.#link) return
      const d = projectDiagnostic(error)
      if (d.action === 'hello' && d.message.includes('Expected protocol 1')) {
        this.#link = undefined
        legacy()
        return
      }
      const incompatible = /Incompatible|Expected protocol|Wrong version/.test(d.message)
      const hint =
        d.issues?.map((i) => i.hint).join(' ') ??
        (d.code === 'watchdog'
          ? 'Yield with idle() and reconnect.'
          : d.code === 'mapping'
            ? 'Check Hardware, then reconnect and recompile.'
            : d.code === 'transport'
              ? 'Check JDK 21, the launcher, local Studio origin and current token.'
              : d.code === 'exception'
                ? 'Inspect the stack in Console and fix the OpMode.'
                : '')
      const msg = safe(`${d.message} ${hint}`)
      const match = d.message.match(/Missing (drive motor|\w+) ([\w.-]+)/)
      this.set({
        error: msg,
        page:
          d.code === 'mapping'
            ? 'Hardware'
            : d.code === 'compile' || d.code === 'exception'
              ? 'Console'
              : 'Program',
        ...(match
          ? {
              missing: [
                {
                  type: match[1] === 'drive motor' ? 'DcMotor' : (match[1] ?? ''),
                  name: match[2] ?? '',
                },
              ],
            }
          : {}),
      })
      this.close(incompatible ? 'Incompatible' : 'Failed', msg)
    }
  }
}
