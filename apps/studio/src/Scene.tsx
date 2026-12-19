import { Course } from './Course'
import { presentation } from './studio'
import { PhysicalScene } from './PhysicalScene'
import { Bench, Imported } from './Assembly'
import { current, useBuild } from './builder'
import { layout } from './spatial'
import { pivot, validateConfig } from '@twin/core'
import { FieldLayers, RobotLayers } from './Diagnostics'
import { Grid, OrbitControls } from '@react-three/drei'
import { Canvas, type ThreeEvent, useFrame, useThree } from '@react-three/fiber'
import { FIELD, RADIUS, WALL_HEIGHT } from '@twin/core'
import { type ComponentRef, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { type Group, type Mesh, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three'
import { chassis, floorMap, perimeter, shadowMap, wheel } from './geometry'
import { isWheel, offset, type Part, sim, update, useStudio, wheelIds } from './studio'

const selectionColor = '#f2efe8'
const pick = (part: Part) => (e: ThreeEvent<MouseEvent>) => {
  e.stopPropagation()
  if (e.delta < 4) update({ selected: part })
}
function Frame({
  width,
  length,
  y,
  thin = false,
}: {
  width: number
  length: number
  y: number
  thin?: boolean
}) {
  const t = thin ? 0.005 : 0.012
  const size = Math.min(width, length) * 0.23
  return (
    <group position-y={y}>
      {[-1, 1].flatMap((x) =>
        [-1, 1].map((z) => (
          <group key={x * 2 + z} position={[(x * width) / 2, 0, (z * length) / 2]}>
            <mesh position-x={(-x * size) / 2}>
              <boxGeometry args={[size, t, t]} />
              <meshBasicMaterial color={selectionColor} />
            </mesh>
            <mesh position-z={(-z * size) / 2}>
              <boxGeometry args={[t, t, size]} />
              <meshBasicMaterial color={selectionColor} />
            </mesh>
          </group>
        )),
      )}
    </group>
  )
}
function Shadow({
  width,
  length,
  opacity,
  y,
}: {
  width: number
  length: number
  opacity: number
  y: number
}) {
  const map = useMemo(shadowMap, [])
  useEffect(() => () => map.dispose(), [map])
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={y} raycast={() => {}}>
      <planeGeometry args={[width, length]} />
      <meshBasicMaterial transparent opacity={opacity} map={map} depthWrite={false} />
    </mesh>
  )
}
export function Sandbox() {
  const rails = useMemo(perimeter, [])
  const map = useMemo(floorMap, [])
  useEffect(
    () => () => {
      rails.dispose()
      map.dispose()
    },
    [rails, map],
  )
  const selected = useStudio((s) => !s.clean && s.selected === 'field')
  return (
    <group onClick={pick('field')}>
      <Shadow width={FIELD * 1.43} length={FIELD * 1.43} opacity={0.86} y={-0.062} />
      <mesh position-y={-0.03}>
        <boxGeometry args={[FIELD, 0.058, FIELD]} />
        <meshStandardMaterial color="#181920" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2}>
        <planeGeometry args={[FIELD, FIELD]} />
        <meshStandardMaterial map={map} />
      </mesh>
      <mesh geometry={rails}>
        <meshStandardMaterial vertexColors metalness={0.27} roughness={0.6} />
      </mesh>
      {[-1, 1].flatMap((i) =>
        [true, false].map((across) => (
          <mesh
            key={String(across) + i}
            position={[
              across ? 0 : i * (FIELD / 2 + 0.02),
              WALL_HEIGHT / 2,
              across ? i * (FIELD / 2 + 0.02) : 0,
            ]}
            rotation-y={across ? 0 : Math.PI / 2}
          >
            <boxGeometry args={[FIELD, WALL_HEIGHT - 0.02, 0.008]} />
            <meshStandardMaterial transparent opacity={0.2} color="#acc3df" depthWrite={false} />
          </mesh>
        )),
      )}
      {selected && <Frame width={FIELD + 0.04} length={FIELD + 0.04} y={0.17} />}
    </group>
  )
}
function Robot() {
  const build = useStudio((s) => s.building)
  const original = useBuild((s) => (build ? s : s.active))
  const review = useStudio((s) => s.review)
  const doc = review?.definition ?? original.doc
  const model = doc.asset?.id === original.model?.asset.id ? original.model : null
  const hidden = useStudio((s) => !build && !s.clean && s.hideRobot)
  const mounts = useStudio((s) => !build && !s.clean && s.mounts)
  const hide = useBuild((s) => build && s.stage === 'Physics' && !s.visuals)
  const part = useStudio((s) => (s.clean || build ? null : s.selected))
  const active = useStudio((s) => s.size)
  const size = useMemo(() => {
    if (build) {
      try {
        return validateConfig(doc.config)
      } catch {
        return active
      }
    }
    return active
  }, [build, active, doc.config])
  const invalidate = useThree((s) => s.invalidate)
  useEffect(
    () =>
      useStudio.subscribe((current, prev) => {
        if (
          current.status !== prev.status ||
          (current.snapshot !== prev.snapshot &&
            (current.status !== 'Running' ||
              current.snapshot.angles.some((angle, i) => angle !== prev.snapshot.angles[i]) ||
              prev.snapshot.rates.some((rate) => rate !== 0) ||
              current.snapshot.physics?.joints.some(
                (j, i) => j.position !== prev.snapshot.physics?.joints[i]?.position,
              )))
        )
          invalidate()
      }),
    [invalidate],
  )
  const ref = useRef<Group>(null)
  const wheels = useRef<(Mesh | null)[]>([])
  const frame = useMemo(() => chassis(size), [size])
  const pair = useMemo(() => [wheel(-1), wheel(1)] as const, [])
  useEffect(() => () => frame.dispose(), [frame])
  useEffect(
    () => () => {
      for (const g of pair) g.dispose()
    },
    [pair],
  )
  useFrame(({ invalidate }) => {
    if (!ref.current) return
    const { pose, angles } = presentation()
    ref.current.position.set(build ? 0 : pose.x, 0, build ? 0 : -pose.y)
    ref.current.rotation.y = build ? 0 : pose.heading
    wheels.current.forEach((w, i) => {
      if (w) {
        const id = wheelIds[i]
        if (model && id) {
          const [x, y, z] = doc.wheels[id].axis
          w.quaternion.setFromAxisAngle(
            spinAxis.set(x, z, -y).normalize(),
            build ? 0 : -(angles[i] ?? 0),
          )
        } else w.rotation.x = build ? 0 : -(angles[i] ?? 0)
      }
    })
    if (sim.running && sim.state.rates.some((rate) => rate !== 0)) invalidate()
  })
  const diagnostics = useStudio(
    (s) => s.local || s.command || s.actual || s.wheels || s.bounds || s.heading,
  )
  const { width, length, height } = size
  return (
    <group visible={!hide} ref={ref} onClick={model ? undefined : pick('robot')}>
      {mounts && (
        <group rotation-x={-Math.PI / 2}>
          {wheelIds.map((id) => {
            const [x, y, z] = pivot(doc, id)
            return (
              <mesh key={id} position={[x, y, z - size.radius]} renderOrder={9}>
                <sphereGeometry args={[0.008]} />
                <meshBasicMaterial depthTest={false} color="#54e3ff" />
              </mesh>
            )
          })}
          {doc.attachments.map((a) => (
            <mesh key={a.id} position={a.position} renderOrder={9}>
              <sphereGeometry args={[0.006]} />
              <meshBasicMaterial depthTest={false} color="#ffd671" />
            </mesh>
          ))}
        </group>
      )}
      <group visible={!hidden}>
        <Shadow width={width * 1.5} length={length * 1.5} opacity={0.93} y={0.002} />
        {build && <Bench doc={doc} />}
        {model ? (
          <Imported model={model} doc={doc} build={build} />
        ) : (
          <mesh geometry={frame} onClick={pick(part === 'robot' ? 'chassis' : 'robot')}>
            <meshStandardMaterial vertexColors roughness={0.5} metalness={0.2} />
          </mesh>
        )}
        {wheelIds.map((id, i) => {
          if (model && (!doc.fallback || Object.values(doc.edits).some((e) => e.role === id)))
            return null
          const [x, y, z] = pivot(doc, id)
          const p = model ? { x, y } : offset(id, size)
          return (
            <group key={id} position={[p.x, 0, -p.y]}>
              <mesh
                position-y={model ? z : size.radius}
                scale={[1, size.radius / RADIUS, size.radius / RADIUS]}
                ref={(m) => {
                  wheels.current[i] = m
                }}
                geometry={pair[i === 0 || i === 3 ? 0 : 1]}
                onClick={pick(id)}
              >
                <meshStandardMaterial vertexColors metalness={0.23} roughness={0.55} />
              </mesh>
              {(part === id || part === 'drive') && (
                <Frame
                  width={0.084}
                  length={2 * size.radius + 0.03}
                  y={size.radius * 2 + 0.01}
                  thin
                />
              )}
            </group>
          )
        })}
      </group>
      {part && diagnostics && <RobotLayers />}
      {part === 'robot' && <Frame width={width + 0.09} length={length + 0.09} y={0.012} />}
      {part === 'chassis' && (
        <Frame width={size.track - 0.046} length={length + 0.024} y={height + 0.012} />
      )}
      {part === 'robot' && (
        <mesh position={[0, height, -length / 2 - 0.08]} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[0.052, 3, Math.PI / 2]} />
          <meshBasicMaterial color={selectionColor} />
        </mesh>
      )}
    </group>
  )
}
const spinAxis = new Vector3()
const direction = new Vector3(0.57, 0.85, 1).normalize()
const fov = 36
const tangent = Math.tan((fov * Math.PI) / 360)
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

