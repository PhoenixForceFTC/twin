import { readFileSync } from 'node:fs'
import { it, expect, vi } from 'vitest'
import { validateDefinition } from '@twin/core'
import { loadModel, release } from './asset'
import { Mesh } from 'three'
export const file = (name: string) => new Uint8Array(readFileSync(`apps/studio/${name}`)).buffer
export const example = () =>
  validateDefinition(JSON.parse(new TextDecoder().decode(file('public/examples/atlas.json'))))
export const fixture = (name: string) =>
  loadModel(file(`public/examples/${name}.glb`), `${name}.glb`)
it('retains original CAD, hierarchy and stable references across renames', async () => {
  const m = await fixture('atlas')
  const d = example()
  expect(m.asset.id).toBe(d.asset?.id)
  expect(m.asset.nodes).toEqual(d.asset?.nodes)
  expect(Object.values(d.edits).map((e) => e.role)).toEqual(['chassis', 'fl', 'fr', 'rl', 'rr'])
  const again = await loadModel(m.bytes, 'renamed.glb')
  expect(again.asset.nodes).toEqual(m.asset.nodes)
  release(again.root)
  const spies = m.root
    .getObjectsByProperty('isMesh', true)
    .filter((o) => o instanceof Mesh)
    .map((o) => vi.spyOn(o.geometry, 'dispose'))
  release(m.root)
  expect(spies.length).toBeGreaterThan(4)
  for (const spy of spies) expect(spy).toHaveBeenCalledOnce()
})
it('accepts a flattened model and rejects invalid and external files', async () => {
  const flat = await fixture('flat')
  expect(flat.asset.nodes.filter((n) => n.mesh)).toHaveLength(1)
  release(flat.root)
  for (const name of ['external.gltf', 'invalid.glb', 'invalid.step'])
    await expect(loadModel(file(`fixtures/${name}`), name)).rejects.toThrow()
})

import {
  assemble,
  angles,
  layout,
  rotation,
  renderPoint,
  point,
  measure,
  centerFloor,
} from './spatial'
import { objects } from './asset'
import { identity, pivot } from '@twin/core'
import { Vector3 } from 'three'
it('converts robot and renderer axes reversibly and normalizes units and orientation', async () => {
  expect(point(renderPoint([2, 3, 4]))).toEqual([2, 3, 4])
  expect(angles(rotation([0.2, 0.3, 0.4]))).toEqual([
    expect.closeTo(0.2),
    expect.closeTo(0.3),
    expect.closeTo(0.4),
  ])
  const d = example()
  const size = measure(layout(await fixture('atlas'), d).box)
  expect(size.length).toBeCloseTo(0.45, 2)
  for (const name of ['sideways', 'millimetres']) {
    const m = await fixture(name)
    d.alignment = identity()
    if (name === 'sideways') d.alignment.rotation[0] = -Math.PI / 2
    else d.alignment.scale = 0.001
    d.alignment.position = [1, -2, 3]
    const { box } = layout(m, d)
    d.alignment = centerFloor(d.alignment, box)
    const corrected = layout(m, d).box
    expect(corrected.min.y).toBeCloseTo(0)
    expect(measure(corrected).height).toBeCloseTo(size.height)
    expect(measure(corrected).length).toBeCloseTo(size.length)
  }
})
it('rotates around robot-local pivots once below scaled and translated parents', async () => {
  const m = await fixture('atlas'),
    d = example()
  const key = Object.keys(d.edits).find((k) => d.edits[k]?.role === 'fl') ?? ''
  const o = objects(m.root).get(key)
  if (!o?.parent) throw Error('missing test wheel')
  o.parent.scale.set(2, 3, 4)
  o.parent.position.set(0.1, 0.2, 0.3)
  o.parent.updateMatrix()
  d.edits[key] = { role: 'fl', alias: 'Port', frame: { ...identity(), position: [0.1, 0.1, 0.1] } }
  d.wheels.fl.pivot = [0.02, 0.03, 0.04]
  d.wheels.fl.axis = [0, 0, 2]
  const a = assemble(m, d)
  const hub = objects(a.root).get(key)
  if (!hub) throw Error('missing hub')
  const before = hub.getWorldPosition(new Vector3())
  expect(before.x).toBeCloseTo(-0.186)
  const p = renderPoint(pivot(d, 'fl'))
  const expected = before
    .clone()
    .sub(p)
    .applyAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2)
    .add(p)
  a.animate([Math.PI / 2, 0, 0, 0])
  expect(hub.getWorldPosition(new Vector3()).distanceTo(expected)).toBeLessThan(1e-7)
  a.animate([0, 0, 0, 0])
  expect(hub.getWorldPosition(new Vector3()).distanceTo(before)).toBeLessThan(1e-7)
})

import { inspectAssembly } from './mapping'
import { assignMotor, current, edit, undo } from './builder'
import { simulationConfig } from '@twin/core'
it('offers measured drivetrain spacing, detects conflicts and swaps motor slots', async () => {
  const d = example()
  const { suggested } = inspectAssembly(d, await fixture('atlas'))
  expect(suggested?.track).toBeCloseTo(0.386)
  expect(suggested?.wheelbase).toBeCloseTo(0.32)
  d.wheels = assignMotor(d, 'fl', 'rr')
  expect(simulationConfig(d).motors.fl.name).toBe('rearRight')
  d.wheels.fr.motor = 'rr'
  expect(() => simulationConfig(d)).toThrow(/different/)
  const duplicate = example()
  const child = duplicate.asset?.nodes.find((n) => n.label === 'Rollers_FL')
  if (!child) throw Error('missing roller')
  duplicate.edits[child.id] = { role: 'fl' }
  expect(() => validateDefinition(duplicate)).toThrow(/parent wheel/)
})
it('undoes and redoes definition edits without mutating originals', () => {
  const { doc } = current()
  edit({ fallback: false })
  undo()
  expect(current().doc).toBe(doc)
  undo(true)
  expect(current().doc.fallback).toBe(false)
})

