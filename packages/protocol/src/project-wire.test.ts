import { expect, it } from 'vitest'
import { definition, Simulation } from '@twin/core'
import { bindings, buttons, catalog, Fields } from './project-wire.ts'

it('requires a complete, bounded project catalog and a coherent terminal batch', () => {
  const digest = 'a'.repeat(64)
  const row = 'labs.Driver iterative TeleOp 0 RA== - - -'
  expect(catalog(new Fields(`${digest} 1 ${row}`)).modes[0]?.label).toBe('D')
  for (const frame of [`${digest} 513`, `${digest} 1`, `${digest} 0 ${row}`, `bad 1 ${row}`])
    expect(() => catalog(new Fields(frame))).toThrow()
  const device = bindings(definition('test'), new Simulation())
  const batch = 'ok stopped 0 BRAKE 0 FLOAT 0 BRAKE 0 BRAKE 1 YQ== Yg== -'
  expect(device.packet(new Fields(batch)).telemetry).toEqual([{ caption: 'a', value: 'b' }])
  for (const frame of [
    batch.replace('0 BRAKE', '1 BRAKE'),
    batch.replace('FLOAT', 'NONE'),
    batch.replace('1 YQ==', '257 YQ=='),
    batch.replace('Yg==', '???'),
    batch.replace('0 FLOAT', 'NaN FLOAT'),
    `${batch} extra`,
  ])
    expect(() => device.packet(new Fields(frame))).toThrow()
})

it('keeps pad IDs distinct, clears disconnected inputs and rearms a replacement at neutral', () => {
  const device = bindings(definition('test'), new Simulation())
  const full = { id: 1, leftX: -1, leftY: 1, rightX: 0.2, rightY: -0.1, rightTrigger: 1, buttons }
  expect(device.snapshot([full, null]).slice(-16, -8)).toEqual([1, -1, 1, 0.2, -0.1, 0, 1, 16383])
  const neutral = [-1, 0, 0, 0, 0, 0, 0, 0]
  expect(device.snapshot([{ ...full, id: 2 }, null]).slice(-16, -8)).toEqual(neutral)
  expect(device.snapshot([{ id: 2 }, null]).at(-16)).toBe(2)
  expect(device.snapshot([null, null]).slice(-16, -8)).toEqual(neutral)
  expect(device.snapshot([full, null]).slice(-16, -8)).toEqual(neutral)
  expect(() => device.snapshot([full, full])).toThrow(/distinct/)
  expect(() => device.snapshot([null, { id: 0, leftTrigger: -0.1 }])).toThrow(/axes/)
})