function CameraRig() {
  const building = useStudio((s) => s.building)
  const ortho = useStudio((s) => s.orthographic)
  const request = useStudio((s) => s.camera)
  const { width, height } = useThree((s) => s.size)
  const set = useThree((s) => s.set)
  const invalidate = useThree((s) => s.invalidate)
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  const cameras = useMemo(
    () => ({
      perspective: new PerspectiveCamera(fov, 1, 0.01, 100),
      ortho: new OrthographicCamera(-1, 1, 1, -1, 0.01, 100),
    }),
    [],
  )
  const camera = ortho ? cameras.ortho : cameras.perspective
  const last = useRef<typeof camera | null>(null)
  const move = useRef<{ position: Vector3; target: Vector3; zoom: number } | null>(null)
  const home = Math.max(6.65, (9.1 * height) / width)
  const orbitTarget = useMemo(() => new Vector3(-0.035, 0, 0.41), [])
  const previousRequest = useRef<typeof request | null>(null)
  const autoFit = useRef(true)
  useLayoutEffect(() => {
    const prev = last.current
    const target = orbitTarget
    controls.current?.target.copy(target)
    const dist = prev?.position.distanceTo(target) ?? home
    if (!prev) camera.position.copy(direction).multiplyScalar(home).add(target)
    else if (prev !== camera) {
      move.current = null
      camera.position.copy(prev.position)
      if (camera instanceof OrthographicCamera) camera.zoom = height / (2 * dist * tangent)
      else
        camera.position
          .sub(target)
          .setLength(height / (2 * tangent * prev.zoom))
          .add(target)
    }
    if (camera instanceof PerspectiveCamera) camera.aspect = width / height
    else {
      camera.left = -width / 2
      camera.right = width / 2
      camera.top = height / 2
      camera.bottom = -height / 2
    }
    camera.updateProjectionMatrix()
    camera.lookAt(target)
    camera.updateMatrixWorld()
    last.current = camera
    set({ camera })
    invalidate()
  }, [camera, width, height, set, invalidate, home, orbitTarget])
  useLayoutEffect(() => {
    const orbit = controls.current
    if (!orbit) return
    const action = request.action
    if (previousRequest.current === request && !autoFit.current) return
    previousRequest.current = request
    autoFit.current = action === 'home' || action === 'top'
    const target = orbit.target.clone()
    const ray = camera.position.clone().sub(target)
    let distance = ortho ? height / (2 * tangent * camera.zoom) : ray.length()
    if (building && (action === 'home' || action === 'focus' || action === 'top')) {
      const { model, doc, selected } = current()
      const scene = model ? layout(model, doc) : null
      const box = action === 'focus' ? (scene?.parts.get(selected)?.box ?? scene?.box) : scene?.box
      if (box && !box.isEmpty()) {
        box.getCenter(target)
        distance =
          Math.max(...box.getSize(new Vector3()).toArray()) * 2.85 * Math.max(1, height / width)
      } else {
        target.set(0, 0.08, 0)
        distance = 1.32
      }
      if (action === 'home') ray.copy(direction)
      if (
        current().stage === 'Physics' &&
        action === 'focus' &&
        current().doc.physics?.links.length
      ) {
        target.set(0, 0.17, 0)
        distance = 1.96
      }
      if (current().stage === 'Physics' && action !== 'focus') {
        target.set(0, 0.05, 0)
        distance = 4.6 * Math.max(1, height / width)
      }
      if (action === 'top') ray.set(0, 1, 0.00001)
    } else if (action === 'home' || action === 'top') {
      target.set(0, 0, 0)
      if (action === 'home' && !ortho) target.set(-0.035, 0, 0.41)
      ray.copy(action === 'home' ? direction : new Vector3(0, 1, 0.00001))
      distance = action === 'home' ? home : 6.75 * Math.max(1, height / width)
    } else if (action === 'focus') {
      const part = useStudio.getState().selected
      const { snapshot, physical, size, focusBody, review } = useStudio.getState()
      const { x, y, heading } = snapshot.pose
      if (part === 'field') {
        ray.copy(direction)
        target.set(-0.035, 0, 0.41)
        if (ortho) target.set(0, 0, 0)
        distance = home
      } else {
        target.set(x, size.height / 2, -y)
        distance = Math.max(size.length, size.width) * 2.85
        if (physical?.links.length) {
          target.y = 0.18
          distance = Math.max(distance, 1.96)
        }
        if (review && focusBody !== 'chassis') {
          const b = snapshot.physics?.bodies.find((b) => b.id === focusBody)
          if (b) {
            target.set(b.position[0], b.position[2], -b.position[1])
            distance = 1.15
          }
        }
        if (isWheel(part)) {
          const { doc, model } = current().active
          const [px, py] = pivot(doc, part)
          const p = model ? { x: px, y: py } : offset(part, size)
          target.add(new Vector3(p.x, 0, -p.y).applyAxisAngle(new Vector3(0, 1, 0), heading))
          // Approach the outside hub so the chassis cannot hide the selected wheel.
          ray.set(Math.sign(p.x), 0.55, 0.35).applyAxisAngle(new Vector3(0, 1, 0), heading)
          distance = 0.55
        }
      }
    } else distance *= action === 'in' ? 0.75 : 1 / 0.75
    distance = Math.min(building ? 5000 : 18, Math.max(building ? 0.06 : 0.32, distance))
    camera.far = building ? 15000 : 100
    camera.near = building ? 0.002 : 0.01
    camera.updateProjectionMatrix()
    const position = ray
      .setLength(ortho ? (building ? Math.max(7, distance) : 7) : distance)
      .add(target)
    const zoom = ortho ? height / (2 * distance * tangent) : 1
    if (reduced()) {
      move.current = null
      camera.position.copy(position)
      camera.zoom = zoom
      camera.updateProjectionMatrix()
      orbit.target.copy(target)
      orbit.update()
      // Picking can run before the next render when motion is reduced.
      camera.updateMatrixWorld()
    } else move.current = { position, target, zoom }
    invalidate()
  }, [request, camera, height, width, invalidate, ortho, home, building])
  useFrame(({ invalidate }, dt) => {
    const next = move.current,
      orbit = controls.current
    if (!orbit || !next) return
    const done =
      reduced() ||
      (camera.position.distanceTo(next.position) < 0.001 &&
        Math.abs(next.zoom - camera.zoom) < 0.01)
    const t = done ? 1 : 1 - Math.exp(-13 * Math.min(dt, 0.05))
    camera.position.lerp(next.position, t)
    orbit.target.lerp(next.target, t)
    camera.zoom += (next.zoom - camera.zoom) * t
    camera.updateProjectionMatrix()
    orbit.update()
    if (done) move.current = null
    invalidate()
  })
  const canvas = useThree((s) => s.gl.domElement)
  useEffect(() => {
    function interrupt(e: MouseEvent) {
      if (e.type === 'pointermove' && !e.buttons) return
      move.current = null
      autoFit.current = false
    }
    canvas.addEventListener('wheel', interrupt)
    canvas.addEventListener('pointermove', interrupt)
    return () => {
      canvas.removeEventListener('wheel', interrupt)
      canvas.removeEventListener('pointermove', interrupt)
    }
  }, [canvas])
  return (
    <OrbitControls
      ref={controls}
      camera={camera}
      makeDefault
      enableDamping={!reduced()}
      dampingFactor={0.16}
      minDistance={building ? 0.06 : 0.32}
      maxDistance={building ? 5000 : 18}
      minZoom={height / ((building ? 10000 : 36) * tangent)}
      maxZoom={height / ((building ? 0.12 : 0.64) * tangent)}
      maxPolarAngle={Math.PI / 2 - 0.07}
      onChange={(e) => {
        if (e) orbitTarget.copy(e.target.target)
      }}
    />
  )
}

