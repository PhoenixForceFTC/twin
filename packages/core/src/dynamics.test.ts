import { expect, it } from 'vitest'
import {
  Simulation,
  DT,
  HZ,
  starter,
  normalizedPowers,
  worldVelocity,
  robotVelocity,
  inverse,
  forward,
  script,
  scenarios,
  Recorder,
  validateConfig,
  ZERO,
  Metrics,
} from './index.ts'
const straight = { ...ZERO, forward: 1 }
it('ramps four wheels at the configured acceleration and measures displacement', () => {
  const sim = new Simulation()
  sim.setInput(straight)
  sim.start()
  sim.advance(10 * DT)
  expect(sim.state.command.y).toBeCloseTo(1.8)
  expect(sim.state.velocity.y).toBeCloseTo(4 * 10 * DT, 10)
  expect(sim.state.pose.y).toBeCloseTo(4 * 55 * DT * DT, 10)
  expect(sim.state.pose.x).toBe(0)
  expect(sim.state.pose.heading).toBe(0)
  expect(sim.state.encoders[0]).toBeCloseTo(
    ((sim.state.pose.y / 0.05) * 10 * 28) / (2 * Math.PI),
    10,
  )
})
it('uses first-order motor response when below the acceleration bound', () => {
  const sim = new Simulation({ ...starter, response: 0.2 })
  sim.setInput({ ...straight, forward: 0.1 })
  sim.start()
  sim.advance(0.2)
  expect(sim.state.velocity.y).toBeCloseTo(0.18 * (1 - Math.exp(-1)), 10)
})
it('brakes harder than coasting, and reverses through zero', () => {
  for (const zeroPower of ['brake', 'coast'] as const) {
    const sim = new Simulation({ ...starter, zeroPower })
    sim.setInput(straight)
    sim.start()
    sim.advance(0.25)
    sim.setInput(ZERO)
    sim.advance(DT)
    expect(sim.state.velocity.y).toBeCloseTo(
      zeroPower === 'brake' ? 1 - 6 * DT : Math.exp(-DT / 0.65),
      10,
    )
    sim.setInput({ ...ZERO, forward: -1 })
    sim.advance(1)
    expect(sim.state.velocity.y).toBeLessThan(-1.7)
  }
})
it('normalizes mixed wheel commands and honors named direction and gearing', () => {
  expect(normalizedPowers([2, 1, -1, -2])).toEqual([1, 0.5, -0.5, -1])
  const sim = new Simulation({
    ...starter,
    motors: { ...starter.motors, fr: { name: 'right', direction: -1 } },
  })
  expect(() => sim.setMotors([{ name: 'missing', power: 1 }])).toThrow()
  sim.setMotors([{ name: 'right', power: 1 }])
  sim.step()
  expect(sim.state.powers).toEqual([0, 1, 0, 0])
  const m = sim.hardware.motors[1]
  expect(m?.velocityRadSec).toBeCloseTo((-4 * DT * 10) / 0.05)
  expect(m?.encoderTicks).toBeLessThan(0)
  expect(sim.hardware.imu.headingRad).toBeLessThan(0)
})
it('scales geometry and limit values independently', () => {
  const c = { ...starter, radius: 0.04, track: 0.3, wheelbase: 0.28, maxLinear: 0.8, maxTurn: 1 }
  const twist = { forward: 0.2, left: 0.1, turn: 1 }
  const rates = inverse(twist, c)
  expect(rates[0]).toBeCloseTo((0.2 - 0.1 - 0.29) / 0.04)
  expect(forward(rates, c).turn).toBeCloseTo(1)
  const sim = new Simulation(c)
  sim.setInput(straight)
  expect(sim.step().command.y).toBeCloseTo(0.8)
  sim.setInput({ ...ZERO, turn: 1 })
  expect(sim.step().command.turn).toBeCloseTo(1)
})
it('rotates field input using the IMU reference without teleporting', () => {
  const v = { forward: 0.7, left: 0.1, turn: 0 }
  const { x, y } = worldVelocity(v, 0.7)
  expect(robotVelocity(x, y, 0.7).left).toBeCloseTo(v.left)
  const sim = new Simulation(starter, 'ideal')
  sim.setInput({ ...ZERO, turn: 1 })
  sim.start()
  sim.advance(0.5)
  sim.setInput(straight, true)
  sim.advance(DT)
  expect(sim.state.velocity.y).toBeCloseTo(1.8)
  sim.zeroHeading()
  expect(sim.state.pose.heading).toBeCloseTo(Math.PI / 2)
  sim.advance(DT)
  expect(sim.state.velocity.x).toBeCloseTo(-1.8)
})
it('drops pending drive on pause and clears every channel on reset', () => {
  const sim = new Simulation()
  sim.setInput(straight)
  sim.start()
  sim.advance(0.25)
  sim.pause()
  sim.start()
  sim.advance(DT)
  expect(sim.state.powers).toEqual([0, 0, 0, 0])
  expect(sim.state.velocity.y).toBeGreaterThan(0)
  sim.reset()
  expect(sim.state).toEqual(new Simulation().state)
  expect(sim.hardware.imu.headingRad).toBe(0)
})
it('validates saved profiles before use', () => {
  for (const bad of [
    { version: 2 },
    { motors: {} },
    { mass: 0 },
    { track: 0.49 },
    { radius: NaN },
    { ticks: 1.5 },
    { ratio: 0 },
    { motors: { ...starter.motors, fl: starter.motors.fr } },
  ]) {
    expect(() => validateConfig({ ...starter, ...bad })).toThrow()
  }
  expect(validateConfig(JSON.parse(JSON.stringify(starter)))).toEqual(starter)
})
it('wraps bounded history, exports typed numeric channels and clears', () => {
  const recorder = new Recorder(2),
    sim = new Simulation()
  for (let i = 0; i < 3; i++) recorder.record(sim.step())
  expect(recorder.read().map((s) => s.time_s)).toEqual([2 / HZ, 3 / HZ])
  expect(recorder.read(1)[0]?.time_s).toBe(3 / HZ)
  expect(recorder.csv()).toContain('fl_ticks')
  expect(recorder.csv().trim().split('\r\n')).toHaveLength(3)
  recorder.clear()
  expect(recorder.csv()).toBe('')
})
for (const [name, segments] of Object.entries(scenarios)) {
  it(`repeats ${name} through fixed ticks and timed batches`, () => {
    function run(batched: boolean) {
      const sim = new Simulation(),
        metrics = new Metrics()
      const command = () => script(segments, sim.state.tick)
      if (batched) {
        sim.setInput(command() ?? ZERO)
        sim.speed = 2
        sim.start()
        while (sim.running)
          sim.advance(1 / 37, (s) => {
            metrics.record(s, DT)
            const next = command()
            if (next) sim.setInput(next)
            else sim.pause()
          })
      } else {
        for (let next = command(); next; next = command()) {
          sim.setInput(next)
          metrics.record(sim.step(), DT)
        }
      }
      return { state: sim.state, metrics }
    }
    const reference = run(false)
    expect(run(true)).toEqual(reference)
    const { x, y, heading } = reference.state.pose
    if (name === 'In-place rotation') {
      expect(x).toBe(0)
      expect(y).toBe(0)
      expect(heading).toBeGreaterThan(2)
    }
    if (name === 'Lateral strafe') {
      expect(x).toBeLessThan(-0.7)
      expect(y).toBe(0)
      expect(heading).toBe(0)
    }
    if (name === 'Combined motion') {
      expect(Math.abs(x)).toBeGreaterThan(0.1)
      expect(heading).toBeGreaterThan(1)
    }
    if (name === 'Square trajectory') {
      expect(Math.hypot(x, y)).toBeLessThan(0.001)
      expect(reference.metrics.distance).toBeGreaterThan(3)
    }
  })
}

