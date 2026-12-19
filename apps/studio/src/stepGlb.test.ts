import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { MeshoptSimplifier } from 'meshoptimizer'
import { beforeAll, describe, expect, it } from 'vitest'
import { maxNodes } from '@twin/core'
import { loadModel, maxBytes } from './asset'
import { StepIndexer, stepStructure } from './stepIndex'
import {
  convertStep,
  crease,
  frame,
  invertRigid,
  multiply,
  type StepDecoder,
  StepFile,
  simplify,
  studioLimits,
} from './stepGlb'

const require = createRequire(import.meta.url)
const factory = require('occt-import-js') as () => Promise<StepDecoder>
const workbench = readFileSync(new URL('../fixtures/workbench.step', import.meta.url), 'latin1')

// An original assembly built around the workbench parts: Bench holds the base and a rotated
// rail pair, which holds two rails. The second rail lists its relationship parent-first.
const assembly = (unit = '(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))') =>
  workbench.replace('(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))', unit).replace(
    /ENDSEC;\s*END-ISO-10303-21;\s*$/,
    `#500=LENGTH_MEASURE_WITH_UNIT(LENGTH_MEASURE(25.4),#502);
#501=DIMENSIONAL_EXPONENTS(1.,0.,0.,0.,0.,0.,0.);
#502=(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.));
#1000=PRODUCT('Bench','Bench','',(#3));
#1001=PRODUCT_DEFINITION_FORMATION('','',#1000);
#1002=PRODUCT_DEFINITION('design','',#1001,#4);
#1003=PRODUCT_DEFINITION_SHAPE('','',#1002);
#1004=SHAPE_REPRESENTATION('',(#11,#1010,#1011),#9);
#1005=SHAPE_DEFINITION_REPRESENTATION(#1003,#1004);
#1010=AXIS2_PLACEMENT_3D('',#1020,$,$);
#1011=AXIS2_PLACEMENT_3D('',#1021,#1022,#1023);
#1020=CARTESIAN_POINT('',(10.,20.,30.));
#1021=CARTESIAN_POINT('',(100.,0.,5.));
#1022=DIRECTION('',(0.,0.,1.));
#1023=DIRECTION('',(0.,1.,0.));
#1100=PRODUCT('Rail pair','Rail pair','',(#3));
#1101=PRODUCT_DEFINITION_FORMATION('','',#1100);
#1102=PRODUCT_DEFINITION('design','',#1101,#4);
#1103=PRODUCT_DEFINITION_SHAPE('','',#1102);
#1104=SHAPE_REPRESENTATION('',(#11,#1110,#1111),#9);
#1105=SHAPE_DEFINITION_REPRESENTATION(#1103,#1104);
#1110=AXIS2_PLACEMENT_3D('',#1120,$,$);
#1111=AXIS2_PLACEMENT_3D('',#1121,#1122,#1123);
#1120=CARTESIAN_POINT('',(0.,-40.,0.));
#1121=CARTESIAN_POINT('',(0.,40.,0.));
#1122=DIRECTION('',(1.,0.,0.));
#1123=DIRECTION('',(0.,0.,1.));
#1200=NEXT_ASSEMBLY_USAGE_OCCURRENCE('1','base','',#1002,#140,$);
#1201=PRODUCT_DEFINITION_SHAPE('','',#1200);
#1202=(REPRESENTATION_RELATIONSHIP('','',#142,#1004) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#1203) SHAPE_REPRESENTATION_RELATIONSHIP());
#1203=ITEM_DEFINED_TRANSFORMATION('','',#11,#1010);
#1204=CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(#1202,#1201);
#1210=NEXT_ASSEMBLY_USAGE_OCCURRENCE('2','pair','',#1002,#1102,$);
#1211=PRODUCT_DEFINITION_SHAPE('','',#1210);
#1212=(REPRESENTATION_RELATIONSHIP('','',#1104,#1004) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#1213) SHAPE_REPRESENTATION_RELATIONSHIP());
#1213=ITEM_DEFINED_TRANSFORMATION('','',#11,#1011);
#1214=CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(#1212,#1211);
#1220=NEXT_ASSEMBLY_USAGE_OCCURRENCE('3','rail a','',#1102,#272,$);
#1221=PRODUCT_DEFINITION_SHAPE('','',#1220);
#1222=(REPRESENTATION_RELATIONSHIP('','',#274,#1104) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#1223) SHAPE_REPRESENTATION_RELATIONSHIP());
#1223=ITEM_DEFINED_TRANSFORMATION('','',#11,#1110);
#1224=CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(#1222,#1221);
#1230=NEXT_ASSEMBLY_USAGE_OCCURRENCE('4','rail b','',#1102,#272,$);
#1231=PRODUCT_DEFINITION_SHAPE('','',#1230);
#1232=(REPRESENTATION_RELATIONSHIP('','',#1104,#274) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#1233) SHAPE_REPRESENTATION_RELATIONSHIP());
#1233=ITEM_DEFINED_TRANSFORMATION('','',#1111,#11);
#1234=CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(#1232,#1231);
ENDSEC;
END-ISO-10303-21;
`,
  )
