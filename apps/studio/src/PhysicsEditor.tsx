import { TransportEditor } from './TransportEditor'
import { calibrationFields, type Calibration } from '@twin/core'
import {
  mechanism,
  type Probe,
  type Link,
  defaults,
  footprint,
  halfExtents,
  prop,
  validatePhysics,
  type ColliderSpec,
  type PhysicsSpec,
  type Prop,
  type Shape,
  type Vector,
} from '@twin/core'
import { edit, setBuild, useBuild } from './builder'
import { Field, XYZ } from './Fields'
import { camera } from './studio'
import s from './Physics.module.css'
const key = (prefix: string) => prefix + crypto.randomUUID().slice(0, 6)
function useEditor() {
  const { doc, item, visuals } = useBuild()
  const p = doc.physics ?? defaults(doc.config)
  const patch = (change: Partial<PhysicsSpec>) => edit({ physics: { ...p, ...change } })
  return { p, patch, item, doc, visuals }
}
export function PhysicsTree() {
  const { p, item, patch, doc, visuals } = useEditor()
  const volumes = useBuild((s) => s.volumes)
  const choose = (id: string) => setBuild({ item: id })
  const row = (id: string, label: string) => (
    <button type="button" key={id} aria-pressed={item === id} onClick={() => choose(id)}>
      <span>
        {id === '@transport'
          ? 'Piece transport'
          : id === '@reference'
            ? 'Reference'
            : id || 'Chassis'}
      </span>
      <small>{label}</small>
    </button>
  )
  function add(fixed: boolean, shape: Shape) {
    const id = key(fixed ? 'wall' : 'prop')
    const object = prop(id, shape, 0.65, -0.5, fixed)
    const [w, l] = halfExtents(object)
    // Try separated drop positions first. Users can refine the chosen center in the Inspector.
    for (let i = 0; i < 40; i++) {
      const x = [0.65, 1.3, -0.65, -1.3, 0][i % 5] ?? 0
      const y = -0.5 - (Math.floor(i / 5) % 4) * 0.32 + (i >= 20 ? 1.96 : 0)
      if (
        p.objects.every((other) => {
          const [a, b] = halfExtents(other)
          return (
            Math.abs(other.position[0] - x) > w + a + 0.025 ||
            Math.abs(other.position[1] - y) > l + b + 0.025
          )
        })
      ) {
        object.position = [x, y, object.position[2]]
        break
      }
    }
    patch({ objects: [...p.objects, object] })
    choose(id)
    camera('home')
  }
  return (
    <div className={s.tree}>
      <section>
        <h3>Robot physics</h3>
        {row('', 'Body')}
        <label>
          <input
            type="checkbox"
            checked={visuals}
            onChange={() => setBuild({ visuals: !visuals })}
          />
          Visual geometry
        </label>
        <label>
          <input
            type="checkbox"
            checked={volumes}
            onChange={() => setBuild({ volumes: !volumes })}
          />
          Collider preview
        </label>
        {row('@transport', p.transport?.mode ?? 'Set up')}
        {row('@reference', 'Calibration')}
      </section>
      <section>
        <h3>Joint bodies</h3>
        {p.links.map((j) => row(j.id, j.kind))}
        <div className={s.add}>
          {(['arm', 'slide', 'roller', 'fixed'] as const).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => {
                const id = p.links.some((j) => j.id === type) ? key(type) : type
                patch({ links: [...p.links, mechanism(type, id)] })
                choose(id)
                camera('focus')
              }}
            >
              + {type}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h3>Sensor hardware</h3>
        {p.probes.map((v) => row(v.id, v.kind))}
        <div className={s.add}>
          {(['distance', 'touch'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => {
                const id = p.probes.some((s) => s.id === kind) ? key(kind) : kind
                const collider = kind === 'touch' ? key('pad') : ''
                const pad: ColliderSpec = {
                  ...footprint(doc.config),
                  id: collider,
                  sensor: true,
                  position: [0, doc.config.length / 2, 0.07],
                  size: [0.22, 0.035, 0.11],
                }
                patch({
                  probes: [
                    ...p.probes,
                    {
                      id,
                      name: id,
                      kind,
                      position: [0, doc.config.length / 2, 0.08],
                      direction: [0, 1, 0],
                      range: 2,
                      collider,
                    },
                  ],
                  colliders: collider ? [...p.colliders, pad] : p.colliders,
                })
                choose(id)
              }}
            >
              + {kind}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h3>Collision volumes</h3>
        {p.colliders.map((c) => row(c.id, c.sensor ? 'Trigger' : c.shape))}
        <button
          type="button"
          onClick={() => {
            const id = key('part')
            patch({
              colliders: [...p.colliders, { ...footprint(doc.config), size: [0.1, 0.1, 0.1], id }],
            })
            choose(id)
          }}
        >
          + Collider
        </button>
      </section>
      <section>
        <h3>Sandbox</h3>
        {p.objects.map((o) => row(o.id, o.fixed ? 'Fixed' : o.shape))}
        <button type="button" onClick={() => add(false, 'box')}>
          + Cube
        </button>
        <button type="button" onClick={() => add(false, 'sphere')}>
          + Sphere
        </button>
        <button type="button" onClick={() => add(true, 'box')}>
          + Obstacle
        </button>
        <button type="button" onClick={() => patch({ objects: [] })}>
          Clear objects
        </button>
      </section>
    </div>
  )
}
function VolumeEditor({
  v,
  p,
  patch,
}: {
  v: ColliderSpec | Prop
  p: PhysicsSpec
  patch: (v: Partial<PhysicsSpec>) => void
}) {
  const hull = 'parent' in v
  function change(part: Partial<Prop & ColliderSpec>) {
    if (hull) patch({ colliders: p.colliders.map((c) => (c === v ? { ...c, ...part } : c)) })
    else patch({ objects: p.objects.map((o) => (o === v ? { ...o, ...part } : o)) })
  }
  return (
    <section>
      <h3>
        {v.id} · {hull ? 'Collider' : 'Field body'}
      </h3>
      <label>
        Shape
        <select value={v.shape} onChange={(e) => change({ shape: e.target.value as Shape })}>
          {['box', 'sphere', 'capsule', 'cylinder'].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      {hull ? (
        <>
          <label>
            Parent
            <select value={v.parent} onChange={(e) => change({ parent: e.target.value })}>
              <option>chassis</option>
              {p.links.map((j) => (
                <option key={j.id}>{j.id}</option>
              ))}
            </select>
          </label>
          <label>
            Contact with
            <select
              value={v.filter}
              onChange={(e) => change({ filter: e.target.value as ColliderSpec['filter'] })}
            >
              <option value="all">All</option>
              <option value="objects">Movable</option>
              <option value="field">Field</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={v.sensor}
              onChange={() => change({ sensor: !v.sensor })}
            />
            Sensor only
          </label>
        </>
      ) : (
        <>
          <label>
            <input type="checkbox" checked={v.fixed} onChange={() => change({ fixed: !v.fixed })} />
            Fixed obstacle
          </label>
          {!v.fixed && (
            <Field name="Object mass" unit="kg" value={v.mass} on={(x) => change({ mass: +x })} />
          )}
        </>
      )}
      <XYZ
        name={hull ? 'Local center · m' : 'Start center · m'}
        value={v.position}
        on={(position) => change({ position })}
      />
      <XYZ
        name="Rotation · degrees"
        value={v.rotation.map((a) => (a * 180) / Math.PI) as Vector}
        on={(r) => change({ rotation: r.map((a) => (a * Math.PI) / 180) as Vector })}
      />
      {v.shape === 'box' ? (
        <XYZ name="Full size · m" value={v.size} on={(size) => change({ size })} />
      ) : (
        <>
          <Field
            name="Diameter"
            unit="m"
            value={v.size[0]}
            on={(x) => change({ size: [+x, +x, v.size[2]] })}
          />
          {v.shape !== 'sphere' && (
            <Field
              name="Height"
              unit="m"
              value={v.size[2]}
              on={(x) => change({ size: [v.size[0], v.size[1], +x] })}
            />
          )}
        </>
      )}
      <Field name="Friction" value={v.friction} on={(x) => change({ friction: +x })} />
      <Field name="Restitution" value={v.restitution} on={(x) => change({ restitution: +x })} />
      <button
        type="button"
        onClick={() => {
          patch(
            hull
              ? { colliders: p.colliders.filter((c) => c !== v) }
              : { objects: p.objects.filter((o) => o !== v) },
          )
          setBuild({ item: '' })
        }}
      >
        Remove {v.id}
      </button>
    </section>
  )
}
export function PhysicsInspector() {
  const { p, patch, doc, item } = useEditor()
  const v = [...p.colliders, ...p.objects].find((c) => c.id === item)
  const link = p.links.find((j) => j.id === item)
  const probe = p.probes.find((s) => s.id === item)
  let error = ''
  try {
    validatePhysics(p)
  } catch (e) {
    error = String(e)
  }
  return (
    <>
      <section>
        {doc.physics ? (
          <strong>Dynamic · Rapier</strong>
        ) : (
          <button type="button" onClick={() => patch({})}>
            Enable Dynamic mode
          </button>
        )}
        <p>Edits enable physics on apply. Check each volume against the model.</p>
        {error && <p role="alert">{error}</p>}
      </section>
      {item === '@transport' ? (
        <TransportEditor p={p} patch={patch} />
      ) : item === '@reference' ? (
        <Reference />
      ) : link ? (
        <LinkEditor link={link} key={item} />
      ) : probe ? (
        <ProbeEditor probe={probe} key={item} />
      ) : v ? (
        <VolumeEditor v={v} p={p} patch={patch} />
      ) : (
        <>
          <section>
            <h3>Mechanism bench</h3>
            <p>
              Load an arm, slide, roller, distance probe and push block. This replaces the physics
              layout. Undo restores it.
            </p>
            <button
              type="button"
              onClick={() => {
                const base = defaults(doc.config)
                patch({
                  ...base,
                  links: [mechanism('arm'), mechanism('slide'), mechanism('roller')],
                  probes: [
                    {
                      id: 'range',
                      name: 'range',
                      position: [0.13, 0.225, 0.08],
                      direction: [0, 1, 0],
                      kind: 'distance',
                      range: 2,
                      collider: '',
                    },
                  ],
                  objects: [prop('block', 'box', 0.13, 0.47), prop('ball', 'sphere', -0.14, 0.58)],
                })
                camera('focus')
              }}
            >
              Load mechanism bench
            </button>
          </section>
          <section>
            <h3>Planar chassis</h3>
            <Field
              name="Mass"
              unit="kg"
              value={doc.config.mass}
              on={(x) => {
                edit({ config: { ...doc.config, mass: +x }, physics: p })
              }}
            />
            <XYZ name="Center of mass · m" value={p.center} on={(center) => patch({ center })} />
            {(
              [
                ['force', 'Max drive', 'N'],
                ['torque', 'Max torque', 'N·m'],
                ['grip', 'Surface grip', ''],
                ['linearDamping', 'Linear damping', '1/s'],
                ['angularDamping', 'Yaw damping', '1/s'],
              ] as const
            ).map(([k, label, unit]) => (
              <Field key={k} name={label} unit={unit} value={p[k]} on={(x) => patch({ [k]: +x })} />
            ))}
            <p>Illustrative values. Adjust acceleration and braking under Configure.</p>
            <button type="button" onClick={() => patch({ colliders: [footprint(doc.config)] })}>
              Replace with envelope box
            </button>
            <button type="button" onClick={() => patch({ objects: defaults(doc.config).objects })}>
              Restore sandbox layout
            </button>
          </section>
        </>
      )}
    </>
  )
}
function LinkEditor({ link: j }: { link: Link }) {
  const { p, patch } = useEditor()
  const change = (v: Partial<Link>) =>
    patch({ links: p.links.map((x) => (x === j ? { ...j, ...v } : x)) })
  const unit = j.kind === 'prismatic' ? 'm' : 'rad'
  const motor = j.drive === 'motor'
  return (
    <section>
      <h3>
        {j.kind} · {j.id}
      </h3>
      <Field name="Hardware name" value={j.name} on={(name) => change({ name })} />
      <label>
        Parent
        <select value={j.parent} onChange={(e) => change({ parent: e.target.value })}>
          <option>chassis</option>
          {p.links.slice(0, p.links.indexOf(j)).map((x) => (
            <option key={x.id}>{x.id}</option>
          ))}
        </select>
      </label>
      <Field name="Body mass" unit="kg" value={j.mass} on={(x) => change({ mass: +x })} />
      {j.kind !== 'fixed' && (
        <>
          <label>
            Actuator
            <select
              value={j.drive}
              onChange={(e) =>
                change({ drive: e.target.value as Link['drive'], continuous: false, target: 0 })
              }
            >
              <option value="servo">Position servo</option>
              <option value="motor">DC motor</option>
            </select>
          </label>
          {motor && j.kind === 'revolute' && (
            <label>
              <input
                type="checkbox"
                checked={j.continuous}
                onChange={() => change({ continuous: !j.continuous })}
              />
              Continuous rotation
            </label>
          )}
          <Field
            name={motor ? 'Start power' : 'Servo command'}
            value={j.target}
            on={(x) => change({ target: +x })}
          />
          {!j.continuous && (
            <>
              <Field name="Lower limit" value={j.min} unit={unit} on={(x) => change({ min: +x })} />
              <Field name="Upper limit" value={j.max} unit={unit} on={(x) => change({ max: +x })} />
            </>
          )}
          <Field
            name="Initial position"
            value={j.initial}
            unit={unit}
            on={(x) => change({ initial: +x })}
          />
          <Field
            name="Target speed cap"
            value={j.speed}
            unit={`${unit}/s`}
            on={(x) => change({ speed: +x })}
          />
          <Field
            name="Effort limit"
            value={j.effort}
            unit={unit === 'm' ? 'N' : 'N·m'}
            on={(x) => change({ effort: +x })}
          />
          {motor && (
            <>
              <Field
                name="Shaft ratio"
                value={j.ratio}
                unit={`rad/${unit}`}
                on={(x) => change({ ratio: +x })}
              />
              <Field name="Ticks / turn" value={j.ticks} on={(x) => change({ ticks: +x })} />
              <label>
                <input
                  type="checkbox"
                  checked={j.direction === -1}
                  onChange={() => change({ direction: j.direction === -1 ? 1 : -1 })}
                />
                Reverse
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={j.brake}
                  onChange={() => change({ brake: !j.brake })}
                />
                Brake at zero
              </label>
            </>
          )}
          <XYZ name="Axis · parent XYZ" value={j.axis} on={(axis) => change({ axis })} />
        </>
      )}
      <XYZ name="Parent anchor · m" value={j.anchor} on={(anchor) => change({ anchor })} />
      <XYZ
        name="Child anchor · m"
        value={j.childAnchor}
        on={(childAnchor) => change({ childAnchor })}
      />
      {j.roller ? (
        <>
          <Field
            name="Axial length"
            unit="m"
            value={j.size[0]}
            on={(x) => change({ size: [+x, j.size[1], j.size[2]] })}
          />
          <Field
            name="Diameter"
            unit="m"
            value={j.size[1]}
            on={(x) => change({ size: [j.size[0], +x, +x] })}
          />
        </>
      ) : (
        <XYZ name="Body size · m" value={j.size} on={(size) => change({ size })} />
      )}
      <button
        type="button"
        onClick={() => {
          patch({ links: p.links.filter((x) => x !== j) })
          setBuild({ item: '' })
        }}
      >
        Remove joint
      </button>
    </section>
  )
}
function ProbeEditor({ probe: q }: { probe: Probe }) {
  const { p, patch } = useEditor()
  const change = (v: Partial<Probe>) =>
    patch({ probes: p.probes.map((x) => (x === q ? { ...q, ...v } : x)) })
  return (
    <section>
      <h3>
        {q.kind} · {q.id}
      </h3>
      <Field name="Hardware name" value={q.name} on={(name) => change({ name })} />
      {q.kind === 'distance' ? (
        <>
          <Field name="Maximum range" value={q.range} unit="m" on={(x) => change({ range: +x })} />
          <XYZ name="Mount · m" value={q.position} on={(position) => change({ position })} />
          <XYZ name="Ray direction" value={q.direction} on={(direction) => change({ direction })} />
        </>
      ) : (
        <label>
          Trigger
          <select value={q.collider} onChange={(e) => change({ collider: e.target.value })}>
            {p.colliders
              .filter((c) => c.sensor)
              .map((c) => (
                <option key={c.id}>{c.id}</option>
              ))}
          </select>
        </label>
      )}
      <button
        type="button"
        onClick={() => {
          patch({ probes: p.probes.filter((x) => x !== q) })
          setBuild({ item: '' })
        }}
      >
        Remove sensor
      </button>
    </section>
  )
}

function Reference() {
  const { doc } = useEditor()
  const log: Calibration = doc.calibration ?? { source: 'estimate', notes: '', values: {} }
  function change(patch: Partial<Calibration>) {
    edit({ calibration: { ...log, ...patch } })
  }
  return (
    <section>
      <h3>Calibration reference</h3>
      <p>
        Save a reference trial with the robot. Compare it against Telemetry before adjusting
        illustrative defaults. This log does not change the drive model.
      </p>
      <label>
        Source
        <select
          value={log.source}
          onChange={(e) => change({ source: e.target.value as Calibration['source'] })}
        >
          <option value="estimate">User estimate</option>
          <option value="measured">Measured</option>
        </select>
      </label>
      <Field name="Trial notes" value={log.notes} on={(notes) => change({ notes })} />
      {(Object.keys(calibrationFields) as (keyof typeof calibrationFields)[]).map((k) => {
        const [label, unit] = calibrationFields[k]
        return (
          <label key={k}>
            {label}
            <input
              key={String(log.values[k])}
              type="number"
              min={0}
              step="any"
              placeholder="—"
              aria-label={label}
              defaultValue={log.values[k]}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
              onBlur={(e) => {
                const values = { ...log.values }
                if (e.target.value === '') delete values[k]
                else values[k] = Number(e.target.value)
                if (values[k] !== log.values[k]) change({ values })
              }}
            />
            <small>{unit}</small>
          </label>
        )
      })}
    </section>
  )
}