it('keeps a diagonal field command pointed northeast as the IMU turns', () => {
  const sim = new Simulation(starter, 'ideal')
  sim.setInput({ ...ZERO, turn: 1 })
  sim.start()
  sim.advance(0.125)
  sim.setInput({ forward: 1, left: -1, turn: 0 }, true)
  sim.advance(DT)
  expect(sim.state.velocity.x).toBeCloseTo(sim.state.velocity.y, 10)
})
it('splits the acceleration budget on a reversal within one tick', () => {
  const sim = new Simulation()
  sim.setInput(straight)
  sim.step()
  sim.setInput({ ...ZERO, forward: -1 })
  // At 4/120 m/s it takes two thirds of a tick to brake to zero at 6 m/s².
  expect(sim.step().velocity.y).toBeCloseTo((-4 * DT) / 3, 10)
})

it('cuts pending and visible external drive without taking a tick or changing stored frames', () => {
  const sim = new Simulation()
  sim.setPowers([1, 1, 1, 1])
  sim.start()
  sim.advance(12 * DT)
  const frame = sim.state
  sim.neutralizeDrive()
  expect(sim.running).toBe(false)
  expect(frame.powers).toEqual([1, 1, 1, 1])
  expect(sim.state).toEqual({ ...frame, powers: [0, 0, 0, 0], command: { x: 0, y: 0, turn: 0 } })
  expect(sim.hardware.motors.every((m) => m.power === 0)).toBe(true)
  expect(sim.step().powers).toEqual([0, 0, 0, 0])
})
