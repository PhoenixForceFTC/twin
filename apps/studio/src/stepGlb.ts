// Offline STEP → GLB conversion for assemblies too large for Studio's in-browser importer.
// Each product definition is extracted into its own small STEP file and tessellated once by the
// same Open CASCADE decoder Studio uses. The assembly is rebuilt from the STEP placements, and
// every part is simplified with one absolute error until the result fits Studio's GLB limits.
// Everything here is pure: the caller supplies the decoder, file bytes and progress output.

import { MeshoptSimplifier } from 'meshoptimizer'
import {
  CONTEXT,
  PLACEMENT,
  representations,
  type StepIndex,
  StepIndexer,
  type StepStructure,
  stepStructure,
  TRANSFORM,
  UNIT,
} from './stepIndex.ts'

const MiB = 1024 * 1024

/** Studio's GLB import limits (apps/studio/src/asset.ts and Core's maxNodes). */
export const studioLimits = {
  bytes: 48 * MiB,
  nodes: 3000,
  draws: 1500,
  triangles: 1_000_000,
  vertices: 3_000_000,
}

/** Targets with headroom under studioLimits. */
const budget = {
  bytes: 46 * MiB,
  objects: 2900,
  draws: 1450,
  triangles: 950_000,
  vertices: 2_800_000,
}

/** Absolute simplification errors tried in order, in millimetres. */
export const tolerances = [0.1, 0.25, 0.4, 0.6, 1, 1.5, 2.5, 4, 6, 10]

export interface DecodedNode {
  name: string
  meshes: number[]
  children: DecodedNode[]
}

export interface DecodedMesh {
  name: string
  color?: [number, number, number]
  brep_faces?: { first: number; last: number; color: [number, number, number] | null }[]
  attributes: { position: { array: ArrayLike<number> } }
  index: { array: ArrayLike<number> }
}

export interface StepDecoder {
  ReadStepFile(
    bytes: Uint8Array,
    options: {
      linearUnit: 'millimeter'
      linearDeflectionType: 'absolute_value'
      linearDeflection: number
      angularDeflection: number
    },
  ): { success: boolean; root?: DecodedNode; meshes?: DecodedMesh[] }
}

/** Triangles of one colour. Raw pieces are in millimetres; simplified pieces in metres. */
export interface Piece {
  color: [number, number, number]
  positions: Float32Array
  normals?: Float32Array
  indices: Uint32Array
}

type Matrix = Float64Array

function identity(): Matrix {
  const m = new Float64Array(16)
  m[0] = m[5] = m[10] = m[15] = 1
  return m
}

/** Column-major a × b. */
export function multiply(a: Matrix, b: Matrix): Matrix {
  const out = new Float64Array(16)
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let sum = 0
      for (let k = 0; k < 4; k++) sum += (a[k * 4 + r] as number) * (b[c * 4 + k] as number)
      out[c * 4 + r] = sum
    }
  return out
}

/** Inverse of a rotation and translation. */
export function invertRigid(m: Matrix): Matrix {
  const out = identity()
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out[c * 4 + r] = m[r * 4 + c] as number
  for (let r = 0; r < 3; r++)
    out[12 + r] = -(
      (out[r] as number) * (m[12] as number) +
      (out[4 + r] as number) * (m[13] as number) +
      (out[8 + r] as number) * (m[14] as number)
    )
  return out
}

/** AXIS2_PLACEMENT_3D as a matrix: columns x, y = z × x, z and the origin. */
export function frame(origin: number[], axis: number[], reference: number[]): Matrix {
  const unit = (v: number[]) => {
    const length = Math.hypot(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0)
    if (!(length > 1e-12)) throw Error('Degenerate STEP placement direction.')
    return v.map((x) => x / length)
  }
  const z = unit(axis)
  const d =
    (reference[0] ?? 0) * (z[0] ?? 0) +
    (reference[1] ?? 0) * (z[1] ?? 0) +
    (reference[2] ?? 0) * (z[2] ?? 0)
  let x = reference.map((v, i) => v - d * (z[i] ?? 0))
  if (Math.hypot(...x) < 1e-9) x = Math.abs(z[0] ?? 0) < 0.9 ? [1, 0, 0] : [0, 1, 0]
  x = unit(
    x.map(
      (v, i) =>
        v -
        ((x[0] ?? 0) * (z[0] ?? 0) + (x[1] ?? 0) * (z[1] ?? 0) + (x[2] ?? 0) * (z[2] ?? 0)) *
          (z[i] ?? 0),
    ),
  )
  const [zx, zy, zz] = z as [number, number, number]
  const [xx, xy, xz] = x as [number, number, number]
  const y = [zy * xz - zz * xy, zz * xx - zx * xz, zx * xy - zy * xx]
  const m = identity()
  m.set(x, 0)
  m.set(y, 4)
  m.set(z, 8)
  m.set(origin, 12)
  return m
}

