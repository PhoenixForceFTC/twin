import type { PhysicsSpec, Transport } from '@twin/core'
import { Field, XYZ } from './Fields'
import { relayTransport } from './relay'
import { degrees } from './studio'
export function TransportEditor({
  p,
  patch,
}: {
  p: PhysicsSpec
  patch: (patch: Partial<PhysicsSpec>) => void
}) {
  const t = p.transport
  const drives = p.links.filter((j) => j.kind !== 'fixed')
  if (!t)
    return (
      <section>
        <h3>Piece transport</h3>
        <p>
          Assign a motor or servo to each gate. Two independent drives let you hold a piece until
          ready.
        </p>
        {drives.length ? (
          <button
            type="button"
            onClick={() => {
              const transport = relayTransport()
              const first = drives[0]
              if (!first) return
              transport.intake.joint = first.id
              transport.feed.joint = (drives[1] ?? first).id
              patch({ transport })
            }}
          >
            Add transport
          </button>
        ) : (
          <p>Add a driven joint in the left panel first.</p>
        )}
      </section>
    )
  const change = (v: Partial<Transport>) => patch({ transport: { ...t, ...v } })
  const gate = (key: 'intake' | 'feed') => {
    const g = t[key]
    return (
      <>
        <label>
          Actuator
          <select
            value={g.joint}
            onChange={(e) => change({ [key]: { ...g, joint: e.target.value, direction: 1 } })}
          >
            {!drives.some((j) => j.id === g.joint) && <option value={g.joint}>Missing</option>}
            {drives.map((j) => (
              <option key={j.id} value={j.id}>
                {j.name} · {j.drive}
              </option>
            ))}
          </select>
        </label>
        {drives.find((j) => j.id === g.joint)?.drive === 'motor' && (
          <label>
            Direction
            <select
              value={g.direction}
              onChange={(e) => change({ [key]: { ...g, direction: Number(e.target.value) } })}
            >
              <option value="1">Forward</option>
              <option value="-1">Reverse</option>
            </select>
          </label>
        )}
        <Field
          name="Threshold"
          value={g.threshold}
          on={(v) => change({ [key]: { ...g, threshold: Number(v) } })}
        />
      </>
    )
  }
  const angle = (key: 'yaw' | 'azimuth' | 'elevation', label: string) => (
    <Field
      name={label}
      unit="°"
      value={degrees(t[key])}
      on={(v) => change({ [key]: (Number(v) * Math.PI) / 180 })}
    />
  )
  return (
    <>
      <section>
        <h3>Intake</h3>
        {gate('intake')}
        <p>
          Gate by signed power or servo command. Box tests the ball center in chassis coordinates.
        </p>
        <XYZ name="Capture center · m" value={t.center} on={(center) => change({ center })} />
        <XYZ name="Box size · m" value={t.size} on={(size) => change({ size })} />
        {angle('yaw', 'Box yaw')}
        <Field name="Dwell" unit="s" value={t.dwell} on={(v) => change({ dwell: Number(v) })} />
      </section>
      <section>
        <h3>Storage</h3>
        <Field name="Capacity" value={t.capacity} on={(v) => change({ capacity: Number(v) })} />
        <Field
          name="Transfer"
          unit="s"
          value={t.transfer}
          on={(v) => change({ transfer: Number(v) })}
        />
        <XYZ name="Slot center · m" value={t.storage} on={(storage) => change({ storage })} />
      </section>
      <section>
        <h3>Feeder</h3>
        {gate('feed')}
        <Field
          name="Feed time"
          unit="s"
          value={t.feeding}
          on={(v) => change({ feeding: Number(v) })}
        />
        <label>
          Release
          <select
            value={t.mode}
            onChange={(e) => change({ mode: e.target.value as Transport['mode'] })}
          >
            <option value="launch">Launch</option>
            <option value="place">Place</option>
          </select>
        </label>
        <XYZ name="Release origin · m" value={t.origin} on={(origin) => change({ origin })} />
        {t.mode === 'launch' ? (
          <>
            {angle('azimuth', 'Azimuth')}
            {angle('elevation', 'Elevation')}
            <Field
              name="Exit speed"
              unit="m/s"
              value={t.speed}
              on={(v) => change({ speed: Number(v), calibration: 'estimated' })}
            />
            <label>
              Speed source
              <select
                value={t.calibration}
                onChange={(e) =>
                  change({ calibration: e.target.value as Transport['calibration'] })
                }
              >
                <option value="estimated">Estimated</option>
                <option value="measured">Measured</option>
              </select>
            </label>
          </>
        ) : (
          <p>Releases at the moving outlet without added speed.</p>
        )}
        <button type="button" onClick={() => patch({ transport: undefined })}>
          Remove transport
        </button>
      </section>
    </>
  )
}
