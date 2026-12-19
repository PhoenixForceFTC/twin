// Streaming index of ISO 10303-21 (STEP) text for files too large to import in Studio.
// Keeps per-entity offsets, sizes and references in typed arrays without decoding geometry,
// so the size report and the offline converter can run in Node on files of several hundred MiB.

export const PRODUCT = 1
export const FORMATION = 2
export const DEFINITION = 3
export const DEFINITION_SHAPE = 4
export const SHAPE_DEFINITION = 5
export const LINK = 6
export const PLACEMENT = 7
export const OCCURRENCE = 8
export const FACE = 9
export const CONTEXT_SHAPE = 10
export const TRANSFORM = 11
export const STYLED = 12
export const UNIT = 13
export const CONTEXT = 14

const HASH = 35
const QUOTE = 39
const LPAREN = 40
const RPAREN = 41
const STAR = 42
const SLASH = 47
const SEMI = 59
const EQUALS = 61

/** Entity ids above this would need more than ~2 GiB of index arrays. */
export const maxEntityId = 1 << 27

export interface StepIndex {
  bytes: number
  /** Offset just after the DATA; section header, or 0 when absent. */
  dataStart: number
  entities: number
  maxId: number
  offset: Uint32Array
  size: Uint32Array
  kind: Uint8Array
  refStart: Uint32Array
  refEnd: Uint32Array
  refs: Int32Array
  strings: Map<number, string[]>
}

function isDigit(c: number) {
  return c >= 48 && c <= 57
}

function isWord(c: number) {
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || isDigit(c) || c === 95
}

function isSpace(c: number) {
  return c === 32 || c === 9 || c === 10 || c === 13
}

function kindOf(types: string[]) {
  if (types.length === 1) {
    const type = types[0]
    if (type === 'PRODUCT') return PRODUCT
    if (type?.startsWith('PRODUCT_DEFINITION_FORMATION')) return FORMATION
    if (type === 'PRODUCT_DEFINITION' || type === 'PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS')
      return DEFINITION
    if (type === 'PRODUCT_DEFINITION_SHAPE') return DEFINITION_SHAPE
    if (type === 'SHAPE_DEFINITION_REPRESENTATION') return SHAPE_DEFINITION
    if (type === 'NEXT_ASSEMBLY_USAGE_OCCURRENCE') return OCCURRENCE
    if (type === 'ADVANCED_FACE' || type === 'FACE_SURFACE') return FACE
    if (type === 'CONTEXT_DEPENDENT_SHAPE_REPRESENTATION') return CONTEXT_SHAPE
    if (type === 'ITEM_DEFINED_TRANSFORMATION') return TRANSFORM
    if (type === 'STYLED_ITEM' || type === 'OVER_RIDING_STYLED_ITEM') return STYLED
    if (type === 'CONVERSION_BASED_UNIT') return 0
  }
  if (types.includes('LENGTH_UNIT')) return UNIT
  if (types.includes('GLOBAL_UNIT_ASSIGNED_CONTEXT')) return CONTEXT
  if (types.includes('SHAPE_REPRESENTATION_RELATIONSHIP'))
    return types.includes('REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION') ? PLACEMENT : LINK
  return 0
}

/** Decodes STEP string escapes (\X2\…\X0\, \X\hh, \\) in an already unquoted value. */
export function decodeStepString(raw: string) {
  return raw
    .replace(/\\X2\\((?:[0-9A-F]{4})+)\\X0\\/gi, (_, hex: string) =>
      String.fromCharCode(...(hex.match(/.{4}/g) ?? []).map((h) => Number.parseInt(h, 16))),
    )
    .replace(/\\X\\([0-9A-F]{2})/gi, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    )
    .replace(/\\\\/g, '\\')
}

/** Incremental STEP indexer. Feed chunks with push(), then call finish(). */
export class StepIndexer {
  private offset = new Uint32Array(1 << 12)
  private size = new Uint32Array(1 << 12)
  private kind = new Uint8Array(1 << 12)
  private refStart = new Uint32Array(1 << 12)
  private refEnd = new Uint32Array(1 << 12)
  private refs = new Int32Array(1 << 14)
  private refCount = 0
  private strings = new Map<number, string[]>()
  private maxId = 0
  private entities = 0
  private pos = 0
  private dataStart = 0
  private keyword = ''
  // Statement state
  private start = 0
  private statementRefs = 0
  private phase = 0 // 0 start, 1 id, 2 type, 3 arguments, 9 other statement
  private id = 0
  private complex = false
  private depth = 0
  private word = ''
  private types: string[] = []
  private wantStrings = false
  private values: string[] = []
  // Lexical state
  private inString = false
  private quote = false
  private capture = false
  private text: number[] = []
  private comment = false
  private star = false
  private slash = false
  private inRef = false
  private ref = 0

