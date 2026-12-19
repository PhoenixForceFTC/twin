import { migrate, validateDefinition, type RobotDefinition } from '@twin/core'
import { isStep, loadModel, maxBytes, release } from './asset'
import { current, imported, receive, verified, type Project } from './builder'

const limit = 2 * 1024 * 1024
const magic = 'TWINROB2'
function manifest(doc: RobotDefinition) {
  const json = new TextEncoder().encode(JSON.stringify(doc))
  if (json.byteLength > limit) throw Error('Definition exceeds 2 MiB')
  return json
}
export function pack(project: Project) {
  const text = manifest(verified(project))
  const header = new ArrayBuffer(12)
  new Uint8Array(header).set(new TextEncoder().encode(magic))
  new DataView(header).setUint32(8, text.byteLength, true)
  return new Blob([header, text, project.model?.bytes ?? new ArrayBuffer(0)], {
    type: 'application/octet-stream',
  })
}
async function restore(
  doc: RobotDefinition,
  bytes?: ArrayBuffer,
  signal?: AbortSignal,
): Promise<Project> {
  if (!!doc.asset !== !!bytes?.byteLength) throw Error('Missing or unexpected robot asset')
  const model = doc.asset && bytes ? await loadModel(bytes, doc.asset.name, signal) : null
  try {
    const project = { doc, model }
    verified(project)
    return project
  } catch (e) {
    if (model) release(model.root)
    throw e
  }
}
export async function unpack(bytes: ArrayBuffer, signal?: AbortSignal) {
  if (
    bytes.byteLength < 12 ||
    bytes.byteLength > maxBytes + limit + 12 ||
    new TextDecoder().decode(new Uint8Array(bytes, 0, 8)) !== magic
  )
    throw Error('Invalid TWIN robot package')
  const length = new DataView(bytes).getUint32(8, true)
  if (length > limit || length + 12 > bytes.byteLength)
    throw Error('Invalid TWIN definition length')
  const doc = validateDefinition(
    JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 12, length))),
  )
  return restore({ ...doc, id: crypto.randomUUID() }, bytes.slice(12 + length), signal)
}
export function download() {
  const blob = pack(current())
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${current().doc.config.name.replace(/[^\w.-]+/g, '-')}.twin`
  try {
    a.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
}
export function openFile(file: File) {
  const packageFile = /\.twin$/i.test(file.name)
  return receive(
    async (progress, signal) => {
      if (file.size > (packageFile ? maxBytes + limit + 12 : maxBytes))
        throw Error('Model exceeds 48 MiB. Export at a lower resolution.')
      const bytes = await file.arrayBuffer()
      progress(isStep(file.name) ? 'Converting STEP geometry…' : 'Checking geometry…')
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      signal.throwIfAborted()
      if (packageFile) return unpack(bytes, signal)
      if (/\.json$/i.test(file.name)) {
        if (file.size > limit) throw Error('Profile exceeds 2 MiB')
        const doc = migrate(JSON.parse(new TextDecoder().decode(bytes)), crypto.randomUUID())
        return restore({ ...doc, id: crypto.randomUUID() })
      }
      return imported(await loadModel(bytes, file.name, signal))
    },
    packageFile ? 'Configure' : 'Align',
  )
}

interface Summary {
  id: string
  name: string
  width: number
  length: number
  height: number
  file: string
}
function transaction<T>(mode: IDBTransactionMode, task: (tx: IDBTransaction) => () => T) {
  return new Promise<T>((resolve, reject) => {
    const request = indexedDB.open('twin.robots', 1)
    request.onupgradeneeded = () => {
      for (const name of ['documents', 'assets', 'summary']) request.result.createObjectStore(name)
    }
    request.onblocked = () => reject(Error('Close other Studio tabs and try again'))
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      let active: IDBTransaction | undefined
      try {
        const tx = db.transaction(['documents', 'assets', 'summary'], mode)
        active = tx
        tx.onabort = () =>
          reject(tx.error ?? Error('Local storage unavailable. Export a package instead.'))
        const done = task(tx)
        tx.oncomplete = () => {
          try {
            resolve(done())
          } catch (e) {
            reject(e)
          }
        }
      } catch (e) {
        active?.abort()
        reject(e)
      } finally {
        db.close()
      }
    }
  })
}
export const list = () =>
  transaction('readonly', (tx) => {
    const rows = tx.objectStore('summary').getAll()
    return () => rows.result as Summary[]
  })
export function save(project: Project) {
  const doc = verified(project)
  const {
    id,
    config: { name, width, length, height },
  } = doc
  manifest(doc)
  return transaction('readwrite', (tx) => {
    tx.objectStore('documents').put(doc, id)
    if (project.model) tx.objectStore('assets').put(project.model.bytes, id)
    else tx.objectStore('assets').delete(id)
    tx.objectStore('summary').put(
      { id, name, width, length, height, file: doc.asset?.name ?? 'Procedural' } satisfies Summary,
      id,
    )
    return () => id
  })
}
export function remove(id: string) {
  return transaction('readwrite', (tx) => {
    for (const name of ['documents', 'assets', 'summary']) tx.objectStore(name).delete(id)
    return () => id
  })
}
export async function load(id: string, signal?: AbortSignal) {
  const [doc, bytes] = await transaction('readonly', (tx) => {
    const doc = tx.objectStore('documents').get(id)
    const bytes = tx.objectStore('assets').get(id)
    return () => [validateDefinition(doc.result), bytes.result as ArrayBuffer | undefined] as const
  })
  if (doc.id !== id) throw Error('Local robot ID mismatch')
  return restore(doc, bytes, signal)
}
