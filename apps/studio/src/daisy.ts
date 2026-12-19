import {
  type Simulation,
  type State,
  parameter,
  validateDefinition,
  type RollerFeed,
  type RobotDefinition,
  type ColliderSpec,
  type Vector,
  type Link,
} from '@twin/core'

export const daisyDigest = '833cf6b62da637171dfb85c04db0234d126aad7fbd356057f433ee9b9365d1af'
const estimate = (v: number, u: string) =>
  parameter(v, u, 'DAISY profile / reduced solids', 'FORM 1', 'ESTIMATED')
export const form = {
  centerY: parameter(33.2635, 'mm', 'V1 front and rear planes', 'F0', 'DERIVED'),
  chassis: estimate(12, 'kg'),
  turret: estimate(1.2, 'kg'),
  intake: estimate(0.3, 'kg'),
  descorer: estimate(0.2, 'kg'),
  centerZ: estimate(0.175, 'm'),
  stow: estimate(2.48, 'rad'),
}
const mm = (x: number, y: number, z: number): Vector => [x / 1000, y / 1000, z / 1000]
export const station = (x: number, y: number, z: number) => mm(x, y - form.centerY.value, z)

// Dimensions below are full spans in the F0 registration, before the single frame change.
export function daisySolids() {
  const solids: ColliderSpec[] = []
  function add(
    id: string,
    x: number,
    y: number,
    z: number,
    w: number,
    l: number,
    h: number,
    parent = 'chassis',
    roller = false,
    angle = 0,
  ) {
    const position =
      parent === 'chassis'
        ? station(x, y, z)
        : parent === 'turret'
          ? mm(x, y - 108, z - 294)
          : mm(x + 1, y - 315.5, z - 31)
    solids.push({
      id,
      parent,
      position,
      shape: roller ? 'cylinder' : 'box',
      size: roller ? mm(l, l, w) : mm(w, l, h),
      rotation: roller ? [0, Math.PI / 2, 0] : [angle, 0, 0],
      sensor: false,
      filter: 'all',
      friction: 0.38,
      restitution: 0,
    })
  }
  add('rear-n1519', 0, -180.175, 121, 300, 10, 226)
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'L' : 'R'
    add(`${side}-sill`, 155.35 * s, 0, 18, 10, 363, 20)
    add(`${side}-plate`, 145 * s, 0, 121, 10, 363, 226)
    add(`${side}-inner`, 77 * s, 0, 105, 10, 363, 194)
    add(`${side}-number`, 154 * s, 0, 143, 10, 230, 110)
    for (const f of [-1, 1])
      add((f > 0 ? 'F' : 'R') + side, 124.175 * s, 126 * f, 52, 35, 104, 104, 'chassis', true)
    add(`${side}-intakeCover`, 111 * s, 216.85, 129, 78, 69.7, 12)
    add(`${side}-deck`, 100 * s, 62, 233, 100, 240, 10)
    add(`${side}-cheek`, 54 * s, 54, 301, 10, 140, 96, 'turret')
    add(`${side}-arm`, s < 0 ? -158.5 : 156.85, 277, 94, 10, 178, 14, 'descorer', false, -0.82)
  }
  add('battery-n1433', 111, -111, 162, 56, 140, 54)
  add('guide-n832', -28, 123, 15, 10, 100, 10, 'chassis', false, -0.12)
  add('driveMotors', 0, 0, 33, 142, 76, 36)
  add('intakeMotor', 30, 218, 146, 130, 34, 36)
  add('webcam-n708', -16, 227, 189, 70, 26, 30)
  add('transfer-n1046', 0, 166, 95, 32, 32, 32, 'chassis', true)
  add('transfer-n1049', 0, 128, 101, 32, 32, 32, 'chassis', true)
  add('transfer-n1163', 0, -13, 185, 32, 32, 32, 'chassis', true)
  add('camera-n272', 0, 164, 333, 70, 40, 40, 'turret')
  add('transferCore-n1055', 0, 80, 148, 144, 10, 10, 'chassis', true)
  add('guide-n831', 28, 123, 15, 10, 100, 10, 'chassis', false, -0.12)
  return solids
}
export function daisyLinks(): Link[] {
  const base = {
    parent: 'chassis',
    kind: 'revolute',
    drive: 'servo',
    ratio: 1,
    ticks: 28,
    direction: 1,
    brake: true,
    continuous: false,
    roller: false,
    speed: 3,
    effort: 4,
    initial: 0,
    target: 0.5,
  } as const
  return [
    {
      ...base,
      id: 'turret',
      name: 'turret',
      anchor: station(0, 55, 238),
      axis: [0, 0, 1],
      childAnchor: mm(0, -53, -56),
      min: -Math.PI / 2,
      max: Math.PI / 2,
      effort: 6,
      mass: form.turret.value,
      roller: true,
      size: mm(56, 72, 72),
    },
    {
      ...base,
      id: 'intake',
      name: 'intake',
      drive: 'motor',
      anchor: station(0, 218, 92),
      axis: [1, 0, 0],
      childAnchor: mm(0, 0, 0),
      min: -0.4,
      max: 1.45,
      continuous: true,
      target: 0,
      speed: 16,
      effort: 0.9,
      mass: form.intake.value,
      roller: true,
      size: mm(284, 40, 40),
    },
    {
      ...base,
      id: 'descorer',
      name: 'descorer',
      anchor: station(0, 216, 159),
      axis: [1, 0, 0],
      childAnchor: mm(1, -99.5, 128),
      min: 0,
      max: form.stow.value,
      initial: form.stow.value,
      target: 1,
      mass: form.descorer.value,
      size: mm(312, 71, 20),
    },
  ]
}
export const envelope = { width: 0.328, length: 0.436877, height: 0.35524, track: 0.24835 }
export function reconstruct(source: RobotDefinition) {
  const d = structuredClone(source)
  if (d.asset?.id !== daisyDigest || !d.physics) throw Error('Expected F0 DAISY')
  d.config = { ...d.config, name: 'DAISY FORM', ...envelope, mass: form.chassis.value }
  d.alignment.position[1] -= form.centerY.value / 1000
  for (const wheel of Object.values(d.wheels))
    if (wheel.pivot) wheel.pivot[1] -= form.centerY.value / 1000
  d.edits.n348 = { hidden: true, alias: 'Reference POLLEN' }
  d.physics = {
    ...d.physics,
    center: [0, 0, form.centerZ.value],
    colliders: daisySolids(),
    links: activeLinks(),
    rollers: daisyFeed(),
  }
  d.calibration = {
    source: 'estimate',
    notes: 'FORM 1. Chassis only. Link masses separate. COM and inertia pending F5.',
    values: { mass: d.config.mass },
  }
  d.attachments = [
    {
      id: 'pinpoint',
      name: 'pinpoint',
      kind: 'sensor',
      model: 'F0 pose datum',
      position: station(0, 0, 0),
    },
    {
      id: 'n1272',
      name: 'distance_sensor',
      kind: 'sensor',
      model: '3124 board',
      position: station(68, 156, 48),
    },
    {
      id: 'n708',
      name: 'webcam_1',
      kind: 'sensor',
      model: 'C270 enclosure',
      position: station(-16, 227, 189),
    },
    {
      id: 'n272',
      name: 'limelight',
      kind: 'sensor',
      model: 'Turret zero enclosure',
      position: station(0, 164, 333),
    },
    {
      id: 'n349',
      name: 'turret_motor',
      kind: 'mechanism',
      model: 'Flywheel axis +X at turret zero',
      position: station(0, 108, 294),
    },
    {
      id: 'n348',
      name: 'throat',
      kind: 'mechanism',
      model: 'CAD POLLEN center',
      position: station(0, 55, 234),
    },
    {
      id: 'n746',
      name: 'intake_motor',
      kind: 'mechanism',
      model: 'Intake shaft +X',
      position: station(0, 218, 92),
    },
  ]
  return validateDefinition(d)
}

