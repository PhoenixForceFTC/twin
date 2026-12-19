import { it, expect } from 'vitest'
import {
  Simulation,
  definition,
  simulationConfig,
  defaults,
  starter,
  mechanism,
  validateMappings,
} from './index.ts'

it('derives persistent slot identities and rejects missing, incompatible or unavailable devices', () => {
  const doc = definition('test')
  doc.wheels.fl.motor = 'fr'
  doc.wheels.fr.motor = 'fl'
  doc.physics = defaults(starter)
  doc.physics.links = [mechanism('arm'), mechanism('slide')]
  const sim = new Simulation(simulationConfig(doc))
  const { devices, diagnostics } = validateMappings(JSON.parse(JSON.stringify(doc)), sim, [
    { name: 'frontRight', type: 'DcMotor' },
    { name: 'imu', type: 'Servo' },
    { name: 'absent', type: 'TouchSensor' },
    { name: 'arm', type: 'Servo' },
    { name: 'slide', type: 'DcMotor' },
    { name: 'camera', type: 'WebcamName' },
  ])
  expect(devices[0]).toMatchObject({ id: 'motor:fr', name: 'frontRight', status: 'mapped' })
  expect(diagnostics.map((d) => d.code)).toEqual([
    'incompatible',
    'missing',
    'unavailable',
    'unavailable',
    'unsupported',
  ])
  doc.physics.links[0] = { ...mechanism('arm'), name: 'frontRight' }
  expect(validateMappings(doc, sim, []).diagnostics[0]?.code).toBe('invalid')
  doc.physics.links = []
  doc.wheels.fl.motor = 'fl'
  expect(validateMappings(doc, sim, []).diagnostics[0]?.code).toBe('invalid')
})

it('coasts and brakes independently without changing the saved profile', () => {
  const sim = new Simulation()
  sim.setPowers([1, 1, 1, 1])
  sim.start()
  sim.advance(0.5)
  sim.setMotors([
    { name: 'frontLeft', power: 0, zeroPower: 'coast' },
    { name: 'frontRight', power: 0, zeroPower: 'brake' },
  ])
  const state = sim.step()
  expect(state.rates[0]).toBeGreaterThan(state.rates[1])
  expect(sim.size.zeroPower).toBe('brake')
  sim.neutralizeDrive()
  expect(sim.hardware.motors[0]?.zeroPower).toBe('brake')
})