  push(chunk: Uint8Array) {
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i] as number
      if (this.comment) {
        if (this.star && c === SLASH) this.comment = false
        this.star = c === STAR
        continue
      }
      if (this.inString) {
        if (!this.quote) {
          if (c === QUOTE) this.quote = true
          else if (this.capture) this.text.push(c)
          continue
        }
        this.quote = false
        if (c === QUOTE) {
          if (this.capture) this.text.push(c)
          continue
        }
        this.inString = false
        if (this.capture) {
          this.values.push(decodeStepString(new TextDecoder().decode(new Uint8Array(this.text))))
          this.text.length = 0
        }
      }
      if (this.inRef) {
        if (isDigit(c)) {
          this.ref = this.ref * 10 + c - 48
          continue
        }
        this.inRef = false
        this.addRef(this.ref)
      }
      if (this.slash) {
        this.slash = false
        if (c === STAR) {
          this.comment = true
          this.star = false
          continue
        }
      }
      if (c === SLASH) {
        this.slash = true
        continue
      }
      if (c === SEMI) {
        this.end(this.pos + i + 1)
        continue
      }
      if (c === QUOTE) {
        this.inString = true
        this.capture = this.wantStrings && this.phase === 3 && this.depth === 1
        continue
      }
      switch (this.phase) {
        case 0:
          if (c === HASH) {
            this.phase = 1
            this.id = 0
          } else if (!isSpace(c)) {
            this.phase = 9
            this.keyword = isWord(c) ? String.fromCharCode(c) : ' '
          }
          break
        case 1:
          if (isDigit(c)) {
            this.id = this.id * 10 + c - 48
            if (this.id >= maxEntityId) throw Error(`STEP entity id #${this.id} is too large.`)
          } else if (c === EQUALS) this.phase = 2
          else if (!isSpace(c)) throw Error(`Invalid STEP entity #${this.id}.`)
          break
        case 2:
          if (c === LPAREN) {
            if (this.word) {
              this.types.push(this.word)
              this.wantStrings =
                this.word === 'PRODUCT' || this.word === 'NEXT_ASSEMBLY_USAGE_OCCURRENCE'
            } else this.complex = true
            this.word = ''
            this.depth = 1
            this.phase = 3
          } else if (isWord(c)) this.word += String.fromCharCode(c)
          else if (!isSpace(c)) throw Error(`Invalid STEP entity #${this.id}.`)
          break
        case 3:
          if (c === HASH) {
            this.inRef = true
            this.ref = 0
          } else if (c === LPAREN) {
            if (this.complex && this.depth === 1 && this.word) this.types.push(this.word)
            this.word = ''
            this.depth++
          } else if (c === RPAREN) {
            this.word = ''
            this.depth--
          } else if (this.complex && this.depth === 1) {
            if (isWord(c)) this.word += String.fromCharCode(c)
            else this.word = ''
          }
          break
        case 9:
          if (!this.keyword.endsWith(' ')) this.keyword += isWord(c) ? String.fromCharCode(c) : ' '
          break
      }
    }
    this.pos += chunk.length
  }

  finish(): StepIndex {
    if (this.inString || this.comment || this.phase === 1 || this.phase === 2 || this.phase === 3)
      throw Error('The STEP file ends inside an entity. The export may be truncated.')
    if (!this.entities) throw Error('No STEP entities found. Choose a .step or .stp file.')
    return {
      bytes: this.pos,
      dataStart: this.dataStart,
      entities: this.entities,
      maxId: this.maxId,
      offset: this.offset,
      size: this.size,
      kind: this.kind,
      refStart: this.refStart,
      refEnd: this.refEnd,
      refs: this.refs,
      strings: this.strings,
    }
  }

  private addRef(ref: number) {
    if (this.refCount === this.refs.length) {
      const refs = new Int32Array(this.refs.length * 2)
      refs.set(this.refs)
      this.refs = refs
    }
    this.refs[this.refCount++] = ref
  }

  private reserve(id: number) {
    if (id < this.size.length) return
    let length = this.size.length
    while (length <= id) length *= 2
    const grow = <T extends Uint32Array | Uint8Array>(from: T, to: T) => {
      to.set(from)
      return to
    }
    this.offset = grow(this.offset, new Uint32Array(length))
    this.size = grow(this.size, new Uint32Array(length))
    this.kind = grow(this.kind, new Uint8Array(length))
    this.refStart = grow(this.refStart, new Uint32Array(length))
    this.refEnd = grow(this.refEnd, new Uint32Array(length))
  }

  private end(next: number) {
    if (this.phase === 1 || this.phase === 2) throw Error(`Invalid STEP entity #${this.id}.`)
    if (this.phase === 3) {
      if (this.depth !== 0) throw Error(`Unbalanced parentheses in STEP entity #${this.id}.`)
      const id = this.id
      this.reserve(id)
      if (!id || this.size[id]) throw Error(`Duplicate STEP entity #${id}.`)
      if (next > 0xffffffff) throw Error('STEP files over 4 GiB are not supported.')
      this.offset[id] = this.start
      this.size[id] = next - this.start
      this.kind[id] = kindOf(this.types)
      this.refStart[id] = this.statementRefs
      this.refEnd[id] = this.refCount
      if (this.wantStrings) this.strings.set(id, this.values)
      this.maxId = Math.max(this.maxId, id)
      this.entities++
    } else {
      this.refCount = this.statementRefs
      if (this.phase === 9 && this.keyword.trim() === 'DATA' && !this.dataStart)
        this.dataStart = next
    }
    this.keyword = ''
    this.start = next
    this.statementRefs = this.refCount
    this.phase = 0
    this.complex = false
    this.depth = 0
    this.word = ''
    this.types = []
    this.wantStrings = false
    this.values = []
  }
}

