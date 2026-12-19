import {
  angle,
  analyze,
  differences,
  parseRun,
  parseTrajectory,
  runLimit,
  separation,
  type Run,
  type Trace,
  nearest,
  polyline,
  type Trajectory,
} from '@twin/core'
import { useMemo, useRef, useState } from 'react'
import { camera, update, useStudio } from './studio'
import { useStore } from 'zustand'
import type { LinkSession } from './linkSession'
import s from './Navigation.module.css'

export const colors = {
  planned: '#ffe16c',
  driven: '#44e2ec',
  estimate: '#f995df',
  poses: '#ffffff',
  controls: '#b1c5ff',
  error: '#ff777e',
  hits: '#ff6969',
  compare: '#adf681',
}
const names = {
  planned: 'Plan',
  driven: 'Actual',
  estimate: 'Estimate',
  poses: 'Poses',
  controls: 'Handles',
  error: 'Error',
  hits: 'Hits',
  compare: 'Run B',
}
function Layers() {
  const mask = useStudio((w) => w.navigationLayers)
  const comparing = useStudio((w) => !!w.comparison)
  return (
    <div className={s.layers}>
      {(Object.keys(names) as (keyof typeof names)[]).map((k) =>
        k === 'compare' && !comparing ? null : (
          <button
            type="button"
            key={k}
            aria-pressed={mask[k]}
            onClick={() => update({ navigationLayers: { ...mask, [k]: !mask[k] } })}
          >
            <i style={{ background: colors[k] }} />
            {names[k]}
          </button>
        ),
      )}
    </div>
  )
}
function top() {
  update({ orthographic: true, clean: false })
  camera('top')
}
function save(plan: Trajectory) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' }),
  )
  const a = document.createElement('a')
  a.download = `${plan.id}.twinpath`
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const mm = (m: number) => (1000 * m).toFixed(1)
const deg = (h: number) => ((h * 180) / Math.PI).toFixed(2)
export function Navigation({
  session,
  plan,
  idle,
}: {
  session: LinkSession
  plan: Trajectory
  idle: boolean
}) {
  const state = useStore(session.store)
  const trace = useStudio((w) => w.trace)
  const tick = useStudio((w) => w.snapshot.tick)
  const file = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  async function load(f: File) {
    try {
      if (f.size > 16384) throw Error('Trajectory exceeds 16 KiB')
      const plan = parseTrajectory(await f.text())
      const current = session.get()
      if (current.name !== state.name || !['Ready', 'Connected'].includes(current.phase)) return
      session.set({ plan })
      setError('')
    } catch (e) {
      setError(String(e))
    }
  }
  const last = trace?.samples[Math.min(tick, trace.samples.length - 1)]
  const end = plan.segments.at(-1)?.end ?? plan.start
  return (
    <section className={s.auto}>
      <h3>{plan.id} · Pedro 3.0.1</h3>
      {state.values.some(([k, v]) => k === 'Exit' && v === '8 s guard') && <b>8 s guard reached</b>}
      <div className={s.actions}>
        <select
          disabled={!idle}
          aria-label="Localization"
          value={state.localization}
          onChange={(e) =>
            session.set({ localization: e.target.value === 'ideal' ? 'ideal' : 'encoders' })
          }
        >
          <option value="ideal">Ideal · truth</option>
          <option value="encoders">Encoders + IMU</option>
        </select>
        <button type="button" onClick={top}>
          Plan view
        </button>
      </div>
      <Layers />
      <p>
        {last
          ? `Target Δ ${mm(separation(last.actual, end))} mm · drift ${mm(separation(last.actual, last.estimate))} mm`
          : `${plan.segments.length} segment${plan.segments.length === 1 ? '' : 's'} · goal ${end.x.toFixed(2)}, ${end.y.toFixed(2)} m · ${deg(end.heading)}°`}
      </p>
      <div className={s.actions}>
        <button type="button" disabled={!idle} onClick={() => file.current?.click()}>
          Import path
        </button>
        <input
          hidden
          type="file"
          accept=".twinpath,.json"
          aria-label="Trajectory file"
          ref={file}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void load(f)
            e.target.value = ''
          }}
        />
        <button type="button" onClick={() => save(plan)}>
          Export path
        </button>
        {state.plan && (
          <button type="button" disabled={!idle} onClick={() => session.set({ plan: null })}>
            Default
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
function rows(trace: Trace, run: Run) {
  const m = analyze(trace)
  return {
    'Duration · s': m.seconds.toFixed(3),
    'Endpoint · mm': mm(m.endpoint),
    'Heading · °': deg(m.heading),
    'RMS path · mm': mm(m.rms),
    'Max path · mm': mm(m.maxCross),
    'Drift · mm': mm(m.drift),
    'Travel · m': m.distance.toFixed(3),
    'Peak · m/s': m.peakSpeed.toFixed(2),
    'Yaw · rad/s': m.peakSpin.toFixed(2),
    Collisions: m.collisions,
    Collected: m.collected,
    Launched: m.launched,
    Placed: m.placed,
    Supported: m.score ?? '—',
    Provisional: m.provisional ?? '—',
    'Clip score': run.frames.at(-1)?.practice?.total ?? '—',
  }
}
function configuration(r: Run) {
  const c = r.definition.config,
    p = r.definition.physics,
    env = r.environment
  return (
    <>
      <div>
        {r.auto?.plan.id} · {r.auto?.localization} · {r.engine}
      </div>
      <div>
        {c.name} · {env?.field.name ?? 'Sandbox'} {env?.field.revision} /{' '}
        {env?.scenario.id ?? 'default'}
      </div>
      <details>
        <summary>Configuration</summary>
        <div>
          {r.auto?.library} · {r.auto?.tuning} · {r.hz} Hz
        </div>
        <div>
          {r.java?.program} · {r.java?.digest.slice(0, 10)}
        </div>
        <div>
          Ø {mm(2 * c.radius)} mm · {c.ratio}× · {c.ticks} ticks/rev
        </div>
        {p && (
          <div>
            {p.force} N · {p.torque} N m · grip {p.grip}
          </div>
        )}
        <pre>
          {JSON.stringify(
            {
              plan: r.auto?.plan,
              scenario: env?.scenario,
              robotId: r.definition.id,
              robot: c,
              physics: p,
            },
            null,
            2,
          )}
        </pre>
      </details>
    </>
  )
}
export function AnalysisLayers() {
  const review = useStudio((w) => w.review)
  if (!review?.auto) return null
  return (
    <section className={s.auto}>
      <h3>Path overlays</h3>
      <Layers />
      <button type="button" onClick={top}>
        Plan view
      </button>
    </section>
  )
}
export function Analysis({ run }: { run: Run }) {
  const other = useStudio((w) => w.comparison)
  const tick = useStudio((w) => w.snapshot.tick)
  const file = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const a = useMemo(() => run.auto && rows(run.auto, run), [run])
  const b = useMemo(() => other?.auto && rows(other.auto, other), [other])
  const diff = useMemo(() => other && differences(run, other), [run, other])
  const line = useMemo(() => run.auto && polyline(run.auto.plan), [run])
  if (!a || !run.auto || !line) return null
  async function load(f: File) {
    try {
      if (f.size > runLimit) throw Error('Recording exceeds 32 MiB')
      const r = parseRun(await f.text())
      if (!r.auto) throw Error('Select an autonomous recording with a path.')
      if (useStudio.getState().review !== run) return
      update({ comparison: r })
      setError('')
    } catch (e) {
      setError(String(e))
    }
  }
  const sample = run.auto.samples[tick]
  const outcome = (r: Run) =>
    r.java?.entries.findLast((e) => e.event === '8 s guard' || e.event === 'Follower returned')
      ?.event ?? r.java?.entries.findLast((e) => e.event)?.event
  return (
    <section className={s.auto}>
      <h4>Autonomous · full run</h4>
      <div className={s.actions}>
        <button type="button" onClick={() => file.current?.click()}>
          Compare run
        </button>
        {other && (
          <button type="button" onClick={() => update({ comparison: null })}>
            Remove B
          </button>
        )}
      </div>
      <input
        hidden
        type="file"
        accept=".twinrun"
        ref={file}
        aria-label="Comparison recording"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void load(f)
          e.target.value = ''
        }}
      />
      {error && <p role="alert">{error}</p>}
      <div className={s.config}>
        <b>A</b> {configuration(run)}
        {outcome(run)}
      </div>
      {other && (
        <div className={s.config}>
          <b>B</b> {configuration(other)}
          {outcome(other)}
        </div>
      )}
      {diff && (
        <p className={s.change}>
          {diff.length ? `Different settings · ${diff.join(', ')}` : 'Matching settings'}
        </p>
      )}
      <table>
        <thead>
          <tr>
            <th>Metric</th>
            <th>A</th>
            {b && <th>B</th>}
          </tr>
        </thead>
        <tbody>
          {(Object.keys(a) as (keyof typeof a)[]).map((k) => (
            <tr key={k}>
              <th>{k}</th>
              <td>{a[k]}</td>
              {b && <td>{b[k]}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {sample && (
        <p>
          At cursor · path error {mm(separation(sample.actual, nearest(sample.actual, line)))} mm ·
          drift {mm(separation(sample.actual, sample.estimate))} mm /{' '}
          {deg(angle(sample.actual.heading - sample.estimate.heading))}°
        </p>
      )}
    </section>
  )
}