import { Simulation, scenarios, script } from '@twin/core'
it.each(Object.keys(scenarios))('matches every procedural tick in %s', async (name) => {
  const d = example()
  const assembly = assemble(await fixture('atlas'), d)
  const a = new Simulation(d.config),
    b = new Simulation(simulationConfig(d))
  const segments = scenarios[name] ?? []
  let count = 0
  for (let input = script(segments, 0); input; input = script(segments, ++count)) {
    a.setInput(input)
    b.setInput(input)
    a.step()
    b.step()
    assembly.animate(b.sample().angles)
    expect(b.state).toEqual(a.state)
  }
  expect(count).toBeGreaterThan(0)
})

import { pack, unpack } from './library'
it('round trips original bytes with new project IDs and rejects tampering or unbounded lengths', async () => {
  const doc = example(),
    model = await fixture('atlas')
  const bytes = await pack({ doc, model }).arrayBuffer()
  const next = await unpack(bytes)
  expect(next.doc.id).not.toBe(doc.id)
  expect(next.doc.asset).toEqual(doc.asset)
  expect(next.model?.bytes).toEqual(model.bytes)
  const damaged = bytes.slice()
  new Uint8Array(damaged)[damaged.byteLength - 2] = 123
  await expect(unpack(damaged)).rejects.toThrow()
  new DataView(bytes).setUint32(8, 0xffffffff, true)
  await expect(unpack(bytes)).rejects.toThrow(/length/)
  await expect(unpack(model.bytes)).rejects.toThrow(/package/)
})

it('loads embedded glTF data and rejects cycles and exaggerated accessors before scene creation', async () => {
  const bytes = file('public/examples/chassis.glb')
  const length = new DataView(bytes).getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, length)))
  json.buffers[0].uri = `data:application/octet-stream;base64,${Buffer.from(bytes, 28 + length).toString('base64')}`
  const parse = () =>
    loadModel(new TextEncoder().encode(JSON.stringify(json)).buffer, 'assembly.gltf')
  const m = await parse()
  expect(m.asset.nodes.some((n) => n.mesh)).toBe(true)
  release(m.root)
  json.nodes[0].children = [0]
  await expect(parse()).rejects.toThrow(/assembly/)
  delete json.nodes[0].children
  json.accessors[0].count = 100000000
  await expect(parse()).rejects.toThrow(/oversized/)
})

import { defaults, displacements, mechanism, rotate, starter, type Vector } from '@twin/core'
it('moves CAD bound to nested joints and returns it at position zero', async () => {
  const m = await fixture('atlas')
  const d = example()
  const arm = { ...mechanism('arm'), axis: [0, 0, 1] as Vector }
  const slide = { ...mechanism('slide'), parent: 'arm' }
  d.physics = { ...defaults(starter), links: [arm, slide] }
  d.edits.n1 = { link: 'arm' }
  d.edits.n3 = { link: 'slide' }
  const a = assemble(m, d)
  const at = (id: string) => {
    const o = objects(a.root).get(id)
    if (!o) throw Error(`missing ${id}`)
    a.root.updateMatrixWorld()
    return o.getWorldPosition(new Vector3())
  }
  const idle = {
    kind: 'revolute',
    drive: null,
    velocity: 0,
    command: 0,
    shaftRate: 0,
    encoder: 0,
    limit: 0,
  } as const
  const rest = { n2: at('n2'), n3: at('n3'), n5: at('n5') }
  const q = [0.7, 0.12]
  const moved = displacements(d.physics, q)
  const expected = (v: Vector3, k: 0 | 1) => {
    const t = moved[k]
    if (!t) throw Error('missing displacement')
    const r = rotate(t.rotation, point(v))
    return renderPoint([r[0] + t.position[0], r[1] + t.position[1], r[2] + t.position[2]])
  }
  const joints = q.map((position, i) => ({ ...idle, id: d.physics?.links[i]?.id ?? '', position }))
  a.animate([0, 0, 0, 0], joints)
  expect(at('n2').distanceTo(expected(rest.n2, 0))).toBeLessThan(1e-7)
  expect(at('n3').distanceTo(expected(rest.n3, 1))).toBeLessThan(1e-7)
  expect(at('n5').distanceTo(rest.n5)).toBeLessThan(1e-9)
  expect(at('n2').distanceTo(rest.n2)).toBeGreaterThan(0.01)
  a.animate([0, 0, 0, 0])
  for (const [id, v] of Object.entries(rest)) expect(at(id).distanceTo(v)).toBeLessThan(1e-9)
})
import { setBuild } from './builder'
it('returns parts to the body when their joint is deleted', () => {
  const doc = example()
  const physics = { ...defaults(starter), links: [mechanism('arm'), mechanism('roller')] }
  setBuild({
    doc: { ...doc, physics, edits: { ...doc.edits, n3: { link: 'arm', alias: 'Spine' } } },
  })
  edit({ physics: { ...physics, links: [mechanism('roller')] } })
  expect(current().doc.edits.n3).toEqual({ alias: 'Spine' })
  expect(current().doc.edits.n1).toEqual({ role: 'chassis' })
})
