import { beforeAll, expect, it } from 'vitest'
import { matter, rotate, axisRotation, HZ, type Vector } from '@twin/core'
import { hive, season, toWorld, mouth } from '../../../apps/studio/src/biobuzz.ts'
import { physicalWorld, rocker, shell, standardAir } from './matter.ts'
import { initialize } from './index.ts'
import { vec } from './joints.ts'

beforeAll(initialize)
const h = season.hive,
  z = h.floor.value,
  back = h.back.value
const pollen = season.POLLEN.diameter.value / 2

// Event Field Setup §12.3. The test rig removes the rest of the field, not
// any part of either CELL. Balls enter a running world, including on retest.
function rig(
  sign: number,
  end: number,
  hz = HZ,
  iterations = matter.solverIterations.value,
  ballast = 0,
) {
  const world = physicalWorld(1 / hz, iterations)
  const r = hive(sign, '#ff0000', ballast)
  r.initial = end * r.limit
  const axle = rocker(world, r)
  for (const part of axle.parts) world.createCollider(part.desc, axle.body)
  const balls: ReturnType<typeof shell>[] = []
  const angle = () => 2 * Math.atan2(axle.body.rotation().x, axle.body.rotation().w)
  function add(side: number, nectar: boolean, x: number, y: number, height: number, speed = 0) {
    const spec = nectar ? season.NECTAR : season.POLLEN,
      d = spec.diameter.value
    const start = { ...r, initial: r.limit * Math.sign(angle()) }
    const position = toWorld(start, [x, side * y, height])
    const ball = shell(
      world,
      {
        position,
        size: [d, d, d],
        mass: spec.mass.value,
        friction: matter.staticFriction.value,
        restitution: matter.restitution.value,
      },
      standardAir,
    )
    world.createCollider(ball.desc, ball.body)
    balls.push(ball)
    ball.body.setLinvel(
      vec(rotate(axisRotation([1, 0, 0], start.initial), [0, -side * speed, 0])),
      true,
    )
    return ball.body
  }
  function step() {
    axle.apply()
    for (const b of balls) b.apply()
    world.step()
  }
  function trial(side: number, n: number, p: number, speed: number, tip: boolean) {
    const start = balls.length
    let x = n ? -0.245 : -0.25
    for (let i = 0; i < n + p; i++) {
      const rad = (i < n ? season.NECTAR : season.POLLEN).diameter.value / 2
      x += rad
      add(side, i < n, x, back + rad, z + rad)
      x += rad + 0.0005
    }
    // Also enforce checklist 2.3/2.5 before adding the final ball.
    for (let j = 0; j < hz; j++) step()
    expect(Math.abs(side * angle() - r.limit)).toBeLessThan(0.001)
    const stacked = p === 7
    add(
      side,
      false,
      stacked ? 0.036 : x + pollen,
      speed ? mouth + 0.04 : back + pollen,
      z + (speed ? 0.16 : stacked ? pollen * (1 + Math.sqrt(3)) + 0.001 : pollen),
      speed,
    )
    let min = 1,
      time = 0,
      rebound = 0
    for (let j = 0; j < 5 * hz; j++) {
      step()
      const q = angle() * side
      min = Math.min(min, q)
      if (q < -r.limit + 0.005 && !time) time = (j + 1) / hz
      if (time) rebound = Math.max(rebound, q + r.limit)
    }
    expect(min).toBeGreaterThan(-r.limit - 0.001)
    expect(rebound).toBeLessThan(0.006)
    expect(Math.abs(angle() * side - (tip ? -1 : 1) * r.limit)).toBeLessThan(0.001)
    if (!tip) expect(min).toBeGreaterThan(r.limit - r.stroke)
    for (const { body } of balls.slice(start)) {
      const { x, y, z } = body.translation()
      expect(Number.isFinite(x + y + z)).toBe(true)
      if (tip) expect(side * y).toBeGreaterThan(mouth)
      else {
        const local: Vector = [x - r.pivot[0], y, z - r.pivot[2]]
        const pos = rotate(axisRotation([1, 0, 0], -angle()), local)
        expect(side * pos[1]).toBeGreaterThan(back)
        expect(side * pos[1]).toBeLessThan(mouth)
      }
    }
    return time
  }
  return { trial, add, angle, step, free: () => world.free() }
}

