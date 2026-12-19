import {
  parameter,
  provisional,
  type Rocker,
  type Vector,
  axisRotation,
  plus,
  rotate,
} from '@twin/core'

const inch = 0.0254
const arena = (n: number) =>
  parameter(n * inch, 'm', 'FIRST ARENA Figs 9-8–14', 'TU06', 'SPECIFIED')
const cad = (n: number) => parameter(n, 'm', 'FIRST field STEP (metres)', '26-27.2', 'DERIVED')
const check = (n: number, t: number) =>
  parameter(n * inch, 'm', 'FIRST Checklist §1', '26-27.3', 'SPECIFIED', t * inch)
const ball = (sku: string, d: number, m: number) => ({
  diameter: parameter(d * inch, 'm', `AndyMark ${sku}`, '2026-12-18', 'SPECIFIED'),
  mass: parameter(m * 0.45359237, 'kg', `AndyMark ${sku} lb × 0.45359237`, '2026-12-18', 'DERIVED'),
})
export const season = {
  revision: '1.3.0',
  POLLEN: ball('am-5851', 2.8, 0.055),
  NECTAR: ball('am-5852', 3.6, 0.091),
  half: cad(1.7951196),
  wall: cad(0.295757),
  tilePitch: cad(0.596952),
  gardenX: cad(1.7595596),
  pitch: cad(0.073406),
  gardenWidth: cad(0.576377),
  gardenCenterX: cad(1.4923781),
  gardenCenterY: cad(1.7551665),
  gardenDepth: parameter(2 * inch, 'm', 'FIRST Checklist §3.8', '26-27.3', 'SPECIFIED'),
  loadingWidth: parameter(
    11 * inch,
    'm',
    'FIRST Checklist §3.4',
    '26-27.3',
    'SPECIFIED',
    0.125 * inch,
  ),
  loadingOffset: cad(0.8954251),
  loadingLength: cad(0.576377),
  flower: {
    near: cad(1.728216),
    offset: cad(0.5941695),
    height: check(21.5, 0.25),
    top: arena(4),
    backstop: arena(1.25),
    bottom: arena(2.79),
    base: arena(0.4),
    span: parameter(17.5 * inch, 'm', 'FIRST Mitigation §4', '26-27.2', 'SPECIFIED', 0.125 * inch),
    pipeDiameter: cad(0.02667),
    pipeOffset: cad(0.043815),
    postOffset: provisional(0.053, 'm'),
    postAngle: provisional(0.61, 'rad'),
    postDiameter: provisional(0.018, 'm'),
    middleRadius: cad(0.04296),
    outer: cad(0.06095),
    topThickness: cad(0.02921),
    middleThickness: cad(0.03429),
  },
  hive: {
    pivot: arena(43.95),
    spacing: arena(25.5),
    lip: check(53.5, 0.5),
    width: arena(20),
    depth: arena(12.04),
    span: arena(42.91),
    shoulder: arena(7.61),
    peak: arena(14),
    tilt: parameter(Math.PI / 6, 'rad', 'FIRST ARENA Fig 9-10', 'TU06', 'SPECIFIED'),
    frameWidth: arena(49.46),
    frameDepth: arena(38.95),
    footX: cad(0.57785),
    nectarPitch: cad(0.091948),
    footThickness: provisional(0.004, 'm'),
    boltX: cad(0.60325),
    boltY: cad(0.419894),
    legWidth: provisional(0.035, 'm'),
    topX: cad(0.32347),
    topY: cad(0.012852),
    topZ: cad(1.04355),
    boltZ: provisional(0.024, 'm'),
    floor: cad(-0.0373),
    back: cad(0.23974),
    panel: provisional(0.004, 'm'),
    beamWidth: provisional(0.044, 'm'),
    beamHeight: provisional(0.04, 'm'),
    movingMass: provisional(2, 'kg'),
    centerHeight: provisional(0.046, 'm'),
    radiusOfGyration: provisional(0.33, 'm'),
    crossbarLength: cad(0.6096),
    crossbarZ: cad(1.0528224),
    framePanelWidth: cad(0.76605),
    framePanelHeight: cad(0.1651),
    framePanelThickness: cad(0.003175),
    framePanelY: cad(0.074066),
    framePanelZ: cad(0.940976),
    framePanelTilt: parameter(
      (24 * Math.PI) / 180,
      'rad',
      'FIRST STEP am-5877',
      '26-27.2',
      'DERIVED',
    ),
    tubeSide: cad(0.0254),
    tubeStart: cad(0.119543),
    tubeEnd: cad(0.547533),
    ballastArm: cad(0.51324),
    ballastHeight: cad(-0.05618),
    ballast: provisional(0, 'kg'),
    resistance: provisional(0.06, 'N m s/rad'),
    stroke: provisional(0.1, 'rad'),
    damping: provisional(4, 'N m s/rad'),
  },
}
const h = season.hive
export const mouth = h.span.value / 2
export function hive(
  sign: number,
  color: string,
  front = h.ballast.value,
  rear = h.ballast.value,
): Rocker {
  const id = sign > 0 ? 'hive-red' : 'hive-blue'
  const parts: Rocker['parts'] = []
  function add(label: string, size: Vector, position: Vector, angle = 0) {
    parts.push({ id: `${id}-${label}`, color, size, position, rotation: [0, angle, 0] })
  }
  const z = h.floor.value,
    w = h.width.value,
    s = h.shoulder.value,
    p = h.peak.value,
    t = h.panel.value
  const depth = mouth - h.back.value
  for (const end of [-1, 1]) {
    const y = end * (mouth - depth / 2),
      key = end === 1 ? 'near' : 'far'
    add(
      `${key}-rail`,
      [h.tubeSide.value, h.tubeEnd.value - h.tubeStart.value, h.tubeSide.value],
      [0, (end * (h.tubeEnd.value + h.tubeStart.value)) / 2, h.ballastHeight.value],
    )
    add(`${key}-floor`, [w, depth, t], [0, y, z - t / 2])
    add(`${key}-back`, [w, t, s], [0, end * (h.back.value - t / 2), z + s / 2])
    // Stepped gable on the back skin, entirely behind the playable volume.
    for (let k = 0; k < 4; k++)
      add(
        `${key}-gable${k}`,
        [w * (1 - (k + 0.5) / 4), t, (p - s) / 4],
        [0, end * (h.back.value - t / 2), z + s + ((k + 0.5) * (p - s)) / 4],
      )
    for (const side of [-1, 1]) {
      add(`${key}-side${side}`, [t, depth, s], [(side * (w + t)) / 2, y, z + s / 2])
      add(
        `${key}-roof${side}`,
        [Math.hypot(w / 2, p - s), depth, t],
        [(side * w) / 4, y, z + (s + p + t) / 2],
        side * Math.atan2(p - s, w / 2),
      )
    }
  }
  add('beam', [h.beamWidth.value, 2 * h.tubeStart.value, h.beamHeight.value], [0, 0, 0])
  // Equivalent symmetric structure plus point ballast on each end. Apply
  // parallel-axis shifts to the principal moment about the free axis.
  const m = h.movingMass.value,
    a = h.ballastArm.value,
    b = h.ballastHeight.value
  const mass = m + front + rear,
    cy = ((front - rear) * a) / mass,
    cz = (m * h.centerHeight.value + (front + rear) * b) / mass
  const ix =
    m * (h.radiusOfGyration.value ** 2 + h.centerHeight.value ** 2) +
    (front + rear) * (a * a + b * b) -
    mass * (cy * cy + cz * cz)
  return {
    id,
    pivot: [(sign * h.spacing.value) / 2, 0, h.pivot.value],
    initial: sign * h.tilt.value,
    limit: h.tilt.value,
    mass,
    center: [0, cy, cz],
    inertia: [ix, ix, ix],
    resistance: h.resistance.value,
    stroke: h.stroke.value,
    damping: h.damping.value,
    parts,
  }
}
export function toWorld(r: Rocker, local: Vector) {
  return plus(r.pivot, rotate(axisRotation([1, 0, 0], r.initial), local))
}
export function flowers() {
  const a = season.flower.near.value,
    b = season.flower.offset.value
  return [1, -1].flatMap((sign) =>
    [true, false].map((side) => ({
      id: `flower-${sign > 0 ? 'red' : 'blue'}${side ? '-side' : '-end'}`,
      x: sign * (side ? a : b),
      y: sign * (side ? b : -a),
      angle: Math.atan2(side ? 0 : -sign, side ? sign : 0),
    })),
  )
}
