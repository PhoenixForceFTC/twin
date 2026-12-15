import {
  DT,
  Metrics,
  Recorder,
  script,
  scenarios,
  resized,
  ZERO,
  type RobotConfig,
  type Sample,
  HZ,
  Simulation,
  type Dimensions,
  type State,
  type Speed,
} from '@twin/core'
import { manual, readDevice, type Device } from './driver'
import { create } from 'zustand'

export const wheelIds = ['fl', 'fr', 'rl', 'rr'] as const
export type WheelId = (typeof wheelIds)[number]
export const titles = {
  field: 'FTC Field',
  robot: 'Mecanum Bot',
  chassis: 'Chassis',
  drive: 'Drivetrain',
  fl: 'Front Left',
  fr: 'Front Right',
  rl: 'Rear Left',
  rr: 'Rear Right',
}
export type Part = keyof typeof titles
export type CameraAction = 'home' | 'focus' | 'top' | 'in' | 'out'
export const isWheel = (part: Part): part is WheelId => wheelIds.some((id) => id === part)
export function offset(id: WheelId, size: RobotConfig) {
  return {
    x: ((id.endsWith('l') ? -1 : 1) * size.track) / 2,
    y: ((id.startsWith('f') ? 1 : -1) * size.wheelbase) / 2,
  }
}
export const degrees = (n: number) => (n * 180) / Math.PI
export const linear = (s: State) => Math.hypot(s.velocity.x, s.velocity.y)
export const angular = (s: State) => degrees(s.velocity.turn)
export const format = (n: number, d = 2) => Number(n.toFixed(d)).toFixed(d)

export const sim = new Simulation()
const held = new Set<string>()
export const history = new Recorder()
let metrics = new Metrics()
let scenario = ''
let pad: Device | null = null
let armed = false
let focused = true
let unavailable = false
export const layers = {
  trail: 'Trajectory trail',
  local: 'Robot axes',
  axes: 'World axes',
  command: 'Command velocity',
  actual: 'Actual velocity',
  heading: 'Heading',
  wheels: 'Wheel rates',
  bounds: 'Bounding box',
  scale: 'Field scale',
}
export type Layer = keyof typeof layers
export const panels = [
  'Telemetry',
  'Motors',
  'Driver Station',
  'Configuration',
  'Trajectory',
] as const
export type Panel = (typeof panels)[number]
type Status = 'Ready' | 'Running' | 'Paused'
interface Workspace {
  building: boolean
  selected: Part
  status: Status
  snapshot: State
  size: RobotConfig
  speed: Speed
  keys: string[]
  history: Sample[]
  device: Device | null
  unavailable: boolean
  armed: boolean
  field: boolean
  slow: boolean
  sensitivity: number
  zone: number
  scenario: string
  distance: number
  peak: number
  panel: Panel
  clean: boolean
  trail: boolean
  local: boolean
  command: boolean
  actual: boolean
  heading: boolean
  wheels: boolean
  bounds: boolean
  scale: boolean
  grid: boolean
  axes: boolean
  orthographic: boolean
  camera: { action: CameraAction }
  explorer: boolean
  inspector: boolean
  telemetry: boolean
  ink: boolean
  controls: boolean
}
function storedTheme() {
  try {
    return globalThis.localStorage?.getItem('twin.theme') === 'ink'
  } catch {
    return false
  }
}
export const useStudio = create<Workspace>(() => ({
  building: false,
  device: null,
  unavailable: false,
  armed: false,
  field: false,
  slow: false,
  sensitivity: 1,
  zone: 0.12,
  scenario: '',
  distance: 0,
  peak: 0,
  panel: 'Telemetry',
  clean: false,
  trail: true,
  local: false,
  command: false,
  actual: false,
  heading: false,
  wheels: false,
  bounds: false,
  scale: false,
  selected: 'robot',
  status: 'Ready',
  snapshot: sim.state,
  size: sim.size,
  speed: sim.speed,
  keys: [],
  history: [],
  grid: true,
  axes: false,
  orthographic: false,
  camera: { action: 'home' },
  explorer: true,
  inspector: true,
  telemetry: true,
  ink: storedTheme(),
  controls: true,
}))
export const update = useStudio.setState
export const camera = (action: CameraAction) => update({ camera: { action } })
export function toggle(
  key:
    | 'grid'
    | Layer
    | 'clean'
    | 'orthographic'
    | 'explorer'
    | 'inspector'
    | 'telemetry'
    | 'controls',
) {
  update((state) => ({ ...state, [key]: !state[key] }))
}

