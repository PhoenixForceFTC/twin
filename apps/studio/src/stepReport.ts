// Size report for STEP files that are too large to import.
// Attributes stored bytes and B-rep faces to product definitions without decoding geometry.
import { FACE, representations, type StepIndex, stepStructure } from './stepIndex.ts'

export { decodeStepString, StepIndexer } from './stepIndex.ts'

export interface StepPart {
  /** Entity id of the PRODUCT_DEFINITION. */
  definition: number
  name: string
  /** Geometry bytes owned only by this definition. Stored once, however often it is used. */
  bytes: number
  faces: number
  /** Placements in the whole assembly. */
  uses: number
}

export interface StepTreeNode {
  definition: number
  name: string
  /** Sibling occurrences with this name, merged. */
  count: number
  /** Distinct definitions behind those occurrences (copies and mirrors). */
  copies: number
  /** Unique geometry in this subtree, each definition counted once. */
  bytes: number
  faces: number
  children: StepTreeNode[]
}

export interface StepRemoval {
  pattern: string
  parts: number
  bytes: number
  faces: number
  remaining: number
}

export interface StepReport {
  bytes: number
  entities: number
  faces: number
  /** Bytes owned by exactly one definition. */
  geometry: number
  /** Bytes reachable from several definitions (contexts, units, shared points). */
  shared: number
  /** Product structure, presentation, header and unreferenced entities. */
  other: number
  missing: number
  parts: StepPart[]
  tree: StepTreeNode[]
  removal?: StepRemoval
}

export function reportStep(index: StepIndex, match?: RegExp): StepReport {
  const structure = stepStructure(index)
  const { kind, size, maxId } = index
  const { defs, names, children, top, missing, refsOf } = structure
  const roots = defs.map((_, s) => representations(structure, s))

  // Assign every entity reachable from a definition's representations to that definition,
  // or mark it shared when a second definition reaches it.
  const owner = new Int32Array(maxId + 1)
  const stack: number[] = []
  const sharing: number[] = []
  const share = (from: number) => {
    sharing.push(from)
    while (sharing.length) {
      const e = sharing.pop() as number
      if (e > maxId || owner[e] === -1) continue
      owner[e] = -1
      for (const r of refsOf(e)) sharing.push(r)
    }
  }
  defs.forEach((_, s) => {
    const me = s + 1
    for (const rep of roots[s] ?? []) {
      stack.push(rep)
      while (stack.length) {
        const e = stack.pop() as number
        if (e > maxId || !size[e]) continue
        const o = owner[e]
        if (o === me || o === -1) continue
        if (o) {
          share(e)
          continue
        }
        owner[e] = me
        for (const r of refsOf(e)) stack.push(r)
      }
    }
  })

  const bytes = new Float64Array(defs.length)
  const faces = new Float64Array(defs.length)
  let geometry = 0
  let shared = 0
  let other = index.bytes
  let totalFaces = 0
  for (let e = 1; e <= maxId; e++) {
    const o = owner[e] as number
    const n = size[e] as number
    if (kind[e] === FACE) totalFaces++
    if (o > 0) {
      bytes[o - 1] = (bytes[o - 1] ?? 0) + n
      if (kind[e] === FACE) faces[o - 1] = (faces[o - 1] ?? 0) + 1
      geometry += n
    } else if (o < 0) shared += n
  }
  other -= geometry + shared

  const uses = new Float64Array(defs.length)
  const visit = (s: number, times: number, depth: number) => {
    if (depth > 64) throw Error('The STEP assembly is nested more than 64 levels or has a cycle.')
    uses[s] = (uses[s] ?? 0) + times
    for (const { child } of children[s] ?? []) visit(child, times, depth + 1)
  }
  for (const s of top) visit(s, 1, 0)

  const below = new Map<number, Set<number>>()
  const unique = (s: number): Set<number> => {
    const known = below.get(s)
    if (known) return known
    const set = new Set([s])
    for (const { child } of children[s] ?? []) for (const d of unique(child)) set.add(d)
    below.set(s, set)
    return set
  }
  const sum = (set: Iterable<number>, values: Float64Array) => {
    let total = 0
    for (const s of set) total += values[s] as number
    return total
  }
  // Siblings with the same name are merged; CAD tools often copy or mirror a part into
  // separate definitions with one name.
  const node = (group: number[], count: number): StepTreeNode => {
    const named = new Map<string, { slots: Set<number>; count: number }>()
    for (const s of group)
      for (const { child } of children[s] ?? []) {
        const name = names[child] as string
        const entry = named.get(name) ?? { slots: new Set<number>(), count: 0 }
        entry.slots.add(child)
        entry.count++
        named.set(name, entry)
      }
    const set = new Set<number>()
    for (const s of group) for (const d of unique(s)) set.add(d)
    const first = group[0] as number
    return {
      definition: defs[first] as number,
      name: names[first] as string,
      count,
      copies: group.length,
      bytes: sum(set, bytes),
      faces: sum(set, faces),
      children: [...named.values()]
        .map((entry) => node([...entry.slots], entry.count))
        .sort((a, b) => b.bytes - a.bytes),
    }
  }

  const report: StepReport = {
    bytes: index.bytes,
    entities: index.entities,
    faces: totalFaces,
    geometry,
    shared,
    other,
    missing,
    parts: defs
      .map((definition, s) => ({
        definition,
        name: names[s] as string,
        bytes: bytes[s] as number,
        faces: faces[s] as number,
        uses: uses[s] as number,
      }))
      .sort((a, b) => b.bytes - a.bytes || a.definition - b.definition),
    tree: top.map((s) => node([s], 1)).sort((a, b) => b.bytes - a.bytes),
  }

  if (match) {
    // Definitions still reachable without passing through a matching definition are kept.
    const kept = new Set<number>()
    const keep = (s: number) => {
      if (kept.has(s) || match.test(names[s] as string)) return
      kept.add(s)
      for (const { child } of children[s] ?? []) keep(child)
    }
    for (const s of top) keep(s)
    const removed = defs.map((_, s) => s).filter((s) => !kept.has(s))
    const removedBytes = sum(removed, bytes)
    report.removal = {
      pattern: match.source,
      parts: removed.length,
      bytes: removedBytes,
      faces: sum(removed, faces),
      remaining: index.bytes - removedBytes,
    }
  }
  return report
}

