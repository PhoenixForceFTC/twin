import { pivot } from '@twin/core'
import { useBuild } from './builder'
import { FIELD, LIMITS, WALL_HEIGHT, type Dimensions } from '@twin/core'
import { Box, CircleDot, Component, Grid2X2, PanelTop, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import {
  angular,
  degrees,
  format,
  isWheel,
  offset,
  resize,
  titles,
  useStudio,
  wheelIds,
} from './studio'
import s from './Studio.module.css'

function Dimension({ name, size }: { name: keyof Dimensions; size: Dimensions }) {
  const [lower, max] = LIMITS[name]
  const radius = useStudio((s) => s.size.radius)
  const min = Math.max(lower, name === 'height' ? 2 * radius : name === 'length' ? 4 * radius : 0)
  const [draft, setDraft] = useState<string | null>(null)
  const valid = draft === null || (Number(draft) >= min && Number(draft) <= max)
  return (
    <>
      <label className={s.row}>
        {name}
        <span className={s.edit}>
          <input
            type="number"
            min={min}
            max={max}
            step="0.001"
            aria-label={name}
            aria-invalid={!valid}
            value={draft ?? format(size[name], 3)}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setDraft(null)
                return
              }
              if (e.key === 'Enter' && valid) e.currentTarget.blur()
            }}
            onBlur={() => {
              if (draft !== null && valid) resize({ ...size, [name]: Number(draft) })
              setDraft(null)
            }}
          />
          m
        </span>
      </label>
      {!valid && (
        <small role="alert">
          Range {min}–{max} m
        </small>
      )}
    </>
  )
}
function Value({
  label,
  value,
  unit,
  d = 3,
}: {
  label: string
  value: number
  unit: string
  d?: number
}) {
  return (
    <div className={s.row}>
      {label}
      <span>
        <b data-testid={label}>{format(value, d)}</b>
        {unit}
      </span>
    </div>
  )
}

export function Inspector() {
  const part = useStudio((s) => s.selected),
    state = useStudio((s) => s.snapshot),
    size = useStudio((s) => s.size)
  const course = useStudio((s) => s.environment?.field)
  const field = part === 'field',
    wheel = isWheel(part)
  const Icon = field
    ? Grid2X2
    : wheel
      ? CircleDot
      : part === 'drive'
        ? Component
        : part === 'chassis'
          ? PanelTop
          : Box
  const { pose, velocity, input } = state
  const imported = useBuild((s) => (s.active.model ? s.active.doc : null))
  const center = wheel && imported ? pivot({ ...imported, config: size }, part) : null
  const p = center ? { x: center[0], y: center[1] } : wheel ? offset(part, size) : { x: 0, y: 0 }
  const c = Math.cos(pose.heading),
    sin = Math.sin(pose.heading)
  const dx = p.x * c - p.y * sin,
    dy = p.x * sin + p.y * c
  const dims = field
    ? {
        width: course?.side ?? FIELD,
        length: course?.side ?? FIELD,
        height: course?.wallHeight ?? WALL_HEIGHT,
      }
    : wheel
      ? { width: 0.064, length: 2 * size.radius, height: 2 * size.radius }
      : part === 'chassis'
        ? { ...size, width: size.track - 0.068 }
        : part === 'drive'
          ? {
              width: size.track + 0.064,
              length: size.wheelbase + 2 * size.radius,
              height: 2 * size.radius,
            }
          : size
  return (
    <aside className={s.inspector} aria-label="Inspector">
      <h2>
        <SlidersHorizontal />
        Inspector
      </h2>
      <div className={s.properties}>
        <div className={s.object}>
          <span>
            <Icon />
          </span>
          <div>
            {part === 'robot' ? size.name : titles[part]}
            <small>
              {field
                ? (course?.name ?? 'Sandbox field')
                : wheel
                  ? 'Mecanum wheel'
                  : part === 'robot'
                    ? 'Robot'
                    : part === 'drive'
                      ? 'Mecanum · 4WD'
                      : 'Robot frame'}
            </small>
          </div>
        </div>
        <section>
          <h3>Transform</h3>
          <Value label="Position X" value={field ? 0 : pose.x + dx} unit="m" />
          <Value label="Position Y" value={field ? 0 : pose.y + dy} unit="m" />
          <Value label="Heading" value={field ? 0 : degrees(pose.heading) % 360} unit="°" d={2} />
        </section>
        <section>
          <h3>{imported && !field ? 'Simulation envelope' : 'Dimensions'}</h3>
          {(['width', 'length', 'height'] as const).map((name) =>
            part === 'robot' ? (
              <Dimension key={name} name={name} size={size} />
            ) : (
              <Value key={name} label={name} value={dims[name]} unit="m" />
            ),
          )}
        </section>
        {!field && (
          <>
            <section>
              <h3>Velocity</h3>
              <Value
                label="Linear"
                value={Math.hypot(velocity.x - dy * velocity.turn, velocity.y + dx * velocity.turn)}
                unit="m/s"
                d={2}
              />
              <Value label="Angular" value={angular(state)} unit="°/s" d={2} />
              {wheel && (
                <Value
                  label="Wheel spin"
                  value={state.rates[wheelIds.indexOf(part)] ?? 0}
                  unit="rad/s"
                  d={2}
                />
              )}
            </section>
            <section>
              <h3>Drive inputs</h3>
              {(
                [
                  ['Forward', input.forward],
                  ['Strafe', -input.left],
                  ['Turn', input.turn],
                ] as const
              ).map(([name, n]) => (
                <div className={s.row} key={name}>
                  {name}
                  <span className={s.drive}>
                    <i>
                      <em
                        style={{
                          left: `${50 + Math.min(n, 0) * 50}%`,
                          width: `${Math.abs(n) * 50}%`,
                        }}
                      />
                    </i>
                    <b>{format(n)}</b>
                  </span>
                </div>
              ))}
            </section>
          </>
        )}
      </div>
    </aside>
  )
}
