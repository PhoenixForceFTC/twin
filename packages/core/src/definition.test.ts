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
