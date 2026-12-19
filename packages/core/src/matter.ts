import { DT } from './constants.ts'

export type Verification = 'SPECIFIED' | 'DERIVED' | 'ESTIMATED' | 'MEASURED' | 'UNKNOWN'
export interface Parameter {
  readonly value: number
  readonly unit: string
  readonly source: string
  readonly revision: string
  readonly status: Verification
  readonly tolerance?: number
}
export function parameter(
  value: number,
  unit: string,
  source: string,
  revision: string,
  status: Verification,
  tolerance?: number,
): Parameter {
  return { value, unit, source, revision, status, tolerance }
}
export const matterRevision = '1.0.0'
export const provisional = (value: number, unit: string) =>
  parameter(value, unit, 'TWIN F1 model, pending F5', matterRevision, 'ESTIMATED')
const numerical = (value: number, unit = 'count') =>
  parameter(value, unit, 'TWIN convergence fixtures', matterRevision, 'ESTIMATED')
export const matter = {
  gravity: parameter(9.80665, 'm/s²', 'CGPM standard gravity', '1901', 'SPECIFIED'),
  tick: parameter(DT, 's', 'Core 1/HZ', matterRevision, 'DERIVED'),
  allowedError: numerical(0.0002, 'm'),
  prediction: numerical(0.001, 'm'),
  sweptRadiusFraction: numerical(1 / 3, '1'),
  solverIterations: numerical(8),
  ccdSubsteps: numerical(4),
  shellFactor: parameter(
    2 / 3,
    '1',
    'Uniform thin spherical shell I/(mr²)',
    matterRevision,
    'DERIVED',
  ),
  staticFriction: provisional(0.48, '1'),
  dynamicFriction: provisional(0.38, '1'),
  slipSpeed: provisional(0.04, 'm/s'),
  restitution: provisional(0.28, '1'),
  rolling: provisional(0.018, '1'),
  supportNormalZ: numerical(0.7, '1'),
  panelFriction: provisional(0.5, '1'),
  panelRestitution: provisional(0, '1'),
  structureRestitution: provisional(0.04, '1'),
  wallFriction: provisional(0.5, '1'),
  wallRestitution: provisional(0, '1'),
  tileFriction: provisional(0.6, '1'),
  tileRestitution: provisional(0, '1'),
  linearDamping: provisional(0, '1/s'),
  angularDamping: provisional(0.04, '1/s'),
  // Force = area × (-drag × |v| v + lift × radius × ω cross v).
  drag: provisional(0.28, 'kg/m³'),
  lift: provisional(0, 'kg/m³'),
} as const
