import { expect, it } from 'vitest'
import { filter, manual, readDevice } from './driver'
it('remaps deadzone endpoints and sign continuously', () => {
  expect(filter(0.1, 0.1)).toBe(0)
  expect(filter(-0.6, 0.2)).toBeCloseTo(-0.5)
  expect(filter(1, 0.1)).toBe(1)
})
it('maps standard axes, handles slow drive and rejects disconnected pads', () => {
  const device = {
    connected: true,
    id: 'test',
    index: 1,
    mapping: 'standard',
    axes: [0.6, -1, 0.2, 0],
    buttons: [],
  } as unknown as Gamepad
  const cmd = manual(new Set(), readDevice(device), 0.2, 0.5, true)
  expect(cmd.forward).toBeCloseTo(0.15)
  expect(cmd.left).toBeCloseTo(-0.075)
  expect(cmd.turn).toBe(0)
  expect(readDevice({ ...device, connected: false })).toBeNull()
  expect(manual(new Set(), readDevice({ ...device, mapping: '' }), 0.2, 1, false)).toEqual({
    forward: 0,
    left: 0,
    turn: 0,
  })
})
