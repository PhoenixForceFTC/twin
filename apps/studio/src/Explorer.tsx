import { EnvironmentPicker } from './EnvironmentPicker'
import {
  Box,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  CircleDot,
  Component,
  Grid2X2,
  Layers,
  PanelTop,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { camera, isWheel, titles, update, useStudio, wheelIds, type Part } from './studio'
import { IconButton, Keys } from './Controls'
import s from './Studio.module.css'

export function Explorer() {
  const name = useStudio((s) => s.size.name)
  const selected = useStudio((s) => s.selected)
  const [robot, setRobot] = useState(true)
  const [drive, setDrive] = useState(true)
  useEffect(() => {
    if (isWheel(selected)) setDrive(true)
    if (selected !== 'field' && selected !== 'robot') setRobot(true)
  }, [selected])
  function row(
    part: Part,
    Icon: LucideIcon,
    depth: number,
    expand?: (open: boolean) => void,
    open = false,
  ) {
    return (
      <div
        key={part}
        className={s.treeRow}
        data-selected={part === selected}
        style={{ paddingLeft: 10 + depth * 18 }}
      >
        {expand ? (
          <button
            type="button"
            aria-expanded={open}
            aria-label={`Toggle ${titles[part]}`}
            onClick={() => expand(!open)}
          >
            {open ? <ChevronDown /> : <ChevronRight />}
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          aria-pressed={part === selected}
          onClick={() => update({ selected: part })}
          onDoubleClick={() => camera('focus')}
        >
          <Icon />
          {part === 'robot' ? name : titles[part]}
        </button>
      </div>
    )
  }
  return (
    <aside className={s.explorer} aria-label="Explorer">
      <h2>
        <Layers />
        Explorer
        <IconButton
          label={robot ? 'Collapse all' : 'Expand all'}
          icon={robot ? ChevronsDownUp : ChevronsUpDown}
          onClick={() => {
            setRobot(!robot)
            setDrive(!robot)
          }}
        />
      </h2>
      <div className={s.tree}>
        <h3>Scene</h3>
        <EnvironmentPicker />
        {row('field', Grid2X2, 0)}
        {row('robot', Box, 0, setRobot, robot)}
        {robot && (
          <div className={s.branch}>
            {row('chassis', PanelTop, 1)}
            {row('drive', Component, 1, setDrive, drive)}
            {drive && <div className={s.branch}>{wheelIds.map((id) => row(id, CircleDot, 2))}</div>}
          </div>
        )}
      </div>
      <Keys />
    </aside>
  )
}
