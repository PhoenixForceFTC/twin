import {
  displacements,
  identity,
  ids,
  pivot,
  type RollerState,
  type JointState,
  type Frame,
  type Vector,
  type Role,
  type RobotDefinition,
} from '@twin/core'
import { Box3, Euler, Matrix4, Mesh, Quaternion, Vector3, type Object3D } from 'three'
import { formDigest, rotorBindings } from './daisy.ts'
import { objects, type Model } from './asset.ts'

export const renderPoint = ([x, y, z]: Vector) => new Vector3(x, z, -y)
export const point = ({ x, y, z }: Vector3): Vector => [x, -z, y]
const basis = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2)
export function rotation(v: Vector) {
  return new Quaternion()
    .setFromEuler(new Euler(...v))
    .premultiply(basis)
    .multiply(basis.clone().invert())
}
export function angles(q: Quaternion): Vector {
  const e = new Euler().setFromQuaternion(
    q.clone().premultiply(basis.clone().invert()).multiply(basis),
  )
  return [e.x, e.y, e.z]
}
export function transform(f: Frame, anchor = new Vector3()) {
  return new Matrix4()
    .compose(
      renderPoint(f.position).add(anchor),
      rotation(f.rotation),
      new Vector3().setScalar(f.scale),
    )
    .multiply(new Matrix4().makeTranslation(anchor.clone().negate()))
}
export function measure(box: Box3) {
  const s = box.getSize(new Vector3())
  return { width: s.x, length: s.z, height: s.y }
}
export function centerFloor(f: Frame, box: Box3): Frame {
  const center = box.getCenter(new Vector3())
  center.y = box.min.y
  return { ...f, position: point(renderPoint(f.position).sub(center)) }
}
interface Part {
  world: Matrix4
  local: Matrix4
  parent: Matrix4
  box: Box3
  anchor: Vector3
  orientation: Quaternion
  role?: Role
  hidden: boolean
}
// Bind transforms are read only. Bounds refer to unanimated visible geometry.
export function layout(model: Model, d: RobotDefinition) {
  const source = objects(model.root)
  const parts = new Map<string, Part>()
  const alignment = transform(d.alignment)
  const box = new Box3()
  const nodes = model.asset.nodes
  for (const n of nodes) {
    const o = source.get(n.id)
    if (!o) throw new Error('Assembly reference missing')
    const parent = n.parent ? parts.get(n.parent) : undefined
    const prior = parent?.world ?? alignment
    const world = prior.clone().multiply(o.matrix)
    const edit = d.edits[n.id]
    const anchor = new Vector3().setFromMatrixPosition(world)
    const orientation = o.quaternion
      .clone()
      .premultiply(parent?.orientation ?? rotation(d.alignment.rotation))
    if (edit?.frame) {
      world.premultiply(transform(edit.frame, anchor))
      anchor.add(renderPoint(edit.frame.position))
      orientation.premultiply(rotation(edit.frame.rotation))
    }
    if (
      !world.elements.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e10) ||
      Math.abs(world.determinant()) < 1e-30
    )
      throw new Error('Transform exceeds the supported range')
    const local = parent ? prior.clone().invert().multiply(world) : world.clone()
    const hidden = !!(edit?.hidden || parent?.hidden)
    const bounds = new Box3()
    if (o instanceof Mesh && !hidden) bounds.copy(o.geometry.boundingBox).applyMatrix4(world)
    const role = edit?.role ?? parent?.role
    parts.set(n.id, {
      world,
      local,
      parent: parent ? prior : new Matrix4(),
      box: bounds,
      anchor,
      orientation,
      role,
      hidden,
    })
  }
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i]
    if (!n) continue
    const b = parts.get(n.id)?.box
    if (b) (n.parent ? parts.get(n.parent)?.box : box)?.union(b)
  }
  return { parts, box }
}
export function targetFrame(d: RobotDefinition, id: string) {
  return id ? (d.edits[id]?.frame ?? identity()) : d.alignment
}
// Conjugate robot-local spin into the parent frame, retaining affine bind matrices.
export function assemble(model: Model, d: RobotDefinition) {
  const root = model.root.clone()
  const { parts, box } = layout(model, d)
  const byObject = new Map<string, string>()
  const spins: ((angles: readonly number[]) => void)[] = []
  const links = d.physics?.links ?? []
  const index = new Map(links.map((j, i) => [j.id, i]))
  // Each node follows the nearest bound joint at or above it, or the chassis (-1).
  const carrier = new Map<string, number>()
  const rotors = new Map<
    string,
    { shaft: 'wheel' | 'transfer'; sign: number; pre: Matrix4; post: Matrix4 }
  >()
  if (d.physics?.rollers && model.asset.id === formDigest) {
    for (const { ids, center, shaft, sign } of rotorBindings)
      for (const n of ids) {
        const id = `n${n}`,
          p = parts.get(id)
        if (!p) continue
        const pivot = renderPoint([...center])
        rotors.set(id, {
          shaft,
          sign,
          pre: new Matrix4().makeTranslation(pivot),
          post: new Matrix4().makeTranslation(pivot.negate()).multiply(p.world),
        })
      }
  }
  const moved: {
    id: string
    o: Object3D
    own: number
    above: number
    rest: Matrix4
    parent: Matrix4
  }[] = []
  const parents = new Map<string, string | null>()
  for (const n of model.asset.nodes) {
    parents.set(n.id, n.parent)
    const above = carrier.get(n.parent ?? '') ?? -1
    const link = d.edits[n.id]?.link
    const own = link === undefined ? above : (index.get(link) ?? above)
    carrier.set(n.id, own)
  }
  for (const [id, o] of objects(root)) {
    const p = parts.get(id)
    if (!p) continue
    const link = d.edits[id]?.link
    if (link !== undefined || rotors.has(id)) {
      moved.push({
        id,
        o,
        own: carrier.get(id) ?? -1,
        above: carrier.get(parents.get(id) ?? '') ?? -1,
        rest: p.world,
        parent: p.parent,
      })
    }
    byObject.set(o.uuid, id)
    o.matrixAutoUpdate = false
    o.matrix.copy(p.local)
    o.matrixWorldNeedsUpdate = true
    o.visible = !p.hidden
    const role = d.edits[id]?.role
    if (!role || role === 'chassis') continue
    const axis = renderPoint(d.wheels[role].axis).normalize()
    const center = renderPoint(pivot(d, role))
    const pre = p.parent.clone().invert().multiply(new Matrix4().makeTranslation(center))
    const post = new Matrix4().makeTranslation(center.negate()).multiply(p.world)
    const turn = new Matrix4()
    const index = ids.indexOf(role)
    spins.push((angles) => {
      o.matrix
        .copy(pre)
        .multiply(turn.makeRotationAxis(axis, -(angles[index] ?? 0)))
        .multiply(post)
      o.matrixWorldNeedsUpdate = true
    })
  }
  const shifts = links.map(() => new Matrix4())
  const place = new Matrix4()
  const turn = new Quaternion()
  const inverse = basis.clone().invert()
  const unit = new Vector3(1, 1, 1)
  const still = new Matrix4()
  let last = ''
  const spinMatrix = new Matrix4()
  function pose(joints?: readonly JointState[], initial = false, rollers?: RollerState) {
    if (!d.physics || !moved.length) return
    const positions = links.map(
      (j) => joints?.find((s) => s.id === j.id)?.position ?? (initial ? j.initial : 0),
    )
    const key = [...positions, rollers?.wheel.angle, rollers?.transfer.angle].join()
    if (key === last) return
    last = key
    displacements(d.physics, positions).forEach((t, i) => {
      const [x, y, z, w] = t.rotation
      turn.set(x, y, z, w).premultiply(basis).multiply(inverse)
      shifts[i]?.compose(renderPoint(t.position), turn, unit)
    })
    for (const m of moved) {
      const above = shifts[m.above] ?? still
      place.copy(above).multiply(m.parent).invert()
      m.o.matrix.copy(place).multiply(shifts[m.own] ?? still)
      const rotor = rotors.get(m.id)
      if (rotor && rollers)
        m.o.matrix
          .multiply(rotor.pre)
          .multiply(spinMatrix.makeRotationX(rotor.sign * rollers[rotor.shaft].angle))
          .multiply(rotor.post)
      else m.o.matrix.multiply(m.rest)
      m.o.matrixWorldNeedsUpdate = true
    }
  }
  return {
    root,
    parts,
    box,
    byObject,
    animate: (
      angles: readonly number[],
      joints?: readonly JointState[],
      initial = false,
      rollers?: RollerState,
    ) => {
      for (const spin of spins) spin(angles)
      pose(joints, initial, rollers)
    },
  }
}
