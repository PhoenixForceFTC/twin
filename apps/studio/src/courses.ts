import {
  FIELD,
  matter,
  WALL_HEIGHT,
  prop,
  defaults,
  starter,
  validateField,
  type Entity,
  type Alliance,
  type FieldDefinition,
  type Vector,
  type Decoration,
  type Prop,
} from '@twin/core'

import { flowers, hive, season, toWorld } from './biobuzz.ts'
const common = {
  version: 1,
  revision: '1.0.0',
  frame: 'center-xRed-yForward-zUp-m-rad',
  tiles: 6,
  friction: matter.tileFriction.value,
  license: 'MIT · original TWIN primitives',
  side: FIELD,
  wallHeight: WALL_HEIGHT,
  season: 'Test',
  ruleset: 'none',
  source: '10100 Labs',
} as const

export const red = '#ed424b',
  blue = '#377aff'
function obstacle(o: Prop): Entity {
  return {
    ...o,
    role: 'optional',
    color: o.fixed ? '#848997' : o.shape === 'sphere' ? '#41c5ba' : '#edc364',
  }
}
function practice(id: string, name: string, objects: Prop[]): FieldDefinition {
  return validateField({
    ...common,
    id,
    name,
    limitations: 'Illustrative props only. Keeps your robot and any configured mechanisms.',
    zones: [],
    starts: [
      { id: 'center', x: 0, y: 0, heading: 0, wall: false, alliance: 'red' },
      { id: 'reverse', x: 0, y: 0, heading: Math.PI, wall: false, alliance: 'blue' },
    ],
    visuals: [],
    landmarks: objects.filter((o) => o.fixed).map((o) => o.id),
    entities: objects.map(obstacle),
  })
}
export const practiceFields = [
  practice('obstacles', 'Drivetrain test', defaults(starter).objects),
  practice('mechanisms', 'Mechanism bench', [
    prop('block', 'box', 0.13, 0.47),
    prop('ball', 'sphere', -0.14, 0.58),
  ]),
]

// FIRST 2026–27. See docs/ENVIRONMENTS.md for drawing references and approximations.
// CAD (X,Y,Z) -> TWIN (-X,Z,Y). Audience faces toward -Y.
const half = season.half.value
const h = season.hive,
  f = season.flower,
  pollenRadius = season.POLLEN.diameter.value / 2
const yellow = '#ffd332',
  steel = '#c3c9ce',
  dark = '#242731'
