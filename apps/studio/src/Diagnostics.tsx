import { NavigationOverlay } from './NavigationOverlay'
import { Html, Line, Edges } from '@react-three/drei'
import { FIELD } from '@twin/core'
import { memo, useMemo } from 'react'
import { offset, useStudio, wheelIds } from './studio'
import s from './Instruments.module.css'

const actual = '#66dfec',
  command = '#ffd671',
  paper = '#f2efe8'
function Arrow({ x, y, color, height }: { x: number; y: number; color: string; height: number }) {
  const len = Math.hypot(x, y)
  if (len < 0.002) return null
  const tip = Math.min(0.055, len / 2)
  return (
    <group position-y={height} rotation-y={-Math.atan2(x, y)}>
      <mesh scale-z={len - tip} position-z={-(len - tip) / 2}>
        <boxGeometry args={[0.01, 0.008, 1]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <mesh scale={tip} position-z={-len + tip / 2} rotation-x={-Math.PI / 2}>
        <coneGeometry args={[0.45, 1, 4]} />
        <meshBasicMaterial color={color} />
      </mesh>
    </group>
  )
}
// Sampling continues at rest. Avoid rebuilding the GPU line for identical points.
type Point = [number, number, number]
const Path = memo(
  function Path({ points }: { points: Point[] }) {
    return <Line points={points} lineWidth={2} color={actual} raycast={() => {}} />
  },
  (before, after) =>
    before.points.length === after.points.length &&
    before.points.every(([x, , z], i) => x === after.points[i]?.[0] && z === after.points[i]?.[2]),
)
function Trail() {
  const rows = useStudio((s) => s.history)
  const points = useMemo(() => {
    const list: Point[] = []
    for (const row of rows) {
      const prev = list.at(-1)
      if (!prev || prev[0] !== row.x_m || prev[2] !== -row.y_m)
        list.push([row.x_m, 0.009, -row.y_m])
    }
    return list
  }, [rows])
  return points.length >= 2 ? <Path points={points} /> : null
}
function Scale() {
  const field = useStudio((s) => s.environment?.field)
  const side = field?.side ?? FIELD
  const step = side / (field?.tiles ?? 6)
  return (
    <group>
      {Array.from(
        { length: (field?.tiles ?? 6) - 1 },
        (_, i) => i + 1 - (field?.tiles ?? 6) / 2,
      ).flatMap((n) =>
        [true, false].map((x) => (
          <Html
            zIndexRange={[1, 0]}
            key={String(x) + n}
            center
            position={x ? [n * step, 0.19, side / 2] : [-side / 2, 0.19, -n * step]}
            style={{ pointerEvents: 'none' }}
          >
            <span className={s.coordinate}>
              {x ? 'X' : 'Y'} {(n * step).toFixed(2)} m
            </span>
          </Html>
        )),
      )}
      <mesh position={[0, 0.02, side / 2 - 0.46]}>
        <boxGeometry args={[1, 0.01, 0.015]} />
        <meshBasicMaterial color={paper} />
      </mesh>
      {[-0.5, 0.5].map((x) => (
        <mesh key={x} position={[x, 0.02, side / 2 - 0.46]}>
          <boxGeometry args={[0.012, 0.01, 0.09]} />
          <meshBasicMaterial color={paper} />
        </mesh>
      ))}
      <Html
        zIndexRange={[1, 0]}
        center
        position={[0, 0.02, side / 2 - 0.59]}
        style={{ pointerEvents: 'none' }}
      >
        <span className={s.coordinate}>1 m</span>
      </Html>
    </group>
  )
}
export function FieldLayers() {
  const trail = useStudio((s) => s.trail && !(s.review ? s.review.auto : s.preview)),
    scale = useStudio((s) => s.scale)
  return (
    <>
      <NavigationOverlay />
      {trail && <Trail />}
      {scale && <Scale />}
    </>
  )
}
export function RobotLayers() {
  const local = useStudio((s) => s.local),
    bounds = useStudio((s) => s.bounds),
    heading = useStudio((s) => s.heading)
  const state = useStudio((s) => s.snapshot)
  const size = useStudio((s) => s.size)
  const showActual = useStudio((s) => s.actual),
    showCommand = useStudio((s) => s.command),
    wheels = useStudio((s) => s.wheels)
  const h = size.height + 0.025
  return (
    <>
      {bounds && (
        <mesh raycast={() => {}} position-y={size.height / 2}>
          <boxGeometry args={[size.width, size.height, size.length]} />
          <meshBasicMaterial visible={false} />
          <Edges color={paper} />
        </mesh>
      )}
      {local && (
        <>
          <Arrow x={0.38} y={0} height={h} color="#ff6060" />
          <Arrow x={0} y={0.38} height={h} color="#54e69c" />
          <mesh position-y={h + 0.12}>
            <boxGeometry args={[0.012, 0.24, 0.012]} />
            <meshBasicMaterial color="#53a1ff" />
          </mesh>
        </>
      )}
      {heading && <Arrow x={0} y={size.length / 2 + 0.26} color={paper} height={h + 0.01} />}
      <group rotation-y={-state.pose.heading}>
        {showCommand && (
          <Arrow
            x={state.command.x * 0.4}
            y={state.command.y * 0.4}
            height={h + 0.035}
            color={command}
          />
        )}
        {showActual && (
          <Arrow
            x={state.velocity.x * 0.4}
            y={state.velocity.y * 0.4}
            height={h + 0.065}
            color={actual}
          />
        )}
      </group>
      {wheels &&
        wheelIds.map((id, i) => {
          const p = offset(id, size),
            rate = state.rates[i] ?? 0
          return (
            <group key={id} position={[p.x, 0, -p.y]}>
              <Arrow
                x={0}
                y={((rate * size.ratio) / size.motorSpeed) * 0.22}
                color={rate < 0 ? command : actual}
                height={h}
              />
            </group>
          )
        })}
    </>
  )
}
