import { FIELD, RADIUS, WALL_HEIGHT, type RobotConfig } from '@twin/core'
import {
  BoxGeometry,
  Quaternion,
  CanvasTexture,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  SRGBColorSpace,
  type BufferGeometry,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Bake static parts into one vertex-colored draw per assembly.
export class Assembly {
  private pieces: BufferGeometry[] = []
  add(g: BufferGeometry, color: string, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
    g.applyQuaternion(new Quaternion().setFromEuler(new Euler(rx, ry, rz)))
    g.translate(x, y, z)
    const rgb = new Color(color)
    const colors = new Float32Array(g.getAttribute('position').count * 3)
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i)
    g.setAttribute('color', new Float32BufferAttribute(colors, 3))
    this.pieces.push(g)
  }
  box(w: number, h: number, d: number, color: string, x: number, y: number, z: number, ry = 0) {
    this.add(new BoxGeometry(w, h, d), color, x, y, z, 0, ry)
  }
  build() {
    return mergeGeometries(this.pieces)
  }
}
const black = '#111110',
  metal = '#a3abba',
  dark = '#3a3935',
  paper = '#f2efe8'
const half = FIELD / 2
export function perimeter() {
  const a = new Assembly()
  for (const side of [-1, 1]) {
    for (const across of [true, false]) {
      const rail = (
        at: number,
        y: number,
        w: number,
        h: number,
        d: number,
        color: string,
        out = 0,
      ) => {
        const edge = side * (half + 0.021 + out)
        a.box(across ? w : d, h, across ? d : w, color, across ? at : edge, y, across ? edge : at)
      }
      rail(0, -0.014, FIELD, 0.065, 0.048, black)
      rail(0, 0.016, FIELD, 0.022, 0.05, dark)
      rail(0, WALL_HEIGHT - 0.012, FIELD, 0.024, 0.046, metal)
      rail(0, WALL_HEIGHT - 0.015, FIELD, 0.009, 0.049, '#535967')
      for (let i = -3; i <= 3; i++) {
        const x = (i * FIELD) / 6
        rail(x, 0.075, 0.04, 0.15, 0.049, '#7e8794')
        rail(x, 0.075, 0.022, 0.147, 0.051, dark)
        rail(x, 0.147, 0.06, 0.016, 0.054, black)
        for (const y of [0.026, 0.121]) rail(x, y, 0.01, 0.01, 0.053, metal)
      }
      if (!across) {
        const color = side === 1 ? '#eb4647' : '#317aff'
        for (const i of [-1, 1]) {
          rail((i * FIELD) / 12, 0.075, FIELD / 6 - 0.04, 0.11, 0.018, color)
          rail((i * FIELD) / 12, 0.152, FIELD / 6 - 0.06, 0.006, 0.04, color)
        }
      }
    }
    for (const z of [-1, 1]) {
      const x = side * (half + 0.022),
        end = z * (half + 0.022)
      a.box(0.074, 0.19, 0.074, black, x, 0.055, end)
      a.box(0.08, 0.02, 0.08, '#686e78', x, 0.151, end)
      a.box(0.048, 0.006, 0.048, metal, x, 0.163, end)
    }
  }
  return a.build()
}
export function chassis({ track, length, height: h }: RobotConfig) {
  const a = new Assembly(),
    w = track - 0.068,
    d = length
  a.box(w, 0.03, d - 0.004, black, 0, 0.046, 0)
  a.box(w - 0.02, h - 0.06, d - 0.036, dark, 0, h / 2 + 0.014, 0)
  a.box(w, 0.018, d - 0.012, black, 0, h - 0.013, 0)
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - 0.012)
    a.box(0.026, 0.063, d - 0.001, metal, x, 0.066, 0)
    a.box(0.028, 0.023, d + 0.0008, black, x, 0.067, 0)
    a.box(0.03, 0.012, d, metal, x, h - 0.006, 0)
    a.box(0.012, 0.003, d - 0.012, dark, x, h - 0.001, 0)
    a.box(w - 0.052, 0.042, 0.018, metal, 0, 0.068, side * (d / 2 - 0.009))
    a.box(w * 0.76, 0.023, 0.02, black, 0, 0.068, side * (d / 2 - 0.009))
    a.box(w * 0.32, 0.017, 0.023, side < 0 ? paper : '#e43e42', 0, 0.069, side * (d / 2 - 0.01))
    for (let i = -5; i <= 5; i++) {
      a.add(
        new CylinderGeometry(0.004, 0.004, 0.005, 10),
        i % 4 === 0 ? metal : black,
        x,
        h - 0.001,
        (i * d) / 12,
      )
    }
    a.box(w * 0.25, 0.009, d * 0.83, paper, side * w * 0.23, h - 0.004, 0)
    for (const end of [-1, 1]) {
      a.box(0.034, 0.03, 0.035, black, x, h - 0.019, end * (d / 2 - 0.022))
      a.box(0.036, 0.012, 0.015, paper, x, h - 0.014, end * (d / 2 - 0.007))
    }
    for (let j = 0; j < 4; j++)
      a.box(
        w * 0.16,
        0.002,
        0.009,
        black,
        side * w * 0.23,
        h + 0.0006,
        j * d * 0.045 + d * 0.18,
        -side * 0.34,
      )
    a.box(w * 0.18, 0.003, 0.011, '#eff3f6', side * w * 0.065, h, -d * 0.29, -side * 0.65)
  }
  a.box(w * 0.32, 0.012, d * 0.31, black, 0, h - 0.005, 0)
  for (const side of [-1, 1])
    a.add(
      new CylinderGeometry(0.005, 0.005, 0.002, 16),
      metal,
      side * w * 0.23,
      h + 0.001,
      -d * 0.34,
    )
  a.box(w * 0.23, 0.004, d * 0.22, dark, 0, h, 0)
  // 10100 Labs mark, with one module of clearance on the top plate.
  const unit = Math.min((w * 0.23) / 8, (d * 0.22) / 5)
  for (let i = 0; i < 5; i++)
    a.box(
      unit,
      0.002,
      unit * (i === 0 || i === 2 ? 3 : 1),
      paper,
      (i - 2) * unit * 1.25,
      h + 0.003,
      0,
    )
  return a.build()
}
export function wheel(hand: number) {
  const a = new Assembly()
  const hub = (x: number, r: number, d: number, color: string) =>
    a.add(new CylinderGeometry(r, r, d, 32), color, x, 0, 0, 0, 0, Math.PI / 2)
  hub(0, 0.033, 0.054, black)
  for (const side of [-1, 1]) {
    hub(side * 0.024, 0.037, 0.005, metal)
    hub(side * 0.027, 0.028, 0.004, black)
    hub(side * 0.029, 0.018, 0.003, paper)
    hub(side * 0.03, 0.008, 0.004, dark)
  }
  for (let i = 0; i < 10; i++) {
    const t = (i * Math.PI) / 5
    a.add(
      new CapsuleGeometry(0.009, 0.036, 4, 10),
      i % 2 ? '#373c44' : '#252933',
      0,
      (RADIUS - 0.009) * Math.cos(t),
      (RADIUS - 0.009) * Math.sin(t),
      t + Math.PI / 2,
      0,
      (hand * Math.PI) / 4,
    )
    for (const side of [-1, 1])
      a.add(
        new CylinderGeometry(0.003, 0.003, 0.004, 8),
        metal,
        side * 0.029,
        0.023 * Math.cos(t),
        0.023 * Math.sin(t),
        0,
        0,
        Math.PI / 2,
      )
  }
  return a.build()
}
function surface(n: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = n
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D canvas unavailable')
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return { ctx, map }
}
export function floorMap(tiles = 6, plain = false) {
  const n = 2048,
    t = n / tiles
  const { ctx: c, map } = surface(n)
  c.fillStyle = '#22252a'
  c.fillRect(0, 0, n, n)
  for (let i = 0; i < tiles; i++)
    for (let j = 0; j < tiles; j++) {
      c.fillStyle = '#707681'
      c.fillRect(i * t + 1, j * t + 1, t - 2, t - 2)
      c.fillStyle = (i + j) % 2 ? '#575653' : '#5c5b58'
      c.fillRect(i * t + 2, j * t + 2, t - 3, t - 3)
    }
  const pixels = c.getImageData(0, 0, n, n)
  let seed = 23
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647
    const noise = (seed % 15) - 7
    for (let j = i; j < i + 3; j++) pixels.data[j] = (pixels.data[j] ?? 0) + noise
  }
  c.putImageData(pixels, 0, 0)
  if (plain) return map
  c.scale(t, t)
  for (let i = 0; i < 2; i++) {
    c.save()
    if (i) {
      c.translate(6, 6)
      c.rotate(Math.PI)
    }
    const color = i ? '#ff4c50' : '#3984ff'
    c.fillStyle = color
    c.strokeStyle = color
    c.globalAlpha = 0.15
    c.fillRect(0, 2, 1, 2)
    c.globalAlpha = 1
    c.lineWidth = 0.045
    c.strokeRect(-0.02, 2, 1.02, 2)
    for (const y of [1, 5]) {
      c.fillRect(0, y - 0.022, 0.48, 0.044)
      c.fillRect(0.45, y - 0.145, 0.042, 0.29)
    }
    for (const y of [2.45, 3.55]) {
      c.beginPath()
      c.moveTo(0.22, y - 0.14)
      c.lineTo(0.36, y)
      c.lineTo(0.22, y + 0.14)
      c.stroke()
    }
    c.fillStyle = '#dde0e3'
    c.globalAlpha = 0.83
    for (const x of [1, 5]) {
      c.fillRect(x - 0.13, 0.98, 0.26, 0.037)
      c.fillRect(x - 0.018, 0.87, 0.036, 0.26)
    }
    c.fillRect(2.5, 0.13, 1, 0.032)
    c.fillRect(2.98, 0.13, 0.04, 0.18)
    c.restore()
  }
  c.strokeStyle = '#c0c5cb'
  c.lineWidth = 0.016
  c.setLineDash([0.094, 0.065])
  c.beginPath()
  c.arc(3, 3, 0.97, 0, Math.PI * 2)
  c.stroke()
  c.fillStyle = '#d9dce0'
  for (let i = 0; i < 4; i++) {
    c.fillRect(2.98, 1.925, 0.04, 0.21)
    c.translate(6, 0)
    c.rotate(Math.PI / 2)
  }
  const g = c.createLinearGradient(0, 0, 0, 0.24)
  g.addColorStop(0, '#0809128c')
  g.addColorStop(1, '#08091200')
  c.fillStyle = g
  for (let i = 0; i < 4; i++) {
    c.fillRect(0, 0, 6, 0.24)
    c.translate(6, 0)
    c.rotate(Math.PI / 2)
  }
  return map
}
export function shadowMap() {
  const { ctx, map } = surface(256)
  ctx.filter = 'blur(16px)'
  ctx.fillStyle = '#000'
  ctx.fillRect(32, 32, 192, 192)
  return map
}