function competition(): FieldDefinition {
  const rockers = [hive(1, red), hive(-1, blue)]
  const entities: Entity[] = [],
    visuals: Decoration[] = [],
    zones: FieldDefinition['zones'] = [],
    starts: FieldDefinition['starts'] = []
  function draw(
    size: Vector,
    position: Vector,
    color: string,
    rotation: Vector = [0, 0, 0],
    asset: Decoration['asset'] = 'box',
  ) {
    visuals.push({ asset, size, position, color, rotation })
  }
  function solid(
    id: string,
    size: Vector,
    position: Vector,
    rotation: Vector = [0, 0, 0],
    shape: Prop['shape'] = 'box',
  ) {
    entities.push({
      ...prop(id, shape, 0, 0, true),
      size,
      position,
      rotation,
      role: 'structure',
      color: steel,
    })
  }
  function ball(
    id: string,
    position: Vector,
    role: Entity['role'],
    color = yellow,
    reserveFor?: Alliance | null,
  ) {
    const spec = color === yellow ? season.POLLEN : season.NECTAR
    const d = spec.diameter.value
    entities.push({
      ...prop(id, 'sphere', 0, 0, role === 'retained'),
      ...(reserveFor === undefined ? {} : { reserveFor }),
      mass: spec.mass.value,
      piece: {
        kind: color === yellow ? 'POLLEN' : 'NECTAR',
        alliance: color === yellow ? null : color === red ? 'red' : 'blue',
      },
      size: [d, d, d],
      position,
      color,
      role,
    })
  }
  for (let i = 0; i < 4; i++)
    ball(`preload-${i + 1}`, [0, (i - 1.5) * season.pitch.value, 0], 'right')
  const bar: Vector = [h.crossbarLength.value, h.tubeSide.value, h.tubeSide.value]
  solid('pivot', bar, [0, 0, h.crossbarZ.value])
  draw(bar, [0, 0, h.crossbarZ.value], yellow)
  for (const sign of [1, -1]) {
    const alliance = sign === 1 ? 'red' : 'blue',
      color = sign === 1 ? red : blue
    const shield: Vector = [
      h.framePanelWidth.value,
      h.framePanelThickness.value,
      h.framePanelHeight.value,
    ]
    const center: Vector = [0, sign * h.framePanelY.value, h.framePanelZ.value]
    const pitch: Vector = [sign * h.framePanelTilt.value, 0, 0]
    solid(`frame-panel-${sign}`, shield, center, pitch)
    draw(shield, center, yellow, pitch)
    // Tray and unassigned preloads remain outside the play surface.
    draw([0.195, 0.3, 0.018], [sign * 1.91, 0, -0.016], color)
    draw([0.085, 0.59, 0.006], [sign * 1.85547, -sign * 0.919734, -0.018], dark)
    for (let i = 0; i < 8; i++)
      ball(
        `reserve-${alliance}-${i + 1}`,
        [sign * 1.85547, -sign * (0.670814 + i * season.POLLEN.diameter.value), 0.020852],
        'retained',
        yellow,
        i < 4 ? alliance : null,
      )
    for (let i = 0; i < 5; i++)
      ball(
        `tray-${alliance}-${i + 1}`,
        [sign * (i % 2 ? 1.948434 : 1.868805), (i - 2) * 0.045974, sign > 0 ? 0.039176 : 0.046436],
        'retained',
        color,
        null,
      )
    const heading = (sign * Math.PI) / 2
    for (const [id, y] of [
      ['center', 0],
      ['outer', 1.13],
    ] as const)
      starts.push({
        id: `${alliance}-${id}`,
        alliance,
        x: 0,
        y: sign * y || 0,
        heading,
        wall: true,
      })
    zones.push(
      {
        id: `${alliance}-garden`,
        alliance,
        x: sign * season.gardenCenterX.value,
        y: sign * season.gardenCenterY.value,
        width: season.gardenWidth.value,
        length: season.gardenDepth.value,
      },
      {
        id: `${alliance}-loading`,
        alliance,
        x: sign * (half - season.loadingWidth.value / 2),
        y: -sign * season.loadingOffset.value,
        width: season.loadingWidth.value,
        length: season.loadingLength.value,
      },
    )
    for (let i = 0; i < 4; i++)
      ball(
        `garden-${alliance}-${i + 1}`,
        [
          sign * (season.gardenX.value - i * season.pitch.value),
          sign * season.gardenX.value,
          pollenRadius,
        ],
        'loose',
      )
    // Each A-frame has two sloped legs, with a clear drive lane between the frames.
    const foot: Vector = [
      h.frameWidth.value - 2 * h.footX.value,
      h.frameDepth.value,
      h.footThickness.value,
    ]
    const at: Vector = [sign * h.footX.value, 0, h.footThickness.value / 2]
    solid(`foot-${alliance}`, foot, at)
    draw(foot, at, steel)
    for (const end of [-1, 1]) {
      const dx = sign * (h.topX.value - h.boltX.value),
        dy = -end * (h.boltY.value - h.topY.value),
        dz = h.topZ.value - h.boltZ.value
      const size: Vector = [h.legWidth.value, h.legWidth.value, Math.hypot(dx, dy, dz)]
      const position: Vector = [
        (sign * (h.boltX.value + h.topX.value)) / 2,
        (end * (h.boltY.value + h.topY.value)) / 2,
        h.boltZ.value + dz / 2,
      ]
      const rotation: Vector = [Math.atan2(-dy, dz), Math.asin(dx / size[2]), 0]
      solid(`leg-${alliance}-${end}`, size, position, rotation)
      draw(size, position, steel, rotation)
      draw([0.048, 0.055, 0.045], [sign * h.boltX.value, end * h.boltY.value, 0.025], dark)
    }
  }
  for (const r of rockers) {
    const sign = Math.sign(r.initial)
    const radius = season.NECTAR.diameter.value / 2
    for (let i = 0; i < 3; i++) {
      const at = toWorld(r, [
        sign * (h.width.value / 2 - radius - i * h.nectarPitch.value),
        sign * (h.back.value + radius),
        h.floor.value + radius,
      ])
      ball(`nectar-${sign > 0 ? 'red' : 'blue'}-${i + 1}`, at, 'loaded', sign > 0 ? red : blue)
    }
  }
  for (const { id, x, y, angle } of flowers()) {
    const top = f.height.value,
      middle = top - f.span.value,
      outer = f.outer.value
    const segments = 12,
      step = (2 * Math.PI) / segments
    function arc(
      label: string,
      inner: number,
      base: number,
      height: number,
      count = segments,
      initial = 0,
    ) {
      const mid = (inner + outer) / 2
      for (let k = 0; k < count; k++) {
        const t = initial + k * step
        solid(
          `${id}-${label}-${k + 1}`,
          [outer - inner, 2 * outer * Math.tan(step / 2), height],
          [x + mid * Math.cos(t), y + mid * Math.sin(t), base + height / 2],
          [0, 0, t],
        )
      }
    }
    const ring = (label: string, r: number, z: number, height: number, color: string) => {
      arc(label, r, z, height)
      draw([outer * 2, 2 * r, height], [x, y, z + height / 2], color, [0, 0, 0], 'tube')
    }
    ring('ring', f.bottom.value / 2, 0, f.base.value, dark)
    ring('middle', f.middleRadius.value, middle, f.middleThickness.value, dark)
    ring('top', f.top.value / 2, top - f.topThickness.value, f.topThickness.value, '#f8b43c')
    arc('back', f.top.value / 2, top, f.backstop.value, 5, angle - 2 * step)
    for (let i = -2; i <= 2; i++) {
      const t = angle + i * step,
        mid = (outer + f.top.value / 2) / 2
      draw(
        [outer - f.top.value / 2, 2 * outer * Math.tan(step / 2), f.backstop.value],
        [x + mid * Math.cos(t), y + mid * Math.sin(t), top + f.backstop.value / 2],
        '#ad66cd',
        [0, 0, t],
      )
    }
    let rod = 0
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const pos: Vector = [
          x + a * f.pipeOffset.value,
          y + b * f.pipeOffset.value,
          (top + middle) / 2,
        ]
        const size: Vector = [f.pipeDiameter.value, f.pipeDiameter.value, f.span.value]
        solid(`${id}-rod-${++rod}`, size, pos, [0, 0, 0], 'cylinder')
        draw(size, pos, '#6eaf51', [0, 0, 0], 'cylinder')
      }
    for (const side of [-1, 1]) {
      const t = angle + side * f.postAngle.value
      const pos: Vector = [
        x + f.postOffset.value * Math.cos(t),
        y + f.postOffset.value * Math.sin(t),
        middle / 2,
      ]
      const size: Vector = [f.postDiameter.value, f.postDiameter.value, middle]
      solid(side === 1 ? id : `${id}-post`, size, pos, [0, 0, 0], 'cylinder')
      draw(size, pos, steel, [0, 0, 0], 'cylinder')
    }
    for (let i = 0; i < 4; i++)
      ball(`pollen-${id.slice(7)}-${i + 1}`, [x, y, pollenRadius + i * season.pitch.value], 'loose')
  }
  entities.push(obstacle(prop('practice-block', 'box', 0, 1.25, true)))
  return validateField({
    ...common,
    id: 'ftc-biobuzz',
    name: 'BIOBUZZ',
    revision: season.revision,
    rockers,
    season: 'FTC 2026–27',
    ruleset: 'FTC-2027-TU14',
    source: 'FIRST · ARENA TU06 · Setup 1.0 · Reset 26-27.1 · STEP 26-27.2 · AndyMark am-5851/2',
    limitations:
      'Unofficial. Pivoting HIVES with estimated ballast and damping. FLOWERS are rod cages with loose POLLEN that can be pulled from the bottom window. Other retained balls are visual. Wall presets place four loose preloads beside the starter. Custom poses are for practice.',
    side: half * 2,
    wallHeight: season.wall.value,
    landmarks: [
      'hive-blue',
      'hive-red',
      'foot-red',
      'foot-blue',
      'flower-red-side',
      'flower-red-end',
      'flower-blue-side',
      'flower-blue-end',
    ],
    entities,
    visuals,
    zones,
    starts,
  })
}
export const biobuzz = competition()
