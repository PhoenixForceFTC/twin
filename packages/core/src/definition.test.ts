import { expect, it } from 'vitest'
import { starter, migrate, simulationConfig, validateDefinition, definition } from './index.ts'
it('migrates v1 without changing simulation settings', () => {
  const d = migrate(starter, 'robot')
  expect(simulationConfig(migrate(JSON.parse(JSON.stringify(d)), 'other'))).toEqual(starter)
  expect(d.id).toBe('robot')
  expect(() => migrate({ ...starter, version: 3 }, 'x')).toThrow()
})
it('rejects missing assets, duplicate hardware and zero axes', () => {
  const d = definition('robot')
  d.edits.n0 = { role: 'fl' }
  expect(() => validateDefinition(d)).toThrow(/missing/)
  d.edits = {}
  d.attachments.push({ id: 'a', name: 'frontLeft', position: [0, 0, 0], kind: 'sensor', model: '' })
  expect(() => validateDefinition(d)).toThrow(/unique/)
  d.attachments = []
  d.wheels.fl.axis = [0, 0, 0]
  expect(() => validateDefinition(d)).toThrow(/axis/)
})

import { defaults, displacements, mechanism, rotate } from './index.ts'
it('moves joint bodies from position zero through parent joints', () => {
  const p = defaults(starter)
  const arm = { ...mechanism('arm'), axis: [0, 0, 1] as [number, number, number] }
  const slide = {
    ...mechanism('slide', 'slide'),
    parent: 'arm',
    anchor: [0, 0.1, 0] as [number, number, number],
  }
  p.links = [arm, slide]
  const [a, b] = displacements(p, [Math.PI / 2, 0.2])
  if (!a || !b) throw Error('missing displacement')
  // A point on the arm axis stays put. A point 1 m along +X swings to +Y.
  const apply = (d: typeof a, v: [number, number, number]) => {
    const r = rotate(d.rotation, v)
    return [r[0] + d.position[0], r[1] + d.position[1], r[2] + d.position[2]]
  }
  expect(apply(a, arm.anchor)).toEqual(arm.anchor.map((x) => expect.closeTo(x, 9)))
  const swung = apply(a, [arm.anchor[0] + 1, arm.anchor[1], arm.anchor[2]])
  expect(swung).toEqual(
    [arm.anchor[0], arm.anchor[1] + 1, arm.anchor[2]].map((x) => expect.closeTo(x, 9)),
  )
  // The slide follows the arm, then extends 0.2 m along its own +Y, which now points to -X.
  const tip = apply(b, [arm.anchor[0] + 1, arm.anchor[1], arm.anchor[2]])
  expect(tip).toEqual(
    [arm.anchor[0] - 0.2, arm.anchor[1] + 1, arm.anchor[2]].map((x) => expect.closeTo(x, 9)),
  )
  expect(displacements(p, [0, 0]).flatMap((d) => [...d.position, ...d.rotation])).toEqual(
    [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1].map((x) => expect.closeTo(x, 12)),
  )
})
it('binds parts to existing joints outside wheels', () => {
  const d = definition('bound')
  d.asset = {
    id: 'a'.repeat(64),
    name: 'bench.glb',
    source: '',
    license: '',
    nodes: [
      { id: 'n0', parent: null, label: 'root', mesh: false },
      { id: 'n1', parent: 'n0', label: 'turret', mesh: true },
      { id: 'n2', parent: 'n1', label: 'hood', mesh: true },
      { id: 'n3', parent: 'n0', label: 'wheel', mesh: true },
    ],
  }
  d.physics = {
    ...defaults(starter),
    links: [mechanism('arm'), { ...mechanism('fixed'), parent: 'arm' }],
  }
  d.edits = { n1: { link: 'arm' }, n2: { link: 'fixed' }, n3: { role: 'fl' } }
  expect(validateDefinition(d).edits.n2?.link).toBe('fixed')
  expect(() => validateDefinition({ ...d, edits: { n1: { link: 'lift' } } })).toThrow(/missing/)
  expect(() => validateDefinition({ ...d, physics: undefined })).toThrow(/missing/)
  expect(() => validateDefinition({ ...d, edits: { n1: { link: 'arm', role: 'fr' } } })).toThrow(
    /Wheels/,
  )
  expect(() =>
    validateDefinition({ ...d, edits: { n1: { link: 'arm' }, n2: { role: 'fr' } } }),
  ).toThrow(/Wheels/)
  expect(() =>
    validateDefinition({ ...d, edits: { n1: { role: 'fr' }, n2: { link: 'arm' } } }),
  ).toThrow(/wheel/)
})
