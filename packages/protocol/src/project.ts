import { pedro, pedroFeature, type Navigation } from './pedro.ts'
import {
  type Localization,
  type Trajectory,
  type Simulation,
  type RobotDefinition,
  type State,
  HZ,
  validateMappings,
} from '@twin/core'
import {
  bindings,
  catalog,
  Fields,
  LinkError,
  type Mode,
  type Pads,
  type Catalog,
} from './project-wire.ts'
import { localTransport } from './transport.ts'
import type { Callback } from './wire.ts'

type Phase = 'offline' | 'connected' | 'compiled' | 'initialized' | 'running' | 'paused' | 'closed'
type Action = Callback | 'hello' | 'describe' | 'list' | 'compile' | 'heartbeat' | 'disconnect'
const allowed: Record<Phase, readonly Action[]> = {
  offline: ['hello'],
  connected: ['describe', 'list', 'compile', 'heartbeat', 'disconnect'],
  compiled: ['list', 'compile', 'init', 'heartbeat', 'disconnect'],
  initialized: ['init_loop', 'start', 'stop', 'heartbeat', 'disconnect'],
  running: ['loop', 'stop', 'heartbeat', 'disconnect'],
  paused: ['loop', 'stop', 'heartbeat', 'disconnect'],
  closed: [],
}