/** CAD Z-up to glTF Y-up: (x, y, z) → (x, z, −y). */
const yUp = (() => {
  const m = new Float64Array(16)
  m.set([1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1])
  return m
})()

const latin1 = new TextDecoder('latin1')

export class StepFile {
  readonly index: StepIndex
  readonly structure: StepStructure
  private mark: Uint32Array
  private generation = 0
  private reps = new Map<number, Set<number>>()

  readonly bytes: Uint8Array

  constructor(bytes: Uint8Array) {
    this.bytes = bytes
    const indexer = new StepIndexer()
    for (let i = 0; i < bytes.length; i += 1 << 24) indexer.push(bytes.subarray(i, i + (1 << 24)))
    this.index = indexer.finish()
    if (!this.index.dataStart) throw Error('The STEP file has no DATA section.')
    this.structure = stepStructure(this.index)
    this.mark = new Uint32Array(this.index.maxId + 1)
  }

  text(e: number) {
    const { offset, size } = this.index
    const start = offset[e] as number
    return latin1.decode(this.bytes.subarray(start, start + (size[e] as number)))
  }

  representations(s: number) {
    let reps = this.reps.get(s)
    if (!reps) {
      reps = representations(this.structure, s)
      this.reps.set(s, reps)
    }
    return reps
  }

