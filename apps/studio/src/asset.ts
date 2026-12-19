import { maxNodes, type Asset, type AssemblyNode } from '@twin/core'
import { LoadingManager, Mesh, type Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export interface Model {
  asset: Asset
  root: Object3D
  bytes: ArrayBuffer
  triangles: number
}
export const maxBytes = 48 * 1024 * 1024
export const isStep = (name: string) => /\.(step|stp)$/i.test(name)
const magic = 0x46546c67
const jsonChunk = 0x4e4f534a
function binary(json: unknown, bin: Uint8Array) {
  const text = new TextEncoder().encode(JSON.stringify(json))
  const end = 20 + Math.ceil(text.length / 4) * 4
  const bytes = new ArrayBuffer(end + 8 + Math.ceil(bin.length / 4) * 4)
  new Uint32Array(bytes, 0, 5).set([magic, 2, bytes.byteLength, end - 20, jsonChunk])
  new Uint8Array(bytes, 20, end - 20).fill(32).set(text)
  new Uint32Array(bytes, end, 2).set([bytes.byteLength - end - 8, 0x004e4942])
  new Uint8Array(bytes, end + 8).set(bin)
  return bytes
}
function requireAsset(ok: unknown, message = 'Malformed glTF data'): asserts ok {
  if (!ok) throw new Error(message)
}
interface Document {
  asset: { version: string }
  buffers: { uri?: string; byteLength: number }[]
  nodes: {
    children?: number[]
    mesh?: number
    matrix?: number[]
    scale?: number[]
    translation?: number[]
    rotation?: number[]
  }[]
  meshes: {
    primitives: {
      indices?: number
      attributes: Record<string, number>
      mode?: number
      targets?: unknown
    }[]
  }[]
  accessors: {
    count: number
    bufferView: number
    componentType: number
    byteOffset?: number
    sparse?: unknown
    type: string
  }[]
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[]
  scenes: { nodes: number[] }[]
  images?: unknown[]
  textures?: unknown[]
  skins?: unknown[]
  animations?: unknown[]
  extensionsRequired?: string[]
}
function inspect(bytes: ArrayBuffer) {
  requireAsset(
    bytes.byteLength >= 12 && bytes.byteLength <= maxBytes,
    'Choose a GLB or embedded glTF up to 48 MiB',
  )
  const view = new DataView(bytes)
  const glb = view.getUint32(0, true) === magic
  let end = bytes.byteLength
  if (glb) {
    requireAsset(
      view.getUint32(4, true) === 2 &&
        view.getUint32(8, true) === end &&
        view.getUint32(16, true) === jsonChunk,
      'Invalid GLB header',
    )
    end = 20 + view.getUint32(12, true)
    requireAsset(
      end <= 4 * 1024 * 1024 &&
        end + 8 <= bytes.byteLength &&
        view.getUint32(end + 4, true) === 0x004e4942 &&
        end + 8 + view.getUint32(end, true) === bytes.byteLength,
      'Expected JSON and one binary chunk (4 MiB JSON limit)',
    )
  }
  const json = JSON.parse(
    new TextDecoder().decode(new Uint8Array(bytes, glb ? 20 : 0, glb ? end - 20 : end)),
  ) as Document
  requireAsset(json?.asset?.version === '2.0', 'Export glTF 2.0 or GLB')
  requireAsset(
    !json.images?.length &&
      !json.textures?.length &&
      !json.animations?.length &&
      !json.skins?.length &&
      !json.extensionsRequired?.length,
    'Export static, uncompressed solids without textures or required extensions',
  )
  const b = json.buffers?.[0]
  requireAsset(
    b && Array.isArray(json.buffers) && json.buffers.length === 1,
    'Embed a single buffer in your GLB or glTF',
  )
  let bin: Uint8Array
  if (glb) {
    requireAsset(b.uri === undefined, 'External resources are blocked')
    bin = new Uint8Array(bytes, end + 8)
  } else {
    requireAsset(
      typeof b.uri === 'string' &&
        /^data:application\/(octet-stream|gltf-buffer);base64,/.test(b.uri),
      'External resources are blocked. Export a self-contained GLB.',
    )
    const decoded = atob(b.uri.slice(b.uri.indexOf(',') + 1))
    bin = new Uint8Array(decoded.length)
    for (let i = 0; i < bin.length; i++) bin[i] = decoded.charCodeAt(i)
    delete b.uri
  }
  requireAsset(Number.isInteger(b.byteLength) && b.byteLength <= bin.byteLength && b.byteLength > 0)
  // Omit extension payloads, arbitrary userData, cameras and external references before loading.
  const clean = JSON.stringify(json, (k, v) =>
    [
      'extensions',
      'extensionsUsed',
      'extras',
      'camera',
      'cameras',
      '__proto__',
      'constructor',
      'prototype',
    ].includes(k)
      ? undefined
      : v,
  )
  requireAsset(clean.length < 4194304, 'Assembly metadata exceeds 4 MiB')
  requireAsset(
    Array.isArray(json.bufferViews) &&
      Array.isArray(json.accessors) &&
      Array.isArray(json.meshes) &&
      Array.isArray(json.scenes),
    'Missing glTF geometry data',
  )
  requireAsset(
    Array.isArray(json.nodes) &&
      json.nodes.length <= maxNodes &&
      json.scenes?.length === 1 &&
      json.meshes?.length <= maxNodes,
    'Use one scene with at most 3000 nodes',
  )
  let work = 0
  for (const v of json.bufferViews) {
    requireAsset(
      v.buffer === 0 &&
        [v.byteLength, v.byteOffset ?? 0, v.byteStride ?? 0].every(Number.isInteger) &&
        v.byteLength > 0 &&
        (v.byteOffset ?? 0) >= 0 &&
        (v.byteOffset ?? 0) + v.byteLength <= bin.length &&
        (!v.byteStride || (v.byteStride >= 4 && v.byteStride <= 252)),
    )
    work += v.byteLength
  }
  let elements = 0
  for (const a of json.accessors) {
    requireAsset(
      !a.sparse &&
        Number.isInteger(a.count) &&
        a.count > 0 &&
        a.count <= 3000000 &&
        Number.isInteger(a.bufferView) &&
        json.bufferViews[a.bufferView] &&
        ['SCALAR', 'VEC2', 'VEC3', 'VEC4'].includes(a.type),
      'Unsupported or oversized geometry accessor',
    )
    const v = json.bufferViews[a.bufferView]
    const bytes = (
      { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 } as Record<number, number>
    )[a.componentType]
    requireAsset(v && bytes && Number.isInteger(a.byteOffset ?? 0) && (a.byteOffset ?? 0) >= 0)
    const size = bytes * (a.type === 'SCALAR' ? 1 : Number(a.type.at(-1)))
    const stride = v.byteStride ?? size
    requireAsset(
      stride >= size && (a.byteOffset ?? 0) + stride * (a.count - 1) + size <= v.byteLength,
      'Accessor exceeds its buffer',
    )
    elements += a.count
  }
  requireAsset(
    work <= maxBytes * 2 && elements <= 12000000,
    'Simplify the geometry before importing',
  )
  const seen = new Set<number>()
  let triangles = 0,
    draws = 0,
    vertices = 0
  function walk(i: number, depth: number) {
    const n = json.nodes[i]
    requireAsset(
      Number.isInteger(i) && n && !seen.has(i) && depth < 56,
      'Invalid or deeply nested assembly',
    )
    seen.add(i)
    for (const [v, size] of [
      [n.matrix, 16],
      [n.scale, 3],
      [n.translation, 3],
      [n.rotation, 4],
    ] as const)
      if (v !== undefined)
        requireAsset(
          Array.isArray(v) && v.length === size && v.every(Number.isFinite),
          'Invalid node transform',
        )
    if (n.mesh !== undefined) {
      const mesh = json.meshes[n.mesh]
      requireAsset(mesh && Array.isArray(mesh.primitives))
      for (const p of mesh.primitives) {
        const pos = json.accessors[p.attributes.POSITION ?? -1]
        const count = p.indices === undefined ? pos?.count : json.accessors[p.indices]?.count
        requireAsset(
          pos?.type === 'VEC3' && count && count % 3 === 0 && (p.mode ?? 4) === 4 && !p.targets,
          'Use static triangle meshes',
        )
        if (p.indices !== undefined) {
          const index = json.accessors[p.indices]
          requireAsset(
            index?.type === 'SCALAR' && [5121, 5123, 5125].includes(index.componentType),
            'Expected unsigned triangle indices',
          )
        }
        requireAsset(
          Object.keys(p.attributes).length <= 16 &&
            Object.values(p.attributes).every(
              (a) => Number.isInteger(a) && json.accessors[a]?.count === pos.count,
            ),
          'Invalid vertex attributes',
        )
        vertices += pos.count
        requireAsset(vertices <= 3000000, 'Simplify to 3M drawn vertices')
        triangles += count / 3
        requireAsset(
          ++draws <= 1500 && triangles <= 1000000,
          'Simplify to 1M triangles and 1500 drawn parts',
        )
      }
    }
    for (const c of n.children ?? []) walk(c, depth + 1)
  }
  for (const n of json.scenes[0]?.nodes ?? []) walk(n, 0)
  requireAsset(triangles, 'No solid geometry in this scene')
  return { data: binary(JSON.parse(clean), bin), triangles }
}
export function release(root: Object3D) {
  const resources = new Set<{ dispose(): void }>()
  root.traverse((o) => {
    if (o instanceof Mesh) {
      resources.add(o.geometry)
      for (const m of [o.material].flat()) resources.add(m)
    }
  })
  for (const r of resources) r.dispose()
}
export function objects(root: Object3D) {
  const nodes = new Map<string, Object3D>()
  root.traverse((o) => {
    if (o !== root) nodes.set(`n${nodes.size}`, o)
  })
  return nodes
}
async function loadGltf(bytes: ArrayBuffer) {
  let checked: ReturnType<typeof inspect>
  try {
    checked = inspect(bytes)
  } catch (e) {
    if (e instanceof SyntaxError || e instanceof TypeError || e instanceof RangeError)
      throw Error('Malformed GLB or glTF. Export the assembly again as a self-contained GLB.')
    throw e
  }
  const { data, triangles } = checked
  const manager = new LoadingManager().setURLModifier(() => {
    throw new Error('External resources are blocked')
  })
  const { scene: root } = await new GLTFLoader(manager).parseAsync(data, '')
  return { root, triangles }
}
export async function loadModel(
  bytes: ArrayBuffer,
  name: string,
  signal?: AbortSignal,
): Promise<Model> {
  const step = isStep(name)
  if (!step && !/\.(glb|gltf)$/i.test(name))
    throw Error('Choose a STEP, GLB, embedded glTF or .twin file')
  requireAsset(bytes.byteLength <= maxBytes, 'Model exceeds 48 MiB. Export a simplified assembly.')
  signal?.throwIfAborted()
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const id = Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, '0')).join('')
  const { root, triangles } = step
    ? await (await import('./step.ts')).loadStep(bytes, signal)
    : await loadGltf(bytes)
  try {
    signal?.throwIfAborted()
    const nodes: AssemblyNode[] = []
    const keys = new Map<Object3D, string>()
    root.updateMatrixWorld(true)
    for (const [key, o] of objects(root)) {
      requireAsset(
        nodes.length < maxNodes &&
          o.matrixWorld.elements.every((x) => Number.isFinite(x) && Math.abs(x) < 1e9) &&
          Math.abs(o.matrixWorld.determinant()) > 0,
        'Too many parts or invalid node transform',
      )
      keys.set(o, key)
      const mesh = o instanceof Mesh
      if (mesh) {
        const g = o.geometry
        g.computeBoundingBox()
        requireAsset(
          g.boundingBox &&
            !g.boundingBox.isEmpty() &&
            [...g.boundingBox.min, ...g.boundingBox.max].every(
              (x) => Number.isFinite(x) && Math.abs(x) < 1e9,
            ),
          'Invalid vertex bounds',
        )
        if (g.index)
          for (const i of g.index.array)
            requireAsset(i >= 0 && i < g.attributes.position.count, 'Invalid triangle index')
        if (!g.attributes.normal) g.computeVertexNormals()
      }
      nodes.push({
        id: key,
        parent: o.parent ? (keys.get(o.parent) ?? null) : null,
        label: (o.name || (mesh ? 'Mesh ' : 'Group ') + key).slice(0, 128),
        mesh,
      })
    }
    return {
      root,
      bytes,
      triangles,
      asset: { id, name: name.slice(-256), source: '', license: '', nodes },
    }
  } catch (e) {
    release(root)
    throw e
  }
}
