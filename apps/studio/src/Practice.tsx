import { biobuzz } from './courses'
import { HZ, setup } from '@twin/core'
import { useStudio, sim, switchWorld, timedPractice, startRelay, update } from './studio'
import { trial } from './relay'
import { enterBuild, setBuild, withProfile } from './builder'
import s from './Practice.module.css'

export function PracticePanel() {
  const { snapshot, environment, practiceLog, physical, loading, wire } = useStudio()
  const m = snapshot.practice
  const t = physical?.transport
  const inv = snapshot.physics?.inventory
  const timed = m && m.period !== 'Free'
  const seconds = m ? Math.ceil(m.remaining / HZ) : 0
  const canRun = t?.intake.joint === 'collector' && t.feed.joint === 'feeder'
  return (
    <section className={s.panel} aria-label="Competition practice">
      <div>
        <h3>
          {environment?.field.name ?? 'Sandbox'} · {m ? m.alliance : 'Free'}
        </h3>
        {m ? (
          <>
            <strong>
              {m.period}{' '}
              {timed &&
                String(Math.floor(seconds / 60)).padStart(2, '0') +
                  ':' +
                  String(seconds % 60).padStart(2, '0')}
            </strong>
            <span>{m.ruleset} · Partial</span>
            <button type="button" onClick={() => timedPractice(!timed)}>
              {timed ? 'Reset to free' : 'Initialize match'}
            </button>
          </>
        ) : (
          <>
            <p>Choose BIOBUZZ for timed practice. Other fields use free simulation.</p>
            <button
              type="button"
              disabled={loading}
              onClick={() => switchWorld(sim.size, physical, setup(biobuzz, sim.size))}
            >
              Load BIOBUZZ
            </button>
          </>
        )}
      </div>
      <div>
        <h3>Supported points</h3>
        {m ? (
          <>
            <strong>
              {m.total} <small> / {m.estimate} estimated</small>
            </strong>
            <span>
              {m.candidates.length} in GARDEN {m.unresolved ? '· review required' : ''}
            </span>
            <span>
              {m.period === 'Auto'
                ? 'AUTO · manual input locked'
                : m.period === 'Transition'
                  ? 'Outputs neutral'
                  : m.period === 'Settling'
                    ? 'Waiting for rest'
                    : 'LEAVE · PARK · GARDEN'}
            </span>
            <span>HIVE · FLOWER · Foul scoring excluded</span>
          </>
        ) : (
          <span>Rules unavailable</span>
        )}
      </div>
      <div>
        <h3>Transport {inv && t && ` · ${inv.held.length} / ${t.capacity}`}</h3>
        {physical?.rollers ? (
          <>
            <span>
              {inv?.held.length} / {physical.rollers.capacity} held · {inv?.launched} launched ·{' '}
              {inv?.placed} ejected
            </span>
            <span>{inv?.held.map((h) => `${h.id} · ${h.phase}`).join(', ') || 'Empty'}</span>
            <span>Use Physics for roller controls</span>
          </>
        ) : t ? (
          <>
            <span>
              {inv?.collected ?? 0} collected · {inv?.launched ?? 0} launched · {inv?.placed ?? 0}{' '}
              placed
            </span>
            <span>
              {inv?.held.map((h) => `${h.id} · ${h.phase}`).join(', ') || inv?.candidate || 'Empty'}
            </span>
            <span>{t.mode === 'place' ? 'Place' : `${t.speed} m/s · ${t.calibration}`}</span>
            <button
              type="button"
              aria-pressed={wire}
              onClick={() => update({ wire: !wire, clean: false })}
            >
              Show volumes
            </button>
          </>
        ) : (
          <>
            <p>Configure intake, storage and release in Build → Physics.</p>
            <button
              type="button"
              onClick={() => {
                enterBuild()
                setBuild({ stage: 'Physics', item: '@transport' })
              }}
            >
              Edit transport
            </button>
          </>
        )}
      </div>
      <div>
        <h3>Relay trial</h3>
        {canRun ? (
          <>
            <button
              type="button"
              disabled={loading}
              onClick={async () => {
                await switchWorld(sim.size, physical, trial())
              }}
            >
              Prepare trial
            </button>
            {environment?.scenario.id === 'relay' && m ? (
              <button
                type="button"
                disabled={loading}
                onClick={() => startRelay(withProfile(sim.size))}
              >
                Run &amp; record
              </button>
            ) : (
              <span>Prepare resets the field.</span>
            )}
            <span>Manual gates in Physics</span>
          </>
        ) : (
          <p>Use Open Relay example in Build, then apply the robot.</p>
        )}
      </div>
      <div>
        <h3>Practice events</h3>
        {!practiceLog.length && <span>Waiting for activity</span>}
        {practiceLog.map((e, i) => (
          <span key={e.tick + e.action + String(i)}>
            {(e.tick / HZ).toFixed(2)} · {e.action} {e.piece}{' '}
            {e.points ? `+${e.points}` : e.status === 'estimate' ? 'est.' : ''}
          </span>
        ))}
      </div>
    </section>
  )
}