  /** Metres per length unit, from the units assigned to geometric contexts. */
  lengthUnit() {
    const { kind, maxId } = this.index
    const factors = new Set<number>()
    for (let e = 1; e <= maxId; e++) {
      if (kind[e] !== CONTEXT) continue
      for (const unit of this.structure.refsOf(e)) {
        if (kind[unit] !== UNIT) continue
        const text = this.text(unit).replace(/\s+/g, '')
        if (/SI_UNIT\(\.MILLI\.,\.METRE\.\)/i.test(text)) factors.add(0.001)
        else if (/SI_UNIT\(\.CENTI\.,\.METRE\.\)/i.test(text)) factors.add(0.01)
        else if (/SI_UNIT\(\$,\.METRE\.\)/i.test(text)) factors.add(1)
        else if (/CONVERSION_BASED_UNIT\('INCH'/i.test(text)) factors.add(0.0254)
        else if (/CONVERSION_BASED_UNIT\('FOOT'/i.test(text)) factors.add(0.3048)
        else throw Error(`Unsupported STEP length unit #${unit}.`)
      }
    }
    if (factors.size > 1) throw Error('The STEP file mixes length units. Export it with one unit.')
    const [factor] = factors
    if (!factor) throw Error('The STEP file declares no length unit.')
    return factor
  }

  triple(e: number) {
    const match = /\(([^()']*)\)\s*\)\s*;\s*$/.exec(this.text(e))
    const values = match?.[1]?.split(',').map(Number)
    if (values?.length !== 3 || !values.every(Number.isFinite))
      throw Error(`Invalid STEP point or direction #${e}.`)
    return values
  }

  placement(e: number, unit: number) {
    const match =
      /AXIS2_PLACEMENT_3D\s*\(\s*'(?:[^']|'')*'\s*,\s*(#\d+|\$)\s*,\s*(#\d+|\$)\s*,\s*(#\d+|\$)\s*\)/i.exec(
        this.text(e),
      )
    const ref = (value: string | undefined) => (value?.startsWith('#') ? Number(value.slice(1)) : 0)
    const [location, axis, direction] = [ref(match?.[1]), ref(match?.[2]), ref(match?.[3])]
    if (!match || !location) throw Error(`Unsupported STEP placement #${e}.`)
    return frame(
      this.triple(location).map((v) => v * unit),
      axis ? this.triple(axis) : [0, 0, 1],
      direction ? this.triple(direction) : [1, 0, 0],
    )
  }

  /** Placement of an occurrence's child in its parent's frame, in metres. */
  occurrence(id: number, child: number, unit: number): Matrix | undefined {
    const { find, refsOf, placements } = this.structure
    const { kind } = this.index
    for (const cdsr of placements.get(id) ?? []) {
      const relation = find(cdsr, PLACEMENT)
      if (!relation) continue
      const refs = Array.from(refsOf(relation))
      const transform = refs.find((r) => kind[r] === TRANSFORM)
      if (!transform) continue
      const [first, second] = refs.filter((r) => r !== transform)
      const [a, b] = refsOf(transform)
      if (!first || !second || !a || !b) continue
      // ITEM_DEFINED_TRANSFORMATION maps representation 1 onto representation 2.
      const reps = this.representations(child)
      if (reps.has(first))
        return multiply(this.placement(b, unit), invertRigid(this.placement(a, unit)))
      if (reps.has(second))
        return multiply(this.placement(a, unit), invertRigid(this.placement(b, unit)))
    }
    return undefined
  }

  /** A self-contained STEP file holding only one definition's own shape and colours. */
  part(s: number) {
    const { refsOf, defs, shapes, links, styled } = this.structure
    const { maxId, size } = this.index
    const gen = ++this.generation
    const ids: number[] = []
    const stack: number[] = [defs[s] as number]
    for (const shape of shapes[s] ?? []) stack.push(shape.shape, shape.definition)
    const reps = this.representations(s)
    for (const rep of reps) for (const [relation] of links.get(rep) ?? []) stack.push(relation)
    const visit = () => {
      while (stack.length) {
        const e = stack.pop() as number
        if (e > maxId || !size[e] || this.mark[e] === gen) continue
        this.mark[e] = gen
        ids.push(e)
        for (const r of refsOf(e)) stack.push(r)
      }
    }
    visit()
    const styles = styled.filter((e) => refsOf(e).some((r) => r <= maxId && this.mark[r] === gen))
    stack.push(...styles)
    visit()
    ids.sort((a, b) => a - b)

    const chunks: Uint8Array[] = [this.bytes.subarray(0, this.index.dataStart)]
    for (const e of ids) {
      const start = this.index.offset[e] as number
      chunks.push(this.bytes.subarray(start, start + (size[e] as number)))
    }
    const [rep] = reps
    const context = rep ? refsOf(rep).at(-1) : undefined
    let tail = '\nENDSEC;\nEND-ISO-10303-21;\n'
    if (styles.length && context)
      tail = `\n#${maxId + 1}=MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(${styles
        .map((e) => `#${e}`)
        .join(',')}),#${context});${tail}`
    chunks.push(new TextEncoder().encode(tail))
    const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0))
    let at = 0
    for (const c of chunks) {
      out.set(c, at)
      at += c.length
    }
    return out
  }
}

/** Splits decoded meshes into pieces by face colour. */
export function piecesOf(result: ReturnType<StepDecoder['ReadStepFile']>): Piece[] {
  const groups = new Map<
    string,
    { color: [number, number, number]; positions: number[]; indices: number[] }
  >()
  const fallback: [number, number, number] = [0.61, 0.64, 0.69]
  const used: number[] = []
  const collect = (node: DecodedNode | undefined, depth: number) => {
    if (!node || depth > 64) return
    used.push(...node.meshes)
    for (const child of node.children) collect(child, depth + 1)
  }
  collect(result.root, 0)
  for (const m of used) {
    const mesh = result.meshes?.[m]
    if (!mesh) throw Error('Invalid STEP mesh reference.')
    const position = mesh.attributes.position.array
    const index = mesh.index.array
    const triangles = index.length / 3
    if (position.length % 3 || index.length % 3) throw Error('Invalid STEP triangle mesh.')
    const colors: ([number, number, number] | undefined)[] = new Array(triangles)
    for (const face of mesh.brep_faces ?? [])
      for (let t = Math.max(0, face.first); t <= Math.min(triangles - 1, face.last); t++)
        colors[t] = face.color ?? undefined
    const remap = new Map<string, Int32Array>()
    for (let t = 0; t < triangles; t++) {
      const color = colors[t] ?? mesh.color ?? fallback
      const key = color.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255)).join(',')
      let group = groups.get(key)
      if (!group) {
        group = {
          color: key.split(',').map((c) => Number(c) / 255) as [number, number, number],
          positions: [],
          indices: [],
        }
        groups.set(key, group)
      }
      let map = remap.get(key)
      if (!map) {
        map = new Int32Array(position.length / 3).fill(-1)
        remap.set(key, map)
      }
      for (let k = 0; k < 3; k++) {
        const v = index[t * 3 + k] as number
        if (!Number.isInteger(v) || v < 0 || v * 3 >= position.length)
          throw Error('Invalid STEP triangle index.')
        if (map[v] === -1) {
          map[v] = group.positions.length / 3
          const x = position[v * 3] as number
          const y = position[v * 3 + 1] as number
          const z = position[v * 3 + 2] as number
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z))
            throw Error('Invalid STEP vertex data.')
          group.positions.push(x, y, z)
        }
        group.indices.push(map[v] as number)
      }
    }
  }
  return [...groups.values()].map((g) => ({
    color: g.color,
    positions: new Float32Array(g.positions),
    indices: new Uint32Array(g.indices),
  }))
}

