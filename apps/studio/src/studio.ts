import { competition, supported } from './competition'
import { driveRelay } from './relay'
import {
  type CompetitionEvent,
  wheelRates,
  mapWheels,
  Capture,
  defaults,
  type Environment,
  type JavaRun,
  type JavaEntry,
  seek,
  channels,
  markers,
  type RobotDefinition,
  type Marker,
  type Run,
  type Trace,
  type Trajectory,
  type TrackPoint,
  type PhysicsSpec,
  type Backend,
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
export const telemetryText = (value: string) =>
  /^-?\d+\.\d{5,}$/.test(value) && Math.abs(Number(value)) < 1e9 && Math.abs(Number(value)) >= 0.001
    ? Number(value).toFixed(3)
    : value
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
  landmarks: 'Starts, zones and IDs',
  hideRobot: 'Hide robot meshes',
  mounts: 'Wheel contacts and mounts',
  wire: 'Collider wireframes',
  boundaries: 'Rigid-body bounds',
  center: 'Center of mass',
  contacts: 'Contact points',
  sleep: 'Active / sleeping bodies',
  events: 'Collision events',
  joints: 'Joint anchors and axes',
  limits: 'Joint limits',
  rays: 'Distance rays',
}
export type Layer = keyof typeof layers
export const panels = [
  'Telemetry',
  'Motors',
  'Driver Station',
  'Configuration',
  'Trajectory',
  'Physics',
  'Link',
  'Practice',
] as const
export type Panel = (typeof panels)[number]
type Status = 'Ready' | 'Running' | 'Paused'
export const navigationLayers = {
  planned: true,
  driven: true,
  estimate: true,
  poses: true,
  controls: true,
  error: true,
  hits: true,
  compare: true,
}
interface Workspace {
  preview: Trajectory | null
  trace: Trace | null
  comparison: Run | null
  navigationLayers: typeof navigationLayers
  practiceLog: CompetitionEvent[]
  environment: Environment | null
  landmarks: boolean
  javaControl: boolean
  highlight: string
  review: Run | null
  clip: Run | null
  capturing: boolean
  cursor: number
  markers: Marker[]
  playing: boolean
  rate: Speed
  focusBody: string
  physical: PhysicsSpec | null
  loading: boolean
  problem: string
  joints: boolean
  limits: boolean
  rays: boolean
  boundaries: boolean
  hideRobot: boolean
  mounts: boolean
  wire: boolean
  center: boolean
  contacts: boolean
  sleep: boolean
  events: boolean
  stepMs: number
  recent: string[]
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
  preview: null,
  trace: null,
  comparison: null,
  navigationLayers,
  environment: null,
  practiceLog: [],
  landmarks: false,
  javaControl: false,
  highlight: '',
  review: null,
  clip: null,
  capturing: false,
  cursor: 0,
  markers: [],
  playing: false,
  rate: 1,
  focusBody: 'chassis',
  joints: false,
  limits: false,
  rays: false,
  physical: null,
  loading: false,
  problem: '',
  stepMs: 0,
  recent: [],
  boundaries: false,
  hideRobot: false,
  mounts: false,
  wire: false,
  center: false,
  contacts: false,
  sleep: false,
  events: false,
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

let demo = false
export function startRelay(doc: RobotDefinition) {
  playback('reset')
  demo = true
  startCapture(doc)
  playback('play')
}
export function timedPractice(timed: boolean) {
  const env = useStudio.getState().environment
  if (!env || !supported(env)) return
  playback('reset')
  sim.setRules(competition(env, sim.size, timed))
  publish()
}
function issue() {
  if (demo) {
    driveRelay(sim)
    return
  }
  if (scenario) {
    const segments = scenarios[scenario]
    const cmd = segments && script(segments, sim.state.tick)
    if (!cmd) {
      sim.pause()
      return
    }
    if (sim.state.practice?.period === 'Auto') {
      const wheels = wheelRates(cmd, sim.size)
      sim.setPowers(mapWheels((i) => (wheels[i] * sim.size.ratio) / sim.size.motorSpeed))
    } else sim.setInput(cmd)
    return
  }
  const { zone, sensitivity, slow, field } = useStudio.getState()
  sim.setInput(manual(held, armed ? pad : null, zone, sensitivity, slow), field)
}
let historyDirty = false
// Average over a short, bounded window because browsers quantize single-step timings.
const costs = new Float64Array(60)
let stepMs = 0
let recent: string[] = []
function record(s: State, sample?: TrackPoint) {
  const events = s.practice?.events
  if (events?.length)
    update((st) => ({ practiceLog: [...events].reverse().concat(st.practiceLog).slice(0, 64) }))
  if (demo) {
    if (s.tick < 330) driveRelay(sim)
    else {
      demo = false
      sim.setInput(ZERO)
    }
  }
  if (capture && !capture.append(s, sample)) stopCapture('Recording reached its storage limit.')
  for (const e of s.physics?.collisions ?? [])
    recent = [
      `${(s.tick / HZ).toFixed(3)} s · ${e.a} / ${e.b} · ${e.started ? 'enter' : 'exit'}`,
      ...recent.slice(0, 31),
    ]
  if (s.physics) {
    costs[(s.tick - 1) % costs.length] = sim.stepMs
    const n = Math.min(s.tick, costs.length)
    let total = 0
    for (let i = 0; i < n; i++) total += costs[i] ?? 0
    stepMs = total / n
  }
  metrics.record(s, DT)
  if (s.tick % 6 === 0) {
    history.record(s)
    historyDirty = true
  }
  if (s.practice?.period === 'Complete') stopCapture()
  if (scenario) issue()
}
function publish() {
  lastPublish = last
  update({
    stepMs,
    recent,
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
// Link takes manual steps only. Local controls must relinquish the session before
// changing the clock, simulation world, or input source.
let cancelLink: (() => void) | undefined
export function takeControl(cancel: () => void) {
  playback('pause')
  cancelLink = cancel
  update({ javaControl: true })
  return {
    reset() {
      resetRun()
      publish()
    },
    recordTick(sample?: TrackPoint) {
      record(sim.state, sample)
      if (performance.now() - lastPublish >= 32) {
        last = performance.now()
        publish()
      }
    },
    release() {
      if (cancelLink !== cancel) return
      cancelLink = undefined
      update({ javaControl: false })
      neutral()
      update({ status: 'Paused' })
      publish()
    },
  }
}
function sync() {
  if (cancelLink) return
  const now = performance.now()
  if (sim.running) {
    sim.advance(Math.min((now - last) / 1000, 0.25), record)
  }
  last = now
  if (!sim.running && useStudio.getState().status === 'Running') {
    neutral()
    update({ status: 'Paused' })
    publish()
  }
}
function releaseRollers() {
  const rollers = useStudio.getState().physical?.rollers
  if (!rollers || !sim.state.physics?.rollers) return
  for (const id of [rollers.intake, 'transfer', 'speed', 'slide', 'gate']) sim.setActuator(id, 0)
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
function resetRun() {
  update({ trace: null })
  demo = false
  update({ practiceLog: [] })
  stopCapture()
  scenario = ''
  metrics = new Metrics()
  neutral()
  sim.reset()
  recent = []
  stepMs = 0
  history.clear()
  historyDirty = true
}
export function playback(action: 'play' | 'pause' | 'step' | 'reset') {
  cancelLink?.()
  sync()
  if (sim.state.practice?.period === 'Complete' && action !== 'reset') return
  if (action === 'reset') {
    resetRun()
  } else if (action === 'pause') {
    releaseRollers()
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
  const recording = capture?.run.definition
  playback('reset')
  if (recording) startCapture(recording)
  scenario = name
  playback('play')
}
export function setSpeed(speed: Speed) {
  sync()
  sim.speed = speed
  update({ speed })
}
export function configure(config: RobotConfig, backend?: Backend | null) {
  cancelLink?.()
  stopCapture()
  sim.configure(config, backend)
  const env = useStudio.getState().environment
  if (backend === undefined && env && supported(env))
    sim.setRules(competition(env, sim.size, false))
  demo = false
  update({ practiceLog: [] })
  scenario = ''
  metrics = new Metrics()
  neutral()
  history.clear()
  historyDirty = true
  recent = []
  stepMs = 0
  update({ size: sim.size, status: 'Ready' })
  publish()
}
export async function switchWorld(
  config: RobotConfig,
  spec: PhysicsSpec | null,
  environment = useStudio.getState().environment,
) {
  if (useStudio.getState().loading) return false
  playback('pause')
  update({ loading: true, problem: '' })
  try {
    let backend: Backend | null = null
    if (environment) spec ??= defaults(config)
    if (spec) {
      const engine = await import('@twin/physics')
      await engine.initialize()
      backend = new engine.RapierBackend(spec, () => performance.now(), environment ?? undefined)
    }
    configure(config, backend)
    if (environment && supported(environment))
      sim.setRules(competition(environment, sim.size, false))
    update({
      physical: spec,
      environment,
      loading: false,
      snapshot: sim.state,
      panel:
        useStudio.getState().panel === 'Practice' && !environment
          ? 'Telemetry'
          : useStudio.getState().panel,
    })
    return true
  } catch (e) {
    update({ loading: false, problem: `Could not start physics. ${String(e)}` })
    return false
  }
}
export function resize(size: Dimensions) {
  try {
    configure(resized(sim.size, size))
  } catch (error) {
    update({ problem: String(error) })
  }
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
  if (!useStudio.getState().review) releaseRollers()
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
  if (!focused || useStudio.getState().loading || useStudio.getState().building) return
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
    if (useStudio.getState().review) {
      reviewTick(performance.now())
      return
    }
    if (cancelLink) return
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
    if (
      e.target instanceof HTMLSelectElement &&
      e.target.closest('[aria-label="Local Java runtime"]')
    )
      return
    const key = e.key.toLowerCase()
    if (key === ' ' && e.target instanceof HTMLInputElement) return
    if (key === ' ' && e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible'))
      return
    if (key === ' ') e.preventDefault()
    if (e.repeat) return
    if (useStudio.getState().loading) return
    if (useStudio.getState().review) {
      if (key === ' ') toggleReview()
      if (key === 'f') camera('focus')
      if (key === 'home') camera('home')
      if (!(e.target instanceof HTMLInputElement) && ['arrowright', 'arrowleft'].includes(key))
        scrub(useStudio.getState().cursor + (key === 'arrowright' ? 1 : -1))
      return
    }
    if (useStudio.getState().building) {
      if (key === 'f') camera('focus')
      if (key === 'home') camera('home')
      return
    }
    if (cancelLink) {
      if (e.target instanceof HTMLSelectElement) return
      if (key === ' ') playback('pause')
      if (key === 'r') playback('reset')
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
    cancelLink?.()
    focused = false
    if (useStudio.getState().review) {
      update({ playing: false })
      return
    }
    pad = null
    releaseRollers()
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
    if (!useStudio.getState().review && pad?.index === e.gamepad.index) disconnect()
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
    cancelLink?.()
    clearInterval(timer)
    sim.dispose()
    window.removeEventListener('focus', focus)
    window.removeEventListener('gamepaddisconnected', lost)
    document.removeEventListener('visibilitychange', visibility)
    window.removeEventListener('click', click)
    window.removeEventListener('keydown', keydown)
    window.removeEventListener('keyup', keyup)
    window.removeEventListener('blur', blur)
  }
}

// Review swaps only the presentation snapshot. The live world stays paused.
let capture: Capture | null = null
let reviewSamples: Sample[] = []
let saved: Pick<
  Workspace,
  'environment' | 'size' | 'snapshot' | 'physical' | 'history' | 'recent' | 'selected' | 'problem'
> | null = null
let anchor = 0,
  playTime = 0
export function annotateJava(item: Omit<JavaEntry, 'index'>) {
  if (capture && !capture.annotate(item)) stopCapture('Recording reached its storage limit.')
}
export function startCapture(doc: RobotDefinition, java?: JavaRun, auto?: Trace) {
  const { physical, environment } = useStudio.getState()
  capture = new Capture(
    { ...doc, physics: physical ?? undefined },
    sim.engine,
    sim.state,
    java,
    environment ?? undefined,
    auto,
  )
  update({ capturing: true, clip: null, problem: '' })
}
export function stopCapture(message = '') {
  if (!capture) return
  if (!capture.finish()) message = 'Recording reached its storage limit.'
  update({ capturing: false, clip: capture.run, problem: message })
  capture = null
}
export function showRun(run: Run) {
  if (!saved) {
    playback('pause')
    stopCapture()
    const { environment, size, snapshot, physical, history, recent, selected, problem } =
      useStudio.getState()
    saved = { environment, size, snapshot, physical, history, recent, selected, problem }
  }
  reviewSamples = run.frames.filter((s) => s.tick % 6 === 0).map(channels)
  update({
    review: run,
    comparison: null,
    environment: run.environment ?? null,
    clip: run,
    focusBody: 'chassis',
    selected: 'robot',
    problem: '',
    markers: markers(run),
    playing: false,
    physical: run.definition.physics ?? null,
    size: run.definition.config,
    camera: { action: 'home' },
  })
  scrub(0)
}
export function leaveReview() {
  if (!saved) return
  update({
    ...saved,
    review: null,
    comparison: null,
    markers: [],
    playing: false,
    camera: { action: 'home' },
  })
  saved = null
  reviewSamples = []
  last = performance.now()
}
export function scrub(index: number, playing = false) {
  const { review, markers } = useStudio.getState()
  if (!review) return
  const cursor = Math.min(review.frames.length - 1, Math.max(0, Math.round(index)))
  const snapshot = seek(review, cursor)
  const first = review.frames[0]?.tick ?? 0
  const count = Math.floor(snapshot.tick / 6) - Math.floor((first - 1) / 6)
  const rows = review.stride
    ? reviewSamples.filter((row) => row.time_s <= snapshot.tick / HZ)
    : reviewSamples.slice(0, count)
  let lo = 0,
    hi = markers.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if ((markers[mid]?.index ?? Infinity) <= cursor) lo = mid + 1
    else hi = mid
  }
  const recent = markers
    .slice(Math.max(0, lo - 32), lo)
    .reverse()
    .map(
      (m) =>
        `${(((review.frames[m.index]?.tick ?? first) - first) / HZ).toFixed(3)} s · ${m.label}`,
    )
  update({
    cursor,
    snapshot,
    history: rows,
    recent,
    playing: playing && cursor < review.frames.length - 1,
  })
}
export function toggleReview() {
  const { cursor, review, playing } = useStudio.getState()
  if (!review) return
  if (playing) {
    update({ playing: false })
    return
  }
  anchor = cursor >= review.frames.length - 1 ? 0 : cursor
  playTime = performance.now()
  scrub(anchor, true)
}
export function replayRate(rate: Speed) {
  anchor = useStudio.getState().cursor
  playTime = performance.now()
  update({ rate })
}
function reviewTick(now: number) {
  const { playing, rate } = useStudio.getState()
  if (!playing || now - lastPublish < 32) return
  lastPublish = now
  const run = useStudio.getState().review
  if (!run) return
  const tick = (run.frames[anchor]?.tick ?? 0) + ((now - playTime) * rate * HZ) / 1000
  const cursor = run.frames.findLastIndex((f) => f.tick <= tick)
  scrub(cursor, true)
}
export function presentation() {
  const { review, snapshot } = useStudio.getState()
  if (!review) return sim.sample()
  const { pose, angles, physics } = snapshot
  return { pose, angles, joints: physics?.joints, rollers: physics?.rollers }
}