const inch = "(CONVERSION_BASED_UNIT('INCH',#500) LENGTH_UNIT() NAMED_UNIT(#501))"
const encode = (text: string) => new Uint8Array(Buffer.from(text, 'latin1'))

type Box = number[]
const sortBoxes = (boxes: Box[]) =>
  boxes.sort((a, b) => (a[0] as number) - (b[0] as number) || (a[1] as number) - (b[1] as number))

function box(points: Iterable<[number, number, number]>): Box {
  const out = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
  for (const p of points)
    for (let k = 0; k < 3; k++) {
      out[k] = Math.min(out[k] as number, p[k] as number)
      out[k + 3] = Math.max(out[k + 3] as number, p[k] as number)
    }
  return out
}

/** World boxes per drawn node, converted back to CAD Z-up millimetres. */
function glbBoxes(glb: Uint8Array) {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength)
  const jsonLength = view.getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLength)))
  const bin = glb.subarray(28 + jsonLength)
  const boxes: Box[] = []
  const names: string[] = []
  const walk = (i: number, parent: Float64Array) => {
    const node = json.nodes[i]
    names.push(node.name)
    const local = new Float64Array(node.matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
    const world = multiply(parent, local)
    if (node.mesh !== undefined) {
      const points: [number, number, number][] = []
      for (const p of json.meshes[node.mesh].primitives) {
        const accessor = json.accessors[p.attributes.POSITION]
        const viewInfo = json.bufferViews[accessor.bufferView]
        const data = new Float32Array(
          bin.buffer.slice(
            bin.byteOffset + viewInfo.byteOffset,
            bin.byteOffset + viewInfo.byteOffset + viewInfo.byteLength,
          ),
        )
        for (let v = 0; v < data.length; v += 3) {
          const x = data[v] as number
          const y = data[v + 1] as number
          const z = data[v + 2] as number
          const w = [0, 1, 2].map(
            (r) =>
              (world[r] as number) * x +
              (world[4 + r] as number) * y +
              (world[8 + r] as number) * z +
              (world[12 + r] as number),
          )
          points.push([(w[0] as number) * 1000, -(w[2] as number) * 1000, (w[1] as number) * 1000])
        }
      }
      boxes.push(box(points))
    }
    for (const c of node.children ?? []) walk(c, world)
  }
  const identity = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
  for (const n of json.scenes[0].nodes) walk(n, identity)
  return { boxes: sortBoxes(boxes), names, json }
}

/** World boxes per mesh as Open CASCADE places them when it reads the whole assembly. */
async function occtBoxes(bytes: Uint8Array) {
  const decoder = await factory()
  const result = decoder.ReadStepFile(bytes, {
    linearUnit: 'millimeter',
    linearDeflectionType: 'absolute_value',
    linearDeflection: 0.25,
    angularDeflection: 0.5,
  })
  expect(result.success).toBe(true)
  const boxes: Box[] = []
  const walk = (node: NonNullable<typeof result.root>) => {
    for (const m of node.meshes) {
      const array = result.meshes?.[m]?.attributes.position.array ?? []
      const points: [number, number, number][] = []
      for (let i = 0; i < array.length; i += 3)
        points.push([array[i] as number, array[i + 1] as number, array[i + 2] as number])
      boxes.push(box(points))
    }
    for (const c of node.children) walk(c)
  }
  if (result.root) walk(result.root)
  return sortBoxes(boxes)
}

beforeAll(async () => {
  await MeshoptSimplifier.ready
})

