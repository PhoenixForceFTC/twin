import { Line } from '@react-three/drei'
import {
  storageSlot,
  exitVector,
  restBodies,
  halfExtents,
  linkVolume,
  plus,
  unit,
  rotate,
  axisRotation,
  type Link,
  type Quaternion as Orientation,
} from '@twin/core'
import { defaults, type Volume, type BodyState, type Vector, type PhysicsSpec } from '@twin/core'
import { useRef, useMemo, type ReactNode } from 'react'
import { type Group, Quaternion, Vector3 } from 'three'
import { Edges } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { sim, switchWorld, update, useStudio } from './studio'
import { current, useBuild } from './builder'
import s from './Physics.module.css'
export function EnginePicker() {
  const packaged = useStudio((s) => !!s.environment)
  const dynamic = useStudio((s) => !!s.physical)
  return (
    <select
      aria-label="Simulation mode"
      className={s.engine}
      value={dynamic ? 'Dynamic' : 'Kinematic'}
      onChange={(e) => {
        switchWorld(
          sim.size,
          e.target.value === 'Dynamic'
            ? (current().active.doc.physics ?? defaults(sim.size))
            : null,
        )
        e.target.blur()
      }}
    >
      <option disabled={packaged}>Kinematic</option>
      <option>Dynamic</option>
    </select>
  )
}
export function ImpactLog() {
  const problem = useStudio((s) => s.problem)
  const loading = useStudio((s) => s.loading)
  const enabled = useStudio((s) => s.events && !s.clean && !!s.physical)
  const events = useStudio((s) => s.recent)
  if (loading) return <div className={s.log}>Preparing simulation…</div>
  return problem ? (
    <div className={s.log} role="alert">
      {problem}
      <button type="button" onClick={() => update({ problem: '' })}>
        Dismiss
      </button>
    </div>
  ) : enabled ? (
    <div className={s.log}>
      Collision log
      {events.slice(0, 4).map((v) => (
        <div key={v}>{v}</div>
      ))}
    </div>
  ) : null
}
export function Solid({
  v,
  wire,
  color,
  position,
  ghost = false,
}: {
  v: Volume
  wire: boolean
  color: string
  position?: Vector
  ghost?: boolean
}) {
  const [x, y, z] = v.size
  const round = v.shape === 'capsule' || v.shape === 'cylinder'
  return (
    <group position={position} rotation={v.rotation}>
      <mesh rotation-x={round ? Math.PI / 2 : 0}>
        {v.shape === 'box' ? (
          <boxGeometry args={[x, y, z]} />
        ) : v.shape === 'sphere' ? (
          <sphereGeometry args={[x / 2, 24, 16]} />
        ) : v.shape === 'cylinder' ? (
          <cylinderGeometry args={[x / 2, x / 2, z, 24]} />
        ) : (
          <capsuleGeometry args={[x / 2, Math.max(0, z - x), 8, 20]} />
        )}
        {ghost ? (
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.12}
            depthTest={false}
            depthWrite={false}
            wireframe={v.shape !== 'box'}
          />
        ) : (
          <meshStandardMaterial color={color} roughness={0.58} metalness={0.15} />
        )}
        {(wire || ghost) && (
          <Edges
            threshold={v.shape === 'box' ? 15 : 9}
            color={ghost ? color : '#6bdcf1'}
            depthTest={false}
            renderOrder={5}
          />
        )}
      </mesh>
    </group>
  )
}
export function Body({
  id,
  position,
  rotation,
  preview,
  children,
}: {
  id: string
  position: Vector
  rotation?: Orientation
  preview: boolean
  children: ReactNode
}) {
  const ref = useRef<Group>(null)
  const dest = useMemo(() => ({ q: new Quaternion(), p: new Vector3() }), [])
  useFrame(({ invalidate }) => {
    if (preview || !ref.current) return
    const ui = useStudio.getState()
    const b = (ui.review ? ui.snapshot : sim.state).physics?.bodies.find((b) => b.id === id)
    if (!b) return
    const a = ui.review ? b : (sim.previous.physics?.bodies.find((b) => b.id === id) ?? b)
    ref.current.position.fromArray(a.position).lerp(dest.p.fromArray(b.position), sim.interpolation)
    ref.current.quaternion
      .fromArray(a.rotation)
      .slerp(dest.q.fromArray(b.rotation), sim.interpolation)
    if (sim.running) invalidate()
  })
  return (
    <group ref={ref} position={position} quaternion={rotation}>
      {children}
    </group>
  )
}
function Dot({ position, color }: { position: Vector; color: string }) {
  return (
    <mesh position={position} renderOrder={8}>
      <sphereGeometry args={[0.018, 12, 8]} />
      <meshBasicMaterial color={color} depthTest={false} />
    </mesh>
  )
}
function Boundary({ volumes, color }: { volumes: Volume[]; color: string }) {
  const min = new Vector3(Infinity, Infinity, Infinity),
    max = new Vector3(-Infinity, -Infinity, -Infinity)
  for (const v of volumes) {
    const half = new Vector3(...halfExtents(v)),
      origin = new Vector3(...v.position)
    min.min(origin.clone().sub(half))
    max.max(origin.add(half))
  }
  return (
    <mesh position={min.clone().lerp(max, 0.5)}>
      <boxGeometry args={max.sub(min).toArray()} />
      <meshBasicMaterial visible={false} />
      <Edges color={color} depthTest={false} renderOrder={4} />
    </mesh>
  )
}
function Assembly({
  p,
  preview,
  carried,
}: {
  p: PhysicsSpec
  preview: boolean
  carried: ReadonlySet<string>
}) {
  const focus = useStudio((s) => (!preview && !s.review && s.panel === 'Link' ? s.highlight : ''))
  const detector = p.probes.find((q) => q.id === focus)
  const volumes = useBuild((s) => s.volumes)
  const wire = useStudio((s) => (preview ? volumes : s.wire && !s.clean))
  const center = useStudio((s) => preview || (s.center && !s.clean))
  const contacts = useStudio((s) =>
    !preview && s.contacts && !s.clean ? s.snapshot.physics?.contacts : null,
  )
  const sleep = useStudio((s) =>
    !preview && s.sleep && !s.clean ? s.snapshot.physics?.bodies : null,
  )
  const boundaries = useStudio((s) => !preview && s.boundaries && !s.clean)
  const axes = useStudio((s) => preview || (s.joints && !s.clean))
  const limits = useStudio((s) => preview || (s.limits && !s.clean))
  const rays = useStudio((s) =>
    !preview && (s.rays || detector) && !s.clean ? s.snapshot.physics?.readings : null,
  )
  const packaged = useStudio((s) => !!s.environment && !preview)
  const transport = p.transport
  const rest = useMemo(() => restBodies(p), [p])
  const extras = (parent: string) => (
    <>
      {(boundaries || sleep) && (
        <Boundary
          color={tint(parent, sleep) ?? '#edeae1'}
          volumes={[
            ...p.links.filter((j) => j.id === parent).map(linkVolume),
            ...p.colliders.filter((c) => c.parent === parent && !c.sensor),
          ]}
        />
      )}
      {p.colliders
        .filter((c) => c.parent === parent && (wire || detector?.collider === c.id))
        .map((c) => (
          <Solid
            v={c}
            key={c.id}
            position={c.position}
            wire
            ghost
            color={
              (preview && selected === c.id) || detector?.collider === c.id
                ? '#ffd671'
                : c.sensor
                  ? '#c797ff'
                  : '#54e3ff'
            }
          />
        ))}
      {p.links
        .filter((j) => j.parent === parent)
        .map((j) => (
          <JointGuide key={j.id} j={j} axes={axes} limits={limits} />
        ))}
    </>
  )
  const selected = useBuild((s) => s.item)
  const tint = (id: string, bodies?: BodyState[] | null) =>
    bodies ? (bodies.find((b) => b.id === id)?.asleep ? '#94928c' : '#63dcb0') : null
  return (
    <group rotation-x={-Math.PI / 2}>
      <Body id="chassis" preview={preview} position={[0, 0, 0]}>
        {extras('chassis')}
        {transport && wire && (
          <>
            <mesh position={transport.center} rotation-z={transport.yaw}>
              <boxGeometry args={transport.size} />
              <meshBasicMaterial transparent opacity={0.18} color="#6ceeb4" depthWrite={false} />
              <Edges color="#6ceeb4" depthTest={false} renderOrder={4} />
            </mesh>
            {Array.from({ length: Math.min(4, Math.max(0, transport.capacity)) }, (_, slot) => {
              const point = storageSlot(transport, slot)
              return (
                <Line
                  key={String(slot + 1)}
                  points={[transport.center, point, transport.origin]}
                  color="#ffc666"
                  dashed
                />
              )
            })}
            <Dot position={transport.origin} color="#ffc666" />
            {transport.mode === 'launch' && (
              <Line
                points={[transport.origin, plus(transport.origin, exitVector(transport), 0.15)]}
                color="#ffc666"
                lineWidth={2}
              />
            )}
          </>
        )}
        {preview &&
          p.probes
            .filter((q) => q.kind === 'distance')
            .map((q) => (
              <Line
                key={q.id}
                points={[q.position, plus(q.position, unit(q.direction), q.range)]}
                color="#c9a2ff"
                dashed
              />
            ))}
        {center && <Dot position={p.center} color="#ffe285" />}
      </Body>
      {p.links.map((j, i) => (
        <Body
          key={j.id}
          id={j.id}
          preview={preview}
          position={rest[i + 1]?.position ?? [0, 0, 0]}
          rotation={rest[i + 1]?.rotation}
        >
          {carried.has(j.id) ? (
            (wire || focus === j.id) && (
              <Solid v={linkVolume(j)} wire ghost color={focus === j.id ? '#ffd671' : '#54e3ff'} />
            )
          ) : (
            <Solid
              v={linkVolume(j)}
              wire={wire}
              color={
                (preview && selected === j.id) || focus === j.id
                  ? '#ffd671'
                  : j.roller
                    ? '#565760'
                    : '#50b1cb'
              }
            />
          )}
          {j.roller && !carried.has(j.id) && (
            <mesh position-z={j.size[1] / 2}>
              <boxGeometry args={[j.size[0] * 0.88, 0.012, 0.003]} />
              <meshStandardMaterial color="#ece7dc" />
            </mesh>
          )}
          {extras(j.id)}
        </Body>
      ))}
      {!preview &&
        rays?.map((r) =>
          p.probes.find((s) => s.id === r.id)?.kind === 'distance' ? (
            <group key={r.id}>
              <Line
                points={[r.origin, r.end]}
                color={focus === r.id ? '#ffd671' : '#c79aff'}
                lineWidth={2}
                dashed={r.value === null}
              />
              {r.value !== null && (
                <Dot position={r.end} color={focus === r.id ? '#ffd671' : '#c79aff'} />
              )}
            </group>
          ) : null,
        )}
      {!packaged &&
        p.objects.map((o) => (
          <Body key={o.id} id={o.id} preview={preview} position={o.position}>
            {(boundaries || (sleep && !o.fixed)) && (
              <Boundary
                color={o.fixed ? '#edeae1' : (tint(o.id, sleep) ?? '#edeae1')}
                volumes={[{ ...o, position: [0, 0, 0] }]}
              />
            )}
            <Solid
              v={o}
              wire={wire}
              color={
                preview && selected === o.id
                  ? '#ffd671'
                  : o.fixed
                    ? '#787e8b'
                    : (tint(o.id, sleep) ?? (o.shape === 'sphere' ? '#41c5ba' : '#edc364'))
              }
            />
          </Body>
        ))}
      {contacts?.map((v, i) => (
        <Dot key={String(i + 1)} position={v} color="#ff7b86" />
      ))}
    </group>
  )
}
export function PhysicalScene() {
  const build = useStudio((s) => s.building)
  const physical = useStudio((s) => s.physical)
  const doc = useBuild((s) => (s.stage === 'Physics' ? s.doc : null))
  const p = build ? (doc ? (doc.physics ?? defaults(doc.config)) : null) : physical
  // Joint bodies that carry CAD show as outlines only, like the chassis hull.
  const review = useStudio((s) => s.review?.definition)
  const active = useBuild((s) => s.active)
  const shown = review ?? active.doc
  const carried = useMemo(
    () =>
      new Set(
        !build && shown.asset?.id === active.model?.asset.id
          ? Object.values(shown.edits).flatMap((e) => (e.link ? [e.link] : []))
          : [],
      ),
    [build, shown, active.model],
  )
  return p ? (
    <Assembly key={build ? 'edit' : 'live'} p={p} preview={build} carried={carried} />
  ) : null
}
function JointGuide({ j, axes, limits }: { j: Link; axes: boolean; limits: boolean }) {
  const axis = unit(j.axis)
  const side: Vector = Math.abs(axis[0]) > 0.9 ? [-axis[1], axis[0], 0] : [0, axis[2], -axis[1]]
  const points: Vector[] = Array.from({ length: 33 }, (_, i) => {
    const u = j.min + ((j.max - j.min) * i) / 32
    return j.kind === 'prismatic'
      ? plus(j.anchor, axis, u)
      : plus(j.anchor, rotate(axisRotation(axis, u), unit(side)), 0.115)
  })
  return (
    <>
      {axes && (
        <>
          <Dot position={j.anchor} color="#ffc666" />
          {j.kind !== 'fixed' && (
            <Line
              points={[plus(j.anchor, axis, -0.07), plus(j.anchor, axis, 0.09)]}
              color="#ffc666"
              lineWidth={2}
            />
          )}
        </>
      )}
      {limits && !j.continuous && j.kind !== 'fixed' && (
        <Line points={points} color="#fc99aa" lineWidth={3} dashed />
      )}
    </>
  )
}