/**
 * Builds per-corner normals that stay smooth across curved surfaces and split at creases.
 * Returns positions scaled by `scale`, with degenerate triangles removed.
 */
export function crease(
  positions: Float32Array,
  indices: Uint32Array,
  scale: number,
  angle = Math.PI / 6,
): { positions: Float32Array; normals: Float32Array; indices: Uint32Array } {
  const cos = Math.cos(angle)
  const faces = indices.length / 3
  const verts = positions.length / 3
  const unit = new Float32Array(faces * 3)
  const area = new Float32Array(faces * 3)
  const valid = new Uint8Array(faces)
  for (let f = 0; f < faces; f++) {
    const a = (indices[f * 3] as number) * 3
    const b = (indices[f * 3 + 1] as number) * 3
    const c = (indices[f * 3 + 2] as number) * 3
    const ux = (positions[b] as number) - (positions[a] as number)
    const uy = (positions[b + 1] as number) - (positions[a + 1] as number)
    const uz = (positions[b + 2] as number) - (positions[a + 2] as number)
    const vx = (positions[c] as number) - (positions[a] as number)
    const vy = (positions[c + 1] as number) - (positions[a + 1] as number)
    const vz = (positions[c + 2] as number) - (positions[a + 2] as number)
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    const length = Math.hypot(nx, ny, nz)
    if (!(length > 1e-12)) continue
    valid[f] = 1
    area.set([nx, ny, nz], f * 3)
    unit.set([nx / length, ny / length, nz / length], f * 3)
  }
  const start = new Uint32Array(verts + 1)
  for (let f = 0; f < faces; f++)
    if (valid[f])
      for (let k = 0; k < 3; k++) {
        const v = (indices[f * 3 + k] as number) + 1
        start[v] = (start[v] as number) + 1
      }
  for (let v = 0; v < verts; v++) start[v + 1] = (start[v + 1] as number) + (start[v] as number)
  const cursor = start.slice(0, verts)
  const adjacent = new Uint32Array(start[verts] as number)
  for (let f = 0; f < faces; f++)
    if (valid[f])
      for (let k = 0; k < 3; k++) {
        const v = indices[f * 3 + k] as number
        const at = cursor[v] as number
        adjacent[at] = f
        cursor[v] = at + 1
      }

  const outPositions = new Float32Array(indices.length * 3)
  const outNormals = new Float32Array(indices.length * 3)
  const outIndices = new Uint32Array(indices.length)
  const head = new Int32Array(verts).fill(-1)
  const next = new Int32Array(indices.length)
  let vertices = 0
  let corners = 0
  for (let f = 0; f < faces; f++) {
    if (!valid[f]) continue
    for (let k = 0; k < 3; k++) {
      const v = indices[f * 3 + k] as number
      let x = 0
      let y = 0
      let z = 0
      for (let i = start[v] as number; i < (start[v + 1] as number); i++) {
        const g = adjacent[i] as number
        const dot =
          (unit[f * 3] as number) * (unit[g * 3] as number) +
          (unit[f * 3 + 1] as number) * (unit[g * 3 + 1] as number) +
          (unit[f * 3 + 2] as number) * (unit[g * 3 + 2] as number)
        if (dot < cos) continue
        x += area[g * 3] as number
        y += area[g * 3 + 1] as number
        z += area[g * 3 + 2] as number
      }
      const length = Math.hypot(x, y, z) || 1
      x /= length
      y /= length
      z /= length
      let out = -1
      for (let o = head[v] as number; o !== -1; o = next[o] as number)
        if (
          (outNormals[o * 3] as number) * x +
            (outNormals[o * 3 + 1] as number) * y +
            (outNormals[o * 3 + 2] as number) * z >
          0.9995
        ) {
          out = o
          break
        }
      if (out === -1) {
        out = vertices++
        outPositions[out * 3] = (positions[v * 3] as number) * scale
        outPositions[out * 3 + 1] = (positions[v * 3 + 1] as number) * scale
        outPositions[out * 3 + 2] = (positions[v * 3 + 2] as number) * scale
        outNormals.set([x, y, z], out * 3)
        next[out] = head[v] as number
        head[v] = out
      }
      outIndices[corners++] = out
    }
  }
  return {
    positions: outPositions.slice(0, vertices * 3),
    normals: outNormals.slice(0, vertices * 3),
    indices: outIndices.slice(0, corners),
  }
}

