import { useReducer } from 'react'
import type { Link, JointState } from '@twin/core'
import { format, useStudio, sim } from './studio'
import { enterBuild, setBuild } from './builder'
import s from './Physics.module.css'
function Actuator({ j, value }: { j: Link; value: JointState }) {
  const [, refresh] = useReducer((n) => n + 1, 0)
  const period = useStudio((s) => s.snapshot.practice?.period)
  const locked = period !== undefined && period !== 'Free' && period !== 'Teleop'
  const draft = sim.actuatorCommand(j.id)
  const unit = j.kind === 'prismatic' ? 'm' : 'rad'
  const motor = j.drive === 'motor'
  return (
    <div>
      <h3>
        {j.name} · {motor ? 'Motor' : 'Servo'}
      </h3>
      <label>
        {motor ? 'Power' : 'Target'}
        <input
          type="range"
          disabled={locked}
          aria-label={`${j.name} command`}
          min={motor ? -1 : 0}
          max="1"
          step=".01"
          value={draft ?? value.command}
          onChange={(e) => {
            const n = Number(e.target.value)
            refresh()
            sim.setActuator(j.id, n)
          }}
        />
        {format(draft ?? value.command)}
      </label>
      <span>
        {format(value.position, 3)} {unit} · {format(value.velocity)} {unit}/s
      </span>
      {motor && (
        <span>
          {format(value.shaftRate)} rad/s · {format(value.encoder, 1)} ticks
        </span>
      )}
      <button
        type="button"
        disabled={locked}
        onClick={() => {
          sim.setActuator(j.id, 0)
          refresh()
        }}
      >
        {motor ? 'Zero power' : 'Go to minimum'}
      </button>
    </div>
  )
}
export function PhysicsPanel() {
  const p = useStudio((s) => s.physical),
    snap = useStudio((s) => s.snapshot),
    ms = useStudio((s) => s.stepMs),
    recent = useStudio((s) => s.recent)
  const state = snap.physics
  function editor() {
    enterBuild()
    setBuild({ stage: 'Physics', item: '' })
  }
  if (!p || !state)
    return (
      <div className={s.panel}>
        <div>
          <h3>Kinematic mode</h3>
          <span>Switch to Dynamic for rigid bodies, contacts and sensors.</span>
          <button type="button" onClick={editor}>
            Edit physics
          </button>
        </div>
      </div>
    )
  return (
    <div className={s.panel}>
      <div>
        <h3>Drive · applied</h3>
        <span>
          {format(state.force[0])} / {format(state.force[1])} N · XY
        </span>
        <span>{format(state.torque)} N·m · yaw</span>
        <span>
          {format(snap.imu)} rad · {format(snap.velocity.turn)} rad/s
        </span>
        <button type="button" onClick={editor}>
          Edit physics
        </button>
      </div>
      {p.links.map((j, i) => {
        const v = state.joints[i]
        return v && j.kind !== 'fixed' ? <Actuator key={j.id} value={v} j={j} /> : null
      })}
      {p.probes.length > 0 && (
        <div>
          <h3>Sensors</h3>
          {state.readings.map((r, i) => (
            <span key={r.id}>
              {p.probes[i]?.name} ·{' '}
              {p.probes[i]?.kind === 'touch'
                ? r.value
                  ? 'pressed'
                  : 'open'
                : r.value === null
                  ? 'no hit'
                  : `${format(r.value, 3)} m`}
            </span>
          ))}
        </div>
      )}
      <div>
        <h3>Performance</h3>
        <span>
          {state.active} active · {state.bodies.length} bodies
        </span>
        <span>{state.colliders} colliders</span>
        <span>{snap.tick ? format(ms, 3) : '—'} ms / step · mean</span>
      </div>
      <div>
        <h3>Collision log</h3>
        {recent.length ? recent.map((e) => <span key={e}>{e}</span>) : 'No events'}
      </div>
    </div>
  )
}