function Orientation() {
  const q = useMemo(() => new Vector3(), [])
  useFrame(({ camera }) => {
    const svg = document.getElementById('orientation')
    if (!svg) return
    const inv = camera.quaternion.clone().invert()
    for (let i = 0; i < 3; i++) {
      q.set(Number(i === 0), Number(i === 2), -Number(i === 1)).applyQuaternion(inv)
      const g = svg.children[i]
      const x = String(q.x * 28),
        y = String(-q.y * 28)
      g?.children[0]?.setAttribute('x2', x)
      g?.children[0]?.setAttribute('y2', y)
      g?.children[1]?.setAttribute('transform', `translate(${x},${y})`)
    }
  })
  return null
}

function World() {
  const build = useStudio((s) => s.building)
  const env = useStudio((s) => s.environment)
  const pitch = env ? env.field.side / env.field.tiles : FIELD / 6
  const grid = useStudio((s) => s.grid)
  const clean = useStudio((s) => s.clean)
  const axes = useStudio((s) => s.axes && !s.clean)
  return (
    <>
      <CameraRig />
      <Orientation />
      <hemisphereLight intensity={1.55} color="#f1f6ff" groundColor="#9ca4b7" />
      <directionalLight position={[3, 6, 2]} intensity={1.83} />
      <directionalLight position={[-3, 2, -4]} intensity={0.85} color="#cadbff" />
      {grid && (
        <Grid
          position-y={build ? -0.001 : -0.065}
          args={[50, 50]}
          cellSize={build ? 0.05 : pitch / 2}
          cellColor="#343330"
          sectionSize={build ? 0.25 : pitch}
          sectionColor="#45433f"
          sectionThickness={1.1}
          fadeDistance={15}
          fadeStrength={1.4}
        />
      )}
      {axes && (
        <group position-y={0.012}>
          {['#ff6060', '#54e69c', '#53a1ff'].map((color, i) => (
            <mesh key={color} position={[i === 0 ? 1 : 0, i === 2 ? 0.5 : 0, i === 1 ? -1 : 0]}>
              <boxGeometry args={[i === 0 ? 2 : 0.009, i === 2 ? 1 : 0.009, i === 1 ? 2 : 0.009]} />
              <meshBasicMaterial color={color} />
            </mesh>
          ))}
        </group>
      )}
      {!build &&
        (env ? (
          <group onClick={pick('field')}>
            <Course env={env} />
          </group>
        ) : (
          <Sandbox />
        ))}
      {!build && !clean && <FieldLayers />}
      <Robot />
      <PhysicalScene />
    </>
  )
}
export function Scene() {
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 1.75]}
      gl={{ antialias: true }}
      camera={{ position: [3, 4, 5] }}
      fallback={<p>WebGL 2 is required for the 3D viewport.</p>}
    >
      <World />
    </Canvas>
  )
}