let last = 0,
  lastPublish = 0

function issue() {
  if (scenario) {
    const segments = scenarios[scenario]
    const cmd = segments && script(segments, sim.state.tick)
    if (!cmd) {
      sim.pause()
      return
    }
    sim.setInput(cmd)
    return
  }
  const { zone, sensitivity, slow, field } = useStudio.getState()
  sim.setInput(manual(held, armed ? pad : null, zone, sensitivity, slow), field)
}
let historyDirty = false
function record(s: State) {
  metrics.record(s, DT)
  if (s.tick % 6 === 0) {
    history.record(s)
    historyDirty = true
  }
  if (scenario) issue()
}
function publish() {
  lastPublish = last
  update({
    snapshot: sim.state,
    history: historyDirty ? history.read() : useStudio.getState().history,
    scenario,
    device: pad,
    unavailable,
    armed,
    distance: metrics.distance,
    peak: metrics.peak,
    keys: [...held],
  })
  historyDirty = false
}
function sync() {
  const now = performance.now()
  if (sim.running) sim.advance(Math.min((now - last) / 1000, 0.25), record)
  last = now
  if (!sim.running && useStudio.getState().status === 'Running') {
    neutral()
    update({ status: 'Paused' })
    publish()
  }
}
function neutral() {
  held.clear()
  armed = false
  sim.setInput(ZERO)
}
export function clearHistory() {
  history.clear()
  historyDirty = true
  publish()
}
export function playback(action: 'play' | 'pause' | 'step' | 'reset') {
  sync()
  if (action === 'reset') {
    scenario = ''
    metrics = new Metrics()
    neutral()
    sim.reset()
    history.clear()
    historyDirty = true
  } else if (action === 'pause') {
    sim.pause()
    neutral()
  } else {
    if (scenario && !script(scenarios[scenario] ?? [], sim.state.tick)) scenario = ''
    if (action === 'play') {
      if (useStudio.getState().status === 'Paused') neutral()
      sim.start()
      issue()
    } else {
      if (sim.running) neutral()
      issue()
      record(sim.step())
      neutral()
    }
  }
  update({ status: sim.running ? 'Running' : action === 'reset' ? 'Ready' : 'Paused' })
  publish()
}
export function run(name: string) {
  if (!Object.hasOwn(scenarios, name)) return
  playback('reset')
  scenario = name
  playback('play')
}
export function setSpeed(speed: Speed) {
  sync()
  sim.speed = speed
  update({ speed })
}
export function configure(config: RobotConfig) {
  sim.configure(config)
  update({ size: sim.size })
  playback('reset')
}
export function resize(size: Dimensions) {
  configure(resized(sim.size, size))
}
export function zeroIMU() {
  sync()
  sim.zeroHeading()
  publish()
}
function input() {
  sync()
  if (sim.running) issue()
  update({ keys: [...held] })
}
function disconnect() {
  pad = null
  if (scenario) {
    armed = false
    publish()
    return
  }
  if (sim.running) playback('pause')
  else {
    neutral()
    publish()
  }
}
function poll() {
  if (!focused || useStudio.getState().building) return
  let next: Device | null = null
  try {
    unavailable = !navigator.getGamepads
    const devices = Array.from(navigator.getGamepads?.() ?? [])
    next = readDevice(
      devices.find((d) => d?.connected && d.mapping === 'standard') ??
        devices.find((d) => d?.connected) ??
        undefined,
    )
  } catch {
    unavailable = true
  }
  if (
    pad &&
    (!next || pad.index !== next.index || pad.name !== next.name || pad.standard !== next.standard)
  )
    disconnect()
  const old = pad
  pad = next
  if (
    !pad?.standard ||
    scenario ||
    useStudio.getState().status === 'Paused' ||
    document.querySelector('dialog[open]')
  )
    return
  if (!armed) {
    armed =
      pad.axes.slice(0, 3).every((n) => Math.abs(n) <= useStudio.getState().zone) &&
      !pad.buttons.some(Boolean)
    return
  }
  if (pad.buttons[0] && !old?.buttons[0]) update({ field: !useStudio.getState().field })
  if (pad.buttons[1] && !old?.buttons[1]) zeroIMU()
  if (
    useStudio.getState().status === 'Ready' &&
    pad.axes.slice(0, 3).some((n) => Math.abs(n) > useStudio.getState().zone)
  )
    playback('play')
}
export function connect() {
  last = performance.now()
  let polled = 0
  const timer = setInterval(() => {
    sync()
    if (last - polled >= 15) {
      poll()
      polled = last
    }
    if (sim.running && !scenario) issue()
    const ui = useStudio.getState()
    if (
      last - lastPublish >= 32 &&
      (sim.running ||
        ui.armed !== armed ||
        ui.unavailable !== unavailable ||
        JSON.stringify(pad) !== JSON.stringify(ui.device))
    )
      publish()
  }, 1000 / HZ)
  const keydown = (e: KeyboardEvent) => {
    if (
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      (e.target instanceof HTMLInputElement && !['checkbox', 'range'].includes(e.target.type)) ||
      (e.target instanceof HTMLSelectElement && e.key === ' ') ||
      document.querySelector('dialog[open]')
    )
      return
    const key = e.key.toLowerCase()
    if (key === ' ' && e.target instanceof HTMLInputElement) return
    if (key === ' ' && e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible'))
      return
    if (key === ' ') e.preventDefault()
    if (e.repeat) return
    if (useStudio.getState().building) {
      if (key === 'f') camera('focus')
      if (key === 'home') camera('home')
      return
    }
    if (key === 'i') zeroIMU()
    if (key === 'v') update({ field: !useStudio.getState().field })
    if (!scenario && ['w', 'a', 's', 'd', 'q', 'e', 'shift'].includes(key)) {
      held.add(key)
      input()
      if (key !== 'shift' && useStudio.getState().status === 'Ready') playback('play')
    }
    if (key === ' ') playback(sim.running ? 'pause' : 'play')
    if (key === 'f') camera('focus')
    if (key === 'r') playback('reset')
    if (key === 'home') camera('home')
  }
  const keyup = (e: KeyboardEvent) => {
    if (held.delete(e.key.toLowerCase())) input()
  }
  const blur = () => {
    focused = false
    pad = null
    if (sim.running) playback('pause')
    else {
      neutral()
      publish()
    }
  }
  // Pointer clicks should leave Space available for playback. Retain keyboard focus for Tab users.
  const click = (e: MouseEvent) => {
    if (
      e.detail > 0 &&
      document.activeElement instanceof HTMLButtonElement &&
      !document.querySelector('dialog[open]')
    )
      document.activeElement.blur()
  }
  const focus = () => {
    focused = true
  }
  const lost = (e: GamepadEvent) => {
    if (pad?.index === e.gamepad.index) disconnect()
  }
  const visibility = () => {
    if (document.hidden) blur()
    else if (document.hasFocus()) focus()
  }
  window.addEventListener('focus', focus)
  window.addEventListener('gamepaddisconnected', lost)
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('click', click)
  window.addEventListener('keydown', keydown)
  window.addEventListener('keyup', keyup)
  window.addEventListener('blur', blur)
  return () => {
    clearInterval(timer)
    window.removeEventListener('focus', focus)
    window.removeEventListener('gamepaddisconnected', lost)
    document.removeEventListener('visibilitychange', visibility)
    window.removeEventListener('click', click)
    window.removeEventListener('keydown', keydown)
    window.removeEventListener('keyup', keyup)
    window.removeEventListener('blur', blur)
  }
}
