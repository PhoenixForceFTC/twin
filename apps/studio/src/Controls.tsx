import { RecordButton, ReviewControls } from './Replay'
import { EnginePicker, ImpactLog } from './PhysicalScene'
import { Modes, Commands, Tools } from './BuilderPanels'
import { useBuild } from './builder'
import { SPEEDS, type Speed } from '@twin/core'
import {
  Axis3d,
  Layers,
  EyeOff,
  Box,
  ChevronDown,
  Focus,
  Grid2X2,
  Home,
  Keyboard,
  Minus,
  Mouse,
  Move,
  Orbit,
  PanelLeft,
  PanelRight,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scan,
  Settings2,
  StepForward,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useState, useRef, type ReactNode } from 'react'
import { Scene } from './Scene'
import t from './Instruments.module.css'
import { layers, type Layer, camera, playback, setSpeed, toggle, update, useStudio } from './studio'
import s from './Studio.module.css'

export function IconButton({
  icon: Icon,
  label,
  onClick,
  active,
  disabled,
  children,
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
  active?: boolean
  disabled?: boolean
  children?: ReactNode
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={s.icon}
    >
      <Icon />
      {children}
    </button>
  )
}

export function Transport() {
  const complete = useStudio((s) => s.snapshot.practice?.period === 'Complete')
  const running = useStudio((s) => s.status === 'Running')
  const speed = useStudio((s) => s.speed)
  const java = useStudio((s) => s.javaControl)
  const scenario = useStudio((s) => s.scenario)
  if (java)
    return (
      <div className={s.transport} title="Java controls each step. Playback speed is unavailable.">
        <b>Java OpMode</b>
        <button
          type="button"
          className={s.play}
          aria-label="Emergency stop"
          onClick={() => playback('pause')}
        >
          STOP
        </button>
      </div>
    )
  return (
    <div className={s.transport} title={scenario ? 'Scripted scenario' : 'Manual Driver Station'}>
      <IconButton label="Reset (R)" icon={RotateCcw} onClick={() => playback('reset')} />
      <button
        type="button"
        className={s.play}
        disabled={complete}
        title={running ? 'Pause (Space)' : 'Play (Space)'}
        aria-label={running ? 'Pause' : 'Play'}
        onClick={() => playback(running ? 'pause' : 'play')}
      >
        {running ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
      </button>
      <IconButton
        disabled={complete}
        label="Step one tick"
        icon={StepForward}
        onClick={() => playback('step')}
      />
      <span className={s.divider} />
      <label className={s.select}>
        {speed}×<ChevronDown />
        <select
          aria-label="Playback speed"
          value={speed}
          onChange={(e) => {
            setSpeed(Number(e.target.value) as Speed)
            e.target.blur()
          }}
        >
          {SPEEDS.map((x) => (
            <option key={x} value={x}>
              {x}×
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
export function Toolbar() {
  const review = useStudio((s) => !!s.review)
  const playing = useStudio((s) => s.playing)
  const build = useStudio((s) => s.building)
  const java = useStudio((s) => s.javaControl)
  const dirty = useBuild((s) => s.dirty)
  const status = useStudio((s) => s.status)
  const left = useStudio((s) => s.explorer),
    right = useStudio((s) => s.inspector)
  const ink = useStudio((s) => s.ink)
  const dialog = useRef<HTMLDialogElement>(null)
  const grid = useStudio((s) => s.grid),
    axes = useStudio((s) => s.axes),
    controls = useStudio((s) => s.controls)
  return (
    <header className={s.header}>
      <div className={s.project}>
        <strong>
          <span role="img" aria-label="10100 Labs" className={s.labs} />
          TWIN
        </strong>
        <span className={s.divider} />
        <Modes />
      </div>
      {review ? <ReviewControls /> : build ? <Commands /> : <Transport />}
      <div className={s.tools}>
        {!build && !review && !java && (
          <>
            <RecordButton />
            <EnginePicker />
          </>
        )}
        <span className={s.status} data-status={status} role="status">
          {review
            ? playing
              ? 'Playing'
              : 'Replay'
            : build
              ? dirty
                ? 'Edited'
                : 'Draft'
              : status}
        </span>
        <span className={s.divider} />
        <IconButton
          label="Toggle explorer"
          icon={PanelLeft}
          active={left}
          onClick={() => toggle('explorer')}
        />
        <IconButton
          label="Toggle inspector"
          icon={PanelRight}
          active={right}
          onClick={() => toggle('inspector')}
        />
        <IconButton
          label="Workspace settings"
          icon={Settings2}
          onClick={() => {
            if (review) update({ playing: false })
            else if (status === 'Running') playback('pause')
            dialog.current?.showModal()
          }}
        />
      </div>
      <dialog ref={dialog} className={s.settings} aria-label="Workspace settings">
        <h2>
          Workspace settings
          <IconButton label="Close settings" icon={X} onClick={() => dialog.current?.close()} />
        </h2>
        <label>
          Theme
          <select
            value={ink ? 'ink' : 'paper'}
            onChange={(e) => {
              update({ ink: e.target.value === 'ink' })
              localStorage.setItem('twin.theme', e.target.value)
            }}
          >
            <option value="paper">Paper</option>
            <option value="ink">Ink</option>
          </select>
        </label>
        {(
          [
            ['grid', 'Ground grid', grid],
            ['axes', 'Coordinate axes', axes],
            ['controls', 'Drive key guide', controls],
          ] as const
        ).map(([key, title, checked]) => (
          <label key={key}>
            {title}
            <input type="checkbox" checked={checked} onChange={() => toggle(key)} />
          </label>
        ))}
        <p>
          Press a drive key to start. While paused, hold a drive key and step to advance one tick.
        </p>
        <p>
          Space · Play / pause
          <br />
          Shift · Slow drive
          <br />V · Robot / field drive
          <br />I · Zero IMU
          <br />R · Reset simulation
          <br />F · Focus selection
          <br />
          Home · Reset camera
        </p>
      </dialog>
    </header>
  )
}
export function Keys() {
  const java = useStudio((s) => s.javaControl)
  const keys = useStudio((s) => s.keys)
  const open = useStudio((s) => s.controls)
  if (java)
    return (
      <div style={{ padding: 16, font: 'var(--text-label)' }}>
        JAVA OPMODE
        <br />
        Manual drive locked
        <br />
        Space · Emergency stop
      </div>
    )
  return (
    <section className={s.keys}>
      <button type="button" aria-expanded={open} onClick={() => toggle('controls')}>
        <Keyboard />
        Drive controls
        <ChevronDown />
      </button>
      {open &&
        [
          ['W', 'S', 'Forward / Back'],
          ['A', 'D', 'Strafe'],
          ['Q', 'E', 'Rotate'],
          ['Space', 'Play / Pause'],
        ].map((row) => (
          <div key={row[0]}>
            <span>
              {row.slice(0, -1).map((key) => (
                <kbd key={key} data-active={keys.includes(key.toLowerCase())}>
                  {key}
                </kbd>
              ))}
            </span>
            {row.at(-1)}
          </div>
        ))}
    </section>
  )
}
function LayerMenu() {
  const packaged = useStudio((s) => !!s.environment)
  const dynamic = useStudio((s) => !!s.physical)
  const [open, set] = useState(false)
  const clean = useStudio((s) => s.clean)
  return (
    <>
      <IconButton
        label="Diagnostic layers"
        icon={Layers}
        active={open}
        onClick={() => set(!open)}
      />
      <IconButton
        label="Clean view"
        icon={EyeOff}
        active={clean}
        onClick={() => {
          set(false)
          toggle('clean')
        }}
      />
      {open && (
        <section className={t.layers}>
          <h3>Diagnostic layers</h3>
          {(Object.keys(layers) as Layer[])
            .filter((k) => packaged || k !== 'landmarks')
            .filter(
              (k) =>
                dynamic ||
                ![
                  'wire',
                  'boundaries',
                  'contacts',
                  'center',
                  'events',
                  'sleep',
                  'joints',
                  'limits',
                  'rays',
                ].includes(k),
            )
            .map((key) => (
              <LayerSwitch key={key} name={key} />
            ))}
          {dynamic && <p>Green · active / Gray · asleep</p>}
          <p>Gold · command / Cyan · actual</p>
          <p>Velocity scale · 0.4 s</p>
          <p>Wheel arrows · signed fraction</p>
        </section>
      )}
    </>
  )
}
function LayerSwitch({ name }: { name: Layer }) {
  const active = useStudio((s) => s[name])
  return (
    <label>
      {layers[name]}
      <input
        type="checkbox"
        checked={active}
        onChange={() => {
          toggle(name)
          update({ clean: false })
        }}
      />
    </label>
  )
}
export function Viewport() {
  const build = useStudio((s) => s.building)
  const ortho = useStudio((s) => s.orthographic),
    axes = useStudio((s) => s.axes),
    grid = useStudio((s) => s.grid)
  return (
    <main data-theme="ink" className={s.viewport} aria-label="3D field">
      <Scene />
      {!build && <ImpactLog />}
      {build && <Tools />}
      <div className={s.viewtools}>
        <label className={s.select}>
          <Box />
          {ortho ? 'Orthographic' : 'Perspective'}
          <ChevronDown />
          <select
            aria-label="Projection"
            value={ortho ? 'ortho' : 'perspective'}
            onChange={(e) => {
              update({ orthographic: e.target.value === 'ortho' })
              e.target.blur()
            }}
          >
            <option value="perspective">Perspective</option>
            <option value="ortho">Orthographic</option>
          </select>
        </label>
        <div>
          <IconButton
            label="Ground grid"
            icon={Grid2X2}
            active={grid}
            onClick={() => toggle('grid')}
          />
          <IconButton
            label="Coordinate axes"
            icon={Axis3d}
            active={axes}
            onClick={() => {
              toggle('axes')
              update({ clean: false })
            }}
          />
          {!build && <LayerMenu />}
        </div>
      </div>
      <button
        type="button"
        className={s.gizmo}
        title="Top view"
        aria-label="Top view"
        onClick={() => camera('top')}
      >
        <svg id="orientation" aria-hidden="true" viewBox="-42 -42 84 84">
          {['#fa6268', '#6adc90', '#61a5ff'].map((color, i) => (
            <g key={color}>
              <line strokeWidth="1.6" stroke={color} />
              <g>
                <rect fill={color} x="-8" y="-8" width="16" height="16" />
                <text fill="#11141a" y="3.5" textAnchor="middle" fontSize="11" fontWeight="500">
                  {'XYZ'[i]}
                </text>
              </g>
            </g>
          ))}
          <rect x="-3" y="-3" width="6" height="6" fill="var(--ink)" />
        </svg>
      </button>
      <div className={s.navigation}>
        <IconButton label="Reset camera (Home)" icon={Home} onClick={() => camera('home')} />
        <IconButton label="Focus selection (F)" icon={Focus} onClick={() => camera('focus')} />
        <IconButton label="Top view (plan)" icon={Scan} onClick={() => camera('top')} />
        <span />
        <IconButton label="Zoom in" icon={Plus} onClick={() => camera('in')} />
        <IconButton label="Zoom out" icon={Minus} onClick={() => camera('out')} />
      </div>
      <div className={s.hints}>
        <span title="Left drag">
          <Orbit />
          Orbit
        </span>
        <span title="Right drag">
          <Move />
          Pan
        </span>
        <span title="Mouse wheel">
          <Mouse />
          Zoom
        </span>
      </div>
    </main>
  )
}
