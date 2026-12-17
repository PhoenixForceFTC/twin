import { Timeline, EventList, RunInspector } from './Replay'
import { Guide, BuilderInspector, AssemblyExplorer } from './BuilderPanels'
import '@fontsource-variable/manrope'
import '@fontsource-variable/jetbrains-mono'
import './tokens.css'
import { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { Toolbar, Viewport } from './Controls'
import { Explorer } from './Explorer'
import { Inspector } from './Inspector'
import { Telemetry } from './Telemetry'
import { connect, useStudio } from './studio'
import s from './Studio.module.css'

function Studio() {
  useEffect(connect, [])
  const review = useStudio((s) => !!s.review)
  const build = useStudio((s) => s.building)
  const loading = useStudio((s) => s.loading)
  const ink = useStudio((s) => s.ink)
  const left = useStudio((s) => s.explorer),
    right = useStudio((s) => s.inspector)
  return (
    <div inert={loading} className={s.studio} data-theme={ink ? 'ink' : 'paper'}>
      <Toolbar />
      <div className={s.workspace}>
        {left && (review ? <EventList /> : build ? <AssemblyExplorer /> : <Explorer />)}
        <Viewport />
        {right && (review ? <RunInspector /> : build ? <BuilderInspector /> : <Inspector />)}
      </div>
      {review ? <Timeline /> : build ? <Guide /> : <Telemetry />}
    </div>
  )
}
const root = document.getElementById('root')
if (root) createRoot(root).render(<Studio />)