/** Simplifies a raw millimetre piece with an absolute error and returns it in metres. */
export function simplify(piece: Piece, tolerance: number): Piece | undefined {
  // Weld by position and drop the duplicates. Unused duplicates would read as seams and block
  // collapses along every B-rep face boundary.
  const remap = MeshoptSimplifier.generatePositionRemap(piece.positions, 3)
  const compact = new Int32Array(remap.length).fill(-1)
  const positions = new Float32Array(piece.positions.length)
  let count = 0
  const indices = new Uint32Array(piece.indices.length)
  for (let i = 0; i < indices.length; i++) {
    const v = remap[piece.indices[i] as number] as number
    if (compact[v] === -1) {
      compact[v] = count
      positions.set(piece.positions.subarray(v * 3, v * 3 + 3), count * 3)
      count++
    }
    indices[i] = compact[v] as number
  }
  const welded = positions.subarray(0, count * 3)
  const [kept] = MeshoptSimplifier.simplify(indices, welded, 3, 0, tolerance, [
    'ErrorAbsolute',
    'Prune',
  ])
  if (!kept.length) return undefined
  const result = crease(welded, kept, 0.001)
  if (!result.indices.length) return undefined
  return { color: piece.color, ...result }
}

function colorKey(color: [number, number, number]) {
  return color.map((c) => Math.round(c * 255)).join(',')
}

interface Instance {
  slot: number
  name: string
  matrix: Matrix
  depth: number
  children: Instance[]
}

interface Stats {
  triangles: number
  vertices: number
  bytes: number
  draws: number
  objects: number
  nodes: number
  meshes: number
}

export interface ConvertOptions {
  /** Product names to leave out, with everything below them. */
  exclude?: RegExp
  /** Tessellation deflection in millimetres. */
  detail?: number
  onProgress?: (message: string) => void
}

export interface ConvertResult {
  glb: Uint8Array
  tolerance: number
  depth: number
  stats: Stats
  parts: number
  failed: string[]
  unplaced: number
  excluded: number
  unit: number
}

