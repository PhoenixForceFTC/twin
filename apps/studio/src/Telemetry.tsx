import { PracticePanel } from './Practice'
import { PhysicsPanel } from './PhysicsPanel'
import { HZ, channels } from '@twin/core'
import { lazy, Suspense, useState } from 'react'
import { Configuration, Driver, Motors, Trajectory } from './Instruments'
import t from './Instruments.module.css'
import {
  Flag,
  Activity,
  Plug,
  Gamepad2,
  Route,
  Settings2,
  Component,
  Download,
  Trash2,
  Maximize2,
  Minimize2,
  ChevronDown,
  ChevronUp,
  Clock3,
} from 'lucide-react'
import { IconButton, Transport } from './Controls'
import {
  clearHistory,
  history,
  panels,
  update,
  format,
  toggle,
  useStudio,
  wheelIds,
} from './studio'
import s from './Studio.module.css'

const LinkPanel = lazy(() => import('./LinkPanel'))

function time(tick: number) {
  const ms = Math.floor((tick * 1000) / HZ)
  const digits = (n: number) => String(n).padStart(2, '0')
  return `${digits(Math.floor(ms / 60000))}:${digits(Math.floor(ms / 1000) % 60)}.${String(ms % 1000).padStart(3, '0')}`
}
const plots = {
  'Linear speed': ['speed_mps', 'target_speed_mps', 'm/s'],
  'Angular velocity': ['yaw_rad_s', 'target_yaw_rad_s', 'rad/s'],
  'World X': ['vx_mps', 'target_x_mps', 'm/s'],
  'World Y': ['vy_mps', 'target_y_mps', 'm/s'],
} as const
function Chart({ turn = false, range }: { turn?: boolean; range: number }) {
  const [label, set] = useState<keyof typeof plots>(turn ? 'Angular velocity' : 'Linear speed')
  const state = useStudio((s) => s.snapshot)
  const rows = useStudio((s) => s.history)
  const [actual, target, unit] = plots[label]
  const now = channels(state)
  const visible = rows.slice(-range * 20)
  const max = Math.max(
    1,
    ...visible.map((row) => Math.max(Math.abs(row[actual]), Math.abs(row[target]))),
  )
  const bound = Math.ceil(max * 2) / 2
  const low = actual === 'speed_mps' ? 0 : -bound
  function points(key: typeof actual | typeof target) {
    return visible
      .map((row) =>
        [
          100 * (1 - (now.time_s - row.time_s) / range),
          42 - (40 * (row[key] - low)) / (bound - low),
        ].join(','),
      )
      .join(' ')
  }
  return (
    <div className={s.chart}>
      <div>
        <select
          aria-label={turn ? 'Right channel' : 'Left channel'}
          value={label}
          onChange={(e) => set(e.target.value as keyof typeof plots)}
        >
          {Object.keys(plots).map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <span>
          {format(now[target])} / <b>{format(now[actual])}</b> {unit}
        </span>
      </div>
      <svg viewBox="0 0 100 44" preserveAspectRatio="none" aria-hidden="true">
        <path
          d="M0 22H100 M10 0V44 M20 0V44 M30 0V44 M40 0V44 M50 0V44 M60 0V44 M70 0V44 M80 0V44 M90 0V44"
          stroke="var(--rule)"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
        <polyline
          points={points(target)}
          fill="none"
          stroke="var(--ink-muted)"
          strokeDasharray="5 3"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        <polyline
          points={points(actual)}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className={t.scale}>
        <span>−{range} s</span>
        <span>
          {low} … {bound} {unit}
        </span>
        <span>Now</span>
      </div>
    </div>
  )
}
function download() {
  const url = URL.createObjectURL(new Blob([history.csv()], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'twin-telemetry.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const icons = [Activity, Component, Gamepad2, Settings2, Route, Activity, Plug, Flag]
export function Telemetry() {
  const [range, setRange] = useState(5)
  const [large, setLarge] = useState(false)
  const open = useStudio((s) => s.telemetry)
  const panel = useStudio((s) => s.panel)
  const empty = useStudio((s) => !s.history.length)
  const device = useStudio((s) => s.device?.standard)
  return (
    <section aria-label="Simulation" className={s.telemetry}>
      <div className={t.bar}>
        <nav aria-label="Instrumentation">
          {panels.map((item, i) => {
            const Icon = icons[i] ?? Activity
            return (
              <button
                type="button"
                key={item}
                aria-pressed={open && item === panel}
                onClick={() => update({ panel: item, telemetry: true })}
              >
                <Icon />
                {item}
                {item === 'Driver Station' && device ? ' · 1' : ''}
              </button>
            )
          })}
        </nav>
        {open && panel === 'Telemetry' && (
          <>
            <div className={t.legend}>
              <span>Command</span>
              <span>Actual</span>
            </div>
            <label>
              Range
              <select
                aria-label="Time range"
                value={range}
                onChange={(e) => setRange(Number(e.target.value))}
              >
                {[2, 5, 10, 30, 60].map((n) => (
                  <option key={n} value={n}>
                    {n} s
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {(!open || panel !== 'Telemetry') && <InlineClock />}
        <span>{HZ} Hz</span>
        <button
          type="button"
          disabled={empty}
          aria-label="Clear history"
          title="Clear history"
          onClick={clearHistory}
        >
          <Trash2 />
        </button>
        <button type="button" disabled={empty} title="Export recorded samples" onClick={download}>
          <Download />
          CSV
        </button>
        {open && (
          <IconButton
            label={large ? 'Compact panel' : 'Enlarge panel'}
            icon={large ? Minimize2 : Maximize2}
            onClick={() => setLarge(!large)}
          />
        )}
        <IconButton
          label={open ? 'Collapse telemetry' : 'Expand telemetry'}
          icon={open ? ChevronDown : ChevronUp}
          onClick={() => toggle('telemetry')}
        />
      </div>
      {open && (
        <div
          className={t.body}
          style={{
            height: large
              ? '37vh'
              : panel === 'Link'
                ? 248
                : panel === 'Configuration'
                  ? 294
                  : panel === 'Motors' || panel === 'Physics' || panel === 'Practice'
                    ? 168
                    : 132,
          }}
        >
          {panel === 'Telemetry' && <Charts range={range} />}
          {panel === 'Motors' && <Motors />}
          {panel === 'Driver Station' && <Driver />}
          {panel === 'Configuration' && <Configuration />}
          {panel === 'Physics' && <PhysicsPanel />}
          {panel === 'Practice' && <PracticePanel />}
          {panel === 'Link' && (
            <Suspense fallback={<span role="status">Loading Link…</span>}>
              <LinkPanel />
            </Suspense>
          )}
          {panel === 'Trajectory' && <Trajectory />}
        </div>
      )}
    </section>
  )
}
function InlineClock() {
  const tick = useStudio((s) => s.snapshot.tick)
  return <span data-testid="inline-clock">{time(tick)}</span>
}
function Charts({ range }: { range: number }) {
  const state = useStudio((s) => s.snapshot)
  const limit = useStudio((s) => s.size.motorSpeed / s.size.ratio)
  return (
    <div className={s.readings}>
      <div className={s.clock}>
        <span>
          <Clock3 />
          <time>{time(state.tick)}</time>
        </span>
        <Transport />
      </div>
      <Chart range={range} />
      <Chart turn range={range} />
      <div className={s.wheels}>
        Wheel speeds <span>rad/s</span>
        <div>
          {wheelIds.map((id, i) => {
            const rate = state.rates[i] ?? 0
            return (
              <span key={id}>
                {id.toUpperCase()}
                <i>
                  <em style={{ width: `${(Math.abs(rate) * 100) / limit}%` }} />
                </i>
                <b>{format(rate, 1)}</b>
              </span>
            )
          })}
        </div>
      </div>
    </div>
  )
}
