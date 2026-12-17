import { useState } from 'react'
import type { Vector } from '@twin/core'
import b from './Builder.module.css'
export function Field({
  name,
  value,
  unit = '',
  on,
}: {
  name: string
  value: number | string
  unit?: string
  on: (x: string) => void
}) {
  const [draft, set] = useState<string | null>(null)
  const numeric = typeof value === 'number'
  return (
    <label>
      {name}
      <input
        aria-label={name}
        title={numeric ? String(value) : undefined}
        type={numeric ? 'number' : 'text'}
        step={numeric ? 'any' : undefined}
        value={draft ?? (numeric ? Number(value.toFixed(5)) : value)}
        onFocus={() => {
          if (numeric) set(String(value))
        }}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') set(null)
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        onBlur={() => {
          if (
            draft !== null &&
            draft !== String(value) &&
            (!numeric || (draft !== '' && Number.isFinite(Number(draft))))
          )
            on(draft)
          set(null)
        }}
      />
      {unit && <small>{unit}</small>}
    </label>
  )
}
export function XYZ({ name, value, on }: { name: string; value: Vector; on: (x: Vector) => void }) {
  return (
    <div className={b.xyz}>
      <h3>{name}</h3>
      {value.map((v, i) => {
        const axis = 'XYZ'.charAt(i)
        return (
          <Field
            key={axis}
            name={axis}
            value={v}
            on={(x) => {
              const next: Vector = [...value]
              next[i] = Number(x)
              on(next)
            }}
          />
        )
      })}
    </div>
  )
}