/** One robot binding fixed at INIT and one leased compile/run session. */
export class ProjectLink {
  readonly #sim: Simulation
  #doc: RobotDefinition
  readonly #post: ReturnType<typeof localTransport>
  #devices?: ReturnType<typeof bindings>
  #expected?: State
  #catalog?: Catalog
  #selected?: Mode
  #phase: Phase = 'offline'
  #session = '-'
  #seq = 0
  #busy = false
  #idle?: ReturnType<typeof setTimeout>
  #origin?: State
  #navigation?: Navigation
  #features: string[] = []
  get trace() {
    return this.#navigation?.trace
  }
  configurePedro(plan: Trajectory, mode: Localization) {
    if (this.#busy || this.#phase !== 'compiled' || this.#selected?.annotation !== 'Autonomous')
      throw Error('Compile an Autonomous before configuring navigation')
    if (!this.#features.includes(pedroFeature))
      throw Error('Rebuild Link with Pedro Core 3.0.1 support')
    this.#navigation = pedro(this.#sim, this.#doc, plan, mode)
    this.#origin = this.#sim.state
  }
  #reason = ''
  get phase() {
    return this.#phase
  }
  get termination() {
    return this.#reason
  }
  constructor(sim: Simulation, doc: RobotDefinition, token: string, port = 10100) {
    this.#sim = sim
    this.#doc = structuredClone(doc)
    this.#post = localTransport(token, port)
  }

  #release(reason: string) {
    if (this.#phase === 'closed') return
    clearTimeout(this.#idle)
    this.#devices?.release()
    this.#phase = 'closed'
    this.#reason = reason
  }
  abort(reason = 'aborted') {
    if (this.#phase === 'closed') return
    const tick = this.#expected?.tick ?? 0
    this.#release(reason)
    if (this.#session !== '-')
      return this.#post(`2 ${this.#session} ${this.#seq} disconnect ${tick}`).catch(() => {})
  }

  async #send<T>(action: Action, prepare: () => unknown[], parse: (f: Fields) => T): Promise<T> {
    if (this.#busy) throw new LinkError('busy', action, 'Another project call is pending')
    this.#busy = true
    clearTimeout(this.#idle)
    try {
      if (!allowed[this.#phase].includes(action))
        throw new LinkError('transition', action, `Cannot ${action} during ${this.#phase}`)
      if (this.#expected && (this.#sim.state !== this.#expected || this.#sim.running))
        throw new LinkError('reset', action, 'Core changed outside this session')
      const data = prepare()
      const before = this.#sim.state
      const tick = this.#expected?.tick ?? 0
      const request = [2, this.#session, this.#seq, action, tick, ...data].join(' ')
      if (request.length > 8192 || !/^[!-~]+( [!-~]+)*$/.test(request))
        throw new LinkError('protocol', action, 'Invalid request')
      const timeout =
        action === 'compile' ? 20000 : action === 'list' || action === 'init' ? 6000 : 3000
      const started = performance.now()
      const f = new Fields(await this.#post(request, timeout, action === 'list' ? 65536 : 16384))
      const version = f.next(),
        session = f.next(/^[0-9a-f]{32}$/)
      if (
        version !== '2' ||
        (action !== 'hello' && session !== this.#session) ||
        f.next() !== String(this.#seq) ||
        f.next() !== action ||
        f.next() !== String(tick)
      )
        throw new LinkError('protocol', action, 'Wrong version or stale response')
      this.#session = session
      this.#seq++
      if (action === 'hello' && this.phase === 'closed')
        await this.#post(`2 ${session} 1 disconnect 0`)
      if (
        this.phase === 'closed' ||
        performance.now() - started >= timeout ||
        (this.#expected && (this.#sim.state !== before || this.#sim.running))
      )
        throw new LinkError('stale', action, 'Snapshot expired')
      if (f.tokens[5] === 'error') {
        f.next()
        throw new LinkError(f.next(), action, f.text())
      }
      const result = parse(f)
      if (!this.#reason) {
        if (this.#expected) this.#expected = this.#sim.state
        this.#idle = setTimeout(() => this.abort('idle'), 3500)
      }
      return result
    } catch (e) {
      const error = e instanceof LinkError ? e : new LinkError('transport', action, String(e))
      await this.abort(error.code)
      throw error
    } finally {
      this.#busy = false
    }
  }

  connect() {
    return this.#send(
      'hello',
      () => [],
      (f) => {
        const runtime = f.next(/^\d+\.\d+\.\d+$/),
          hz = f.count(120),
          features = f.next().split(',')
        f.end()
        if (hz !== HZ || !features.includes('simulationTime'))
          throw new LinkError('protocol', 'hello', 'Incompatible clock')
        this.#features = [...features]
        this.#phase = 'connected'
        return {
          protocol: 2,
          runtime,
          compatibility: features.find((v) => /^ftc-\d+\.\d+\.\d+$/.test(v))?.slice(4),
          hz,
          features,
          automaticPlayback: false,
          playbackSpeed: false,
        }
      },
    )
  }
  describe() {
    return this.#send(
      'describe',
      () => [],
      (fields) => {
        const name = fields.text()
        fields.end()
        return name
      },
    )
  }

  bind(doc: RobotDefinition) {
    if (this.#busy || !['connected', 'compiled'].includes(this.#phase))
      throw new LinkError('transition', 'bind', 'Change robot before INIT')
    this.#doc = structuredClone(doc)
    this.#navigation = undefined
  }

  list() {
    return this.#send(
      'list',
      () => [],
      (f) => {
        const next = catalog(f)
        if (this.#catalog?.digest !== next.digest) {
          this.#phase = 'connected'
          this.#selected = undefined
        }
        this.#catalog = next
        return structuredClone(next)
      },
    )
  }
  inspect(name: string) {
    const mode = this.#catalog?.modes.find((x) => x.name === name)
    if (!mode) throw new LinkError('selection', 'inspect', 'List and choose a discovered OpMode')
    return {
      mode: structuredClone(mode),
      requirementsScope:
        'Literal hardwareMap.get calls in this class. Helpers and computed names are checked at lookup.',
      ...validateMappings(this.#doc, this.#sim, mode.requirements),
    }
  }
  compile(name: string) {
    return this.#send(
      'compile',
      () => {
        const { mode } = this.inspect(name)
        if (mode.disabled)
          throw new LinkError('disabled', 'compile', 'OpMode is disabled or not constructible')
        return [name, this.#catalog?.digest]
      },
      (f) => {
        if (f.next() !== 'compiled' || f.next() !== this.#catalog?.digest)
          throw new LinkError('compile', 'compile', 'Wrong build generation')
        f.end()
        this.#navigation = undefined
        this.#selected = this.inspect(name).mode
        this.#phase = 'compiled'
        return { name, digest: this.#catalog.digest, compiled: true }
      },
    )
  }
  heartbeat() {
    return this.#send(
      'heartbeat',
      () => [],
      (f) => f.end(),
    )
  }
  disconnect() {
    return this.#send(
      'disconnect',
      () => {
        this.#devices?.release()
        return []
      },
      (f) => {
        f.end()
        this.#release('disconnected')
      },
    )
  }
  pause() {
    if (this.#busy || this.#phase !== 'running')
      throw new LinkError('transition', 'pause', 'Pause between running ticks')
    this.#phase = 'paused'
  }
  resume() {
    if (this.#busy || this.#phase !== 'paused')
      throw new LinkError('transition', 'resume', 'Resume a paused run')
    this.#phase = 'running'
  }
  call(action: Callback, pads: Pads = [null, null]) {
    const sim = this.#sim
    return this.#send(
      action,
      () => {
        if (!this.#selected) throw new LinkError('compile', action, 'Compile first')
        if (action === 'init') {
          if (this.#navigation && sim.state !== this.#origin)
            throw new LinkError('reset', action, 'World changed after configuring navigation')
          if (sim.running || sim.state.tick !== 0)
            throw new LinkError('reset', action, 'Reset before INIT')
          const report = this.inspect(this.#selected.name)
          if (report.diagnostics.length)
            throw new LinkError(
              'mapping',
              action,
              report.diagnostics.map((d) => d.message).join('\n'),
            )
          this.#devices = bindings(this.#doc, sim)
          sim.neutralizeDrive()
          this.#expected = sim.state
        }
        if (!this.#devices) throw new LinkError('mapping', action, 'Missing configuration')
        if (action === 'stop') this.#devices.release()
        return [
          ...(action === 'init' ? [this.#selected.name, ...this.#devices.configuration()] : []),
          ...this.#devices.snapshot(pads),
          ...(this.#navigation?.snapshot(action === 'init') ?? []),
        ]
      },
      (f) => {
        if (!this.#devices) throw new LinkError('mapping', action, 'Missing configuration')
        const packet = this.#devices.packet(f)
        if ((action === 'stop') !== (packet.status === 'stopped'))
          throw new LinkError('protocol', action, 'Unexpected termination')
        if (packet.status !== 'active') this.#release(packet.status)
        else if (action === 'init') this.#phase = 'initialized'
        else if (action === 'start') this.#phase = 'running'
        else if (action === 'loop') {
          sim.setMotors(packet.motors)
          for (const { id, target } of packet.servos) sim.setActuator(id, target)
          sim.step()
          this.#navigation?.observe(sim.state)
        }
        return packet
      },
    )
  }
}
