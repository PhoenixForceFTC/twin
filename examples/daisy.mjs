// Private one-export conversion. Never add either package to source control.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { assemble, point } from '../apps/studio/src/spatial.ts'
import {
  setup,
  validateDefinition,
  Simulation,
  simulationConfig,
} from '../packages/core/src/index.ts'
import { initialize, RapierBackend } from '../packages/physics/src/index.ts'
import { loadModel, objects, release } from '../apps/studio/src/asset.ts'
import { biobuzz } from '../apps/studio/src/courses.ts'
import { reconstruct, daisyDigest, formDigest } from '../apps/studio/src/daisy.ts'
const hash = (b) => createHash('sha256').update(b).digest('hex')
const input = readFileSync(process.argv[2])
assert.equal(hash(input), '68fee0ba1899fa5e9049017e26edcce5325aaad5f3f996dd95698247257711b3')
const offset = 12 + input.readUInt32LE(8)
const source = validateDefinition(JSON.parse(input.subarray(12, offset)))
const original = input.subarray(offset)
assert.equal(hash(original), daisyDigest)
const d = reconstruct(source)

// Compact just mesh 302 in a copy. Local +X is rearward. Discard faces crossing
// the rear plane, then remap positions AND normals, including accessor bounds.
function trim(glb) {
  const length = glb.readUInt32LE(12)
  const g = JSON.parse(glb.subarray(20, 20 + length))
  const bin = Buffer.from(glb.subarray(28 + length))
  const [pos, normal, index] = g.accessors.slice(1215, 1218)
  const start = (a) => g.bufferViews[a.bufferView].byteOffset
  const vertices = new Map(),
    indices = []
  pos.min = [Infinity, Infinity, Infinity]
  pos.max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < index.count; i += 3) {
    const face = [0, 1, 2].map((k) => bin.readUInt16LE(start(index) + 2 * (i + k)))
    if (face.some((v) => bin.readFloatLE(start(pos) + 12 * v) > 0.185175 - 0.14518744238241332))
      continue
    for (const v of face) {
      if (!vertices.has(v)) vertices.set(v, vertices.size)
      indices.push(vertices.get(v))
    }
  }
  for (const a of [pos, normal]) {
    const data = Buffer.from(bin.subarray(start(a), start(a) + 12 * a.count))
    for (const [v, k] of vertices) {
      data.copy(bin, start(a) + 12 * k, 12 * v, 12 * v + 12)
      if (a === pos)
        for (let j = 0; j < 3; j++) {
          const x = data.readFloatLE(12 * v + 4 * j)
          pos.min[j] = Math.min(pos.min[j], x)
          pos.max[j] = Math.max(pos.max[j], x)
        }
    }
    a.count = vertices.size
  }
  indices.forEach((v, i) => {
    bin.writeUInt16LE(v, start(index) + 2 * i)
  })
  index.count = indices.length
  const json = Buffer.from(JSON.stringify(g))
  const n = Math.ceil(json.length / 4) * 4
  const header = Buffer.from(glb.subarray(0, 20))
  header.writeUInt32LE(28 + n + bin.length, 8)
  header.writeUInt32LE(n, 12)
  return Buffer.concat([
    header,
    json,
    Buffer.alloc(n - json.length, 32),
    glb.subarray(20 + length, 28 + length),
    bin,
  ])
}
const glb = trim(original)
d.asset.id = hash(glb)
assert.equal(d.asset.id, formDigest)
d.asset.name = 'DAISY-FORM.glb'
const json = Buffer.from(JSON.stringify(validateDefinition(d)))
const header = Buffer.from(input.subarray(0, 12))
header.writeUInt32LE(json.length, 8)
const out = Buffer.concat([header, json, glb])
const doc = validateDefinition(JSON.parse(out.subarray(12, 12 + out.readUInt32LE(8))))
const model = await loadModel(
  Uint8Array.from(out.subarray(12 + json.length)).buffer,
  doc.asset.name,
)
assert.equal(model.asset.id, doc.asset.id)
assert.deepEqual(model.asset.nodes, source.asset.nodes)
const a = assemble(model, doc)
a.animate(
  [0, 0, 0, 0],
  doc.physics.links.map((j) => ({ id: j.id, position: j.id === 'turret' ? 0 : j.initial })),
)
a.root.updateMatrixWorld(true)
assert.equal(model.triangles, 881337)
assert.equal(a.byObject.size, 1535)
const parts = objects(a.root)
assert.equal(parts.get('n1291').visible, true)
assert.equal(parts.get('n348').visible, false)
for (const [role, wheel] of Object.entries(doc.wheels)) {
  const volume = doc.physics.colliders.find((c) => c.id === role.toUpperCase())
  assert.deepEqual(wheel.axis, [1, 0, 0])
  assert.ok(wheel.pivot.every((x, i) => Math.abs(x - volume.position[i]) < 0.0001))
  assert.equal(volume.position[2], doc.config.radius)
}
const min = [Infinity, Infinity, Infinity],
  max = min.map(() => -Infinity)
