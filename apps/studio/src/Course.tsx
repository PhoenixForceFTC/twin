import {
  placed,
  axisRotation,
  matter,
  startPose,
  type Entity,
  type Environment,
  type FieldDefinition,
  type Vector,
} from '@twin/core'
import { Html, Line } from '@react-three/drei'
import { useEffect, useMemo } from 'react'
import { SphereGeometry, BoxGeometry, CylinderGeometry, TorusGeometry } from 'three'
import { Assembly, floorMap } from './geometry'
import { Body, Solid } from './PhysicalScene'
import { red, blue } from './courses'
import { season } from './biobuzz'
import { useStudio } from './studio'
import s from './Instruments.module.css'

function structure(f: FieldDefinition, entities: Entity[]) {
  const a = new Assembly()
  for (const e of entities) {
    if (e.role === 'retained')
      a.add(new SphereGeometry(e.size[0] / 2, 16, 12), e.color, ...e.position)
  }
  for (const v of f.visuals) {
    const [x, y, z] = v.size
    const g =
      v.asset === 'tube'
        ? new TorusGeometry((x + y) / 4, (x - y) / 4, 8, 32).scale(1, 1, (2 * z) / (x - y))
        : v.asset === 'cylinder'
          ? new CylinderGeometry(x / 2, x / 2, z, 20).rotateX(Math.PI / 2)
          : new BoxGeometry(x, y, z)
    a.add(g, v.color, ...v.position, ...v.rotation)
  }
  const h = f.side / 2
  for (const side of [-1, 1]) {
    for (const across of [true, false]) {
      const bar = (offset: number, length: number, z: number, height: number, color: string) => {
        a.box(
          across ? length : 0.029,
          across ? 0.029 : length,
          height,
          color,
          across ? offset : side * (h + 0.015),
          across ? side * (h + 0.015) : offset,
          z,
        )
      }
      bar(0, f.side, 0.012, 0.024, '#24252a')
      bar(0, f.side, f.wallHeight - 0.01, 0.02, '#a6abb4')
      for (let i = 0; i <= f.tiles; i++)
        bar((i * f.side) / f.tiles - h, 0.025, f.wallHeight / 2, f.wallHeight, '#363a43')
      if (!across) bar(0, f.side / 3, f.wallHeight, 0.008, side === 1 ? red : blue)
    }
  }
  for (const zone of f.zones) {
    const { x, y, width: w, length: l } = zone,
      color = zone.alliance === 'red' ? red : blue
    for (const sign of [-1, 1]) {
      a.box(w, 0.025, 0.002, color, x, y + (sign * (l - 0.025)) / 2, 0.002)
      a.box(0.025, l, 0.002, color, x + (sign * (w - 0.025)) / 2, y, 0.002)
    }
  }
  return a.build()
}
function Label({ at, text }: { at: Vector; text: string }) {
  return (
    <Html position={at} center zIndexRange={[1, 0]} style={{ pointerEvents: 'none' }}>
      <span className={s.coordinate}>{text}</span>
    </Html>
  )
}
function Markings({ env, entities }: { env: Environment; entities: Entity[] }) {
  const c = useStudio((s) => s.size)
  const { field: f } = env
  const half = f.side / 2
  const labels = entities.filter((e) => f.landmarks.includes(e.id))
  return (
    <>
      {Array.from({ length: f.tiles - 1 }, (_, i) => {
        const pitch =
          f.id === 'ftc-biobuzz' && f.revision === season.revision
            ? season.tilePitch.value
            : f.side / f.tiles
        const n = (i + 1 - f.tiles / 2) * pitch
        return (
          <group key={n}>
            <Line
              points={[
                [-half, n, 0.005],
                [half, n, 0.005],
              ]}
              color="#a6abaf"
            />
            <Line
              points={[
                [n, -half, 0.005],
                [n, half, 0.005],
              ]}
              color="#a6abaf"
            />
          </group>
        )
      })}
      {f.zones.map((z) => (
        <Label key={z.id} at={[z.x, z.y, 0.12]} text={z.id} />
      ))}
      {f.starts.map((start) => {
        const { x, y, heading } = startPose(f, start, c)
        const w = c.width / 2,
          h = c.length / 2
        return (
          <group key={start.id} position={[x, y, 0.012]} rotation-z={heading}>
            <Line
              points={[
                [-w, h, 0],
                [w, h, 0],
                [w, -h, 0],
                [-w, -h, 0],
                [-w, h, 0],
                [0, h, 0],
                [0, 0, 0],
              ]}
              color={start.alliance === 'red' ? red : blue}
            />
            <Label at={[0, 0, 0.24]} text={start.id} />
          </group>
        )
      })}
      {labels.map((e) => (
        <Label key={e.id} at={e.position} text={e.id} />
      ))}
    </>
  )
}
export function Course({ env, preview = false }: { env: Environment; preview?: boolean }) {
  const c = useStudio((s) => s.size)
  const f = env.field
  const wire = useStudio((s) => !preview && s.wire && !s.clean)
  const marks = useStudio((s) => !preview && s.landmarks && !s.clean)
  const entities = useMemo(() => placed(env, c), [env, c])
  const map = useMemo(() => floorMap(f.tiles, true), [f.tiles])
  const parts = useMemo(() => structure(f, entities), [f, entities])
  useEffect(() => () => map.dispose(), [map])
  useEffect(() => () => parts.dispose(), [parts])
  return (
    <group rotation-x={-Math.PI / 2}>
      <mesh>
        <planeGeometry args={[f.side, f.side]} />
        <meshStandardMaterial map={map} />
      </mesh>
      <mesh position-z={-0.03}>
        <boxGeometry args={[f.side, f.side, 0.058]} />
        <meshStandardMaterial color="#202127" />
      </mesh>
      <mesh geometry={parts}>
        <meshStandardMaterial vertexColors roughness={0.58} metalness={0.16} />
      </mesh>
      {[-1, 1].flatMap((sign) =>
        [true, false].map((across) => (
          <mesh
            key={String(across) + sign}
            position={[
              across ? 0 : sign * (f.side / 2 + 0.004),
              across ? sign * (f.side / 2 + 0.004) : 0,
              f.wallHeight / 2,
            ]}
          >
            <boxGeometry
              args={across ? [f.side, 0.008, f.wallHeight] : [0.008, f.side, f.wallHeight]}
            />
            <meshStandardMaterial color="#b9d8eb" transparent depthWrite={false} opacity={0.15} />
          </mesh>
        )),
      )}
      {f.rockers?.map((r) => (
        <Body
          key={r.id}
          id={r.id}
          position={r.pivot}
          rotation={axisRotation([1, 0, 0], r.initial)}
          preview={preview}
        >
          {r.parts.map((v) => (
            <Solid
              key={v.id}
              v={{
                ...v,
                shape: 'box',
                friction: matter.panelFriction.value,
                restitution: matter.panelRestitution.value,
              }}
              position={v.position}
              color={v.color}
              wire={wire}
            />
          ))}
          {wire && (
            <>
              <Line
                points={[
                  [-0.28, 0, 0],
                  [0.28, 0, 0],
                ]}
                color="#6bdcf1"
              />
              <mesh position={r.center}>
                <sphereGeometry args={[0.016, 12, 8]} />
                <meshBasicMaterial color="#ffd332" />
              </mesh>
            </>
          )}
          {marks && <Label at={[0, 0, 0.08]} text={r.id} />}
        </Body>
      ))}
      {entities
        .filter((e) => e.role !== 'retained')
        .map((e) =>
          e.role === 'structure' ? (
            wire && <Solid key={e.id} v={e} position={e.position} color="#6bdcf1" wire ghost />
          ) : (
            <Body key={e.id} id={e.id} preview={preview || e.fixed} position={e.position}>
              <Solid v={e} color={e.color} wire={wire} />
            </Body>
          ),
        )}
      {marks && <Markings env={env} entities={entities} />}
    </group>
  )
}
