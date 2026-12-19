import { Navigation } from './Navigation'
import { reference } from '@twin/protocol'
import { sim } from './studio'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from 'zustand'
import { Check, Copy, Plug, RefreshCw, Square, Play, Settings2 } from 'lucide-react'
import { telemetryText, useStudio, update } from './studio'
import { LegacyPanel } from './LegacyPanel'
import { Hardware, useMappings } from './LinkHardware'
import { LinkSession, type Log } from './linkSession'
import s from './LinkPanel.module.css'

function Console({ lines, session }: { lines: Log[]; session: LinkSession }) {
  const [level, setLevel] = useState('All')
  const [query, setQuery] = useState('')
  const [follow, scroll] = useState(true)
  const [copied, copy] = useState('')
  const area = useRef<HTMLDivElement>(null)
  const filtered = lines.filter(
    (l) =>
      (level === 'All' || l.level === level) &&
      l.message.toLowerCase().includes(query.toLowerCase()),
  )
  const last = filtered.at(-1)?.id
  useEffect(() => {
    if (follow && last && area.current) area.current.scrollTop = area.current.scrollHeight
  }, [follow, last])
  return (
    <div className={s.console}>
      <div className={s.row}>
        <select aria-label="Severity" value={level} onChange={(e) => setLevel(e.target.value)}>
          {['All', 'Info', 'Warning', 'Error', 'Java'].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <input
          type="search"
          placeholder="Search console"
          aria-label="Search console"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <label>
          <input type="checkbox" checked={follow} onChange={(e) => scroll(e.target.checked)} />{' '}
          Auto-scroll
        </label>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(
                filtered.map((l) => `${l.stamp} ${l.level} ${l.message}`).join('\n'),
              )
              copy('Copied')
            } catch {
              copy('Select text to copy')
            }
          }}
        >
          <Copy />
          {copied || 'Copy'}
        </button>
        <button type="button" onClick={() => session.clear()}>
          Clear
        </button>
        <span>{filtered.length} / 200</span>
      </div>
      <div ref={area} className={s.output}>
        {!filtered.length && <p>No matching entries.</p>}
        {filtered.map((l) => (
          <div data-level={l.level} key={l.id}>
            <span>{l.stamp}</span>
            <b>{l.level}</b>
            <span>{l.message}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function Setup({ start }: { start: (key: string) => void }) {
  const token = useRef<HTMLInputElement>(null)
  const [copied, copy] = useState(false)
  const command = './link --trust-project examples/ftc'
  return (
    <div className={s.grid}>
      <div>
        <h3>01 / Launch locally</h3>
        <h4>Start the Java companion</h4>
        <p>
          Use JDK 21. From the TWIN folder, run the example project or replace its path with your
          team folder.
        </p>
        <button
          type="button"
          className={s.command}
          title="Copy launcher command"
          onClick={() =>
            navigator.clipboard
              ?.writeText(command)
              .then(() => copy(true))
              .catch(() => copy(false))
          }
        >
          <code>{command}</code>
          {copied ? <Check /> : <Copy />}
        </button>
      </div>
      <div>
        <h3>02 / Connect</h3>
        <h4>Pair this Studio session</h4>
        <p>Paste the private token printed in the terminal. Leave the launcher open.</p>
        <form
          className={s.row}
          onSubmit={(e) => {
            e.preventDefault()
            const input = token.current
            if (input) {
              start(input.value.trim())
              input.value = ''
            }
          }}
        >
          <input
            type="password"
            ref={token}
            maxLength={64}
            autoComplete="off"
            placeholder="Local token"
            aria-label="Link token"
          />
          <button type="submit" className={s.primary}>
            <Plug />
            Connect
          </button>
        </form>
      </div>
      <div>
        <h3>03 / First run</h3>
        <h4>Try B · Half second</h4>
        <p>
          Authorize the source, choose the timed autonomous and compile. The starter robot already
          has its four drive motors.
        </p>
        <p>
          For Pedro, launch <code>./link --trust-project examples/pedro</code>.
        </p>
        <p>Only trust reviewed Java. It runs with your account permissions.</p>
      </div>
    </div>
  )
}

export default function LinkPanel() {
  const [session] = useState(() => new LinkSession())
  const state = useStore(session.store)
  const { phase, page, name, modes, source, features } = state
  const environment = useStudio((w) => w.environment)
  const plan = useMemo(
    () => state.plan ?? reference(name, environment?.scenario.pose ?? sim.startPose),
    [state.plan, name, environment],
  )
  useEffect(() => {
    update({ preview: plan ?? null, trace: null })
    return () => update({ preview: null, trace: null })
  }, [plan])
  const [legacy, setLegacy] = useState('')
  const credential = useRef('')
  const scenario = useStudio((s) => s.scenario)
  const java = useStudio((s) => s.javaControl)
  const capture = useStudio((s) => s.capturing)
  const clip = useStudio((s) => s.clip)
  const mode = modes.find((m) => m.name === name)
  const mapping = useMappings(mode?.requirements, state.missing)
  useEffect(() => () => session.disconnect(), [session])
  const period = useStudio((s) => s.snapshot.practice?.period)
  if (legacy && period && period !== 'Free')
    return (
      <p>
        Timed practice requires an Autonomous project. Return to free simulation to use the legacy
        drive demo.
      </p>
    )
  if (legacy) return <LegacyPanel credential={legacy} />
  const offline = ['Disconnected', 'Completed', 'Stopped', 'Failed', 'Incompatible'].includes(phase)
  const idle = phase === 'Connected' || phase === 'Ready'
  const { diagnostics, devices } = mapping
  const blocked = !!diagnostics.length
  const ready = phase === 'Ready' && !blocked
  const run = phase === 'Running',
    paused = phase === 'Paused',
    init = phase === 'Initialized'
  const owner = java ? 'Java OpMode' : scenario ? 'Scripted scenario' : 'Manual Driver Station'
  function connect(value: string) {
    if (
      !['http://127.0.0.1:5173', 'http://localhost:5173', 'http://127.0.0.1:4178'].includes(
        location.origin,
      )
    ) {
      session.set({ error: 'Open local Studio at http://localhost:5173 to use Java.' })
      return
    }
    credential.current = value
    void session.connect(value, () => setLegacy(value))
  }
  const go = (target: typeof page) => {
    if (target !== 'Hardware') update({ highlight: '' })
    session.set({ page: target })
  }
  const command = (cmd: Parameters<LinkSession['request']>[0]) => session.request(cmd)
  const setup = offline && !source
  const info =
    phase === 'Connecting'
      ? 'Checking local runtime…'
      : phase === 'Discovering'
        ? 'Reading Java sources…'
        : phase
  return (
    <section className={s.panel} data-active={java} aria-label="Local Java runtime">
      <div className={s.top}>
        <b aria-live="polite" data-live={run}>
          <Plug />
          Link · {info}
        </b>
        {source &&
          (['Program', 'Hardware', 'Compatibility', 'Console'] as const).map((tab) => (
            <button type="button" key={tab} aria-pressed={page === tab} onClick={() => go(tab)}>
              {tab}
              {tab === 'Hardware' && blocked ? ` · ${diagnostics.length}` : ''}
            </button>
          ))}
        <span className={s.owner}>Control · {owner}</span>
        {java && (
          <button
            type="button"
            className={s.stop}
            disabled={phase === 'Stopping'}
            onClick={() => command('stop')}
          >
            <Square />
            STOP
          </button>
        )}
        {offline && source && (
          <button type="button" onClick={() => connect(credential.current)}>
            Reconnect
          </button>
        )}
        {!offline && (
          <button type="button" onClick={session.disconnect}>
            Disconnect
          </button>
        )}
        {offline && source && (
          <button
            type="button"
            onClick={() => {
              credential.current = ''
              session.set({
                source: '',
                phase: 'Disconnected',
                error: '',
                modes: [],
                name: '',
                page: 'Program',
              })
            }}
          >
            Change project
          </button>
        )}
      </div>
      {state.error && page !== 'Console' && (
        <div role="alert" className={s.alert}>
          {state.error.split('\n')[0]}
          {source && (
            <button type="button" onClick={() => go('Console')}>
              View details
            </button>
          )}
        </div>
      )}
      {setup ? (
        <Setup start={connect} />
      ) : page === 'Console' ? (
        <Console lines={state.logs} session={session} />
      ) : page === 'Hardware' ? (
        <Hardware locked={!idle && !offline} session={session} mapping={mapping} />
      ) : page === 'Compatibility' ? (
        <div className={s.grid}>
          <div>
            <h3>Compatibility · {state.runtime}</h3>
            <h4>
              {state.error || blocked
                ? 'Blocked'
                : java
                  ? 'Executing with limitations'
                  : ready
                    ? 'Ready with limitations'
                    : 'Compile to verify'}
            </h4>
            {diagnostics.map((d, i) => (
              <p key={d.name + String(i)}>{d.message}</p>
            ))}
            {mode?.notes.map((n) => (
              <p key={n}>{n}</p>
            ))}
            <p>
              Literal lookups checked. Helper and computed names are checked when Java requests
              them.
            </p>
            <button type="button" onClick={() => go('Hardware')}>
              Inspect mappings
            </button>
          </div>
          <div>
            <h3>Active robot · supported operations</h3>
            {devices.map((d) => (
              <p key={d.id}>
                <strong>{d.name}</strong> · {d.type} · {d.operations.join(', ') || 'Unavailable'}
              </p>
            ))}
          </div>
          <div>
            <h3>Runtime · protocol 2</h3>
            <p>{features.join(' · ')}</p>
            <p>
              ElapsedTime and sleep use simulation ticks. Velocity regulation is approximate. The
              IMU is planar. Java wall time runs independently.
            </p>
            <p>
              Pedro Core 3.0.1 is available with pedro1. Android, external libraries, vision and
              RUN_TO_POSITION are unsupported.
            </p>
          </div>
        </div>
      ) : (
        <div className={s.grid}>
          <div>
            <h3>Local source · v{state.runtime} / protocol 2</h3>
            <h4 title={source}>{source || 'Waiting for runtime'}</h4>
            {phase === 'Authorize' ? (
              <>
                <p>
                  Review the launcher selection. All selected Java runs with your account
                  permissions, including helper classes.
                </p>
                <button type="button" className={s.primary} onClick={() => command('list')}>
                  Authorize project
                </button>
              </>
            ) : (
              <>
                <div className={s.row}>
                  <select
                    aria-label="OpMode"
                    value={name}
                    disabled={!idle}
                    onChange={(e) => session.select(e.target.value)}
                  >
                    {(['TeleOp', 'Autonomous'] as const).map((group) => (
                      <optgroup key={group} label={group}>
                        {modes
                          .filter((m) => m.annotation === group)
                          .map((m) => (
                            <option key={m.name} value={m.name} disabled={m.disabled}>
                              {m.label || m.name}
                              {m.disabled ? ' · Disabled' : ''}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label="Refresh sources"
                    title="Refresh sources"
                    disabled={!idle}
                    onClick={() => command('list')}
                  >
                    <RefreshCw />
                  </button>
                  <button
                    type="button"
                    className={!state.build ? s.primary : ''}
                    disabled={!idle || !name}
                    onClick={() => command('compile')}
                  >
                    {phase === 'Compiling' ? 'Compiling…' : state.build ? 'Recompile' : 'Compile'}
                  </button>
                </div>
                <p>{mode && `${mode.annotation} · ${mode.kind} · ${name}`}</p>
                <small>
                  {state.last
                    ? `Last build · ${state.last}`
                    : `${modes.length} candidates · awaiting build`}
                </small>
              </>
            )}
          </div>
          <div>
            <h3>Driver Station · {capture ? 'Recording' : java ? 'Java active' : 'Simulation'}</h3>
            {phase === 'Authorize' ? (
              <>
                <h4>Select a trusted project</h4>
                <p>
                  Studio can only list sources selected in the local terminal. Change projects by
                  restarting the launcher with a new path.
                </p>
              </>
            ) : (
              <>
                <div className={s.row}>
                  <button
                    type="button"
                    className={ready ? s.primary : ''}
                    disabled={!ready}
                    onClick={() => command('init')}
                  >
                    INIT
                  </button>
                  <button
                    type="button"
                    className={init ? s.start : ''}
                    disabled={!init}
                    onClick={() => command('start')}
                  >
                    <Play />
                    START
                  </button>
                  {(run || paused) && features.includes('pause') && (
                    <button type="button" onClick={() => command(paused ? 'resume' : 'pause')}>
                      {paused ? 'Resume' : 'Pause'}
                    </button>
                  )}
                  {paused && features.includes('step') && (
                    <button type="button" onClick={() => command('step')}>
                      Step
                    </button>
                  )}
                  {!java && (
                    <button type="button" onClick={() => go('Hardware')}>
                      <Settings2 />
                      {blocked ? 'Resolve devices' : 'Hardware map'}
                    </button>
                  )}
                </div>
                <div className={s.row}>
                  <select
                    aria-label="Java input"
                    disabled={java}
                    value={state.inputs}
                    onChange={(e) => session.set({ inputs: e.target.value as typeof state.inputs })}
                  >
                    <option value="Neutral">No controller</option>
                    <option value="Example">Example · 50% forward + arm</option>
                    <option value="Gamepads">Standard gamepads 1 + 2</option>
                  </select>
                  <label>
                    <input
                      type="checkbox"
                      checked={state.record}
                      disabled={java}
                      onChange={(e) => session.set({ record: e.target.checked })}
                    />{' '}
                    Record
                  </label>
                </div>
                <p>
                  {java
                    ? '120 Hz simulation clock · fixed speed. Leaving Link stops Java.'
                    : offline && clip?.java
                      ? 'Open Replay to inspect recorded state.'
                      : blocked
                        ? 'Fix the highlighted hardware before INIT.'
                        : ready
                          ? 'Ready with limitations · INIT resets the world and history.'
                          : state.inputs === 'Gamepads'
                            ? 'Center both controllers to arm.'
                            : 'Compile, check hardware, then initialize.'}
                </p>
              </>
            )}
          </div>
          <div>
            {plan && <Navigation plan={plan} session={session} idle={idle} />}
            <h3>Java telemetry {state.stamp && ` / ${state.stamp}`}</h3>
            <div className={s.values}>
              {state.values.length ? (
                state.values.map(([k, v], i) => (
                  <div key={k + String(i)}>
                    <span>{k}</span>
                    <b title={v}>{telemetryText(v)}</b>
                  </div>
                ))
              ) : (
                <p>
                  OpMode values appear after INIT or START. Use Console for Java logs and compiler
                  diagnostics.
                </p>
              )}
            </div>
            {state.latency > 0 && (
              <small>Last exchange · {state.latency.toFixed(1)} ms wall time</small>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
