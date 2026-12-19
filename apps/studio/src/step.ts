import { maxNodes } from '@twin/core'
import scriptURL from 'occt-import-js/dist/occt-import-js.js?url&no-inline'
import wasmURL from 'occt-import-js/dist/occt-import-js.wasm?url&no-inline'
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial } from 'three'

export interface StepNode {
  name: string
  meshes: number[]
  children: StepNode[]
}

export interface StepMesh {
  name: string
  color?: [number, number, number]
  positions: Float32Array
  normals?: Float32Array
  indices: Uint32Array
}

export type StepReply =
  { error: string } | { root: StepNode; meshes: Map<number, StepMesh>; triangles: number }

export interface StepRequest {
  bytes: ArrayBuffer
  maxNodes: number
  scriptURL: string
  wasmURL: string
}

async function decode(bytes: ArrayBuffer, signal?: AbortSignal) {
  const start = new TextDecoder().decode(bytes.slice(0, 4096))
  if (!/^\s*ISO-10303-21;(?:\s|\/\*[\s\S]*?\*\/)*HEADER\s*;/i.test(start))
    throw Error('Invalid STEP header. Choose a STEP assembly exported as .step or .stp.')

  signal?.throwIfAborted()
  const result = await new Promise<StepReply>((resolve, reject) => {
    const worker = new Worker(new URL('./step.worker.ts', import.meta.url))
    function finish() {
      worker.terminate()
      clearTimeout(timeout)
      signal?.removeEventListener('abort', abort)
    }
    function abort() {
      finish()
      reject(signal?.reason)
    }
    const timeout = setTimeout(() => {
      finish()
      reject(Error('STEP conversion timed out. Export a simplified assembly and try again.'))
    }, 60_000)
    worker.onmessage = ({ data }: MessageEvent<StepReply>) => {
      finish()
      resolve(data)
    }
    worker.onerror = () => {
      finish()
      reject(Error('The STEP converter could not run. Reload Studio and try again.'))
    }
    signal?.addEventListener('abort', abort, { once: true })
    // Transfer a copy. The original source is hashed, saved and exported unchanged.
    try {
      const copy = bytes.slice(0)
      const request: StepRequest = { bytes: copy, maxNodes, scriptURL, wasmURL }
      worker.postMessage(request, [copy])
    } catch (e) {
      finish()
      reject(e)
    }
  })
  if ('error' in result) throw Error(result.error)
  return result
}

export async function loadStep(bytes: ArrayBuffer, signal?: AbortSignal) {
  const { root, meshes, triangles } = await decode(bytes, signal)
  const parts = new Map<number, Mesh>()
  for (const [index, part] of meshes) {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(part.positions, 3))
    if (part.normals) geometry.setAttribute('normal', new BufferAttribute(part.normals, 3))
    geometry.setIndex(new BufferAttribute(part.indices, 1))
    const material = new MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.8 })
    if (part.color) material.color.setRGB(...part.color)
    const mesh = new Mesh(geometry, material)
    mesh.name = part.name
    parts.set(index, mesh)
  }

  function group(node: StepNode) {
    const object = new Group()
    object.name = node.name
    for (const index of node.meshes) {
      const mesh = parts.get(index)
      if (mesh) object.add(mesh.clone())
    }
    for (const child of node.children) object.add(group(child))
    return object
  }
  return { root: group(root), triangles }
}
