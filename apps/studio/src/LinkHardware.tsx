import {
  ids,
  validateDefinition,
  simulationConfig,
  validateMappings,
  type Device,
  type Requirement,
} from '@twin/core'
import { linkRobot } from '../../../examples/link-robot'
import { useMemo, useState } from 'react'
import { current, setBuild, enterBuild, useBuild, withProfile } from './builder'
import { save } from './library'
import { sim, switchWorld, update, useStudio } from './studio'
import type { LinkSession } from './linkSession'
import s from './LinkPanel.module.css'

export function useMappings(literal: Requirement[] | undefined, missing: Requirement[]) {
  const active = useBuild((s) => s.active)
  const size = useStudio((s) => s.size)
  const physical = useStudio((s) => s.physical)
  // A telemetry packet cannot change the hardware or the CAD assembly.
  return useMemo(() => {
    const doc = { ...withProfile(size, active), physics: physical ?? undefined }
    const requirements = [...(literal ?? []), ...missing]
    return { doc, requirements, ...validateMappings(doc, sim, requirements) }
  }, [size, active, physical, literal, missing])
}

export function Hardware({
  session,
  mapping,
  locked,
}: {
  session: LinkSession
  mapping: ReturnType<typeof useMappings>
  locked: boolean
}) {
  const { doc, devices, diagnostics, requirements } = mapping
  const [selected, pick] = useState('')
  const [note, notice] = useState('')
  const [error, fail] = useState('')
  const [name, setName] = useState('')
  const device = devices.find((d) => d.id === selected)
  const physical = useStudio((s) => s.physical)
  function select(d: Device) {
    pick(d.id)
    setName(d.name)
    notice('')
    fail('')
    const [, id] = d.id.split(':')
    const wheel = ids.find((w) => doc.wheels[w].motor === id)
    update({ selected: wheel ?? 'chassis', highlight: wheel ? '' : (id ?? ''), clean: false })
  }
  async function act(fn: () => Promise<void>) {
    fail('')
    notice('')
    try {
      await fn()
    } catch (e) {
      fail(String(e))
      session.log(String(e), 'Error')
    }
  }
  function clearName(d: Device) {
    let label = `slot_${devices.indexOf(d)}`
    for (
      let i = 0;
      devices.some((x) => x.name === label) || requirements.some((r) => r.name === label);
      i++
    )
      label = `free_${i}`
    return label
  }
  async function apply(d?: Device, label?: string, swap?: Device) {
    if (locked) return
    const next = structuredClone(doc)
    function rename(d: Device, label: string) {
      for (const id of ids) if (d.id === `motor:${id}`) next.config.motors[id].name = label
      for (const j of next.physics?.links ?? []) if (d.id === `joint:${j.id}`) j.name = label
      for (const p of next.physics?.probes ?? []) if (d.id === `probe:${p.id}`) p.name = label
    }
    if (d && label !== undefined) {
      if (swap) rename(swap, d.name)
      rename(d, label)
    } else {
      if (
        (physical || current().active.doc.physics) &&
        !confirm(
          'Replace the active physics layout with the example arm, cube and probes? Save your current robot first.',
        )
      )
        return
      next.physics = linkRobot().physics
    }
    const valid = validateDefinition(next)
    // Preserve a dormant Dynamic layout when editing a Kinematic robot.
    const stored = validateDefinition({
      ...valid,
      physics: valid.physics ?? current().active.doc.physics,
    })
    if (!(await switchWorld(simulationConfig(valid), valid.physics ?? null)))
      throw Error(useStudio.getState().problem)
    const active = current().active

    setBuild({ active: { ...active, doc: stored }, doc: stored })
    pick('')
    update({ highlight: '' })
    const message = d ? `Mapping applied · ${label}` : 'Example physics loaded'
    notice(message)
    session.log(message)
  }
  return (
    <div className={s.mapping}>
      <div>
        <div className={s.row}>
          <h3>
            FTC hardware · {diagnostics.length ? `${diagnostics.length} blocked` : 'Validated'}
          </h3>
          <button type="button" disabled={locked} onClick={() => act(() => apply())}>
            Load example bench
          </button>
          <button
            type="button"
            disabled={locked}
            onClick={() =>
              act(async () => {
                if (diagnostics.length) throw Error('Resolve the listed devices before saving.')
                const active = current().active
                const copy = {
                  ...doc,
                  id: crypto.randomUUID(),
                  physics: doc.physics ?? active.doc.physics,
                }
                await save({ doc: copy, model: active.model })
                notice('Robot copy saved in Build → Library.')
              })
            }
          >
            Save robot copy
          </button>
        </div>
        <p>Names are case sensitive. Required devices appear first. Helper lookups run in Java.</p>
        {diagnostics.map((d, i) => (
          <div className={s.row} key={d.name + String(i)}>
            <strong>
              {d.name} · {d.type} · {d.code}
            </strong>
            <select
              aria-label={`Assign ${d.name}`}
              disabled={locked || !!d.actual}
              value=""
              onChange={(e) => {
                const target = devices.find((x) => x.id === e.target.value)
                if (target) void act(() => apply(target, d.name))
              }}
            >
              <option value="">{d.actual ? 'Rename conflicting device' : 'Assign device…'}</option>
              {devices
                .filter(
                  (x) =>
                    x.status === 'mapped' &&
                    x.type !== 'IMU' &&
                    (d.type === x.type ||
                      (x.type === 'DcMotorEx' && ['DcMotor', 'DcMotorSimple'].includes(d.type))),
                )
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.id} · {x.name}
                  </option>
                ))}
            </select>
          </div>
        ))}
        <div className={s.head}>
          <span>FTC name</span>
          <span>Type</span>
          <span>Device</span>
          <span>Status</span>
        </div>
        {devices
          .toSorted(
            (a, b) =>
              Number(requirements.some((r) => r.name === b.name)) -
              Number(requirements.some((r) => r.name === a.name)),
          )
          .map((d) => (
            <button
              key={d.id}
              type="button"
              aria-pressed={selected === d.id}
              className={s.device}
              onClick={() => select(d)}
            >
              <b>{d.name}</b>
              <span>{requirements.find((r) => r.name === d.name)?.type ?? d.type}</span>
              <span>{d.id}</span>
              <span>{diagnostics.find((r) => r.name === d.name)?.code ?? d.status}</span>
            </button>
          ))}
      </div>
      <div>
        <h3>{device?.id ?? 'Device inspector'}</h3>
        {device ? (
          <>
            <p>
              {device.type} · {device.operations.join(', ') || 'No simulation implementation'}
            </p>
            {device.type !== 'IMU' && device.status === 'mapped' && (
              <>
                <div className={s.row}>
                  <input
                    aria-label="FTC hardware name"
                    value={name}
                    maxLength={32}
                    disabled={locked}
                    onChange={(e) => setName(e.target.value)}
                  />
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => act(() => apply(device, name))}
                  >
                    Apply name
                  </button>
                  <button
                    type="button"
                    title="Release this FTC name and restore a unique slot name"
                    disabled={locked}
                    onClick={() => act(() => apply(device, clearName(device)))}
                  >
                    Clear mapping
                  </button>
                </div>
                {devices.some(
                  (x) => x.type === device.type && x.id !== device.id && x.status === 'mapped',
                ) && (
                  <div className={s.row}>
                    <label htmlFor="link-target">Swap names with</label>
                    <select
                      disabled={locked}
                      id="link-target"
                      value={device.id}
                      onChange={(e) => {
                        const target = devices.find((d) => d.id === e.target.value)
                        if (target) void act(() => apply(device, target.name, target))
                      }}
                    >
                      {devices
                        .filter((x) => x.type === device.type && x.status === 'mapped')
                        .map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.id} · {d.name}
                          </option>
                        ))}
                    </select>
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          <p>
            Select a row to locate its component and edit its FTC name. Applying changes resets the
            simulation.
          </p>
        )}
        <button
          type="button"
          disabled={locked}
          onClick={() => {
            enterBuild()
            setBuild({ stage: 'Physics' })
          }}
        >
          Edit physical devices
        </button>
        {note && <p>{note}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </div>
  )
}