/** Converts a STEP assembly to a GLB within Studio's import limits. */
export async function convertStep(
  bytes: Uint8Array,
  createDecoder: () => Promise<StepDecoder>,
  options: ConvertOptions = {},
): Promise<ConvertResult> {
  const progress = options.onProgress ?? (() => {})
  const detail = options.detail ?? 0.25
  if (!(detail > 0 && detail <= 10)) throw Error('Detail must be between 0 and 10 mm.')
  await MeshoptSimplifier.ready

  const file = new StepFile(bytes)
  const { structure } = file
  const { defs, names, children, top } = structure
  const unit = file.lengthUnit()
  if (!top.length) throw Error('The STEP file has no product definitions.')

  // Occurrence tree with placements in metres.
  let unplaced = 0
  let excluded = 0
  const used = new Set<number>()
  const build = (slot: number, name: string, matrix: Matrix, depth: number): Instance => {
    if (depth > 50) throw Error('The STEP assembly is nested too deeply or has a cycle.')
    used.add(slot)
    const instance: Instance = { slot, name, matrix, depth, children: [] }
    for (const occurrence of children[slot] ?? []) {
      if (options.exclude?.test(names[occurrence.child] as string)) {
        excluded++
        continue
      }
      let placed = file.occurrence(occurrence.id, occurrence.child, unit)
      if (!placed) {
        unplaced++
        placed = identity()
      }
      instance.children.push(
        build(occurrence.child, names[occurrence.child] as string, placed, depth + 1),
      )
    }
    return instance
  }
  const roots = top
    .filter((s) => !options.exclude?.test(names[s] as string))
    .map((s) => build(s, names[s] as string, yUp, 0))
  if (!roots.length) throw Error('Every top-level product was excluded.')

  // Tessellate each used definition once.
  const raw = new Map<number, Piece[]>()
  const failed: string[] = []
  let decoder = await createDecoder()
  let done = 0
  for (const s of used) {
    done++
    if (!file.representations(s).size) continue
    progress(`Tessellating ${done}/${used.size}: ${names[s]}`)
    try {
      const result = decoder.ReadStepFile(file.part(s), {
        linearUnit: 'millimeter',
        linearDeflectionType: 'absolute_value',
        linearDeflection: detail,
        angularDeflection: 0.5,
      })
      if (!result.success) throw Error('not read')
      const pieces = piecesOf(result)
      if (pieces.length) raw.set(s, pieces)
    } catch (e) {
      failed.push(
        `${names[s]} (#${defs[s]}): ${e instanceof Error ? e.message : 'converter error'}`,
      )
      decoder = await createDecoder()
    }
  }
  if (!raw.size) throw Error('No part produced renderable faces.')

  // Instance and colour counts per definition subtree.
  const subColors = new Map<number, Set<string>>()
  const colorsBelow = (instance: Instance): Set<string> => {
    let set = subColors.get(instance.slot)
    if (set) return set
    set = new Set((raw.get(instance.slot) ?? []).map((p) => colorKey(p.color)))
    for (const child of instance.children) for (const c of colorsBelow(child)) set.add(c)
    subColors.set(instance.slot, set)
    return set
  }
  const all: Instance[] = []
  const flatten = (instance: Instance) => {
    all.push(instance)
    for (const child of instance.children) flatten(child)
  }
  for (const root of roots) flatten(root)
  const maxDepth = Math.max(...all.map((i) => i.depth))

  const measure = (parts: Map<number, Piece[]>, depth: number): Stats => {
    const vertsOf = (s: number) =>
      (parts.get(s) ?? []).reduce((n, p) => n + p.positions.length / 3, 0)
    const trisOf = (s: number) => (parts.get(s) ?? []).reduce((n, p) => n + p.indices.length / 3, 0)
    const sizeOf = (s: number) =>
      (parts.get(s) ?? []).reduce(
        (n, p) =>
          n + p.positions.length * 8 + p.indices.length * (p.positions.length > 196605 ? 4 : 2),
        0,
      )
    const below = new Map<number, number>()
    const sizeBelow = (instance: Instance): number => {
      const known = below.get(instance.slot)
      if (known !== undefined) return known
      const total = sizeOf(instance.slot) + instance.children.reduce((n, c) => n + sizeBelow(c), 0)
      below.set(instance.slot, total)
      return total
    }
    const stats: Stats = {
      triangles: 0,
      vertices: 0,
      bytes: 0,
      draws: 0,
      objects: 0,
      nodes: 0,
      meshes: 0,
    }
    const stored = new Set<string>()
    for (const instance of all) {
      stats.triangles += trisOf(instance.slot)
      stats.vertices += vertsOf(instance.slot)
      if (instance.depth > depth) continue
      stats.nodes++
      const baked = instance.depth === depth
      const colors = baked
        ? colorsBelow(instance).size
        : new Set((parts.get(instance.slot) ?? []).map((p) => colorKey(p.color))).size
      stats.draws += colors
      stats.objects += 1 + (colors > 1 ? colors : 0)
      const key = `${baked ? 'b' : 'p'}${instance.slot}`
      if (colors && !stored.has(key)) {
        stored.add(key)
        stats.meshes++
        stats.bytes += baked ? sizeBelow(instance) : sizeOf(instance.slot)
      }
    }
    return stats
  }

  const fits = (s: Stats) =>
    s.triangles <= budget.triangles &&
    s.vertices <= budget.vertices &&
    s.bytes <= budget.bytes &&
    s.draws <= budget.draws &&
    s.objects <= budget.objects &&
    s.meshes <= studioLimits.nodes

  const attempts: string[] = []
  for (const tolerance of tolerances) {
    if (tolerance < detail * 0.4) continue
    progress(`Simplifying with ${tolerance} mm error`)
    const parts = new Map<number, Piece[]>()
    for (const [s, pieces] of raw) {
      const simplified = pieces.map((p) => simplify(p, tolerance)).filter((p) => p !== undefined)
      if (simplified.length) parts.set(s, simplified)
    }
    const first = measure(parts, 0)
    attempts.push(
      `${tolerance} mm: ${first.triangles} triangles, ${first.vertices} vertices, ${(first.bytes / MiB).toFixed(1)} MiB baked, ${first.draws} draws`,
    )
    progress(attempts.at(-1) as string)
    if (first.triangles > budget.triangles || first.vertices > budget.vertices) continue
    // Keep as much hierarchy as the draw and node budgets allow; bake the rest.
    for (let depth = maxDepth; depth >= 0; depth--) {
      const stats = measure(parts, depth)
      if (!fits(stats)) continue
      subColors.clear()
      for (const root of roots) colorsBelow(root)
      const glb = writeGlb(roots, parts, depth)
      return {
        glb,
        tolerance,
        depth,
        stats: { ...stats, bytes: glb.length },
        parts: raw.size,
        failed,
        unplaced,
        excluded,
        unit,
      }
    }
  }
  throw Error(
    `Could not fit the assembly within Studio limits. Exclude parts with --exclude.\n${attempts.join('\n')}`,
  )
}

