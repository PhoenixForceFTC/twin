import { TransformControls } from '@react-three/drei'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useMemo, useEffect } from 'react'
import { Box3Helper, Group, Matrix4, Vector3, Box3 } from 'three'
import { type RobotDefinition, pivot } from '@twin/core'
import { objects, type Model } from './asset'
import { angles, assemble, rotation, renderPoint, point, targetFrame } from './spatial'
import { select, setFrame, useBuild } from './builder'
import { presentation, update, useStudio } from './studio'

type Assembly = ReturnType<typeof assemble>
function Manipulator({ assembly, doc }: { assembly: Assembly; doc: RobotDefinition }) {
  const { selected, snap, local, tool } = useBuild()
  const rig = useMemo(() => {
    const part = assembly.parts.get(selected)
    const proxy = new Group()
    const frame = targetFrame(doc, selected)
    const start = part?.anchor ?? renderPoint(frame.position)
    const orientation = part?.orientation ?? rotation(frame.rotation)
    proxy.position.copy(start)
    proxy.quaternion.copy(orientation)
    proxy.updateMatrix()
    const inverse = proxy.matrix.clone().invert()
    const object = objects(assembly.root).get(selected) ?? assembly.root
    const parent = part?.parent ?? new Matrix4()
    const bind = part?.world ?? new Matrix4()
    const preview = () => {
      proxy.updateMatrix()
      object.matrixAutoUpdate = false
      object.matrix.copy(parent).invert().multiply(proxy.matrix).multiply(inverse).multiply(bind)
      object.matrixWorldNeedsUpdate = true
    }
    const commit = () => {
      const position = point(proxy.position.clone().sub(start).add(renderPoint(frame.position)))
      const turn = proxy.quaternion
        .clone()
        .multiply(orientation.clone().invert())
        .multiply(rotation(frame.rotation))
      setFrame({ ...frame, position, rotation: angles(turn) })
    }
    return { proxy, preview, commit }
  }, [assembly, doc, selected])
  if (tool === 'select') return null
  return (
    <>
      <primitive object={rig.proxy} />
      <TransformControls
        object={rig.proxy}
        mode={tool}
        space={local ? 'local' : 'world'}
        size={0.8}
        translationSnap={snap ? 0.005 : null}
        rotationSnap={snap ? Math.PI / 12 : null}
        onObjectChange={rig.preview}
        onMouseUp={rig.commit}
      />
    </>
  )
}
export function Imported({
  doc,
  model,
  build,
}: {
  doc: RobotDefinition
  model: Model
  build: boolean
}) {
  const selected = useBuild((s) => s.selected)
  const part = useStudio((s) => (s.clean ? null : s.selected))
  const preview = useBuild((s) => s.stage === 'Physics')
  const assembly = useMemo(() => assemble(model, doc), [doc, model])
  const outline = useMemo(() => {
    const box = new Box3()
    if (build) box.copy(assembly.parts.get(selected)?.box ?? assembly.box)
    else if (part && part !== 'robot')
      for (const p of assembly.parts.values())
        if (p.role === part || (part === 'drive' && p.role && p.role !== 'chassis'))
          box.union(p.box)
    if (!box.isEmpty()) return new Box3Helper(box.expandByScalar(0.002), 0xa7dcff)
  }, [assembly, build, selected, part])
  useEffect(() => () => outline?.dispose(), [outline])
  useFrame(() => {
    if (build) {
      assembly.animate([], undefined, preview)
      return
    }
    const sample = presentation()
    assembly.animate(sample.angles, sample.joints, true, sample.rollers)
  })
  function pick(e: ThreeEvent<MouseEvent>) {
    e.stopPropagation()
    const id = assembly.byObject.get(e.object.uuid)
    if (e.delta >= 4 || !id) return
    if (build) select(id)
    else update({ selected: assembly.parts.get(id)?.role ?? 'robot' })
  }
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: R3F pointer target mirrored by Assembly Explorer buttons. */}
      <group onClick={pick}>
        <primitive object={assembly.root} dispose={null} />
      </group>
      {outline && <primitive object={outline} />}
      {build && <Manipulator assembly={assembly} doc={doc} />}
    </>
  )
}
export function Bench({ doc }: { doc: RobotDefinition }) {
  const { width, length, height } = doc.config
  const role = useBuild((s) => s.role)
  const stage = useBuild((s) => s.stage)
  const front = length >= 0.1 && length <= 1 ? length / 2 : 0.225
  return (
    <>
      <group position={[0, (height > 0.01 && height <= 1 ? height : 0.16) + 0.008, -front - 0.06]}>
        <mesh>
          <boxGeometry args={[0.006, 0.003, 0.098]} />
          <meshBasicMaterial color="#66dfac" />
        </mesh>
        <mesh rotation-x={-Math.PI / 2} position-z={-0.06}>
          <coneGeometry args={[0.021, 0.044, 4]} />
          <meshBasicMaterial color="#66dfac" />
        </mesh>
      </group>
      {width > 0 && width <= 1 && length > 0 && length <= 1 && (
        <group position-y={0.001}>
          {[-1, 1].map((side) => (
            <group key={side}>
              <mesh position-x={(side * width) / 2}>
                <boxGeometry args={[0.002, 0.001, length]} />
                <meshBasicMaterial color="#999894" />
              </mesh>
              <mesh position-z={(side * length) / 2}>
                <boxGeometry args={[width, 0.001, 0.002]} />
                <meshBasicMaterial color="#999894" />
              </mesh>
            </group>
          ))}
        </group>
      )}
      {stage === 'Configure' && role !== 'chassis' && (
        <group position={renderPoint(pivot(doc, role))}>
          <mesh renderOrder={10}>
            <sphereGeometry args={[0.008]} />
            <meshBasicMaterial depthTest={false} color="#73e7ff" />
          </mesh>
          <arrowHelper
            args={[
              renderPoint(doc.wheels[role].axis).normalize(),
              new Vector3(),
              0.14,
              0x73e7ff,
              0.018,
              0.015,
            ]}
          />
        </group>
      )}
    </>
  )
}