const MiB = 1024 * 1024

function mib(n: number) {
  return (n / MiB).toFixed(1)
}

function count(n: number) {
  return Math.round(n).toLocaleString('en-US')
}

export function formatStepReport(
  report: StepReport,
  options: { name: string; limit: number; top: number; depth: number; width?: number },
) {
  const width = options.width ?? 12
  const lines: string[] = []
  const percent = (n: number) => `${((100 * n) / report.bytes).toFixed(1).padStart(5)} %`
  lines.push(
    `${options.name} · ${mib(report.bytes)} MiB · ${count(report.entities)} entities · ${count(report.faces)} faces`,
  )
  lines.push(
    report.bytes > options.limit
      ? `Over the ${mib(options.limit)} MiB Studio import limit by ${mib(report.bytes - options.limit)} MiB.`
      : `Within the ${mib(options.limit)} MiB Studio import limit.`,
  )
  if (report.missing)
    lines.push(`Warning: ${count(report.missing)} references to missing entities.`)
  lines.push('', 'Where the bytes are')
  lines.push(
    `  part geometry  ${mib(report.geometry).padStart(8)} MiB  ${percent(report.geometry)}`,
  )
  lines.push(`  shared         ${mib(report.shared).padStart(8)} MiB  ${percent(report.shared)}`)
  lines.push(
    `  other          ${mib(report.other).padStart(8)} MiB  ${percent(report.other)}  (structure, colours, header)`,
  )

  lines.push('', `Largest parts (geometry stored once per part)`)
  lines.push('       MiB      faces   uses  part')
  for (const part of report.parts.slice(0, options.top))
    lines.push(
      `  ${mib(part.bytes).padStart(8)}  ${count(part.faces).padStart(9)}  ${count(part.uses).padStart(5)}  ${part.name}`,
    )
  if (report.parts.length > options.top)
    lines.push(`  … ${report.parts.length - options.top} more parts`)

  lines.push('', `Assembly (unique geometry in each subtree, ${options.depth} levels)`)
  const walk = (node: StepTreeNode, depth: number) => {
    const copies = node.copies > 1 ? ` (${node.copies} copies)` : ''
    const label = `${'  '.repeat(depth + 1)}${node.name}${node.count > 1 ? ` ×${node.count}` : ''}${copies}`
    lines.push(
      `${label.padEnd(56)} ${mib(node.bytes).padStart(8)} MiB ${count(node.faces).padStart(9)} faces`,
    )
    if (depth + 1 >= options.depth) {
      if (node.children.length)
        lines.push(`${'  '.repeat(depth + 2)}… ${node.children.length} kinds of child part`)
      return
    }
    const shown = node.children.slice(0, width)
    for (const child of shown) walk(child, depth + 1)
    const hidden = node.children.slice(shown.length)
    if (hidden.length) {
      const rest = hidden.reduce((total, child) => total + child.bytes, 0)
      lines.push(`${'  '.repeat(depth + 2)}… ${hidden.length} more, ${mib(rest)} MiB together`)
    }
  }
  for (const node of report.tree) walk(node, 0)

  if (report.removal) {
    const r = report.removal
    lines.push('', `Without parts matching /${r.pattern}/i and what only they contain`)
    lines.push(
      `  removes ${count(r.parts)} parts, ${mib(r.bytes)} MiB and ${count(r.faces)} faces; about ${mib(r.remaining)} MiB remains`,
    )
    lines.push(
      r.remaining > options.limit
        ? `  still over the ${mib(options.limit)} MiB limit by ${mib(r.remaining - options.limit)} MiB`
        : `  fits the ${mib(options.limit)} MiB limit`,
    )
  }
  return lines.join('\n')
}