function transform(piece: Piece, m: Matrix): Piece {
  const positions = new Float32Array(piece.positions.length)
  const normals = new Float32Array(piece.normals?.length ?? 0)
  for (let i = 0; i < positions.length; i += 3) {
    const x = piece.positions[i] as number
    const y = piece.positions[i + 1] as number
    const z = piece.positions[i + 2] as number
    for (let r = 0; r < 3; r++)
      positions[i + r] =
        (m[r] as number) * x +
        (m[4 + r] as number) * y +
        (m[8 + r] as number) * z +
        (m[12 + r] as number)
    if (piece.normals) {
      const a = piece.normals[i] as number
      const b = piece.normals[i + 1] as number
      const c = piece.normals[i + 2] as number
      for (let r = 0; r < 3; r++)
        normals[i + r] = (m[r] as number) * a + (m[4 + r] as number) * b + (m[8 + r] as number) * c
    }
  }
  return {
    color: piece.color,
    positions,
    normals: piece.normals ? normals : undefined,
    indices: piece.indices,
  }
}

function merge(pieces: Piece[]): Piece[] {
  const groups = new Map<string, Piece[]>()
  for (const p of pieces) {
    const key = colorKey(p.color)
    const list = groups.get(key)
    if (list) list.push(p)
    else groups.set(key, [p])
  }
  return [...groups.values()].map((list) => {
    const vertices = list.reduce((n, p) => n + p.positions.length, 0)
    const corners = list.reduce((n, p) => n + p.indices.length, 0)
    const positions = new Float32Array(vertices)
    const normals = new Float32Array(vertices)
    const indices = new Uint32Array(corners)
    let v = 0
    let c = 0
    for (const p of list) {
      positions.set(p.positions, v)
      if (p.normals) normals.set(p.normals, v)
      for (let i = 0; i < p.indices.length; i++) indices[c + i] = (p.indices[i] as number) + v / 3
      v += p.positions.length
      c += p.indices.length
    }
    return { color: (list[0] as Piece).color, positions, normals, indices }
  })
}