describe('STEP to GLB conversion', () => {
  it('keeps the limits in step with Studio', () => {
    expect(studioLimits.bytes).toBe(maxBytes)
    expect(studioLimits.nodes).toBe(maxNodes)
  })

  it('builds orthonormal frames and inverts them', () => {
    const m = frame([1, 2, 3], [0, 0, 2], [0, 3, 0.5])
    expect(Array.from(m.subarray(0, 3))).toEqual([0, 1, 0])
    expect(Array.from(m.subarray(4, 7)).map((v) => v + 0)).toEqual([-1, 0, 0])
    const product = multiply(m, invertRigid(m))
    product.forEach((v, i) => {
      expect(v).toBeCloseTo(i % 5 === 0 ? 1 : 0, 12)
    })
  })

  for (const [label, unit] of [
    ['millimetre', undefined],
    ['inch', inch],
  ] as const)
    it(`places parts where Open CASCADE does (${label})`, async () => {
      const bytes = encode(assembly(unit))
      const expected = await occtBoxes(bytes)
      const result = await convertStep(bytes, factory)
      const { boxes, names } = glbBoxes(result.glb)
      expect(result.unit).toBe(unit ? 0.0254 : 0.001)
      expect(result.unplaced).toBe(0)
      expect(result.failed).toEqual([])
      expect(names).toEqual(['Bench', 'Fixture Base', 'Rail pair', 'Fixture Rail', 'Fixture Rail'])
      expect(boxes).toHaveLength(3)
      expect(expected).toHaveLength(3)
      // The rails must differ, or a transform was dropped.
      expect(new Set(boxes.map((b) => b.map((v) => v.toFixed(1)).join())).size).toBe(3)
      boxes.forEach((b, i) => {
        b.forEach((v, k) => {
          expect(Math.abs(v - (expected[i]?.[k] as number))).toBeLessThan(0.05)
        })
      })
    })

  it('produces a GLB that Studio accepts', async () => {
    const { glb } = await convertStep(encode(assembly()), factory)
    const bytes = glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer
    const model = await loadModel(bytes, 'bench.glb')
    expect(model.triangles).toBeGreaterThan(0)
    // three.js sanitises node names on load, as for every GLB import.
    expect(model.asset.nodes.map((n) => n.label)).toEqual([
      'Bench',
      'Fixture_Base',
      'Rail_pair',
      'Fixture_Rail',
      'Fixture_Rail_1',
    ])
  })

  it('excludes products by name with everything below them', async () => {
    const result = await convertStep(encode(assembly()), factory, { exclude: /pair/i })
    expect(result.excluded).toBe(1)
    expect(glbBoxes(result.glb).names).toEqual(['Bench', 'Fixture Base'])
  })

  it('extracts each definition as its own readable STEP file', async () => {
    const file = new StepFile(encode(assembly()))
    const decoder = await factory()
    const rail = file.structure.names.indexOf('Fixture Rail')
    const part = file.part(rail)
    const indexer = new StepIndexer()
    indexer.push(part)
    expect(stepStructure(indexer.finish()).names).toEqual(['Fixture Rail'])
    const result = decoder.ReadStepFile(part, {
      linearUnit: 'millimeter',
      linearDeflectionType: 'absolute_value',
      linearDeflection: 0.25,
      angularDeflection: 0.5,
    })
    expect(result.success).toBe(true)
    expect(result.meshes?.length).toBe(1)
    expect(file.representations(file.structure.names.indexOf('Bench')).size).toBe(1)
  })

  it('rejects files without a usable unit or structure', async () => {
    await expect(
      convertStep(
        encode(assembly('(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.KILO.,.METRE.))')),
        factory,
      ),
    ).rejects.toThrow(/Unsupported STEP length unit/)
    await expect(
      convertStep(encode('ISO-10303-21;\nHEADER;\nENDSEC;\nEND-ISO-10303-21;\n'), factory),
    ).rejects.toThrow(/No STEP entities/)
  })

  it('splits normals at creases and keeps curved surfaces smooth', () => {
    // A unit cube: 8 corners, 12 triangles, sharp edges everywhere.
    const positions = new Float32Array([
      0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1,
    ])
    const quads = [
      [0, 3, 2, 1],
      [4, 5, 6, 7],
      [0, 1, 5, 4],
      [2, 3, 7, 6],
      [1, 2, 6, 5],
      [0, 4, 7, 3],
    ]
    const indices = new Uint32Array(quads.flatMap(([a, b, c, d]) => [a, b, c, a, c, d] as number[]))
    const cube = crease(positions, indices, 0.001)
    expect(cube.positions.length / 3).toBe(24)
    expect(cube.indices.length).toBe(36)
    expect(Math.max(...cube.positions)).toBeCloseTo(0.001)
    for (let i = 0; i < cube.normals.length; i += 3)
      expect(
        Math.max(...[0, 1, 2].map((k) => Math.abs(cube.normals[i + k] as number))),
      ).toBeCloseTo(1)
    // A gently folded strip shares one normal per vertex across the fold.
    const strip = crease(
      new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 2, 0.1, 1, 2, 0.1]),
      new Uint32Array([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4]),
      1,
    )
    expect(strip.positions.length / 3).toBe(6)
  })

  it('simplifies welded B-rep faces within the error', () => {
    // A flat 40 × 40 grid split into separate faces with duplicated border vertices.
    const positions: number[] = []
    const indices: number[] = []
    for (let face = 0; face < 4; face++) {
      const ox = (face % 2) * 20
      const oy = Math.floor(face / 2) * 20
      const base = positions.length / 3
      for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) positions.push(ox + i, oy + j, 0)
      for (let i = 0; i < 20; i++)
        for (let j = 0; j < 20; j++) {
          const a = base + i * 21 + j
          indices.push(a, a + 21, a + 1, a + 1, a + 21, a + 22)
        }
    }
    const piece = {
      color: [1, 1, 1] as [number, number, number],
      positions: new Float32Array(positions),
      indices: new Uint32Array(indices),
    }
    const result = simplify(piece, 0.25)
    expect(result?.indices.length).toBeLessThanOrEqual(6)
    expect(Math.max(...(result?.positions ?? []))).toBeCloseTo(0.04)
  })
})
