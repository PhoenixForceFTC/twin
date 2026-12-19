import {
  definition,
  identity,
  ids,
  simulationConfig,
  validateDefinition,
  type RobotDefinition,
  type Frame,
  type NodeEdit,
  type Id,
  type Role,
} from '@twin/core'
import { create } from 'zustand'
import { loadModel, release, type Model } from './asset'
import { layout } from './spatial'
import { stopCapture, camera, switchWorld, playback, sim, update, useStudio } from './studio'

export const steps = ['Import', 'Align', 'Configure', 'Validate'] as const
export type Step = (typeof steps)[number] | 'Physics'
export interface Project {
  doc: RobotDefinition
  model: Model | null
}
export const empty = (): Project => ({ doc: definition(crypto.randomUUID()), model: null })
interface Builder extends Project {
  item: string
  volumes: boolean
  visuals: boolean
  revision: number
  active: Project
  past: RobotDefinition[]
  future: RobotDefinition[]
  selected: string
  role: Role
  stage: Step
  tool: 'select' | 'translate' | 'rotate'
  snap: boolean
  local: boolean
  busy: string
  error: string
  note: string
  dirty: boolean
}
const initial = empty()
export const useBuild = create<Builder>(() => ({
  ...initial,
  item: '',
  volumes: true,
  visuals: true,
  revision: 0,
  active: initial,
  past: [],
  future: [],
  selected: '',
  role: 'chassis',
  stage: 'Import',
  tool: 'select',
  snap: false,
  local: false,
  busy: '',
  error: '',
  note: '',
  dirty: false,
}))
export const setBuild = useBuild.setState
export const current = useBuild.getState
export const failure = (err: unknown) =>
  setBuild({ error: err instanceof Error ? err.message : String(err), note: '' })
