// A classic worker can load the unmodified Emscripten script with importScripts.
{
  type StepMesh = import('./step').StepMesh
  type StepNode = import('./step').StepNode
  type StepReply = import('./step').StepReply
  type StepRequest = import('./step').StepRequest

  interface CadMesh {
    name: string
    color?: [number, number, number]
    attributes: { position: { array: number[] }; normal?: { array: number[] } }
    index: { array: number[] }
  }

  interface Decoder {
    ReadStepFile(
      bytes: Uint8Array,
      options: {
        linearUnit: 'millimeter'
        linearDeflectionType: 'absolute_value'
        linearDeflection: number
        angularDeflection: number
      },
    ): { success: boolean; root: StepNode; meshes: CadMesh[] }
  }

  const worker = globalThis as typeof globalThis & {
    importScripts(url: string): void
    occtimportjs(options: {
      locateFile(path: string): string
      print(): void
      printErr(): void
    }): Promise<Decoder>
  }

  function reply(message: StepReply, transfer: ArrayBuffer[] = []) {
    worker.postMessage(message, { transfer })
  }

  worker.onmessage = async ({ data }: MessageEvent<StepRequest>) => {
    const { bytes, scriptURL, wasmURL, maxNodes } = data
    try {
      worker.importScripts(scriptURL)
      const decoder = await worker.occtimportjs({
        locateFile: () => wasmURL,
        print: () => {},
        printErr: () => {},
      })
      const result = decoder.ReadStepFile(new Uint8Array(bytes), {
        linearUnit: 'millimeter',
        linearDeflectionType: 'absolute_value',
        linearDeflection: 0.25,
        angularDeflection: 0.5,
      })
      if (!result.success) throw Error('Could not read this STEP file. Export the assembly again.')

      const budget = 'Simplify the STEP assembly to 3000 nodes, 1500 drawn parts and 1M triangles.'
      let nodes = 0
      let draws = 0
      let vertices = 0
      let triangles = 0
      const used = new Set<number>()
      function inspect(node: StepNode, depth: number) {
        if (depth >= 56 || (depth > 0 && ++nodes > maxNodes)) throw Error(budget)
        for (const index of node.meshes) {
          const mesh = result.meshes[index]
          if (!mesh) throw Error('Invalid STEP mesh reference.')
          const count = mesh.index.array.length
          if (!count) continue
          const size = mesh.attributes.position.array.length
          if (!size || size % 3 || count % 3) throw Error('Invalid STEP triangle mesh.')
          vertices += size / 3
          triangles += count / 3
          if (++draws > 1500 || ++nodes > maxNodes || vertices > 3000000 || triangles > 1000000)
            throw Error(budget)
          used.add(index)
        }
        for (const child of node.children) inspect(child, depth + 1)
      }
      inspect(result.root, 0)
      if (!triangles) throw Error('This STEP file contains no renderable faces.')

      const transfer: ArrayBuffer[] = []
      function track<T extends Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>>(data: T) {
        transfer.push(data.buffer)
        return data
      }
      const meshes = new Map<number, StepMesh>()
      for (const i of used) {
        const mesh = result.meshes[i]
        if (!mesh) throw Error('Invalid STEP mesh reference.')
        const positions = mesh.attributes.position.array
        const normals = mesh.attributes.normal?.array
        const indices = mesh.index.array
        if (
          indices.some(
            (index) => !Number.isInteger(index) || index < 0 || index >= positions.length / 3,
          )
        )
          throw Error('Invalid STEP triangle index.')
        meshes.set(i, {
          name: mesh.name,
          color: mesh.color,
          positions: track(toRenderAxes(positions, 0.001)),
          normals:
            normals?.length === positions.length ? track(toRenderAxes(normals, 1)) : undefined,
          indices: track(new Uint32Array(indices)),
        })
      }
      reply({ root: result.root, meshes, triangles }, transfer)
    } catch (e) {
      reply({ error: e instanceof Error ? e.message : 'STEP conversion failed.' })
    }
  }

  function toRenderAxes(values: number[], scale: number) {
    const result = new Float32Array(values.length)
    for (let i = 0; i < values.length; i += 3) {
      const x = (values[i] ?? NaN) * scale
      const y = (values[i + 1] ?? NaN) * scale
      const z = (values[i + 2] ?? NaN) * scale
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z))
        throw Error('Invalid STEP vertex data.')
      result[i] = x
      result[i + 1] = z
      result[i + 2] = -y
    }
    return result
  }
}
