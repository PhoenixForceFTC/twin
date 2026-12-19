import { relay } from './relay'
import { ReviewButton } from './Replay'
import { leaveReview } from './studio'
import { Field, XYZ } from './Fields'
import { PhysicsInspector, PhysicsTree } from './PhysicsEditor'
import {
  ids,
  identity,
  parameters,
  pivot,
  type Id,
  type Role,
  type Vector,
  type RobotDefinition,
  type RobotConfig,
  type Frame,
} from '@twin/core'
import { useEffect, useMemo, useRef, useState, memo } from 'react'
import {
  ArrowRight,
  Box,
  Boxes,
  ChevronDown,
  ChevronRight,
  Check,
  ChevronsUpDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileBox,
  Focus,
  FolderOpen,
  HardDrive,
  MousePointer2,
  Move3d,
  Plus,
  Redo2,
  Rotate3d,
  Save,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react'
import {
  assignMotor,
  cancel,
  current,
  detach,
  discard,
  edit,
  empty,
  enterBuild,
  example,
  failure,
  mayReplace,
  nodeEdit,
  receive,
  replace,
  select,
  setBuild,
  setFrame,
  simulate,
  steps,
  undo,
  useBuild,
  verified,
  type Step,
} from './builder'
import { download, list, load, openFile, remove, save } from './library'
import { camera, format, titles, update, useStudio } from './studio'
import { centerFloor, targetFrame } from './spatial'
import { inspectAssembly } from './mapping'
import b from './Builder.module.css'

function go(stage: Step) {
  if (stage === 'Physics' || current().stage === 'Physics') camera('home')
  setBuild({ stage, tool: 'select' })
  update({ inspector: true })
}
function config(patch: Partial<RobotConfig>) {
  edit({ config: { ...current().doc.config, ...patch } })
}
function newRobot() {
  if (mayReplace()) replace(empty(), 'Import')
}
function duplicate() {
  const { doc, model } = current()
  replace({
    doc: {
      ...doc,
      id: crypto.randomUUID(),
      config: { ...doc.config, name: `${doc.config.name.slice(0, 27)} copy` },
    },
    model,
  })
  setBuild({ note: 'New copy. Rename it and save locally.' })
}
async function persist() {
  const { doc, model } = current()
  try {
    await save({ doc, model })
    if (doc === current().doc)
      setBuild({
        revision: current().revision + 1,
        dirty: false,
        note: 'Saved in this browser.',
        error: '',
      })
  } catch (e) {
    failure(e)
  }
}
export function Modes() {
  const review = useStudio((s) => !!s.review)
  const build = useStudio((s) => s.building)
  return (
    <nav className={b.modes} aria-label="Workspace mode">
      <button
        type="button"
        aria-pressed={build}
        onClick={() => {
          if (review) leaveReview()
          if (!build) enterBuild()
        }}
      >
        Build
      </button>
      <button
        type="button"
        aria-pressed={!build && !review}
        onClick={() => {
          if (review) leaveReview()
          if (build) go('Validate')
        }}
      >
        Simulate
      </button>
      {!build && <ReviewButton />}
    </nav>
  )
}
export function Commands() {
  const { past, future, busy } = useBuild()
  return (
    <div className={b.commands}>
      <button type="button" title="Undo" disabled={!past.length || !!busy} onClick={() => undo()}>
        <Undo2 />
      </button>
      <button
        type="button"
        title="Redo"
        disabled={!future.length || !!busy}
        onClick={() => undo(true)}
      >
        <Redo2 />
      </button>
      <button type="button" disabled={!!busy} onClick={persist}>
        <Save />
        Save
      </button>
      <button
        type="button"
        disabled={!!busy}
        onClick={() => {
          try {
            download()
            setBuild({ note: 'Package exported.', error: '' })
          } catch (e) {
            failure(e)
          }
        }}
      >
        <Download />
        Export
      </button>
      <button type="button" title="Discard draft" onClick={discard}>
        <X />
        Close
      </button>
    </div>
  )
}
export function Tools() {
  const { model, tool, local, snap } = useBuild()
  if (!model || useBuild.getState().stage === 'Physics') return null
  return (
    <div className={b.gizmos}>
      {(
        [
          ['select', MousePointer2],
          ['translate', Move3d],
          ['rotate', Rotate3d],
        ] as const
      ).map(([mode, Icon]) => (
        <button
          type="button"
          key={mode}
          title={mode}
          aria-pressed={tool === mode}
          onClick={() => {
            go('Align')
            setBuild({ tool: mode })
          }}
        >
          <Icon />
          {mode}
        </button>
      ))}
      <button type="button" title="Transform axes" onClick={() => setBuild({ local: !local })}>
        {local ? 'Local' : 'World'}
      </button>
      <button
        type="button"
        aria-pressed={snap}
        title="Snap to 5 mm or 15°"
        onClick={() => setBuild({ snap: !snap })}
      >
        Snap
      </button>
    </div>
  )
}
export function Guide() {
  const { stage, error, busy, note, dirty } = useBuild()
  const next = stage === 'Physics' ? 'Validate' : steps[steps.indexOf(stage) + 1]
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        document.querySelector('dialog[open]')
      )
        return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        undo(e.shiftKey)
      }
      if (e.key === 'Escape') setBuild({ tool: 'select' })
    }
    function drag(e: DragEvent) {
      e.preventDefault()
    }
    function drop(e: DragEvent) {
      e.preventDefault()
      const file = e.dataTransfer?.files[0]
      if (file) openFile(file)
    }
    window.addEventListener('keydown', key)
    window.addEventListener('dragover', drag)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('dragover', drag)
      window.removeEventListener('drop', drop)
    }
  }, [])
  return (
    <footer className={b.guide}>
      <nav>
        {([...steps.slice(0, 3), 'Physics', 'Validate'] as Step[]).map((name, i) => (
          <button type="button" key={name} aria-pressed={name === stage} onClick={() => go(name)}>
            <small>0{i + 1}</small>
            {name}
          </button>
        ))}
      </nav>
      <div role={error ? 'alert' : 'status'}>
        {busy || error || note || (dirty ? 'Unsaved draft' : 'Robot Builder')}{' '}
        {busy && (
          <button type="button" onClick={cancel}>
            Cancel
          </button>
        )}
      </div>
      <button
        type="button"
        disabled={!!busy}
        className={b.primary}
        onClick={() => (next ? go(next) : simulate())}
      >
        {next ? `Next · ${next}` : 'Apply & simulate'} <ArrowRight />
      </button>
    </footer>
  )
}
function Picker() {
  const ref = useRef<HTMLInputElement>(null)
  const model = useBuild((s) => s.model)
  return (
    <>
      <input
        type="file"
        hidden
        aria-label="Robot file"
        accept=".step,.stp,.glb,.gltf,.twin,.json"
        ref={ref}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) openFile(f)
          e.target.value = ''
        }}
      />
      <button type="button" onClick={() => ref.current?.click()}>
        <Upload />
        {model ? 'Replace' : 'Import file'}
      </button>
    </>
  )
}
function Library() {
  const [rows, set] = useState<Awaited<ReturnType<typeof list>>>([])
  useEffect(() => {
    let live = true
    list()
      .then((rows) => {
        if (live) set(rows)
      })
      .catch(failure)
    return () => {
      live = false
    }
  }, [])
  return (
    <section className={b.library}>
      <h3>On this device</h3>
      {!rows.length && (
        <p>Save a robot to keep it here. Export a package to move it to another browser.</p>
      )}
      {rows.map((row) => (
        <div key={row.id}>
          <button
            type="button"
            onClick={async () => {
              if (await receive((_, signal) => load(row.id, signal)))
                setBuild({ dirty: false, note: 'Loaded from this browser.' })
            }}
          >
            <strong>{row.name}</strong>
            <small>{row.file}</small>
            <small>
              {[row.width, row.length, row.height].map((x) => Math.round(x * 1000)).join(' × ')} mm
            </small>
          </button>
          <button
            type="button"
            title={`Delete ${row.name}`}
            onClick={async () => {
              if (confirm(`Delete ${row.name} and its stored asset from this browser?`))
                try {
                  await remove(row.id)
                  set(await list())
                  if (current().doc.id === row.id)
                    setBuild({ dirty: true, note: 'Library copy deleted. Draft retained.' })
                } catch (e) {
                  failure(e)
                }
            }}
          >
            <Trash2 />
          </button>
        </div>
      ))}
    </section>
  )
}
const Tree = memo(function Tree({ doc }: { doc: RobotDefinition }) {
  const selected = useBuild((s) => s.selected)
  const [filter, search] = useState('')
  const [closed, fold] = useState(new Set<string>())
  const [scroll, move] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const rows = useMemo(() => {
    const nodes = doc.asset?.nodes ?? []
    const branches = new Set(nodes.map((n) => n.parent))
    const labels = new Map(nodes.map((n) => [n.id, doc.edits[n.id]?.alias || n.label]))
    const visible = new Map<string, { depth: number; role?: string; hidden: boolean }>()
    const rows = []
    for (const n of nodes) {
      const parent = visible.get(n.parent ?? '')
      if (!filter && n.parent && (!parent || closed.has(n.parent))) continue
      const e = doc.edits[n.id]
      const depth = filter ? 0 : (parent?.depth ?? -1) + 1
      const hidden = !!(e?.hidden || parent?.hidden)
      const role = e?.link ?? e?.role ?? parent?.role
      visible.set(n.id, { depth, hidden, role })
      const label = labels.get(n.id) ?? n.label
      if (filter && !`${label} ${role ?? 'unmapped'}`.toLowerCase().includes(filter.toLowerCase()))
        continue
      rows.push({ ...n, depth, hidden, role, label, branch: branches.has(n.id) })
    }
    return rows
  }, [doc.asset, doc.edits, filter, closed])
  useEffect(() => {
    const i = rows.findIndex((n) => n.id === selected)
    const el = ref.current
    if (el && i >= 0 && (i * 30 < el.scrollTop || i * 30 + 30 > el.scrollTop + el.clientHeight))
      el.scrollTop = i * 30
  }, [selected, rows])
  useEffect(() => {
    if (!selected) return
    const parents = new Map(doc.asset?.nodes.map((n) => [n.id, n.parent]))
    fold((old) => {
      const next = new Set(old)
      for (let id = parents.get(selected); id; id = parents.get(id)) next.delete(id)
      return next.size === old.size ? old : next
    })
  }, [selected, doc.asset])
  const first = Math.min(Math.max(0, rows.length - 80), Math.max(0, Math.floor(scroll / 30) - 8))
  return (
    <>
      <div className={b.search}>
        <input
          type="search"
          placeholder="Find part or role"
          value={filter}
          onChange={(e) => search(e.target.value)}
        />
        <button
          type="button"
          title="Expand or collapse all"
          onClick={() => fold(closed.size ? new Set() : new Set(doc.asset?.nodes.map((n) => n.id)))}
        >
          <ChevronsUpDown />
        </button>
      </div>
      <div className={b.tree} ref={ref} onScroll={(e) => move(e.currentTarget.scrollTop)}>
        <div style={{ height: rows.length * 30, paddingTop: first * 30 }}>
          {rows.slice(first, first + 80).map((n) => (
            <div
              key={n.id}
              className={b.node}
              data-selected={selected === n.id}
              style={{ paddingLeft: Math.min(6, n.depth) * 12 + 4 }}
            >
              {n.branch && !filter ? (
                <button
                  type="button"
                  aria-label={`Expand ${n.label}`}
                  aria-expanded={!closed.has(n.id)}
                  onClick={() => {
                    const next = new Set(closed)
                    if (!next.delete(n.id)) next.add(n.id)
                    fold(next)
                  }}
                >
                  {closed.has(n.id) ? <ChevronRight /> : <ChevronDown />}
                </button>
              ) : (
                <Box />
              )}
              <button
                type="button"
                title={n.label}
                onClick={() => select(n.id)}
                onDoubleClick={() => camera('focus')}
              >
                <span>{n.label}</span>
                <small>{n.role ?? '—'}</small>
              </button>
              <button
                type="button"
                title={(n.hidden ? 'Show ' : 'Hide ') + n.label}
                onClick={() => nodeEdit(n.id, { hidden: !doc.edits[n.id]?.hidden })}
              >
                {n.hidden ? <EyeOff /> : <Eye />}
              </button>
            </div>
          ))}
        </div>
        {!rows.length && <p>No matching parts.</p>}
      </div>
    </>
  )
})
export function AssemblyExplorer() {
  const physics = useBuild((s) => s.stage === 'Physics')
  const doc = useBuild((s) => s.doc)
  const selected = useBuild((s) => s.selected)
  const [library, tab] = useState(false)
  const revision = useBuild((s) => s.revision)
  return (
    <aside className={b.left}>
      <nav className={b.tabs}>
        <button type="button" aria-pressed={!library} onClick={() => tab(false)}>
          <Boxes />
          Assembly
        </button>
        <button type="button" aria-pressed={library} onClick={() => tab(true)}>
          <HardDrive />
          Library
        </button>
      </nav>
      <div className={b.actions}>
        <Picker />
        <button type="button" title="New robot" onClick={newRobot}>
          <Plus />
          New
        </button>
        <button type="button" title="Duplicate robot" onClick={duplicate}>
          <Copy />
        </button>
      </div>
      {physics && !library ? (
        <PhysicsTree />
      ) : library ? (
        <Library key={revision} />
      ) : (
        <>
          <button
            type="button"
            className={b.root}
            aria-pressed={!selected}
            onClick={() => {
              select('')
              go(doc.asset ? 'Align' : 'Import')
            }}
          >
            <FileBox />
            {doc.config.name || 'Untitled'}
          </button>
          {doc.asset ? (
            <Tree key={doc.asset.id} doc={doc} />
          ) : (
            <section>
              <h3>Procedural model</h3>
              <p>Drop a STEP or GLB here, or configure the starter chassis.</p>
              <button type="button" onClick={example}>
                <FolderOpen />
                Open Atlas example
              </button>
              <button
                type="button"
                onClick={() => {
                  if (mayReplace()) {
                    replace({ doc: relay(), model: null }, 'Physics')
                    setBuild({ item: '@transport' })
                  }
                }}
              >
                <FolderOpen />
                Open Relay example
              </button>
            </section>
          )}
          <section className={b.roles}>
            <h3>Simulated components</h3>
            {(['chassis', ...ids] as const).map((id) => (
              <button
                type="button"
                key={id}
                onClick={() => {
                  setBuild({
                    role: id,
                    selected: Object.keys(doc.edits).find((k) => doc.edits[k]?.role === id) ?? '',
                  })
                  go('Configure')
                }}
              >
                {titles[id]}
                <small>
                  {doc.asset
                    ? `${Object.values(doc.edits).filter((e) => e.role === id).length} mapped`
                    : 'Generated'}
                </small>
              </button>
            ))}
          </section>
        </>
      )}
    </aside>
  )
}
function Size({ size }: { size: ReturnType<typeof inspectAssembly>['measured'] }) {
  if (!size) return null
  return (
    <div className={b.size}>
      <h3>Measured · W × L × H</h3>
      {Object.values(size)
        .map((x) => format(x, 4))
        .join(' × ')}{' '}
      m
    </div>
  )
}
function Align({ info }: { info: ReturnType<typeof inspectAssembly> }) {
  const { doc, selected } = useBuild()
  const f = targetFrame(doc, selected)
  const change = (patch: Partial<Frame>) => setFrame({ ...f, ...patch })
  const box = info.preview?.box
  if (!doc.asset)
    return (
      <section>
        <p>
          The generated chassis is already centered. Import an assembly to edit visual transforms.
        </p>
        <Picker />
      </section>
    )
  return (
    <>
      {doc.asset.nodes.filter((n) => n.mesh).length === 1 && (
        <section>
          One mesh. Use generated wheels in Configure or export the wheels separately for animation.
        </section>
      )}
      <section>
        <h3>{selected ? 'Part offset' : 'Robot frame'}</h3>
        {selected ? (
          <button type="button" onClick={() => select('')}>
            Edit whole model
          </button>
        ) : (
          <p>Point the front along +Y, toward the green arrow. +Z is up. Grid spacing is 50 mm.</p>
        )}
        {!selected && info.measured && Math.max(info.measured.width, info.measured.length) > 5 && (
          <p>Oversized export? If the source uses millimetres, try a scale of 0.001.</p>
        )}
        <Field
          name="Scale"
          value={f.scale}
          on={(x) => {
            if (+x >= 1e-6 && +x <= 1e4) {
              change({ scale: +x })
              camera('home')
            } else failure('Scale must be 0.000001–10000')
          }}
        />
        <XYZ name="Position · m" value={f.position} on={(position) => change({ position })} />
        <XYZ
          name="Rotation · degrees"
          value={f.rotation.map((a) => (a * 180) / Math.PI) as Vector}
          on={(v) => change({ rotation: v.map((x) => (x * Math.PI) / 180) as Vector })}
        />
        <div className={b.row}>
          <button
            type="button"
            onClick={() =>
              change({ rotation: [f.rotation[0], f.rotation[1], f.rotation[2] + Math.PI / 2] })
            }
          >
            Yaw +90°
          </button>
          <button
            type="button"
            onClick={() => {
              setFrame(identity())
              camera('home')
            }}
          >
            Reset transform
          </button>
        </div>
      </section>
      <section>
        <Size size={info.measured} />
        <button
          type="button"
          disabled={!box || box.isEmpty()}
          onClick={() => {
            if (box) edit({ alignment: centerFloor(doc.alignment, box) })
            camera('home')
          }}
        >
          Center & ground model
        </button>
        <p>Align the lowest visible point with the floor. Scale stays unchanged.</p>
        {info.measured && (
          <button
            type="button"
            onClick={() => {
              if (info.measured) {
                const { width, length, height } = info.measured
                config({
                  width: +width.toFixed(4),
                  length: +length.toFixed(4),
                  height: +height.toFixed(4),
                })
              }
            }}
          >
            Use measured dimensions
          </button>
        )}
      </section>
    </>
  )
}
function Hardware({
  doc,
  id,
  info,
}: {
  doc: RobotDefinition
  id: Id
  info: ReturnType<typeof inspectAssembly>
}) {
  const wheel = doc.wheels[id],
    motor = doc.config.motors[wheel.motor]
  const change = (p: Partial<typeof wheel>) =>
    edit({ wheels: { ...doc.wheels, [id]: { ...wheel, ...p } } })
  const drive = (p: Partial<typeof motor>) =>
    config({ motors: { ...doc.config.motors, [wheel.motor]: { ...motor, ...p } } })
  const center = info.centers[id]
  return (
    <section>
      <h3>{titles[id]} · DC motor</h3>
      <label>
        Motor ID
        <select
          value={wheel.motor}
          onChange={(e) => edit({ wheels: assignMotor(doc, id, e.target.value as Id) })}
        >
          {ids.map((k) => (
            <option key={k} value={k}>
              motor.{k}
            </option>
          ))}
        </select>
      </label>
      <Field name="Hardware name" value={motor.name} on={(name) => drive({ name })} />
      <label>
        Direction
        <select
          value={motor.direction}
          onChange={(e) => drive({ direction: e.target.value === '1' ? 1 : -1 })}
        >
          <option value="1">Forward</option>
          <option value="-1">Reverse</option>
        </select>
      </label>
      <p>Changing the motor swaps assignments. The encoder and reduction are shared.</p>
      {doc.asset && (
        <>
          <XYZ name="Axle center · m" value={pivot(doc, id)} on={(pivot) => change({ pivot })} />
          <div className={b.row}>
            <button
              type="button"
              disabled={!center}
              onClick={() => {
                if (center) change({ pivot: center })
              }}
            >
              Use mesh center
            </button>
            <button type="button" onClick={() => change({ pivot: null })}>
              Use layout
            </button>
          </div>
          <XYZ name="Spin axis · robot XYZ" value={wheel.axis} on={(axis) => change({ axis })} />
        </>
      )}
    </section>
  )
}
function Attachments({ doc }: { doc: RobotDefinition }) {
  const all = doc.attachments
  return (
    <section>
      <h3>Attachments · metadata only</h3>
      {all.map((a) => {
        const patch = (p: Partial<typeof a>) =>
          edit({ attachments: all.map((v) => (v === a ? { ...a, ...p } : v)) })
        return (
          <div key={a.id} className={b.attach}>
            <small>
              {a.kind} · {a.id}
            </small>
            <Field name="Device name" value={a.name} on={(name) => patch({ name })} />
            <Field name="Model" value={a.model} on={(model) => patch({ model })} />
            <XYZ name="Mount · m" value={a.position} on={(position) => patch({ position })} />
            <button type="button" onClick={() => edit({ attachments: all.filter((v) => v !== a) })}>
              Remove {a.kind}
            </button>
          </div>
        )
      })}
      <div className={b.row}>
        {(['sensor', 'servo', 'mechanism'] as const).map((kind) => (
          <button
            type="button"
            key={kind}
            disabled={all.length >= 64}
            onClick={() =>
              edit({
                attachments: [
                  ...all,
                  {
                    id: crypto.randomUUID(),
                    kind,
                    name: kind + (all.length + 1),
                    position: [0, 0, 0],
                    model: '',
                  },
                ],
              })
            }
          >
            + {kind}
          </button>
        ))}
      </div>
    </section>
  )
}
function Configure({ info }: { info: ReturnType<typeof inspectAssembly> }) {
  const { doc, selected, role } = useBuild()
  const suggestion = info.suggested
  return (
    <>
      <section>
        <h3>Functional component</h3>
        {doc.asset && (
          <>
            <p>
              Pick the body, then each wheel group. Assign the same role to parts that move
              together. Bind mechanism parts to a joint from Physics, modeled at joint position
              zero.
            </p>
            <label>
              Assign part
              <select
                disabled={!selected}
                value={doc.edits[selected]?.role ?? ''}
                onChange={(e) => {
                  const role = e.target.value as Role
                  nodeEdit(selected, { role: role || undefined })
                  setBuild({ role: role || 'chassis' })
                }}
              >
                <option value="">Unmapped</option>
                {(['chassis', ...ids] as const).map((k) => (
                  <option key={k} value={k}>
                    {titles[k]}
                  </option>
                ))}
              </select>
            </label>
            {!!doc.physics?.links.length && (
              <label>
                Moves with joint
                <select
                  disabled={!selected}
                  value={doc.edits[selected]?.link ?? ''}
                  onChange={(e) => nodeEdit(selected, { link: e.target.value || undefined })}
                >
                  <option value="">Body</option>
                  {doc.physics.links.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.name} · {j.kind}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              <input
                type="checkbox"
                checked={doc.fallback}
                onChange={() => edit({ fallback: !doc.fallback })}
              />
              Generate missing wheels
            </label>
          </>
        )}
        <div className={b.row}>
          {(['chassis', ...ids] as const).map((id) => (
            <button
              type="button"
              key={id}
              aria-pressed={role === id}
              onClick={() => setBuild({ role: id })}
            >
              {id === 'chassis' ? 'Body' : id.toUpperCase()}
            </button>
          ))}
        </div>
      </section>
      {role !== 'chassis' && <Hardware id={role} key={role} doc={doc} info={info} />}
      <section>
        <h3>Mecanum drive · SI</h3>
        {suggestion && (
          <>
            <p>
              From wheel centers, assuming floor contact. Track {format(suggestion.track, 3)}, base{' '}
              {format(suggestion.wheelbase, 3)}, radius {format(suggestion.radius, 3)} m.
            </p>
            <button
              type="button"
              onClick={() =>
                config({
                  track: +suggestion.track.toFixed(4),
                  wheelbase: +suggestion.wheelbase.toFixed(4),
                  radius: +suggestion.radius.toFixed(4),
                })
              }
            >
              Use measured layout
            </button>
          </>
        )}
        {Object.entries(parameters).map(([k, [label, unit, min, max]]) => (
          <div key={k} title={`${min} – ${max} ${unit}`}>
            <Field
              name={label}
              unit={unit}
              value={doc.config[k as keyof typeof parameters]}
              on={(x) => config({ [k]: Number(x) })}
            />
          </div>
        ))}
        <label>
          Zero power
          <select
            value={doc.config.zeroPower}
            onChange={(e) => config({ zeroPower: e.target.value === 'coast' ? 'coast' : 'brake' })}
          >
            <option value="brake">Brake</option>
            <option value="coast">Coast</option>
          </select>
        </label>
        <p>
          Illustrative starting values. Mass is recorded only. Use measured hardware data when
          available.
        </p>
      </section>
      <Attachments doc={doc} />
    </>
  )
}
function Validation({ info }: { info: ReturnType<typeof inspectAssembly> }) {
  const { doc } = useBuild()
  let issue = ''
  try {
    verified(current())
  } catch (e) {
    issue = String(e)
  }
  return (
    <section>
      <h3>Preflight</h3>
      {issue ? (
        <p role="alert">{issue}</p>
      ) : (
        <strong>
          <Check /> Definition valid
        </strong>
      )}
      <Size size={info.measured} />
      <h3>Simulation · W × L × H</h3>
      <p>{[doc.config.width, doc.config.length, doc.config.height].join(' × ')} m</p>
      {ids.map((id) => (
        <div className={b.pair} key={id}>
          {titles[id]}
          <small>{doc.config.motors[doc.wheels[id].motor].name}</small>
        </div>
      ))}
      {info.warnings.length > 0 && <h3>Review · {info.warnings.length}</h3>}
      {info.warnings.map((w) => (
        <p key={w}>{w}</p>
      ))}
      <p>
        Apply resets pose, telemetry and playback. Save separately to keep this robot after refresh.
      </p>
      <button type="button" onClick={() => go('Configure')}>
        Edit configuration
      </button>
    </section>
  )
}
export function BuilderInspector() {
  const { doc, model, stage, selected } = useBuild()
  const info = useMemo(() => inspectAssembly(doc, model), [doc, model])
  const node = doc.asset?.nodes.find((n) => n.id === selected)
  const a = doc.asset
  return (
    <aside className={b.right}>
      <h2>
        <SlidersHorizontal />
        {stage}
        <button type="button" title="Frame selection" onClick={() => camera('focus')}>
          <Focus />
        </button>
      </h2>
      <div className={b.scroll} key={stage}>
        <section>
          <Field name="Robot name" value={doc.config.name} on={(name) => config({ name })} />
          {node && (
            <Field
              key={selected}
              name="Part name"
              value={doc.edits[selected]?.alias || node.label}
              on={(alias) => nodeEdit(selected, { alias })}
            />
          )}
        </section>
        {stage === 'Import' && (
          <>
            <section>
              <h3>Visual source</h3>
              {a && model ? (
                <>
                  <strong>{a.name}</strong>
                  <p>
                    {a.nodes.length} nodes · {model.triangles.toLocaleString()} triangles
                  </p>
                  <Size size={info.measured} />
                  <Field
                    name="Source"
                    value={a.source}
                    on={(source) => edit({ asset: { ...a, source } })}
                  />
                  <Field
                    name="License"
                    value={a.license}
                    on={(license) => edit({ asset: { ...a, license } })}
                  />
                  <button type="button" onClick={detach}>
                    <Trash2 />
                    Remove model
                  </button>
                </>
              ) : (
                <>
                  <strong>Start with a robot</strong>
                  <p>
                    Choose Import file or drop a model anywhere in Build. Keep wheels separate to
                    animate them. Try Atlas to explore a configured assembly.
                  </p>
                </>
              )}
            </section>
            <section>
              <h3>Local files</h3>
              <p>STEP (.step or .stp), GLB, or embedded glTF 2.0 up to 48 MiB.</p>
              <p>
                Open a .twin package to restore a whole robot, or a JSON drive profile for a
                generated chassis.
              </p>
              <p>Changes stay in the draft until you apply them.</p>
            </section>
          </>
        )}
        {stage === 'Physics' && <PhysicsInspector />}
        {stage === 'Align' && <Align info={info} />}
        {stage === 'Configure' && <Configure info={info} />}
        {stage === 'Validate' && <Validation info={info} />}
      </div>
    </aside>
  )
}