export function withProfile(profile: RobotDefinition['config'], active = current().active) {
  const motors = { ...profile.motors }
  for (const id of ids) motors[active.doc.wheels[id].motor] = profile.motors[id]
  return validateDefinition({ ...active.doc, config: { ...profile, motors } })
}
export function enterBuild() {
  playback('pause')
  stopCapture()
  const { active } = current()
  const doc = {
    ...withProfile(sim.size),
    physics: useStudio.getState().physical ?? active.doc.physics,
  }
  setBuild({
    doc,
    model: active.model,
    selected: '',
    past: [],
    future: [],
    role: 'chassis',
    stage: doc.asset ? 'Configure' : 'Import',
    tool: 'select',
    dirty: false,
    error: '',
    note: '',
  })
  update({
    building: true,
    clean: false,
    explorer: true,
    inspector: true,
    selected: 'robot',
    camera: { action: 'home' },
  })
}
let ticket = 0
let pendingImport: AbortController | undefined
export function cancel() {
  ticket++
  pendingImport?.abort()
  pendingImport = undefined
  setBuild({ busy: '' })
}
export function discard() {
  const { active, model, dirty } = current()
  if (dirty && !confirm('Discard draft changes and return to the paused simulation?')) return
  cancel()
  setBuild({ ...active, past: [], future: [], dirty: false })
  update({ building: false, camera: { action: 'home' } })
  if (model && model !== active.model) release(model.root)
}
export function verified(project: Project): RobotDefinition {
  const { model } = project
  const doc = validateDefinition(project.doc)
  if (
    (doc.asset?.id ?? null) !== (model?.asset.id ?? null) ||
    JSON.stringify(doc.asset?.nodes) !== JSON.stringify(model?.asset.nodes)
  )
    throw Error('The assembly does not match its source asset')
  if (model) {
    const scene = layout(model, doc)
    if (scene.box.isEmpty()) throw Error('Show at least one mesh before continuing')
    const meshes = model.asset.nodes.filter((n) => n.mesh)
    for (const id of ids)
      if (meshes.every((n) => scene.parts.get(n.id)?.role === id))
        throw Error(
          'A wheel cannot rotate the entire robot. Assign the body to Chassis and use separate or generated wheels.',
        )
  }
  return doc
}
export async function simulate() {
  try {
    const { active, model, busy } = current()
    if (busy) return
    const doc = verified(current())
    if (!(await switchWorld(simulationConfig(doc), doc.physics ?? null))) {
      failure(useStudio.getState().problem)
      return
    }
    setBuild({
      active: { doc, model },
      doc,
      past: [],
      future: [],
      selected: '',
      tool: 'select',
      dirty: false,
    })
    update({ building: false, selected: 'robot', camera: { action: 'home' } })
    if (active.model && active.model !== model) release(active.model.root)
  } catch (e) {
    setBuild({ stage: 'Validate' })
    failure(e)
  }
}
export function edit(patch: Partial<RobotDefinition>) {
  if (current().busy) cancel()
  const { doc, past, model } = current()
  const next = { ...doc, ...patch }
  if ('physics' in patch) next.edits = unbind(next)
  if (model && (patch.edits || patch.alignment)) {
    try {
      layout(model, next)
    } catch (e) {
      failure(e)
      return
    }
  }
  setBuild({
    doc: next,
    past: [...past.slice(-49), doc],
    future: [],
    dirty: true,
    error: '',
    note: '',
  })
}
// Deleting a joint returns its CAD parts to the body.
function unbind(d: RobotDefinition) {
  const joints = new Set(d.physics?.links.map((j) => j.id))
  if (Object.values(d.edits).every((e) => e.link === undefined || joints.has(e.link)))
    return d.edits
  const edits: RobotDefinition['edits'] = {}
  for (const [id, { link, ...rest }] of Object.entries(d.edits))
    edits[id] = link === undefined || joints.has(link) ? { ...rest, link } : rest
  return edits
}
export function undo(redo = false) {
  if (current().busy) cancel()
  const { doc, past, future } = current()
  const next = (redo ? future : past).at(-1)
  if (next)
    setBuild({
      doc: next,
      past: redo ? [...past, doc] : past.slice(0, -1),
      future: redo ? future.slice(0, -1) : [...future, doc],
      dirty: true,
      error: '',
      note: '',
    })
}
export function select(selected: string) {
  const { doc, stage } = current()
  setBuild({
    selected,
    stage: stage === 'Configure' ? stage : 'Align',
    role: doc.edits[selected]?.role ?? 'chassis',
  })
}
export function nodeEdit(id: string, patch: NodeEdit) {
  const { edits } = current().doc
  edit({ edits: { ...edits, [id]: { ...edits[id], ...patch } } })
}
export function setFrame(frame: Frame) {
  const id = current().selected
  if (id) nodeEdit(id, { frame })
  else edit({ alignment: frame })
}
export function assignMotor(doc: RobotDefinition, id: Id, motor: Id) {
  const wheels = { ...doc.wheels }
  const other = ids.find((k) => wheels[k].motor === motor)
  if (other) wheels[other] = { ...wheels[other], motor: wheels[id].motor }
  wheels[id] = { ...wheels[id], motor }
  return wheels
}
export function replace(project: Project, stage: Step = 'Configure') {
  const { active, model } = current()
  cancel()
  setBuild({
    ...project,
    stage,
    role: 'chassis',
    selected: '',
    tool: 'select',
    past: [],
    future: [],
    error: '',
    note: '',
    dirty: true,
  })
  camera('home')
  if (model && model !== active.model && model !== project.model) release(model.root)
}
export function detach() {
  const { doc } = current()
  if (confirm('Remove imported geometry and mappings from this draft?'))
    replace(
      {
        doc: { ...doc, asset: null, edits: {}, alignment: identity(), wheels: resetWheels(doc) },
        model: null,
      },
      'Import',
    )
}
export function mayReplace() {
  return (
    !current().dirty || confirm('Replace this draft? Unsaved edits and undo history will be lost.')
  )
}
export async function receive(
  read: (progress: (text: string) => void, signal: AbortSignal) => Promise<Project>,
  stage: Step = 'Configure',
) {
  if (!mayReplace()) return
  const request = ++ticket
  pendingImport?.abort()
  const controller = new AbortController()
  pendingImport = controller
  const progress = (busy: string) => {
    if (request === ticket) setBuild({ busy, error: '', note: '' })
  }
  progress('Reading file…')
  let project: Project | undefined
  try {
    project = await read(progress, controller.signal)
    if (request !== ticket) {
      if (project.model) release(project.model.root)
      return
    }
    verified(project)
    replace(project, stage)
    return true
  } catch (e) {
    if (project?.model) release(project.model.root)
    if (request === ticket) {
      setBuild({ busy: '' })
      failure(e)
    }
  } finally {
    if (pendingImport === controller) pendingImport = undefined
  }
}
function resetWheels(doc: RobotDefinition) {
  const wheels = definition(doc.id).wheels
  for (const id of ids) wheels[id].motor = doc.wheels[id].motor
  return wheels
}
export function imported(model: Model): Project {
  const { doc } = current()
  const fresh = definition(doc.id)
  return {
    doc: {
      ...fresh,
      config: doc.config,
      physics: doc.physics,
      calibration: doc.calibration,
      wheels: resetWheels(doc),
      asset: model.asset,
      fallback: false,
      attachments: doc.attachments,
    },
    model,
  }
}
export function example() {
  return receive(async (progress) => {
    const [json, glb] = await Promise.all([
      fetch('/examples/atlas.json'),
      fetch('/examples/atlas.glb'),
    ])
    const doc = validateDefinition(await json.json())
    progress('Building Atlas…')
    return {
      doc: { ...doc, id: crypto.randomUUID() },
      model: await loadModel(await glb.arrayBuffer(), 'atlas.glb'),
    }
  }, 'Align')
}
