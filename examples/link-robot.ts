import {
  defaults,
  definition,
  mechanism,
  starter,
  type RobotDefinition,
} from '../packages/core/src/index.ts'

/** Uses ordinary RobotDefinition v2 fields, including the original Phase 03 cube. */
export function linkRobot(): RobotDefinition {
  const doc = definition('link-bench')
  const p = defaults(starter)
  p.links = [mechanism('arm')]
  const hull = p.colliders[0]
  if (!hull) throw Error('Missing starter hull')
  p.colliders.push({
    ...hull,
    id: 'bumper',
    position: [0, 0.29, 0.08],
    size: [0.2, 0.1, 0.1],
    sensor: true,
  })
  p.probes = [
    {
      id: 'frontRay',
      name: 'range',
      kind: 'distance',
      position: [0, 0.23, 0.09],
      direction: [0, 1, 0],
      range: 2,
      collider: '',
    },
    {
      id: 'frontSwitch',
      name: 'touch',
      kind: 'touch',
      position: [0, 0, 0],
      direction: [0, 1, 0],
      range: 1,
      collider: 'bumper',
    },
  ]
  return { ...doc, physics: p }
}