const matrix = [
  [0, 6, false],
  [0, 7, true],
  [3, 1, false],
  [3, 2, true],
] as const
for (const sign of [1, -1])
  for (const end of [1, -1]) {
    for (const [n, p, tip] of matrix) {
      it(`FIRST ${sign === 1 ? 'red' : 'blue'} ${end === 1 ? 'audience' : 'far'} · ${n}N + ${p}P, placed and tossed`, () => {
        for (const v of [0, 1.5, 2, 2.5]) {
          const fixture = rig(sign, end)
          try {
            fixture.trial(end, n, p, v, tip)
          } finally {
            fixture.free()
          }
        }
      })
    }
  }
it('releases, fully depresses the other damper and tips back without a reset', () => {
  const fixture = rig(1, 1)
  try {
    fixture.trial(1, 0, 7, 2, true)
    fixture.trial(-1, 3, 2, 2, true)
  } finally {
    fixture.free()
  }
})
it('responds to lever arm, impact and asymmetric ballast with identical counts', () => {
  function change(y: number, speed: number, ballast = 0) {
    const f = rig(1, 1, HZ, 8, ballast)
    try {
      for (let i = 0; i < 7; i++) {
        const b = f.add(1, false, (i - 3) * 0.0716, y, z + pollen + 0.001)
        if (speed) b.setLinvel({ x: 0, y: 0, z: -speed }, true)
      }
      for (let i = 0; i < 12; i++) f.step()
      return h.tilt.value - f.angle()
    } finally {
      f.free()
    }
  }
  const rear = change(back + pollen, 0)
  expect(change(0.48, 0)).toBeGreaterThan(rear + 0.003)
  expect(change(back + pollen, 1)).toBeGreaterThan(rear + 0.005)
  expect(change(back + pollen, 0, 0.06)).toBeGreaterThan(rear + 0.003)
})
it('retains all required outcomes across shorter steps and solver iteration counts', () => {
  for (const [n, p, tip] of matrix) {
    const times: number[] = []
    for (const [hz, iters] of [
      [120, 4],
      [120, 8],
      [120, 12],
      [240, 8],
      [480, 8],
    ] as const) {
      const fixture = rig(1, 1, hz, iters)
      try {
        times.push(fixture.trial(1, n, p, 2, tip))
      } finally {
        fixture.free()
      }
    }
    // Coarse event timing only. The mixed-load contact order is sensitive.
    expect(Math.max(...times) - Math.min(...times)).toBeLessThan(0.1)
  }
}, 15000)
it('reduces initial angular displacement when the opposite end is also loaded', () => {
  function displacement(opposed: boolean) {
    const f = rig(1, 1)
    try {
      for (let i = -3; i <= 3; i++) {
        f.add(1, false, i * 0.0716, 0.46, z + pollen)
        if (opposed) f.add(-1, false, i * 0.0716, 0.35, z + pollen)
      }
      for (let i = 0; i < 18; i++) f.step()
      return h.tilt.value - f.angle()
    } finally {
      f.free()
    }
  }
  expect(displacement(false)).toBeGreaterThan(displacement(true) + 0.01)
})
it('stops an axial 15 m/s shot at the back skin on a free hinge', () => {
  const f = rig(-1, -1)
  try {
    const ball = f.add(-1, false, 0, mouth + 0.05, z + 0.12, 15)
    const pivot = hive(-1, '#ffffff').pivot
    let max = 0
    for (let i = 0; i < 24; i++) {
      f.step()
      const v = ball.translation()
      const p = rotate(axisRotation([1, 0, 0], -f.angle()), [
        v.x - pivot[0],
        v.y - pivot[1],
        v.z - pivot[2],
      ])
      expect(-p[1]).toBeGreaterThan(back + pollen - 0.003)
      max = Math.max(max, v.y)
    }
    expect(max).toBeGreaterThan(-0.3)
    expect(Math.hypot(ball.linvel().x, ball.linvel().y, ball.linvel().z)).toBeLessThan(5)
  } finally {
    f.free()
  }
})