function linear(c: number) {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function writeGlb(roots: Instance[], parts: Map<number, Piece[]>, depth: number) {
  const baked = new Map<number, Piece[]>()
  const bake = (instance: Instance): Piece[] => {
    const known = baked.get(instance.slot)
    if (known) return known
    const pieces = [...(parts.get(instance.slot) ?? [])]
    for (const child of instance.children)
      for (const p of bake(child)) pieces.push(transform(p, child.matrix))
    const result = merge(pieces)
    baked.set(instance.slot, result)
    return result
  }

  const chunks: Uint8Array[] = []
  let length = 0
  const bufferViews: object[] = []
  const accessors: object[] = []
  const add = (data: Float32Array | Uint16Array | Uint32Array, target: number) => {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, target })
    chunks.push(bytes)
    length += bytes.length
    const pad = (4 - (length % 4)) % 4
    if (pad) {
      chunks.push(new Uint8Array(pad))
      length += pad
    }
    return bufferViews.length - 1
  }
  const materials: object[] = []
  const materialIndex = new Map<string, number>()
  const material = (color: [number, number, number]) => {
    const key = colorKey(color)
    let index = materialIndex.get(key)
    if (index === undefined) {
      index = materials.length
      materials.push({
        name: `#${color
          .map((c) =>
            Math.round(c * 255)
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')}`,
        pbrMetallicRoughness: {
          baseColorFactor: [...color.map(linear), 1],
          metallicFactor: 0.1,
          roughnessFactor: 0.7,
        },
      })
      materialIndex.set(key, index)
    }
    return index
  }
  const meshes: object[] = []
  const meshIndex = new Map<string, number>()
  const mesh = (key: string, name: string, pieces: Piece[]) => {
    if (!pieces.length) return undefined
    let index = meshIndex.get(key)
    if (index !== undefined) return index
    const primitives = pieces.map((p) => {
      const min = [Infinity, Infinity, Infinity]
      const max = [-Infinity, -Infinity, -Infinity]
      for (let i = 0; i < p.positions.length; i++) {
        const v = p.positions[i] as number
        min[i % 3] = Math.min(min[i % 3] as number, v)
        max[i % 3] = Math.max(max[i % 3] as number, v)
      }
      const count = p.positions.length / 3
      accessors.push({
        bufferView: add(p.positions, 34962),
        componentType: 5126,
        count,
        type: 'VEC3',
        min,
        max,
      })
      const position = accessors.length - 1
      const attributes: Record<string, number> = { POSITION: position }
      if (p.normals) {
        accessors.push({
          bufferView: add(p.normals, 34962),
          componentType: 5126,
          count,
          type: 'VEC3',
        })
        attributes.NORMAL = accessors.length - 1
      }
      const small = count <= 65535
      accessors.push({
        bufferView: add(small ? Uint16Array.from(p.indices) : p.indices, 34963),
        componentType: small ? 5123 : 5125,
        count: p.indices.length,
        type: 'SCALAR',
      })
      return { attributes, indices: accessors.length - 1, material: material(p.color), mode: 4 }
    })
    index = meshes.length
    meshes.push({ name, primitives })
    meshIndex.set(key, index)
    return index
  }

  const nodes: object[] = []
  const node = (instance: Instance): number => {
    const index = nodes.length
    const entry: Record<string, unknown> = { name: instance.name }
    nodes.push(entry)
    if (!instance.matrix.every((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) < 1e-12))
      entry.matrix = Array.from(instance.matrix)
    const isBaked = instance.depth === depth
    const m = isBaked
      ? mesh(`b${instance.slot}`, instance.name, bake(instance))
      : mesh(`p${instance.slot}`, instance.name, parts.get(instance.slot) ?? [])
    if (m !== undefined) entry.mesh = m
    if (!isBaked && instance.children.length) entry.children = instance.children.map(node)
    return index
  }
  const scene = roots.map(node)

  const json = {
    asset: { version: '2.0', generator: 'TWIN step:glb' },
    scene: 0,
    scenes: [{ nodes: scene }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: length }],
  }
  const text = new TextEncoder().encode(JSON.stringify(json))
  const jsonLength = Math.ceil(text.length / 4) * 4
  const total = 12 + 8 + jsonLength + 8 + length
  const out = new Uint8Array(total)
  const view = new DataView(out.buffer)
  view.setUint32(0, 0x46546c67, true)
  view.setUint32(4, 2, true)
  view.setUint32(8, total, true)
  view.setUint32(12, jsonLength, true)
  view.setUint32(16, 0x4e4f534a, true)
  out.fill(32, 20, 20 + jsonLength)
  out.set(text, 20)
  view.setUint32(20 + jsonLength, length, true)
  view.setUint32(24 + jsonLength, 0x004e4942, true)
  let at = 28 + jsonLength
  for (const c of chunks) {
    out.set(c, at)
    at += c.length
  }
  return out
}
