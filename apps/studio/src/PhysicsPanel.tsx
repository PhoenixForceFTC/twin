import { useReducer } from 'react'
import type { Link, JointState, RollerState, RollerFeed, RollerChannel } from '@twin/core'
import { format, useStudio, sim } from './studio'
import { enterBuild, setBuild, useBuild } from './builder'
import s from './Physics.module.css'
function Actuator({ j, value }: { j: Link; value: JointState }) {
  const [, refresh] = useReducer((n) => n + 1, 0)
  const period = useStudio((s) => s.snapshot.practice?.period)
  const locked =
    useStudio((s) => s.javaControl || !!s.review) ||
    (period !== undefined && period !== 'Free' && period !== 'Teleop')
  const sharedYaw = useStudio((s) => s.physical?.rollers?.intake === j.id)
  const draft = locked ? undefined : sim.actuatorCommand(j.id)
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
          {format(value.shaftRate)} rad/s · {format(value.encoder, 1)}{' '}
          {sharedYaw ? 'yaw ticks' : 'ticks'}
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
  const active = useBuild((s) => s.active.doc)
  const doc = useStudio((s) => s.review?.definition) ?? active
  const size = useStudio((s) => s.size)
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
      {state.rollers && p.rollers && <RollerControls state={state.rollers} spec={p.rollers} />}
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
        <details>
          <summary>Robot geometry · mm</summary>
          <span>
            W × L × H ·{' '}
            {[size.width, size.length, size.height].map((v) => format(v * 1000, 1)).join(' × ')}
          </span>
          <span>Chassis COM · {p.center.map((v) => format(v * 1000, 1)).join(' / ')}</span>
          <span>Cyan contacts · gold bind mounts</span>
          {doc.attachments.map((a) => (
            <span key={a.id}>
              {a.id} · {a.name} · {a.position.map((v) => format(v * 1000, 1)).join(' / ')}
            </span>
          ))}
          {p.colliders.map((c) => (
            <span key={c.id}>
              {c.id} · {c.parent} · {c.shape} ·{' '}
              {c.position.map((v) => format(v * 1000, 1)).join(' / ')}
            </span>
          ))}
        </details>
      </div>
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

function RollerControls({ state, spec }: { state: RollerState; spec: RollerFeed }) {
  const [, refresh] = useReducer((n) => n + 1, 0)
  const locked = useStudio(
    (s) =>
      s.javaControl ||
      !!s.review ||
      !['Free', 'Teleop'].includes(s.snapshot.practice?.period ?? 'Free'),
  )
  const max = Math.round((spec.maxRate * 30) / Math.PI)
  function slider(id: RollerChannel, label: string, scale = 1, min = 0) {
    const value = ((locked ? undefined : sim.actuatorCommand(id)) ?? state.commands[id]) * scale
    return (
      <label>
        {label}
        <input
          type="range"
          aria-label={label}
          disabled={locked}
          min={min}
          max={scale}
          step={scale === 1 ? 0.01 : 1}
          value={value}
          onChange={(e) => {
            sim.setActuator(id, Number(e.target.value) / scale)
            refresh()
          }}
        />
        {format(value, scale === 1 ? 2 : 0)}
      </label>
    )
  }
  return (
    <>
      <div>
        <h3>Linked transfer</h3>
        {slider('transfer', 'Transfer power', 1, -1)}
        {slider('gate', 'Gate open')}
        <span>
          Gate {format(state.gate * 100, 0)}% · {state.jam ? 'Blocked' : 'Clear'}
        </span>
        <span>distance_sensor {state.detected ? 'HIGH' : 'LOW'}</span>
        <span>
          {format(state.transfer.ticks, 0)} ticks · {format(state.transfer.ticksPerSecond, 0)}{' '}
          ticks/s
        </span>
      </div>
      <div>
        <h3>Flywheel · estimated</h3>
        {slider('speed', 'Target RPM', max)}
        {slider('hood', 'Hood travel °', Math.round((spec.hoodRange * 180) / Math.PI))}
        <span>
          Wheel {format((state.wheel.rate * 30) / Math.PI, 0)} RPM · hood{' '}
          {format((state.hood * 180) / Math.PI, 1)}°
        </span>
        <span>{format(state.wheel.ticksPerSecond, 0)} motor ticks/s</span>
        <span>Yaw encoder {format(state.yawTicks, 0)} ticks</span>
      </div>
      <div>
        <h3>Slide shaft</h3>
        {slider('slide', 'Slide power', 1, -1)}
        <span>
          {format((state.slide * 180) / Math.PI, 1)}° · {format(state.analogTurns * 3.3, 3)} V
        </span>
      </div>
    </>
  )
}
