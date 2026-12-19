import { useEffect, useRef, useState } from 'react'
import { OrthographicCamera } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { ArrowRight, ChevronDown, Download, FolderOpen, X } from 'lucide-react'
import {
  FIELD,
  defaults,
  fieldLimit,
  canStage,
  parseField,
  parseScenario,
  setup,
  validateEnvironment,
  type Environment,
  type FieldDefinition,
  type FieldScenario,
} from '@twin/core'
import { current } from './builder'
import { degrees, playback, sim, switchWorld, update, useStudio } from './studio'
import { biobuzz, practiceFields } from './courses'
import { Course } from './Course'
import { Sandbox } from './Scene'
import { Solid } from './PhysicalScene'
import s from './EnvironmentPicker.module.css'

const fields = [biobuzz, ...practiceFields]
function PlanCamera() {
  const size = useThree((s) => s.size)
  return (
    <OrthographicCamera
      makeDefault
      position={[0, 6, 0]}
      rotation-x={-Math.PI / 2}
      zoom={Math.min(size.width, size.height) / 4.15}
    />
  )
}
function Preview({ env, top }: { env: Environment | null; top: boolean }) {
  const size = sim.size
  const pose = env?.scenario.pose ?? { x: 0, y: 0, heading: 0 }
  const p = useStudio((s) => s.physical)
  const objects = p?.objects ?? []
  return (
    <Canvas
      frameloop="demand"
      dpr={1.5}
      camera={{ position: [3.3, 4.5, 5.3], fov: 36, near: 0.01, far: 40 }}
      onCreated={({ camera }) => camera.lookAt(0, 0, 0)}
    >
      {top && <PlanCamera />}
      <hemisphereLight intensity={1.65} />
      <directionalLight position={[3, 6, 2]} intensity={1.8} />
      {env ? (
        <Course env={env} preview />
      ) : (
        <>
          <Sandbox />
          <group rotation-x={-Math.PI / 2}>
            {objects.map((o) => (
              <Solid
                key={o.id}
                v={o}
                position={o.position}
                wire={false}
                color={o.fixed ? '#787e8b' : '#edc364'}
              />
            ))}
          </group>
        </>
      )}
      <group rotation-y={pose.heading} position={[pose.x, 0, -pose.y]}>
        <mesh position-y={size.height / 2}>
          <boxGeometry args={[size.width, size.height, size.length]} />
          <meshStandardMaterial color="#eeeae1" />
        </mesh>
        <mesh position={[0, size.height + 0.003, -size.length * 0.24]} rotation-x={-Math.PI / 2}>
          <coneGeometry args={[0.074, 0.133, 3]} />
          <meshBasicMaterial color="#131313" />
        </mesh>
      </group>
    </Canvas>
  )
}
function Numeric({
  label,
  value,
  change,
}: {
  label: string
  value: number
  change: (v: number) => void
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        step="any"
        value={Number.isFinite(value) ? Number(value.toFixed(7)) : ''}
        onChange={(e) => change(e.target.valueAsNumber)}
      />
    </label>
  )
}
function Editor({ close }: { close: () => void }) {
  const live = useStudio((s) => s.environment)
  const physical = useStudio((s) => s.physical)
  const loading = useStudio((s) => s.loading)
  const [env, setEnv] = useState(live)
  const [message, error] = useState('')
  const [top, setTop] = useState(true)
  const [piece, select] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [extra, setExtra] = useState<FieldDefinition | null>(
    live && !fields.includes(live.field) ? live.field : null,
  )
  const choices = extra ? [...fields, extra] : fields
  const spec = physical ?? current().active.doc.physics ?? defaults(sim.size)
  const f = env?.field,
    scenario = env?.scenario
  const movable = f?.entities.filter(canStage) ?? []
  const target = movable.find((e) => e.id === piece) ?? movable[0]
  const move = scenario?.moves.find((m) => m.id === target?.id)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  function change(next: Environment | null) {
    error('')
    setEnv(next)
  }
  function patch(data: Partial<FieldScenario>) {
    if (env) change({ ...env, scenario: { ...env.scenario, ...data } })
  }
  function preset(field: FieldDefinition, id?: string) {
    const next = setup(
      field,
      sim.size,
      field.starts.find((v) => v.id === id),
    )
    if (practiceFields.includes(field)) next.scenario.obstacles = true
    if (id && scenario)
      next.scenario = {
        ...scenario,
        alliance: next.scenario.alliance,
        id,
        pose: next.scenario.pose,
      }
    change(next)
  }
  async function read(file: File) {
    try {
      if (file.size > fieldLimit * 2)
        throw Error('Choose a field up to 256 KiB or scenario up to 512 KiB.')
      const raw = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
      if (JSON.parse(raw)?.scenario !== undefined) {
        const next = parseScenario(raw, sim.size)
        setExtra(next.field)
        change(next)
      } else {
        if (file.size > fieldLimit) throw Error('Field exceeds 256 KiB.')
        const field = parseField(raw)
        setExtra(field)
        preset(field)
      }
    } catch (e) {
      error(String(e))
    }
  }
  async function save() {
    if (!env) return
    try {
      validateEnvironment(env, sim.size, spec)
      const { initialize, RapierBackend } = await import('@twin/physics')
      await initialize()
      const candidate = new RapierBackend(spec, undefined, env)
      try {
        candidate.reset(sim.size)
      } finally {
        candidate.dispose()
      }
      const link = document.createElement('a')
      link.download = `${env.scenario.id}.scenario.json`
      link.href = URL.createObjectURL(new Blob([JSON.stringify(env)], { type: 'application/json' }))
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    } catch (e) {
      error(String(e))
    }
  }
  async function load() {
    try {
      if (env) validateEnvironment(env, sim.size, spec)
      if (await switchWorld(sim.size, env ? spec : physical, env)) {
        update({ camera: { action: 'home' }, selected: 'robot', clean: false })
        close()
      } else error(useStudio.getState().problem)
    } catch (e) {
      error(String(e))
    }
  }
  const finite =
    scenario &&
    Object.values(scenario.pose).every((v) => Number.isFinite(v) && Math.abs(v) < 10) &&
    scenario.moves.every((m) => Math.abs(m.x) < 3 && Math.abs(m.y) < 3)
  return (
    <dialog
      aria-label="Competition environments"
      className={s.dialog}
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault()
        if (!loading) close()
      }}
    >
      <header>
        <strong>Environments</strong>
        <button type="button" onClick={() => input.current?.click()}>
          <FolderOpen />
          Open field or scenario
        </button>
        <input
          hidden
          type="file"
          ref={input}
          aria-label="Field or scenario file"
          accept=".json"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) read(file)
            e.target.value = ''
          }}
        />
        <button type="button" aria-label="Close environments" onClick={close}>
          <X />
        </button>
      </header>
      <div className={s.layout}>
        <div className={s.left}>
          <div className={s.views}>
            <span>Robot footprint</span>
            {['Top', 'Perspective'].map((v, i) => (
              <button
                type="button"
                aria-pressed={top === (i === 0)}
                onClick={() => setTop(i === 0)}
                key={v}
              >
                {v}
              </button>
            ))}
          </div>
          <div className={s.preview}>
            {!env || finite ? (
              <Preview env={env} top={top} />
            ) : (
              <span>Enter a position to preview</span>
            )}
          </div>
          <section>
            <h3>
              {f?.season ?? 'General'} · v{f?.revision ?? '1.0.0'} · {(f?.side ?? FIELD).toFixed(4)}{' '}
              m square
            </h3>
            <p>
              {f?.limitations ??
                'Original six-tile sandbox. Retains your current mode and configured test props in Dynamic mode.'}
            </p>
            {f && (
              <small>
                {f.source}
                <br />
                {f.license}
              </small>
            )}
          </section>
        </div>
        <div className={s.options}>
          <label>
            Environment
            <select
              value={f ? choices.indexOf(f) : -1}
              onChange={(e) => {
                const field = choices[Number(e.target.value)]
                if (field) preset(field)
                else change(null)
              }}
            >
              <option value={-1}>Sandbox</option>
              {choices.map((item, i) => (
                <option key={item.id + (item === extra ? ' local' : '')} value={i}>
                  {item.name}
                  {item === extra ? ' · local' : ''}
                </option>
              ))}
            </select>
          </label>
          {f && scenario ? (
            <>
              <div className={s.pair}>
                <label>
                  Alliance
                  <select
                    value={scenario.alliance}
                    onChange={(e) =>
                      preset(f, f.starts.find((v) => v.alliance === e.target.value)?.id)
                    }
                  >
                    {[...new Set(f.starts.map((v) => v.alliance))].map((v) => (
                      <option key={v} value={v}>
                        {v === 'red' ? 'Red' : 'Blue'}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Start
                  <select
                    value={
                      f.starts.some((v) => v.id === scenario.id && v.alliance === scenario.alliance)
                        ? scenario.id
                        : ''
                    }
                    onChange={(e) => preset(f, e.target.value)}
                  >
                    <option value="" disabled>
                      Custom
                    </option>
                    {f.starts
                      .filter((v) => v.alliance === scenario.alliance)
                      .map((v) => (
                        <option key={v.id}>{v.id}</option>
                      ))}
                  </select>
                </label>
              </div>
              <div className={s.triple}>
                {(['x', 'y', 'heading'] as const).map((k) => (
                  <Numeric
                    key={k}
                    label={k === 'heading' ? 'Yaw °' : `${k.toUpperCase()} m`}
                    value={k === 'heading' ? degrees(scenario.pose.heading) : scenario.pose[k]}
                    change={(v) =>
                      patch({
                        id: 'custom',
                        pose: { ...scenario.pose, [k]: k === 'heading' ? (v * Math.PI) / 180 : v },
                      })
                    }
                  />
                ))}
              </div>
              <div className={s.pair}>
                {f.entities.some((e) => !['optional', 'structure'].includes(e.role)) && (
                  <label>
                    Pieces
                    <select
                      value={scenario.pieces}
                      onChange={(e) => patch({ pieces: e.target.value as FieldScenario['pieces'] })}
                    >
                      <option value="all">All staged</option>
                      <option value="loose">Loose only</option>
                      <option value="none">None</option>
                    </select>
                  </label>
                )}
                <Numeric
                  label="Floor friction"
                  value={scenario.friction}
                  change={(v) => patch({ friction: v })}
                />
              </div>
              {target && scenario.pieces !== 'none' && (
                <>
                  <label>
                    Move piece or stage NECTAR
                    <select value={target.id} onChange={(e) => select(e.target.value)}>
                      {movable.map((v) => (
                        <option key={v.id}>{v.id}</option>
                      ))}
                    </select>
                  </label>
                  <div className={s.pair}>
                    {(['x', 'y'] as const).map((k, i) => (
                      <Numeric
                        key={k}
                        label={`Piece ${k.toUpperCase()} m`}
                        value={move?.[k] ?? target.position[i] ?? 0}
                        change={(v) =>
                          patch({
                            moves: [
                              ...scenario.moves.filter((m) => m.id !== target.id),
                              {
                                id: target.id,
                                x: move?.x ?? target.position[0],
                                y: move?.y ?? target.position[1],
                                [k]: v,
                              },
                            ],
                          })
                        }
                      />
                    ))}
                  </div>
                </>
              )}
              {f.entities.some((e) => e.role === 'optional') && (
                <label className={s.check}>
                  <input
                    type="checkbox"
                    checked={scenario.obstacles}
                    onChange={(e) => patch({ obstacles: e.target.checked })}
                  />
                  Optional obstacles
                </label>
              )}
              <button type="button" onClick={save}>
                <Download />
                Save scenario
              </button>
            </>
          ) : (
            <p>Select a field to configure a Dynamic run. Your robot stays in the workspace.</p>
          )}
        </div>
      </div>
      <footer>
        <span role={message ? 'alert' : undefined}>
          {message || `${sim.size.name} · Load resets time and motion`}
        </span>
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button type="button" onClick={load} disabled={loading}>
          Load field <ArrowRight />
        </button>
      </footer>
    </dialog>
  )
}
export function EnvironmentPicker() {
  const [open, set] = useState(false)
  const name = useStudio((s) => s.environment?.field.name ?? 'Sandbox')
  return (
    <>
      <button
        type="button"
        aria-label="Choose environment"
        className={s.trigger}
        onClick={() => {
          playback('pause')
          set(true)
        }}
      >
        <span>{name}</span>
        <ChevronDown />
      </button>
      {open && <Editor close={() => set(false)} />}
    </>
  )
}
