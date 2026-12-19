import {
  FIELD,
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

const common = {
  version: 1,
  revision: '1.0.0',
  frame: 'center-xRed-yForward-zUp-m-rad',
  tiles: 6,
  friction: 0.6,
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
const inch = 0.0254
const half = 1.79512
const yellow = '#ffd332',
  steel = '#c3c9ce',
  dark = '#242731'
function competition(): FieldDefinition {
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
    const d = (color === yellow ? 2.8 : 3.6) * inch
    entities.push({
      ...prop(id, 'sphere', 0, 0, role === 'retained'),
      ...(reserveFor === undefined ? {} : { reserveFor }),
      // AndyMark am-5851 / am-5852 listed weights in lb, converted to kg.
      mass: (color === yellow ? 0.055 : 0.091) * 0.45359237,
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
  for (let i = 0; i < 4; i++) ball(`preload-${i + 1}`, [0, (i - 1.5) * 0.073406, 0], 'right')
  const pivot = 43.95 * inch
  const bar: Vector = [0.66, 0.05, 0.135]
  solid('pivot', bar, [0, 0, pivot - 0.065])
  draw(bar, [0, 0, pivot - 0.065], yellow)
  for (const sign of [1, -1]) {
    const alliance = sign === 1 ? 'red' : 'blue',
      color = sign === 1 ? red : blue
    // Tray and unassigned preloads remain outside the play surface.
    draw([0.195, 0.3, 0.018], [sign * 1.91, 0, -0.016], color)
    draw([0.085, 0.59, 0.006], [sign * 1.85547, -sign * 0.919734, -0.018], dark)
    for (let i = 0; i < 8; i++)
      ball(
        `reserve-${alliance}-${i + 1}`,
        [sign * 1.85547, -sign * (0.670814 + i * 0.07112), 0.020852],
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
    const width = 23 * inch
    zones.push(
      {
        id: `${alliance}-garden`,
        alliance,
        x: sign * (half - width / 2),
        y: sign * (half - inch),
        width,
        length: 2 * inch,
      },
      {
        id: `${alliance}-loading`,
        alliance,
        x: sign * (half - 5.5 * inch),
        y: -sign * 0.895425,
        width: 11 * inch,
        length: width,
      },
    )
    for (let i = 0; i < 4; i++)
      ball(
        `garden-${alliance}-${i + 1}`,
        [sign * (1.7595596 - i * 0.073406), sign * 1.7595596, 0.03556],
        'loose',
      )
    // Assembly origins for am-5851 in each FLOWER.
    for (const side of [true, false]) {
      const x = sign * (side ? 1.728216 : 0.5941695),
        y = sign * (side ? 0.5941695 : -1.728216)
      const id = alliance + (side ? '-side' : '-end')
      const h = 21.5 * inch
      // Collision follows the drawn cage: four rods from the lower ring up, a backstop post and
      // a six-segment base ring around the bottom POLLEN. The window below the lower ring is open.
      const back: Vector = [x + (side ? sign * 0.048 : 0), y + (side ? 0 : -sign * 0.048), 0.0525]
      solid(`flower-${id}`, [0.024, 0.024, 0.105], back, [0, 0, 0], 'cylinder')
      for (let k = 0; k < 6; k++) {
        const t = (k * Math.PI) / 3
        solid(
          `flower-${id}-ring-${k + 1}`,
          [0.024, 0.05, 0.012],
          [x + 0.0482 * Math.cos(t), y + 0.0482 * Math.sin(t), 0.006],
          [0, 0, t],
        )
      }
      let rod = 0
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          solid(
            `flower-${id}-rod-${++rod}`,
            [0.017, 0.017, 0.435],
            [x + a * 0.043815, y + b * 0.043815, 0.32],
            [0, 0, 0],
            'cylinder',
          )
          draw(
            [0.017, 0.017, 0.435],
            [x + a * 0.043815, y + b * 0.043815, 0.32],
            '#6eaf51',
            [0, 0, 0],
            'cylinder',
          )
        }
      draw([0.024, 0.024, 0.105], back, steel, [0, 0, 0], 'cylinder')
      for (const z of [0.006, 0.102, h - 0.008])
        draw(
          [0.123, z === 0.006 ? 0.071 : 0.1016, z === 0.006 ? 0.012 : 0.016],
          [x, y, z],
          z > 0.5 ? '#f8b43c' : dark,
          [0, 0, 0],
          'tube',
        )
      draw(
        side ? [0.012, 0.1, 0.032] : [0.1, 0.012, 0.032],
        [x + (side ? sign * 0.059 : 0), y + (side ? 0 : -sign * 0.059), h + 0.016],
        '#ad66cd',
      )
      for (let i = 0; i < 4; i++)
        ball(`pollen-${id}-${i + 1}`, [x, y, 0.03556 + i * 0.073406], 'loose')
    }
    // Each A-frame has two sloped legs, with a clear drive lane between the frames.
    const foot: Vector = [49.46 * inch - 2 * 0.57785, 38.95 * inch, 0.004]
    const at: Vector = [sign * 0.57785, 0, 0.002]
    solid(`foot-${alliance}`, foot, at)
    draw(foot, at, steel)
    for (const end of [-1, 1]) {
      const dx = sign * (0.32347 - 0.60325),
        dy = -end * (0.419894 - 0.012852),
        dz = 1.04355 - 0.024
      const size: Vector = [0.035, 0.035, Math.hypot(dx, dy, dz)]
      const position: Vector = [
        (sign * (0.60325 + 0.32347)) / 2,
        (end * (0.419894 + 0.012852)) / 2,
        0.024 + dz / 2,
      ]
      const rotation: Vector = [Math.atan2(-dy, dz), Math.asin(dx / size[2]), 0]
      solid(`leg-${alliance}-${end}`, size, position, rotation)
      draw(size, position, steel, rotation)
      draw([0.048, 0.055, 0.045], [sign * 0.60325, end * 0.419894, 0.025], dark)
    }
    // Local y goes along the floor of the tilted CELL. The near lip sets the height.
    const tilt = (sign * Math.PI) / 6,
      cos = Math.cos(tilt),
      sin = Math.sin(tilt)
    const depth = 12.04 * inch,
      w = 20 * inch,
      h = 14 * inch,
      shoulder = 7.61 * inch
    const x = (sign * 25.5 * inch) / 2
    const beam: Vector = [0.044, 0.54, 0.04]
    draw(beam, [x, 0, pivot], dark, [tilt, 0, 0])
    for (const end of [-1, 1]) {
      const raised = end === sign
      const lip = (raised ? 53.5 : 30.6) * inch
      const transform = (u: number, v: number, z: number): Vector => [
        x + u,
        end * ((42.91 * inch) / 2 - v) * cos - z * sin,
        lip - end * v * sin + z * cos,
      ]
      const rotation: Vector = [tilt, 0, 0]
      solid(
        `hive-${alliance}${raised ? '-high' : '-low'}`,
        [w, depth, h],
        transform(0, depth / 2, h / 2),
        rotation,
      )
      draw([w, depth, 0.012], transform(0, depth / 2, 0), color, rotation)
      draw([w, 0.012, shoulder], transform(0, depth, shoulder / 2), dark, rotation)
      for (const a of [-1, 1]) {
        const roof: Vector = [Math.hypot(w / 2, h - shoulder), 0.015, 0.02]
        const angle = a * Math.atan2(h - shoulder, w / 2)
        draw(
          [0.012, depth, shoulder],
          transform((a * w) / 2, depth / 2, shoulder / 2),
          steel,
          rotation,
        )
        for (const v of [0, depth]) {
          draw([0.021, 0.021, shoulder], transform((a * w) / 2, v, shoulder / 2), color, rotation)
          draw(roof, transform((a * w) / 4, v, (h + shoulder) / 2), color, [tilt, angle, 0])
        }
        draw([0.018, depth, 0.018], transform((a * w) / 2, depth / 2, shoulder), color, rotation)
      }
      draw([0.018, depth, 0.018], transform(0, depth / 2, h), color, rotation)
    }
    for (let i = 0; i < 3; i++)
      ball(
        `nectar-${alliance}-${i + 1}`,
        sign === 1
          ? [0.533188 - i * 0.091948, 0.238728, 1.27296]
          : [-0.533612 + i * 0.091948, -0.23499, 1.279182],
        'retained',
        color,
      )
  }
  entities.push(obstacle(prop('practice-block', 'box', 0, 1.25, true)))
  return validateField({
    ...common,
    id: 'ftc-biobuzz',
    name: 'BIOBUZZ',
    revision: '1.2.0',
    season: 'FTC 2026–27',
    ruleset: 'FTC-2027-TU14',
    source: 'FIRST · ARENA TU06 · Setup 1.0 · Reset 26-27.1 · STEP 26-27.2 · AndyMark am-5851/2',
    limitations:
      'Unofficial. Fixed HIVES. FLOWERS are rod cages with loose POLLEN that can be pulled from the bottom window. Other retained balls are visual. Wall presets place four loose preloads beside the starter. Custom poses are for practice.',
    side: half * 2,
    wallHeight: 0.295757,
    landmarks: [
      'hive-blue-high',
      'hive-red-high',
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
