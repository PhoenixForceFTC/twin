import type { Simulation } from './index.ts'
import { ids } from './config.ts'
import { simulationConfig, validateDefinition, type RobotDefinition } from './definition.ts'

export interface Requirement {
  name: string
  type: string
}
export interface Device extends Requirement {
  id: string
  operations: string[]
  status: 'mapped' | 'unavailable'
}
export interface Diagnostic extends Requirement {
  code: 'missing' | 'incompatible' | 'unavailable' | 'unsupported' | 'invalid'
  actual?: string
  message: string
}
const capabilities: Record<string, string[]> = {
  DcMotorEx: ['power', 'direction', 'ticks', 'velocity', 'mode', 'zeroPower'],
  IMU: ['yaw', 'resetYaw', 'yawRate'],
  DistanceSensor: ['distance'],
  TouchSensor: ['pressed', 'value'],
  Servo: ['position', 'direction', 'scaleRange', 'pwmRange'],
}
export function hardwareRegistry(definition: RobotDefinition, sim: Simulation): Device[] {
  const doc = validateDefinition(definition)
  const config = simulationConfig(doc)
  if (
    ids.some(
      (id) =>
        config.motors[id].name !== sim.size.motors[id].name ||
        config.motors[id].direction !== sim.size.motors[id].direction,
    )
  )
    throw Error('Drive slots differ from the live robot')
  const devices: Device[] = []
  function add(id: string, name: string, type: string, available: boolean) {
    const operations = available ? capabilities[type] : undefined
    devices.push({
      id,
      name,
      type,
      operations: operations?.slice() ?? [],
      status: operations ? 'mapped' : 'unavailable',
    })
  }
  for (const id of ids)
    add(`motor:${doc.wheels[id].motor}`, config.motors[id].name, 'DcMotorEx', true)
  add('imu', 'imu', 'IMU', true)
  const { joints, sensors } = sim.hardware
  for (const j of doc.physics?.links ?? []) {
    const live = joints.find((x) => x.id === j.id)
    if (j.kind === 'fixed') continue
    add(
      `joint:${j.id}`,
      j.name,
      j.drive === 'servo' ? 'Servo' : 'DcMotor',
      live?.kind === j.kind && live.drive === j.drive,
    )
  }
  for (const s of doc.physics?.probes ?? [])
    add(
      `probe:${s.id}`,
      s.name,
      s.kind === 'distance' ? 'DistanceSensor' : 'TouchSensor',
      sensors.some((x) => x.id === s.id && x.kind === s.kind),
    )
  for (const a of doc.attachments) add(`mount:${a.id}`, a.name, a.kind, false)
  return devices
}
export function validateMappings(
  doc: RobotDefinition,
  sim: Simulation,
  requirements: Requirement[],
) {
  let devices: Device[] = []
  const diagnostics: Diagnostic[] = []
  try {
    devices = hardwareRegistry(doc, sim)
  } catch (e) {
    diagnostics.push({ name: '', type: 'RobotDefinition', code: 'invalid', message: String(e) })
    return { devices, diagnostics }
  }
  for (const { type, name } of requirements) {
    const actual = devices.find((d) => d.name === name)
    const expected = ['DcMotorSimple', 'DcMotor'].includes(type) ? 'DcMotorEx' : type
    const code = !Object.hasOwn(capabilities, expected)
      ? 'unsupported'
      : !actual
        ? 'missing'
        : actual.status === 'unavailable'
          ? 'unavailable'
          : actual.type !== expected
            ? 'incompatible'
            : null
    if (code)
      diagnostics.push({
        code,
        name,
        type,
        actual: actual?.type,
        message: `${name} requires ${type} · ${code}${actual ? ` (${actual.type})` : ''}`,
      })
  }
  return { devices, diagnostics }
}
