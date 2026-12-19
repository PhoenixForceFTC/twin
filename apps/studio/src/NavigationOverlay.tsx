import { Line } from '@react-three/drei'
import {
  nearest,
  polyline,
  separation,
  type Pose,
  type XY,
  type Trajectory,
  type Trace,
} from '@twin/core'
import { memo, useMemo } from 'react'
import { colors } from './Navigation'
import { useStudio } from './studio'

type Point = [number, number, number]
const point = (p: XY): Point => [p.x, 0.022, -p.y]
function Stroke({
  path,
  color,
  width = 2,
  order = 10,
  dash = false,
}: {
  path: XY[]
  color: string
  width?: number
  order?: number
  dash?: boolean
}) {
  const points = useMemo(() => path.map(point), [path])
  if (points.length < 2) return null
  return (
    <Line
      points={points}
      color={color}
      lineWidth={width}
      dashed={dash}
      dashSize={0.034}
      gapSize={0.026}
      transparent
      depthTest={false}
      depthWrite={false}
      renderOrder={order}
      raycast={() => {}}
    />
  )
}
function Pin({ p, color, radius = 0.024 }: { p: XY; color: string; radius?: number }) {
  return (
    <mesh position={point(p)} renderOrder={23} raycast={() => {}}>
      <sphereGeometry args={[radius, 12, 8]} />
      <meshBasicMaterial color={color} transparent depthTest={false} depthWrite={false} />
    </mesh>
  )
}
function Bearing({ p, color, size = 0.14 }: { p: Pose; color: string; size?: number }) {
  const move = (f: number, l: number) => ({
    x: p.x - f * Math.sin(p.heading) - l * Math.cos(p.heading),
    y: p.y + f * Math.cos(p.heading) - l * Math.sin(p.heading),
  })
  const end = move(size, 0)
  return (
    <>
      <Stroke
        path={[p, end, move(size * 0.65, size * 0.26), end, move(size * 0.65, -size * 0.26)]}
        width={3}
        color={color}
        order={22}
      />
      <Pin p={p} color={color} />
    </>
  )
}
const Reference = memo(function Reference({ plan, line }: { plan: Trajectory; line: XY[] }) {
  const mask = useStudio((w) => w.navigationLayers)
  return (
    <>
      {mask.planned && <Stroke path={line} color={colors.planned} width={6} />}
      {mask.poses && <Bearing p={plan.start} color={colors.poses} />}
      {plan.segments.map((s, i) => {
        const start = plan.segments[i - 1]?.end ?? plan.start
        return (
          <group key={String(i) + s.end.x}>
            {mask.controls && s.controls.length > 0 && (
              <>
                <Stroke
                  path={[start, ...s.controls, s.end]}
                  color={colors.controls}
                  dash
                  width={1.5}
                />
                {s.controls.map((p, j) => (
                  <Pin key={String(j) + p.x} p={p} color={colors.controls} radius={0.018} />
                ))}
              </>
            )}
            {mask.poses && <Bearing p={s.end} color={colors.planned} size={0.19} />}
          </group>
        )
      })}
    </>
  )
})
const Tracks = memo(function Tracks({
  trace,
  count,
  second = false,
}: {
  trace: Trace
  count: number
  second?: boolean
}) {
  const mask = useStudio((w) => w.navigationLayers)
  const points = useMemo(() => trace.samples.slice(0, count), [trace, count])
  const actual = useMemo(() => points.map((s) => s.actual), [points])
  const estimate = useMemo(() => points.map((s) => s.estimate), [points])
  const hits = useMemo(() => points.filter((s) => s.collisions).slice(0, 128), [points])
  if (second)
    return mask.compare ? (
      <Stroke path={actual} color={colors.compare} order={16} width={3} dash />
    ) : null
  return (
    <>
      {mask.driven && <Stroke path={actual} color={colors.driven} order={12} width={3.5} />}
      {mask.estimate && (
        <Stroke path={estimate} color={colors.estimate} order={14} width={2} dash />
      )}
      {mask.hits &&
        hits.map((s, i) => (
          <Pin key={String(i) + s.actual.x} p={s.actual} color={colors.hits} radius={0.046} />
        ))}
    </>
  )
})
export function NavigationOverlay() {
  const trace = useStudio((w) => (w.review ? w.review.auto : w.trace))
  const preview = useStudio((w) => (w.review ? null : w.preview))
  const second = useStudio((w) => w.comparison?.auto)
  const plan = trace?.plan ?? preview
  const line = useMemo(() => (plan ? polyline(plan) : []), [plan])
  const tick = useStudio((w) => (trace ? w.snapshot.tick : 0))
  const mask = useStudio((w) => w.navigationLayers)
  if (!plan) return null
  const sample = trace?.samples[tick]
  const q = sample && nearest(sample.actual, line)
  return (
    <>
      <Reference plan={plan} line={line} />
      {trace && <Tracks trace={trace} count={trace.samples.length} />}
      {second && <Tracks trace={second} count={second.samples.length} second />}
      {mask.error && sample && q && separation(sample.actual, q) > 0.0001 && (
        <Stroke path={[sample.actual, q]} color={colors.error} order={20} width={3} />
      )}
      {sample && mask.poses && mask.driven && <Bearing p={sample.actual} color={colors.driven} />}
      {sample && mask.poses && mask.estimate && (
        <Bearing p={sample.estimate} color={colors.estimate} size={0.09} />
      )}
    </>
  )
}
