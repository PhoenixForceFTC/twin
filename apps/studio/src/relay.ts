import {
  definition,
  defaults,
  mechanism,
  setup,
  starter,
  type Simulation,
  type Link,
  type Transport,
} from '@twin/core'
import { biobuzz } from './courses.ts'
export function relayTransport(): Transport {
  return {
    version: 1,
    center: [0, 0.285, 0.05],
    yaw: 0,
    size: [0.2, 0.1, 0.1],
    intake: { joint: 'collector', direction: 1, threshold: 0.65 },
    feed: { joint: 'feeder', direction: 1, threshold: 0.7 },
    dwell: 0.05,
    capacity: 2,
    storage: [0, 0, 0.21],
    transfer: 0.32,
    feeding: 0.25,
    origin: [0, 0.23, 0.24],
    azimuth: 0,
    elevation: 0.35,
    speed: 2.5,
    mode: 'launch',
    calibration: 'estimated',
  }
}
export function relay() {
  const doc = definition('relay', { ...starter, name: 'Relay' })
  const gate = (id: string, x: number): Link => ({
    ...mechanism('arm', id),
    childAnchor: [0, 0, 0],
    anchor: [x, 0.08, 0.153],
    min: 0,
    max: 0.8,
    initial: 0,
    target: 0,
    size: [0.024, 0.16, 0.025],
    mass: 0.06,
  })
  doc.physics = {
    ...defaults(doc.config),
    links: [gate('collector', -0.14), gate('feeder', 0.14)],
    transport: relayTransport(),
  }
  return doc
}
export function trial() {
  const env = setup(biobuzz, starter)
  env.scenario = {
    ...env.scenario,
    id: 'relay',
    pose: { x: 1.34, y: -0.65, heading: 0 },
    pieces: 'loose',
    moves: [{ id: 'garden-red-4', x: 1.34, y: -0.17 }],
  }
  return env
}
// Same tick schedule as examples/relay. All movement comes from hardware demands.
export function driveRelay(sim: Simulation) {
  const i = sim.state.tick
  const power = i < 44 ? 0.29 : i >= 100 && i < 173 ? 0.5 : 0
  sim.setPowers([power, power, power, power])
  sim.setActuator('collector', i < 90 ? 1 : 0)
  sim.setActuator('feeder', i >= 230 && i < 290 ? 1 : 0)
}
