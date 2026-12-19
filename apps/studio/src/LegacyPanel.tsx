import { linkPort } from './linkPort'
import { HZ } from '@twin/core'
import { Link, type Reply } from '@twin/protocol'
import { useEffect, useRef, useState } from 'react'
import { sim, takeControl, update } from './studio'
import s from './LinkPanel.module.css'

type Phase =
  | 'Disconnected'
  | 'Connecting'
  | 'Connected'
  | 'Initializing'
  | 'Initialized'
  | 'Running'
  | 'Stopped'
type Command = 'init' | 'start' | 'stop'
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export function LegacyPanel({ credential }: { credential: string }) {
  const [phase, setPhase] = useState<Phase>('Disconnected')
  const [runtime, setRuntime] = useState('')
  const [log, setLog] = useState('')
  const [telemetry, setTelemetry] = useState('')
  const [error, setError] = useState('')
  const token = useRef<HTMLInputElement>(null)
  const active = useRef<(() => void) | null>(null)
  const command = useRef<Command | null>(null)
  const launch = useRef(() => void connect(credential))
  useEffect(() => {
    launch.current()
    return () => active.current?.()
  }, [])

  function takeCommand() {
    const next = command.current
    command.current = null
    return next
  }

  function display(reply: Reply) {
    if (reply.kind === 'welcome') setRuntime(`v${reply.version} · ${reply.program}`)
    if (reply.kind !== 'batch') return
    if (reply.log) setLog((text) => (text + reply.log).slice(-4096))
    if (reply.telemetry) setTelemetry(reply.telemetry)
  }

  async function connect(first?: string) {
    if (active.current || !token.current) return
    setError('')
    setLog('')
    setRuntime('')
    setTelemetry('')
    let link: Link
    try {
      link = new Link(sim, first ?? token.current.value.trim(), linkPort)
    } catch (e) {
      setError(String(e))
      return
    }
    token.current.value = ''
    command.current = null
    setPhase('Connecting')
    const cancel = () => {
      link.abort()
      control.release()
      active.current = null
      setPhase('Disconnected')
    }
    const control = takeControl(cancel)
    active.current = cancel

    try {
      const welcome = await link.call('hello')
      if (active.current !== cancel) return
      display(welcome)
      setPhase('Connected')
      // A single pump serializes idle heartbeats, init_loop and driver updates.
      while (active.current === cancel) {
        const next = takeCommand()
        if (next === 'init') {
          setPhase('Initializing')
          control.reset()
          display(await link.call('init'))
          if (active.current !== cancel) return
          display(await link.call('init_loop'))
          setPhase('Initialized')
        } else if (next === 'start') {
          display(await link.call('start'))
          if (active.current !== cancel) return
          setPhase('Running')
          update({ status: 'Running' })
        } else if (next === 'stop' || (link.phase === 'running' && sim.state.tick >= HZ)) {
          display(await link.call('stop'))
          if (active.current !== cancel) return
          setPhase('Stopped')
          return
        } else if (link.phase === 'connected') {
          await link.call('heartbeat')
        } else if (link.phase === 'initialized') {
          display(await link.call('init_loop'))
        } else {
          const started = performance.now()
          const batch = await link.call('loop', { leftX: 0, leftY: -0.5, rightX: 0 })
          if (active.current !== cancel) return
          control.recordTick()
          display(batch)
          await sleep(Math.max(0, 1000 / HZ - (performance.now() - started)))
          continue
        }
        await sleep(120)
      }
    } catch (e) {
      if (active.current === cancel) {
        setError(
          e instanceof TypeError
            ? 'Link unavailable. Check ./link and the Studio origin.'
            : String(e),
        )
        setPhase('Disconnected')
      }
    } finally {
      if (active.current === cancel) {
        link.abort()
        active.current = null
        control.release()
      }
    }
  }

  return (
    <section className={s.link} aria-label="Local Java runtime">
      <div>
        <h3 aria-live="polite">
          TWIN Link · {phase === 'Stopped' ? 'Stopped · Disconnected' : phase}
        </h3>
        <div className={s.actions}>
          {phase === 'Disconnected' || phase === 'Stopped' ? (
            <>
              <input
                ref={token}
                aria-label="Link token"
                type="password"
                placeholder="Paste local token"
                autoComplete="off"
                maxLength={64}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void connect()
                }}
              />
              <button type="button" onClick={() => void connect()}>
                Connect
              </button>
            </>
          ) : (
            <>
              {phase === 'Connected' && (
                <button
                  type="button"
                  onClick={() => {
                    command.current = 'init'
                  }}
                >
                  Init & reset
                </button>
              )}
              {phase === 'Initialized' && (
                <button
                  type="button"
                  onClick={() => {
                    command.current = 'start'
                  }}
                >
                  Start · 1 s
                </button>
              )}
              {(phase === 'Initialized' || phase === 'Running') && (
                <button
                  type="button"
                  onClick={() => {
                    command.current = 'stop'
                  }}
                >
                  Stop
                </button>
              )}
              <button type="button" onClick={() => active.current?.()}>
                Disconnect
              </button>
            </>
          )}
        </div>
        <p>{runtime || 'Run ./link locally with trusted Java only.'}</p>
      </div>
      <div>
        <h3>Java output</h3>
        {error ? (
          <p role="alert">{error}</p>
        ) : (
          <pre>{log || 'Standard output and errors appear here.'}</pre>
        )}
      </div>
      <div>
        <h3>OpMode telemetry</h3>
        <pre>
          {telemetry ||
            'Start sends 50% forward stick for 120 ticks.\nLeaving this panel disconnects Link.'}
        </pre>
      </div>
    </section>
  )
}