for (const [id, m] of parts) {
  if (!m.geometry || a.parts.get(id).hidden) continue
  const attr = m.geometry.attributes.position,
    v = m.position.clone()
  for (let i = 0; i < attr.count; i++) {
    const p = point(v.fromBufferAttribute(attr, i).applyMatrix4(m.matrixWorld))
    if (id === 'n1291') assert.ok(p[1] >= -0.2184385)
    if (id === 'n747')
      assert.ok(Math.hypot(p[1] - doc.physics.links[1].anchor[1], p[2] - 0.092) < 0.005)
    if (id === 'n366') assert.ok(Math.hypot(p[1] - (0.108 - 0.0332635), p[2] - 0.294) < 0.037)
    for (let j = 0; j < 3; j++) {
      min[j] = Math.min(min[j], p[j])
      max[j] = Math.max(max[j], p[j])
    }
  }
}
console.log('Stowed mesh extrema (m)', min, max, model.triangles)
assert.ok(Math.abs(min[1] + 0.2184385) < 0.0001 && Math.abs(max[1] - 0.2184385) < 0.0001)
assert.ok(Math.abs(min[2]) < 0.0001 && Math.abs(max[2] - 0.355239) < 0.0001)
assert.ok(min[0] >= -0.164 && max[0] <= 0.164)
// Exercise actual nested transforms at robot-right home. Compare a vertex
// before and after a tick sequence, with yaw held fixed.
await initialize()
const size = simulationConfig(doc)
const trial = setup(structuredClone(biobuzz), size)
trial.scenario.pose = { x: 1.1, y: -0.45, heading: 0 }
trial.scenario.moves = trial.field.entities
  .filter((e) => e.id.startsWith('garden-'))
  .slice(0, 4)
  .map((e, i) => ({ id: e.id, x: 1.1, y: -0.45 + 0.199 + i * 0.084 }))
const practice = new Simulation(size, new RapierBackend(doc.physics, undefined, trial))
try {
  function vertices() {
    const { joints, rollers } = practice.state.physics
    a.animate(practice.state.angles, joints, true, rollers)
    a.root.updateMatrixWorld(true)
    return ['n366', 'n1061', 'n772'].map((id) => {
      const m = parts.get(id)
      return m.position
        .clone()
        .fromBufferAttribute(m.geometry.attributes.position, 0)
        .applyMatrix4(m.matrixWorld)
    })
  }
  const before = vertices()
  for (const [id, x] of [
    ['intake', 1],
    ['transfer', 0.7],
    ['speed', 0.66],
  ])
    practice.setActuator(id, x)
  practice.step()
  const after = vertices()
  for (const [i, v] of before.entries()) assert.ok(v.distanceTo(after[i]) > 0.000001)
  for (let i = 0; i < 135; i++) {
    practice.setInput({ forward: 0.125, left: 0, turn: 0 })
    practice.step()
  }
  for (let i = 0; i < 85; i++) practice.step()
  assert.equal(practice.state.physics.inventory.held.length, 4)
  assert.equal(practice.state.physics.rollers.detected, true)
  practice.setActuator('gate', 1)
  for (let i = 0; i < 90; i++) practice.step()
  assert.equal(practice.state.physics.inventory.launched, 4)
  console.log('Private assembly: three moving rotors, four captured and four launched')
} finally {
  practice.dispose()
  release(model.root)
}
for (const robot of [source, doc]) {
  const backend = new RapierBackend({ ...robot.physics, objects: [] }, () => performance.now())
  const sim = new Simulation(simulationConfig(robot), backend)
  try {
    const samples = []
    for (let i = 0; i < 3600; i++) {
      sim.setInput({ forward: -1, left: 0, turn: 0 })
      sim.step()
      samples.push(backend.stepMs)
      if (i === 479 && robot === source) assert.ok(Math.abs(sim.state.pose.y + 1.55982077) < 0.0001)
    }
    if (robot === doc)
      console.log(
        'Chassis kg, inertia kg m²',
        backend.inspect('chassis').mass,
        backend.inspect('chassis').inertia,
      )
    console.log(
      robot.config.name,
      sim.state.pose,
      sim.state.physics.colliders,
      'mean/p95 ms',
      samples.reduce((a, b) => a + b) / samples.length,
      samples.sort((a, b) => a - b)[3420],
    )
    assert.ok(Math.abs(sim.state.pose.y + 1.8288 - (robot === source ? 0.269 : 0.2184385)) < 0.002)
  } finally {
    sim.dispose()
  }
}
if (process.argv[3]) writeFileSync(process.argv[3], out, { flag: 'wx', mode: 0o600 })
if (process.argv[4])
  writeFileSync(process.argv[4], JSON.stringify(trial), { flag: 'wx', mode: 0o600 })