const rad = Math.PI / 180
const yawRatio = (108 / 20) * (25 / 122)
const yawSpan = 355 * rad * yawRatio
const yawCounts = (8192 * 122) / 40
const rpm = (2 * Math.PI) / 60
const specified = (v: number, u: string) =>
  parameter(v, u, 'TeamCode subsystems / 6 V injector', 'f500ad2', 'SPECIFIED')
const derived = (v: number, u: string) =>
  parameter(v, u, 'FORM axes and V1 gearing', 'F3', 'DERIVED')
const provisional = (v: number, u: string) =>
  parameter(v, u, 'Reduced contact model, pending F5', 'F3', 'ESTIMATED')
export const actuate = {
  intake: derived((1620 * rpm * 10) / 8, 'rad/s'),
  yaw: derived(yawSpan / 2 - 2 * rad, 'rad'),
  maxPlus: specified((60 * rad) / 0.115, 'rad/s'),
  gateTime: derived((0.09 * 100) / 60, 's'),
  wheel: parameter(4700 * rpm, 'rad/s', 'ShooterSpeed reported at 14.05 V', 'f500ad2', 'MEASURED'),
  intakeTorque: provisional(0.22, 'N m'),
  yawCounts: derived(yawCounts, 'ticks/rev'),
  reduction: derived(28 / 20, 'motor rev / wheel rev'),
  rubber: derived(0.024, 'm'),
  stageRadius: derived(0.016, 'm'),
  aperture: derived(0.134, 'm'),
  slideLimit: specified(700 * rad, 'rad'),
  radius: derived(0.036, 'm'),
  inertia: provisional(0.00016, 'kg m²'),
  torque: provisional(0.22, 'N m'),
  coast: provisional(2, 's'),
  slip: provisional(0.44, '1'),
  efficiency: provisional(0.65, '1'),
  spin: provisional(0.55, '1'),
  elevation: derived(Math.atan2(138, 68), 'rad'),
  stageRate: provisional(5800 * rpm, 'rad/s motor'),
  stageRatio: provisional(5, 'motor rev / roller rev'),
  stageTorque: provisional(0.6, 'N m'),
  stageInertia: provisional(0.00028, 'kg m²'),
  traction: provisional(0.62, '1'),
  gateAt: provisional(0.33, 'm'),
  pitch: provisional(0.079, 'm'),
  handoff: provisional(0.083, 'm'),
  sensorRange: provisional(0.1, 'm'),
}
export function activeLinks() {
  const links = daisyLinks(),
    a = actuate
  for (const j of links) {
    if (j.id === 'intake') {
      j.direction = -1
      j.speed = a.intake.value
      j.effort = a.intakeTorque.value
      j.ratio = 8 / 10
    }
    if (j.id === 'turret') {
      j.initial = Math.PI / 2
      j.min = j.initial - a.yaw.value
      j.max = j.initial + a.yaw.value
      j.speed = a.maxPlus.value * yawRatio
    }
    if (j.id === 'descorer') j.speed = (a.maxPlus.value * form.stow.value) / (120 * rad)
  }
  return links
}
export function daisyFeed(): RollerFeed {
  const a = actuate
  return {
    version: 1,
    intake: 'intake',
    turret: 'turret',
    path: [
      station(0, 255, 35.56),
      station(0, 207, 35.56),
      station(0, 180, 41),
      station(0, 130, 47),
      station(0, 100, 54),
      station(0, 77, 66),
      station(0, 55, 88),
      station(0, 37, 148),
      station(0, 46, 185),
      station(0, 55, 234),
    ],
    gateAt: a.gateAt.value,
    handoff: a.handoff.value,
    pitch: a.pitch.value,
    capacity: 4,
    pieceKind: 'POLLEN',
    diameter: 0.07112,
    aperture: a.aperture.value,
    rubber: a.rubber.value,
    sensor: station(68, 156, 48),
    sensorRange: a.sensorRange.value,
    wheelRadius: a.radius.value,
    reduction: a.reduction.value,
    maxRate: a.wheel.value,
    inertia: a.inertia.value,
    torque: a.torque.value,
    coast: a.coast.value,
    slip: a.slip.value,
    efficiency: a.efficiency.value,
    spin: a.spin.value,
    elevation: a.elevation.value,
    hoodRange: 30 * rad,
    hoodRate: a.maxPlus.value / 2,
    gateTime: a.gateTime.value,
    stageRatio: a.stageRatio.value,
    stageRate: a.stageRate.value / a.stageRatio.value,
    stageInertia: a.stageInertia.value,
    stageTorque: a.stageTorque.value,
    stageRadius: a.stageRadius.value,
    traction: a.traction.value,
    ticks: 28,
    yawCounts: a.yawCounts.value,
    slideLimit: a.slideLimit.value,
    slideRate: a.maxPlus.value,
  }
}