export interface StepOccurrence {
  /** NEXT_ASSEMBLY_USAGE_OCCURRENCE entity id. */
  id: number
  child: number
  name: string
}

/** Product structure derived from an index: definitions, names, shapes and occurrences. */
export interface StepStructure {
  index: StepIndex
  /** PRODUCT_DEFINITION entity ids. Slots below index this array. */
  defs: number[]
  slot: Map<number, number>
  names: string[]
  /** Representations attached through SHAPE_DEFINITION_REPRESENTATION, per slot. */
  shapes: { shape: number; definition: number; rep: number }[][]
  /** Plain representation relationships: representation → [relationship, other representation]. */
  links: Map<number, [number, number][]>
  children: StepOccurrence[][]
  /** Slots that are not used by any occurrence. */
  top: number[]
  /** NAUO id → CONTEXT_DEPENDENT_SHAPE_REPRESENTATION ids that place it. */
  placements: Map<number, number[]>
  styled: number[]
  missing: number
  refsOf(e: number): Int32Array
  find(e: number, kind: number): number
}

export function stepStructure(index: StepIndex): StepStructure {
  const { kind, refs, refStart, refEnd, size, strings, maxId } = index
  const refsOf = (e: number) => refs.subarray(refStart[e], refEnd[e])
  const find = (e: number, k: number) => refsOf(e).find((r) => r <= maxId && kind[r] === k) ?? 0

  const defs: number[] = []
  const slot = new Map<number, number>()
  for (let e = 1; e <= maxId; e++)
    if (kind[e] === DEFINITION) {
      slot.set(e, defs.length)
      defs.push(e)
    }
  const names = defs.map((def) => {
    const formation = find(def, FORMATION)
    const product = formation && find(formation, PRODUCT)
    const values = strings.get(product)
    return values?.[1] || values?.[0] || `#${def}`
  })

  const shapes: StepStructure['shapes'] = defs.map(() => [])
  const links: StepStructure['links'] = new Map()
  const link = (a: number, b: number, via: number) => {
    const list = links.get(a)
    if (list) list.push([via, b])
    else links.set(a, [[via, b]])
  }
  const children: StepOccurrence[][] = defs.map(() => [])
  const isChild = new Uint8Array(defs.length)
  const placements = new Map<number, number[]>()
  const styled: number[] = []
  let missing = 0
  for (let e = 1; e <= maxId; e++) {
    for (const r of refsOf(e)) if (r > maxId || !size[r]) missing++
    const k = kind[e]
    if (k === SHAPE_DEFINITION) {
      const shape = find(e, DEFINITION_SHAPE)
      const s = slot.get(shape && find(shape, DEFINITION))
      const rep = refsOf(e).find((r) => r !== shape)
      if (s !== undefined && rep) shapes[s]?.push({ shape, definition: e, rep })
    } else if (k === LINK) {
      const [a, b] = refsOf(e)
      if (a && b) {
        link(a, b, e)
        link(b, a, e)
      }
    } else if (k === OCCURRENCE) {
      const [parent, child] = Array.from(refsOf(e)).filter((r) => kind[r] === DEFINITION)
      const p = slot.get(parent ?? 0)
      const c = slot.get(child ?? 0)
      if (p === undefined || c === undefined) continue
      const values = strings.get(e)
      children[p]?.push({ id: e, child: c, name: values?.[1] || values?.[0] || '' })
      isChild[c] = 1
    } else if (k === CONTEXT_SHAPE) {
      const shape = find(e, DEFINITION_SHAPE)
      const occurrence = shape && find(shape, OCCURRENCE)
      if (!occurrence) continue
      const list = placements.get(occurrence)
      if (list) list.push(e)
      else placements.set(occurrence, [e])
    } else if (k === STYLED) styled.push(e)
  }
  const top = defs.map((_, s) => s).filter((s) => !isChild[s])
  return {
    index,
    defs,
    slot,
    names,
    shapes,
    links,
    children,
    top,
    placements,
    styled,
    missing,
    refsOf,
    find,
  }
}

/** Representations of a definition: its own shape representations and every plain link. */
export function representations(structure: StepStructure, s: number) {
  const seen = new Set<number>()
  const queue = (structure.shapes[s] ?? []).map((shape) => shape.rep)
  while (queue.length) {
    const rep = queue.pop() as number
    if (seen.has(rep)) continue
    seen.add(rep)
    for (const [, next] of structure.links.get(rep) ?? []) queue.push(next)
  }
  return seen
}
