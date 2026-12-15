// Original MIT test geometry. Run with Node 24 from apps/studio.
import { writeFileSync } from 'node:fs'
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { ids, starter, definition, pivot } from '@twin/core'
import { wheel, chassis } from '../src/geometry.ts'
import { loadModel } from '../src/asset.ts'
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend()
  }
}
const put = (name, bytes) =>
  writeFileSync(new URL(`../public/examples/${name}`, import.meta.url), new Uint8Array(bytes))
const save = async (name, object) => {
  const bytes = await new GLTFExporter().parseAsync(object, { binary: true, trs: true })
  put(name, bytes)
  return bytes
}
const group = (name) => Object.assign(new Group(), { name })
const finish = new MeshStandardMaterial({ vertexColors: true, metalness: 0.15, roughness: 0.52 })
const solid = (name, geo) => Object.assign(new Mesh(geo, finish), { name })
const plate = solid('Chassis', chassis(starter))
await save('chassis.glb', plate)
const assembly = group('Atlas')
const base = group('Frame')
base.add(plate)
const rail = new Mesh(
  new BoxGeometry(0.09, 0.012, 0.235),
  new MeshStandardMaterial({ color: 0x255bd4 }),
)
rail.name = 'Spine'
rail.position.y = 0.15
base.add(rail)
const drive = group('Drive')
assembly.add(base, drive)
const def = definition('atlas', { ...starter, name: 'Atlas', height: 0.156 })
for (const [i, id] of ids.entries()) {
  const axle = group(`Hub_${id.toUpperCase()}`)
  const [x, y, z] = pivot(def, id)
  axle.position.set(x, z, -y)
  const roller = solid(`Rollers_${id.toUpperCase()}`, wheel(i === 0 || i === 3 ? -1 : 1))
  axle.add(roller)
  drive.add(axle)
}
const bytes = await save('atlas.glb', assembly)
const model = await loadModel(bytes, 'atlas.glb')
def.asset = { ...model.asset, source: '10100 Labs · Original TWIN fixture', license: 'MIT' }
for (const n of model.asset.nodes) {
  if (n.label === 'Frame') def.edits[n.id] = { role: 'chassis' }
  if (n.label.startsWith('Hub_')) def.edits[n.id] = { role: n.label.slice(-2).toLowerCase() }
}
writeFileSync(
  new URL('../public/examples/atlas.json', import.meta.url),
  `${JSON.stringify(def, null, 2)}\n`,
)
assembly.updateMatrixWorld(true)
const pieces = []
assembly.traverse((o) => {
  if (o.material === finish) pieces.push(o.geometry.clone().applyMatrix4(o.matrixWorld))
})
await save('flat.glb', solid('Monolith', mergeGeometries(pieces)))
assembly.rotation.x = Math.PI / 2
await save('sideways.glb', assembly)
assembly.rotation.x = 0
assembly.scale.setScalar(1000)
await save('millimetres.glb', assembly)
