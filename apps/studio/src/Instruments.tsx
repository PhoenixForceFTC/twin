import { withProfile } from './builder'
import {
  HZ,
  ids,
  parameters,
  scenarios,
  starter,
  validateConfig,
  type Direction,
  type RobotConfig,
} from '@twin/core'
import { useState, type FormEvent } from 'react'
import { degrees, format, run, configure, update, useStudio, zeroIMU, playback } from './studio'
import s from './Instruments.module.css'

const key = 'twin.robot.v1'
export function Configuration() {
  const active = useStudio((s) => s.size)
  const [revision, setRevision] = useState(0)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  function apply(action: string, form?: FormData) {
    try {
      let next: RobotConfig
      if (action === 'Load') {
        const json = localStorage.getItem(key)
        if (!json) throw Error('Save a local profile first.')
        next = validateConfig(JSON.parse(json))
      } else if (action === 'Starter') next = starter
      else if (form) {
        const c = structuredClone(active)
        for (const field of Object.keys(parameters) as (keyof typeof parameters)[]) {
          const raw = form.get(field)
          c[field] = raw === '' ? NaN : Number(raw)
        }
        c.name = String(form.get('name'))
        c.zeroPower = form.get('behavior') === 'coast' ? 'coast' : 'brake'
        for (const id of ids)
          c.motors[id] = {
            name: String(form.get(id)),
            direction: Number(form.get(`${id}Dir`)) as Direction,
          }
        next = validateConfig(c)
      } else return
      withProfile(next)
      if (action === 'Save') localStorage.setItem(key, JSON.stringify(next))
      configure(next)
      setRevision((n) => n + 1)
      setNote(
        action === 'Save'
          ? 'Saved on this device.'
          : action === 'Load'
            ? 'Loaded local profile.'
            : 'Profile applied.',
      )
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Profile unavailable')
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const button = (e.nativeEvent as SubmitEvent).submitter
    apply(
      button instanceof HTMLButtonElement ? button.value : 'Apply',
      new FormData(e.currentTarget),
    )
  }
  return (
    <form className={s.config} onSubmit={submit} noValidate>
      <aside>
        <h3>Robot profile · v1</h3>
        <p>Drive settings only. Applying resets the run. Save geometry and mappings in Build.</p>
        <div>
          <button type="submit" value="Apply">
            Apply
          </button>
          <button title="Apply and overwrite local slot" type="submit" value="Save">
            Save locally
          </button>
          <button type="button" onClick={() => apply('Load')}>
            Load saved
          </button>
          <button type="button" onClick={() => apply('Starter')}>
            Starter
          </button>
        </div>
        {error ? <p role="alert">{error}</p> : <p>{note}</p>}
      </aside>
      <section key={JSON.stringify([revision, active])}>
        <label>
          Robot name
          <input name="name" defaultValue={active.name} />
        </label>
        {Object.entries(parameters).map(([k, [label, unit, min, max]]) => (
          <label key={k}>
            {label} · {unit}
            <input
              aria-label={`${label} (${unit})`}
              type="number"
              step="any"
              min={min}
              max={max}
              title={`${min} – ${max} ${unit}`}
              name={k}
              defaultValue={active[k as keyof typeof parameters]}
            />
          </label>
        ))}
        <label>
          Zero power
          <select name="behavior" defaultValue={active.zeroPower}>
            <option value="brake">Brake</option>
            <option value="coast">Coast</option>
          </select>
        </label>
        {ids.map((id) => (
          <div key={id}>
            <label>
              {id.toUpperCase()} motor
              <input name={id} defaultValue={active.motors[id].name} />
            </label>
            <select
              aria-label={`${id} direction`}
              name={`${id}Dir`}
              defaultValue={active.motors[id].direction}
            >
              <option value={1}>Forward</option>
              <option value={-1}>Reverse</option>
            </select>
          </div>
        ))}
      </section>
    </form>
  )
}
export function Motors() {
  const state = useStudio((s) => s.snapshot),
    c = useStudio((s) => s.size)
  return (
    <table className={s.motors}>
      <thead>
        <tr>
          {[
            'Wheel',
            'Hardware ID',
            'Direction',
            'Zero power',
            'Power',
            'Shaft rad/s',
            'Wheel rad/s',
            'Encoder ticks',
          ].map((label) => (
            <th key={label}>{label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {ids.map((id, i) => (
          <tr key={id}>
            <td>{id.toUpperCase()}</td>
            <td>{c.motors[id].name}</td>
            <td>{c.motors[id].direction === 1 ? 'Forward' : 'Reverse'}</td>
            <td>{c.zeroPower}</td>
            <td>{format(state.powers[i] ?? 0, 3)}</td>
            <td>{format((state.rates[i] ?? 0) * c.ratio)}</td>
            <td>{format(state.rates[i] ?? 0)}</td>
            <td>{format(state.encoders[i] ?? 0, 1)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
function Stick({ label, x, y }: { label: string; x: number; y: number }) {
  return (
    <div className={s.stick}>
      <svg viewBox="-52 -52 104 104" aria-hidden="true">
        <path d="M-50 0H50M0 -50V50" stroke="var(--rule)" />
        <rect x={44 * x - 5} y={44 * y - 5} width={10} height={10} fill="currentColor" />
      </svg>
      {label} · {format(x, 1)}, {format(y, 1)}
    </div>
  )
}
export function Driver() {
  const device = useStudio((s) => s.device),
    keys = useStudio((s) => s.keys),
    armed = useStudio((s) => s.armed),
    unavailable = useStudio((s) => s.unavailable)
  const zone = useStudio((s) => s.zone),
    gain = useStudio((s) => s.sensitivity),
    field = useStudio((s) => s.field),
    slow = useStudio((s) => s.slow)
  const paused = useStudio((s) => s.status === 'Paused')
  const scripted = useStudio((s) => !!s.scenario)
  const imu = useStudio((s) => s.snapshot.imu)
  const axis = (pos: string, neg: string) => Number(keys.includes(pos)) - Number(keys.includes(neg))
  const axes = device?.standard ? device.axes : [axis('d', 'a'), axis('s', 'w'), axis('e', 'q'), 0]
  return (
    <div className={s.driver}>
      <div>
        <h3>{device ? `Gamepad ${device.index + 1}` : 'Keyboard'}</h3>
        <strong>{device?.name ?? 'WASD · Q/E · Shift'}</strong>
        <p>
          {scripted
            ? 'Script selected · reset to drive'
            : paused
              ? 'Paused · drive input neutral'
              : unavailable
                ? 'Gamepad API unavailable'
                : device
                  ? device.standard
                    ? armed
                      ? 'Standard mapping · connected'
                      : 'Center sticks to enable'
                    : 'Unsupported mapping · keyboard active'
                  : 'Press a controller button to connect.'}
        </p>
      </div>
      <Stick label="L" x={axes[0] ?? 0} y={axes[1] ?? 0} />
      <Stick label="R" x={axes[2] ?? 0} y={axes[3] ?? 0} />
      <div>
        <b>
          LT {format(device?.triggers[0] ?? 0)} · RT {format(device?.triggers[1] ?? 0)}
        </b>
        <p>
          {['A / × · Mode', 'Y / △ · Zero', 'LB / L1 · Slow'].map((label, i) => (
            <span
              className={s.indicator}
              key={label}
              data-on={device?.buttons[i] || (i === 2 && keys.includes('shift'))}
            >
              {label}
            </span>
          ))}
        </p>
      </div>
      <div>
        <label>
          Deadzone {format(zone)}
          <input
            type="range"
            min="0"
            max="0.5"
            step="0.01"
            value={zone}
            onChange={(e) => update({ zone: Number(e.target.value) })}
          />
        </label>
        <label>
          Sensitivity {format(gain)}
          <input
            type="range"
            min="0.1"
            max="1"
            step="0.05"
            value={gain}
            onChange={(e) => update({ sensitivity: Number(e.target.value) })}
          />
        </label>
      </div>
      <div>
        <button type="button" onClick={() => update({ field: !field })}>
          {field ? 'Field-centric' : 'Robot-centric'}
        </button>
        <button type="button" aria-pressed={slow} onClick={() => update({ slow: !slow })}>
          Slow mode
        </button>
        <button type="button" onClick={zeroIMU}>
          Zero IMU
        </button>{' '}
        <b>{format(degrees(imu), 1)}°</b>
      </div>
    </div>
  )
}
export function Trajectory() {
  const current = useStudio((s) => s.scenario),
    state = useStudio((s) => s.snapshot),
    distance = useStudio((s) => s.distance),
    peak = useStudio((s) => s.peak)
  const [selected, set] = useState(current || 'Straight acceleration')
  const { x, y, heading } = state.pose
  const origin = useStudio((s) => s.environment?.scenario.pose)
  const total = scenarios[current]?.reduce((n, [ticks]) => n + ticks, 0)
  return (
    <div className={s.experiment}>
      <div>
        <h3>Characterization · resets run</h3>
        <select aria-label="Scenario" value={selected} onChange={(e) => set(e.target.value)}>
          {Object.keys(scenarios).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <button type="button" onClick={() => run(selected)}>
          Run
        </button>
        <button type="button" onClick={() => playback('reset')}>
          Reset
        </button>
        <p>
          {current || 'Manual drive'}{' '}
          {total ? (state.tick === total ? '· Complete' : '· Scripted input') : ''}
        </p>
      </div>
      {(
        [
          ['Displacement', Math.hypot(x - (origin?.x ?? 0), y - (origin?.y ?? 0)), 'm'],
          ['Path length', distance, 'm'],
          ['Elapsed', state.tick / HZ, 's'],
          ['Peak speed', peak, 'm/s'],
          ['Heading', degrees(heading), '°'],
        ] as const
      ).map(([label, n, unit]) => (
        <div key={label}>
          <h3>{label}</h3>
          <b>{format(n, 3)}</b> {unit}
        </div>
      ))}
    </div>
  )
}
