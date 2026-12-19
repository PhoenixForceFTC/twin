import { HZ, type Simulation, type State } from '@twin/core'
import { localTransport } from './transport.ts'
import { type Action, type Gamepad, type Reply, type Request, decode, encode } from './wire.ts'

export * from './wire.ts'
export { localTransport }

type Phase = 'offline' | 'connected' | 'initialized' | 'running' | 'closed'
const allowed: Record<Phase, readonly Action[]> = {
  offline: ['hello'],
  connected: ['init', 'heartbeat', 'disconnect'],
  initialized: ['init_loop', 'start', 'stop', 'heartbeat', 'disconnect'],
  running: ['loop', 'stop', 'heartbeat', 'disconnect'],
  closed: [],
}
const centered: Gamepad = { leftX: 0, leftY: 0, rightX: 0 }

/** Exclusive ownership from INIT until STOP or loss of the session. One instance per run. */
export class Link {
  readonly #sim: Simulation
  readonly #post: ReturnType<typeof localTransport>
  #session = '-'
  #seq = 0
  #tick = 0
  #names: string[] = []
  #generation?: number
  #phase: Phase = 'offline'
  #program = ''
  #expected?: State
  #busy = false
  #idle?: ReturnType<typeof setTimeout>

  constructor(sim: Simulation, token: string, port = 10100) {
    this.#sim = sim
    this.#post = localTransport(token, port)
  }
  get phase() {
    return this.#phase
  }
  #release() {
    clearTimeout(this.#idle)
    if (this.#generation === this.#sim.generation) this.#sim.neutralizeDrive()
    this.#generation = undefined
    this.#expected = undefined
    this.#names = []
    this.#phase = 'closed'
  }
  // Cut power synchronously, including while a callback is still in flight.
  abort() {
    if (this.#phase === 'closed') return
    this.#release()
    if (this.#session !== '-') {
      const frame = encode({
        action: 'disconnect',
        session: this.#session,
        seq: this.#seq,
        tick: this.#tick,
      })
      void this.#post(frame).catch(() => {}) // The server lease also reaps abandoned children.
    }
  }
  #request(action: Action, pad: Gamepad): Request {
    const envelope = { session: this.#session, seq: this.#seq, tick: this.#tick }
    if (action === 'hello' || action === 'heartbeat' || action === 'disconnect')
      return { ...envelope, action }
    const motors = this.#sim.hardware.motors
    if (action === 'init') {
      this.#names = motors.map((m) => m.name)
      return { ...envelope, action, names: this.#names, program: this.#program }
    }
    return { ...envelope, action, pad, encoders: motors.map((m) => Math.round(m.encoderTicks)) }
  }
  async call(action: Action, pad: Gamepad = centered): Promise<Reply> {
    if (this.#busy) throw Error('Link callback already pending')
    this.#busy = true
    clearTimeout(this.#idle)
    const sim = this.#sim
    try {
      if (!allowed[this.#phase].includes(action))
        throw Error(`Invalid ${action} during ${this.#phase}`)
      if (action === 'init') {
        if (HZ !== 120 || sim.running || sim.state.tick !== 0) throw Error('Reset Core before INIT')
        this.#generation = sim.generation
        sim.neutralizeDrive()
      }
      // A reset at tick zero can preserve the tick number but replaces the snapshot.
      if (this.#expected && (sim.state !== this.#expected || sim.running))
        throw Error('Core changed outside Link')
      if (this.#names.length && (action === 'stop' || action === 'disconnect'))
        sim.neutralizeDrive()
      const before = sim.state
      const request = this.#request(action, pad)
      const sent = performance.now()
      const frame = await this.#post(encode(request))
      const reply = decode(frame, request, this.#names)
      if (reply.kind === 'welcome') {
        this.#session = reply.session
        this.#program = reply.program
      }
      this.#seq++
      if (this.phase === 'closed') {
        // An abort during the handshake had no session ID to release yet.
        if (reply.kind === 'welcome')
          await this.#post(
            encode({ session: this.#session, seq: 1, tick: 0, action: 'disconnect' }),
          )
        throw Error('Link cancelled')
      }
      if (
        performance.now() - sent >= 3000 ||
        (this.#names.length && (before !== sim.state || sim.running))
      )
        throw Error('Expired Link snapshot')
      switch (action) {
        case 'hello':
          this.#phase = 'connected'
          break
        case 'init':
          this.#phase = 'initialized'
          break
        case 'start':
          this.#phase = 'running'
          break
        case 'loop':
          if (reply.kind !== 'batch') throw Error('Missing drive batch')
          sim.setMotors(reply.motors)
          sim.step()
          this.#tick++
          break
        case 'stop':
        case 'disconnect':
          this.#release()
          return reply
      }
      if (this.#names.length) this.#expected = sim.state
      this.#idle = setTimeout(() => this.abort(), 3500)
      return reply
    } catch (error) {
      this.abort()
      throw error
    } finally {
      this.#busy = false
    }
  }
}
export * from './project.ts'
export * from './project-wire.ts'
export { projectDiagnostic } from './report.ts'
export * from './pedro.ts'
