import { ids, pivot, type Id, type RobotDefinition } from '@twin/core'
import { Box3, Vector3 } from 'three'
import { layout, measure, point, renderPoint } from './spatial'
import type { Model } from './asset'

export function inspectAssembly(doc: RobotDefinition, model: Model | null) {
  const warnings: string[] = []
  const preview = model ? layout(model, doc) : null
  const groups = {
    chassis: new Box3(),
    fl: new Box3(),
    fr: new Box3(),
    rl: new Box3(),
    rr: new Box3(),
  }
  const measured = preview ? measure(preview.box) : null
  const centers: Partial<Record<Id, ReturnType<typeof point>>> = {}
  if (preview && measured) {
    for (const [key, p] of preview.parts) {
      const role = doc.edits[key]?.role
      if (role) groups[role].union(p.box)
    }
    if (groups.chassis.isEmpty())
      warnings.push('Select the body and assign Chassis. Unmapped parts follow the body.')
    if (Math.abs(preview.box.min.y) > 0.005)
      warnings.push('The model is off the floor. Center and ground it in Align.')
    if (
      (['width', 'length', 'height'] as const).some(
        (k) => Math.abs(doc.config[k] - measured[k]) > 0.01,
      )
    )
      warnings.push(
        'Visual size differs from the simulation envelope by over 10 mm. Check scale or confirm dimensions.',
      )
    if (doc.asset?.nodes.filter((n) => n.mesh).length === 1)
      warnings.push(
        'Single mesh. Export separate wheels for independent motion, or show fallback wheels.',
      )
    const missing = ids.filter((id) => groups[id].isEmpty())
    if (missing.length)
      warnings.push(
        missing.join(', ').toUpperCase() +
          (doc.fallback
            ? ' · Check fallback wheels for overlap or hidden mappings.'
            : ' · No visible mapped wheels. The drive still runs.'),
      )
  }
  for (const id of ids) {
    const p = renderPoint(pivot(doc, id))
    const label = `${id.toUpperCase()} · `
    if (!groups[id].isEmpty()) {
      const center = groups[id].getCenter(new Vector3())
      centers[id] = point(center)
      if (p.distanceTo(center) > 0.005)
        warnings.push(`${label}pivot is over 5 mm from the visual center.`)
      const s = measure(groups[id])
      if (Math.abs(s.height / 2 - doc.config.radius) > 0.005)
        warnings.push(`${label}check wheel radius against half the visual height.`)
    }
    const [x, y, z] = point(p)
    if (
      Math.abs(x - ((id[1] === 'l' ? -1 : 1) * doc.config.track) / 2) > 0.005 ||
      Math.abs(y - ((id[0] === 'f' ? 1 : -1) * doc.config.wheelbase) / 2) > 0.005 ||
      Math.abs(z - doc.config.radius) > 0.005
    )
      warnings.push(`${label}pivot differs from the symmetric drive layout.`)
    if (Math.abs(renderPoint(doc.wheels[id].axis).normalize().x) < 0.99)
      warnings.push(`${label}spin axis differs from the mecanum axle (X).`)
  }
  const { fl, fr, rl, rr } = centers
  const suggested =
    fl && fr && rl && rr
      ? {
          track: (fr[0] - fl[0] + rr[0] - rl[0]) / 2,
          wheelbase: (fl[1] + fr[1] - rl[1] - rr[1]) / 2,
          radius: (fl[2] + fr[2] + rl[2] + rr[2]) / 4,
        }
      : null
  return { preview, measured, centers, suggested, warnings }
}
