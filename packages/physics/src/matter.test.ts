import R from '@dimforge/rapier3d-compat'
import { beforeAll, expect, it, afterEach } from 'vitest'
import { matter, DT, HZ, type Vector } from '@twin/core'
import { season } from '../../../apps/studio/src/biobuzz.ts'
import { physicalWorld, shell, settings, standardAir } from './matter.ts'
import { initialize } from './index.ts'
import { tuple, vec } from './joints.ts'

beforeAll(initialize)
const worlds: R.World[] = []
afterEach(() => {
  for (const w of worlds.splice(0)) w.free()
})
const vacuum = settings({ drag: 0, rolling: 0, angularDamping: 0 })
function bench(dt = DT, iters = 8, ccd = 4) {
  const w = physicalWorld(dt, iters, ccd)
  worlds.push(w)
  const bodies: ReturnType<typeof shell>[] = []
  function ball(position: Vector, v: Vector = [0, 0, 0], model = vacuum, spec = season.POLLEN) {
    const d = spec.diameter.value
    const b = shell(
      w,
      { size: [d, d, d], position, friction: 0, restitution: 1, mass: spec.mass.value },
      model,
    )
    w.createCollider(b.desc, b.body)
    b.body.setLinvel(vec(v), true)
    bodies.push(b)
    return b.body
  }
  function step() {
    for (const b of bodies) b.apply()
    w.step()
  }
  return { w, ball, step }
}
it('matches standard gravity, free fall, oblique flight and converges with shorter intervals', () => {
  for (const velocity of [
    [0, 0, 0],
    [4, -2, 3],
  ] as Vector[]) {
    let previous = Infinity
    for (const sub of [1, 2, 4]) {
      const { w, ball, step } = bench(DT / sub)
      const b = ball([0, 0, 2], velocity)
      expect(tuple(w.gravity)).toEqual([0, 0, -9.80665])
      let apex = 2
      for (let i = 1; i <= (HZ * sub) / 2; i++) {
        step()
        const t = (i * DT) / sub,
          p = b.translation()
        expect(p.x).toBeCloseTo(velocity[0] * t, 4)
        expect(p.y).toBeCloseTo(velocity[1] * t, 4)
        expect(b.linvel().z).toBeCloseTo(velocity[2] - 9.80665 * t, 3)
        apex = Math.max(apex, p.z)
      }
      const error = Math.abs(b.translation().z - (2 + velocity[2] * 0.5 - 9.80665 / 8))
      expect(error).toBeLessThan(0.0027 / sub)
      expect(error).toBeLessThan(previous)
      previous = error
      expect(Math.abs(apex - (2 + velocity[2] ** 2 / (2 * matter.gravity.value)))).toBeLessThan(
        0.0018 / sub,
      )
    }
  }
})
it('uses SI radius, mass and thin-shell inertia for both installed sphere types', () => {
  const { ball } = bench()
  for (const [spec, r, m] of [
    [season.POLLEN, 0.03556, 0.02494758],
    [season.NECTAR, 0.04572, 0.04127691],
  ] as const) {
    const b = ball([0, 0, 2], undefined, standardAir, spec)
    expect(b.collider(0).radius()).toBeCloseTo(r, 7)
    expect(b.mass()).toBeCloseTo(m, 7)
    for (const i of tuple(b.principalInertia())) expect(i).toBeCloseTo((2 * m * r * r) / 3, 9)
    expect(b.isCcdEnabled()).toBe(true)
  }
})
it('conserves momentum and kinetic energy in an isolated elastic exchange', () => {
  const { w, ball, step } = bench()
  w.gravity = vec([0, 0, 0])
  const a = ball([-0.2, 0, 0], [2, 0, 0]),
    b = ball([0.2, 0, 0], [-1, 0, 0], vacuum, season.NECTAR)
  const momentum = () => a.mass() * a.linvel().x + b.mass() * b.linvel().x
  const energy = () =>
    [a, b].reduce((s, b) => s + 0.5 * b.mass() * Math.hypot(...tuple(b.linvel())) ** 2, 0)
  const p = momentum(),
    k = energy()
  for (let j = 0; j < 30; j++) step()
  expect(a.linvel().x).toBeLessThan(0)
  expect(b.linvel().x).toBeGreaterThan(0)
  expect(momentum()).toBeCloseTo(p, 6)
  expect(Math.abs(energy() / k - 1)).toBeLessThan(0.005)
})
it('resolves simultaneous impacts without invalid states, crossing or excess energy', () => {
  const { w, ball, step } = bench()
  w.gravity = vec([0, 0, 0])
  const line = [-2, -1, 0, 1, 2].map((i) => ball([i * 0.1, 0, 0], [-i * 2, 0, 0]))
  for (let i = 0; i < 120; i++) {
    step()
    let last = -Infinity,
      energy = 0
    for (const b of line) {
      const x = b.translation().x
      expect(x - last).toBeGreaterThan(0.065)
      last = x
      energy += Math.hypot(...tuple(b.linvel())) ** 2
      expect([...tuple(b.translation()), ...tuple(b.angvel())].every(Number.isFinite)).toBe(true)
    }
    expect(energy).toBeLessThanOrEqual(40.1)
  }
})
it('applies dissipative drag and perpendicular spin lift without doubling linear losses', () => {
  expect(() => settings({ linearDamping: 0.1 })).toThrow()
  expect(() => settings({ drag: NaN })).toThrow()
  const { w, step, ball } = bench()
  w.gravity = vec([0, 0, 0])
  const b = ball([0, 0, 0], [10, 0, 0], settings({ lift: 0.1 }))
  b.setAngvel({ x: 0, y: 0, z: 100 }, true)
  let speed = 10
  for (let i = 0; i < 120; i++) {
    step()
    const v = Math.hypot(...tuple(b.linvel()))
    expect(v).toBeLessThan(speed)
    speed = v
  }
  expect(b.translation().y).toBeGreaterThan(0)
  expect(b.angvel().z).toBeLessThan(100)
})
it('prevents tunneling at 15 m/s through a 4 mm panel even with coarse CCD budgets', () => {
  for (const sub of [1, 2, 4])
    for (const ccd of [1, 2, 4]) {
      const { w, ball, step } = bench(DT / sub, 8, ccd)
      w.createCollider(R.ColliderDesc.cuboid(0.002, 1, 1).setRestitution(1))
      const b = ball([-0.21, 0, 0], [15, 0, 0])
      for (let j = 0; j < 12 * sub; j++) {
        step()
        expect(b.translation().x).toBeLessThan(-0.035)
      }
      expect(b.linvel().x).toBeLessThan(-14.9)
      expect(b.linvel().x).toBeGreaterThan(-15.01)
    }
})
it('dissipates rolling energy at a support without braking free flight', () => {
  function run(supported: boolean, rolling: number, sub = 1) {
    const { w, ball, step } = bench(DT / sub)
    const r = season.POLLEN.diameter.value / 2
    if (supported)
      w.createCollider(
        R.ColliderDesc.cuboid(2, 2, 0.05).setTranslation(0, 0, -0.05).setFriction(0.6),
      )
    const b = ball([0, 0, r], [1, 0, 0], settings({ ...vacuum, rolling }))
    b.collider(0).setRestitution(0)
    b.setAngvel({ x: 0, y: 1 / r, z: 0 }, true)
    for (let j = 0; j < HZ * sub; j++) step()
    // Contact can trade tangential speed for spin. Compare total planar
    // kinetic energy with the initial 1 m/s no-slip state, I = 2mr²/3.
    const v = b.linvel(),
      wBall = b.angvel()
    return (
      0.6 * (v.x * v.x + v.y * v.y) +
      0.4 * r * r * (wBall.x * wBall.x + wBall.y * wBall.y + wBall.z * wBall.z)
    )
  }
  expect(run(false, matter.rolling.value)).toBe(run(false, 0))
  const expected = (1 - 0.6 * matter.rolling.value * matter.gravity.value) ** 2
  for (const sub of [1, 2, 4]) {
    expect(run(true, 0, sub)).toBeCloseTo(1, 3)
    expect(Math.abs(run(true, matter.rolling.value, sub) - expected)).toBeLessThan(0.001)
  }
})