// Node bindings apply only to the private, trimmed derivative. Axle centers
// are still expressed in the same chassis frame as the rigid displacements.
export const formDigest = '82d3d53ae8d1a9bb2b10be67fdcc58d26a4801a10820ca37accbf21f839a2386'
export const rotorBindings = [
  { ids: [349, 365, 367], center: station(0, 108, 294), shaft: 'wheel', sign: -1 },
  { ids: [1045, 1068, 1071], center: station(0, 166, 95), shaft: 'transfer', sign: -1 },
  { ids: [1048, 1060, 1063], center: station(0, 128, 101), shaft: 'transfer', sign: -1 },
  { ids: [1051, 1074, 1077], center: station(0, 92, 112), shaft: 'transfer', sign: -1 },
  { ids: [1054, 1080, 1083], center: station(0, 80, 148), shaft: 'transfer', sign: -1 },
  { ids: [1057, 1086, 1089], center: station(0, 90, 185), shaft: 'transfer', sign: -1 },
  { ids: [1162, 1167], center: station(0, -13, 185), shaft: 'transfer', sign: 1 },
] as const

// F4 boundary, after FTC logical directions. One complete frame per tick.
// Java retains its feed interlocks, yaw branch choice and shooter control.
export interface DaisyDemands {
  intake_motor: number
  transfer_motor_1: number
  transfer_motor_2: number
  turret_motor: number
  turret_servo_1: number
  turret_servo_2: number
  turret_pitch: number
  gate_servo: number
  depollinator: number
  slide_servo: number
}
export function driveDaisy(sim: Simulation, d: DaisyDemands) {
  const motors = [d.intake_motor, d.transfer_motor_1, d.turret_motor, d.slide_servo]
  const servos = [d.turret_servo_1, d.turret_pitch, d.gate_servo, d.depollinator]
  if (
    !sim.state.physics?.rollers ||
    !['turret', 'intake', 'descorer'].every((id) =>
      sim.state.physics?.joints.some((j) => j.id === id && j.kind !== 'fixed'),
    ) ||
    !motors.every((x) => Number.isFinite(x) && Math.abs(x) <= 1) ||
    !servos.every((x) => Number.isFinite(x) && x >= 0 && x <= 1) ||
    d.transfer_motor_1 !== d.transfer_motor_2 ||
    d.turret_servo_1 !== d.turret_servo_2
  )
    throw RangeError('Expected a complete DAISY frame with locked transfer and yaw pairs')
  const demands = {
    intake: d.intake_motor,
    transfer: d.transfer_motor_1,
    flywheel: d.turret_motor,
    turret: 0.5 + ((0.5 - d.turret_servo_1) * yawSpan) / (2 * actuate.yaw.value),
    hood: ((d.turret_pitch - 0.5) * 355 - 42) / 60,
    gate: ((0.5 - d.gate_servo) * 355) / 100,
    descorer: (150 - d.depollinator * 355) / 120,
    slide: d.slide_servo,
  }
  for (const [id, value] of Object.entries(demands)) sim.setActuator(id, value)
}
export function readDaisy(state: State) {
  const r = state.physics?.rollers
  const yaw = state.physics?.joints.find((j) => j.id === 'turret')
  const arm = state.physics?.joints.find((j) => j.id === 'descorer')
  if (!r || !yaw || !arm) throw Error('Missing DAISY mechanisms')
  const yawPosition = 0.5 - (yaw.position - Math.PI / 2) / yawSpan
  return {
    tick: state.tick,
    intake_motor: {
      ticks: r.yawTicks,
      ticksPerSecond: (yaw.velocity * yawCounts) / (2 * Math.PI),
    },
    transfer_motor_1: { ticks: r.transfer.ticks, ticksPerSecond: r.transfer.ticksPerSecond },
    turret_motor: { ticks: r.wheel.ticks, ticksPerSecond: r.wheel.ticksPerSecond },
    distance_sensor: r.detected,
    slide_encoder: 3.3 * r.analogTurns,
    limits: {
      slideDown: r.slide === 0,
      slideUp: r.slide >= actuate.slideLimit.value,
      turret: yaw.limit,
      descorer: arm.limit,
    },
    // Simulated physical travel in logical coordinates. FTC Servo.getPosition
    // should echo the retained demand separately.
    positions: {
      turret_servo_1: yawPosition,
      turret_servo_2: yawPosition,
      turret_pitch: 0.5 + (42 + (2 * r.hood) / rad) / 355,
      gate_servo: 0.5 - (r.gate * 100) / 355,
      depollinator: (150 - (120 * arm.position) / form.stow.value) / 355,
    },
  }
}
