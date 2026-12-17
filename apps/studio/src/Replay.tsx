import { HZ, SPEEDS, parseRun, runLimit, type Speed } from '@twin/core'
import {
  Circle,
  Square,
  Upload,
  Download,
  Play,
  Pause,
  StepForward,
  StepBack,
  Clock3,
  Boxes,
  Activity,
} from 'lucide-react'
import { useRef, useMemo, useState } from 'react'
import { useBuild, verified, withProfile } from './builder'
import {
  startCapture,
  stopCapture,
  showRun,
  scrub,
  toggleReview,
  replayRate,
  update,
  useStudio,
  sim,
  camera,
  format,
} from './studio'
import s from './Physics.module.css'
import t from './Studio.module.css'

export function RecordButton() {
  const active = useStudio((s) => s.capturing)
  return (
    <button
      className={s.record}
      type="button"
      aria-pressed={active}
      title={active ? 'Stop recording' : 'Record up to 30 seconds from this tick'}
      onClick={() => {
        if (active) stopCapture()
        else startCapture(withProfile(sim.size))
      }}
    >
      {active ? <Square /> : <Circle />}
      {active ? 'Stop recording' : 'Record'}
    </button>
  )
}
export function ReviewButton() {
  const clip = useStudio((s) => s.clip)
  const review = useStudio((s) => !!s.review)
  const active = useStudio((s) => s.capturing)
  const file = useRef<HTMLInputElement>(null)
  async function read(f: File) {
    try {
      if (f.size > runLimit) throw Error('Recording exceeds 32 MiB')
      const run = parseRun(await f.text())
      const { model } = useBuild.getState().active
      if (model && run.definition.asset?.id === model.asset.id)
        verified({ doc: run.definition, model })
      showRun(run)
    } catch (e) {
      update({ problem: `Cannot load run. ${String(e)}` })
    }
  }
  return (
    <>
      <button
        type="button"
        aria-pressed={review}
        onClick={() => {
          if (active) stopCapture()
          const run = useStudio.getState().clip
          if (run) showRun(run)
          else file.current?.click()
        }}
        title={clip || active ? 'Inspect recorded run' : 'Open a .twinrun recording'}
      >
        Replay
      </button>
      <input
        ref={file}
        hidden
        aria-label="Recording file"
        type="file"
        accept=".twinrun"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) read(f)
          e.target.value = ''
        }}
      />
      <button
        type="button"
        title="Import recording"
        aria-label="Import recording"
        onClick={() => file.current?.click()}
      >
        <Upload />
      </button>
    </>
  )
}
export function ReviewControls() {
  const { review, playing, rate, cursor } = useStudio()
  if (!review) return null
  return (
    <div className={t.transport}>
      <button
        type="button"
        className={t.icon}
        aria-label="Previous tick"
        onClick={() => scrub(cursor - 1)}
      >
        <StepBack />
      </button>
      <button
        type="button"
        className={t.play}
        aria-label={playing ? 'Pause replay' : 'Play replay'}
        onClick={toggleReview}
      >
        {playing ? <Pause /> : <Play />}
      </button>
      <button
        type="button"
        className={t.icon}
        aria-label="Next tick"
        onClick={() => scrub(cursor + 1)}
      >
        <StepForward />
      </button>
      <select
        className={s.engine}
        aria-label="Replay speed"
        value={rate}
        onChange={(e) => replayRate(Number(e.target.value) as Speed)}
      >
        {SPEEDS.map((v) => (
          <option key={v} value={v}>
            {v}×
          </option>
        ))}
      </select>
    </div>
  )
}
function stamp(i: number) {
  return `${(i / HZ).toFixed(3)} s`
}
export function Timeline() {
  const { review, markers, cursor, snapshot } = useStudio()
  const end = (review?.frames.length ?? 1) - 1
  const locations = useMemo(
    () => new Map(markers.map((m) => [Math.round((m.index / Math.max(1, end)) * 500), m])),
    [markers, end],
  )
  if (!review) return null
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(review)], { type: 'application/json' }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = `twin-${snapshot.tick}.twinrun`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <footer className={s.timeline}>
      <div>
        <Clock3 />
        <strong>{stamp(cursor)}</strong> / {stamp(end)}
        <span>
          Tick {snapshot.tick} · {HZ} Hz
        </span>
        <span>{review.engine === 'kinematic' ? 'Kinematic' : `Rapier ${review.engine}`}</span>
        <button type="button" onClick={download}>
          <Download />
          Export run
        </button>
      </div>
      <section>
        <input
          aria-label="Replay timeline"
          type="range"
          min="0"
          step="1"
          max={end}
          value={cursor}
          onChange={(e) => scrub(Number(e.target.value))}
        />
        <div>
          {Array.from(locations, ([n, m]) => (
            <button
              key={n}
              type="button"
              title={`${stamp(m.index)} · ${m.label}`}
              style={{ left: `${n / 5}%` }}
              onClick={() => scrub(m.index)}
            />
          ))}
        </div>
      </section>
      <div>
        {Array.from({ length: 6 }, (_, n) => (
          <span key={String(n * 20)}>{stamp(Math.round((n * end) / 5))}</span>
        ))}
      </div>
    </footer>
  )
}
export function EventList() {
  const { review, markers, cursor } = useStudio()
  const [page, setPage] = useState(0)
  const start = Math.min(page, Math.max(0, Math.ceil(markers.length / 100) - 1)) * 100
  const asset = useBuild((s) => s.active.doc.asset)
  if (!review) return null
  return (
    <aside className={t.explorer}>
      <h2>
        <Activity />
        Run events
      </h2>
      <div className={s.eventList}>
        <h3>{review.definition.config.name}</h3>
        {review.definition.asset && asset?.id !== review.definition.asset.id && (
          <p>Showing the generated chassis. Load the matching robot to see its CAD.</p>
        )}
        {markers.length === 0 && <p>No contact or joint events.</p>}
        {markers.length > 100 && (
          <>
            <button type="button" disabled={start === 0} onClick={() => setPage(start / 100 - 1)}>
              Previous events
            </button>
            {start + 1}–{Math.min(start + 100, markers.length)} of {markers.length}
            <button
              type="button"
              disabled={start + 100 >= markers.length}
              onClick={() => setPage(start / 100 + 1)}
            >
              Next events
            </button>
          </>
        )}
        {markers.slice(start, start + 100).map((m, i) => (
          <button
            key={String(i + 1)}
            type="button"
            aria-pressed={cursor === m.index}
            onClick={() => scrub(m.index)}
          >
            {stamp(m.index)}
            <span>{m.label}</span>
          </button>
        ))}
      </div>
    </aside>
  )
}
export function RunInspector() {
  const { snapshot: f, focusBody: id, physical: p } = useStudio()
  const body = f.physics?.bodies.find((b) => b.id === id)
  return (
    <aside className={t.inspector}>
      <h2>
        <Boxes />
        Recorded state
      </h2>
      <div className={s.details}>
        <label>
          Inspect body
          <select
            aria-label="Inspect body"
            value={id}
            onChange={(e) => {
              update({ focusBody: e.target.value })
              camera('focus')
            }}
          >
            {(f.physics?.bodies ?? [{ id: 'chassis' }]).map((b) => (
              <option key={b.id}>{b.id}</option>
            ))}
          </select>
        </label>
        <h3>XYZ · m</h3>
        {(body?.position ?? [f.pose.x, f.pose.y, 0]).map((v) => format(v, 3)).join(' / ')}
        <h3>Velocity · m/s</h3>
        {(body?.velocity ?? [f.velocity.x, f.velocity.y, 0]).map((v) => format(v, 3)).join(' / ')}
        {body && (
          <>
            <h3>Rotation · xyzw</h3>
            {body.rotation.map((v) => format(v, 2)).join(' / ')}
          </>
        )}
        <h3>Chassis · yaw</h3>
        {format(f.pose.heading, 3)} rad
        <h3>Wheel speeds · rad/s</h3>
        {f.rates.map((v) => format(v, 1)).join(' / ')}
        {f.physics && (
          <>
            <h3>Drive force · XY</h3>
            {f.physics.force
              .slice(0, 2)
              .map((v) => format(v, 2))
              .join(' / ')}{' '}
            N<h3>Torque</h3>
            {format(f.physics.torque)} N·m
            {f.physics.joints.map((j, i) =>
              j.kind === 'fixed' ? null : (
                <div key={j.id}>
                  <h3>{p?.links[i]?.name}</h3>
                  {format(j.position, 3)} {p?.links[i]?.kind === 'prismatic' ? 'm' : 'rad'} · cmd{' '}
                  {format(j.command)}
                </div>
              ),
            )}
            {f.physics.readings.map((r, i) => (
              <div key={r.id}>
                <h3>{p?.probes[i]?.name}</h3>
                {r.value === null
                  ? 'No hit'
                  : p?.probes[i]?.kind === 'touch'
                    ? r.value
                      ? 'Pressed'
                      : 'Open'
                    : `${format(r.value, 3)} m`}
              </div>
            ))}
          </>
        )}
      </div>
    </aside>
  )
}
