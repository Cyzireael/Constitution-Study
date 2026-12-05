import { attributions, markdownKinds, relationEndpoints, relationTypes, reviews, schemaVersion, sourceKinds } from './model.ts'
import type { BlockPayload, Entry, ID, KnowledgeBase, ListItem, SourceRef } from './model.ts'

export interface ValidationIssue {
  code: 'invalid-shape' | 'unsupported-version' | 'duplicate-id' | 'dangling-reference' | 'invalid-pages'
    | 'invalid-hierarchy' | 'structure-cycle' | 'reference-cycle' | 'invalid-relation'
  path: string
  message: string
}

export type ValidationResult = { ok: true; data: KnowledgeBase } | { ok: false; issues: ValidationIssue[] }

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const nonempty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0
const string = (value: unknown): value is string => typeof value === 'string'
const bool = (value: unknown): value is boolean => typeof value === 'boolean'
const positive = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0
const oneOf = <T extends string>(value: unknown, options: readonly T[]): value is T =>
  options.some((option) => option === value)
const optional = (value: unknown, check: (item: unknown) => boolean) => value === undefined || check(value)
const arrayOf = (value: unknown, check: (item: unknown) => boolean): value is unknown[] =>
  Array.isArray(value) && Array.from(value).every(check)

const entry = (value: unknown): value is Entry =>
  record(value) && nonempty(value.id) && oneOf(value.kind, ['node', 'block'])
const sourceRefs = (value: unknown): boolean => arrayOf(value, (item) =>
  record(item) && nonempty(item.sourceId) && optional(item.pages, (pages) => arrayOf(pages, positive))
  && optional(item.locator, nonempty) && optional(item.note, nonempty))

function listItems(value: unknown): value is ListItem[] {
  const pending: unknown[] = [value]
  const visited = new Set<unknown>()
  while (pending.length) {
    const items = pending.pop()
    if (!Array.isArray(items) || !items.length || visited.has(items)) return false
    visited.add(items)
    for (const item of items) {
      if (!record(item) || !nonempty(item.markdown)) return false
      if (item.children !== undefined) pending.push(item.children)
    }
  }
  return true
}

function payload(value: unknown): value is BlockPayload {
  if (!record(value)) return false
  if (oneOf(value.kind, markdownKinds)) return nonempty(value.markdown)
  switch (value.kind) {
    case 'heading': return nonempty(value.text) && positive(value.level)
    case 'list': return bool(value.ordered) && listItems(value.items)
    case 'table': {
      const { headers, rows } = value
      return arrayOf(headers, string) && headers.length > 0
        && arrayOf(rows, (row) => arrayOf(row, string) && row.length === headers.length)
    }
    case 'image': return nonempty(value.assetPath) && string(value.alt) && optional(value.caption, string)
    case 'reference': return entry(value.target) && oneOf(value.display, ['link', 'expandable']) && optional(value.label, nonempty)
      && optional(value.originalTarget, entry) && optional(value.targetState, (state) => state === 'missing' || state === 'review')
    default: return false
  }
}

export function hasContentPayload(value: unknown): boolean { return payload(value) }

const collections = {
  subjects: (item: Record<string, unknown>) => nonempty(item.title) && arrayOf(item.rootIds, nonempty),
  sources: (item: Record<string, unknown>) => nonempty(item.title) && oneOf(item.kind, sourceKinds)
    && optional(item.assetPath, nonempty) && optional(item.url, nonempty) && optional(item.pageCount, positive),
  nodes: (item: Record<string, unknown>) => nonempty(item.subjectId) && nonempty(item.title) && arrayOf(item.entries, entry)
    && oneOf(item.review, reviews) && optional(item.sources, sourceRefs)
    && optional(item.aliases, (aliases) => arrayOf(aliases, nonempty)) && optional(item.graphVisible, bool),
  blocks: (item: Record<string, unknown>) => payload(item.payload) && oneOf(item.attribution, attributions)
    && sourceRefs(item.sources) && oneOf(item.review, reviews) && optional(item.verificationNote, nonempty),
  relations: (item: Record<string, unknown>) => nonempty(item.from) && nonempty(item.to) && oneOf(item.type, relationTypes)
    && oneOf(item.status, ['proposed', 'confirmed']) && optional(item.label, nonempty)
    && optional(item.rationale, nonempty) && optional(item.sources, sourceRefs),
}

interface Edge { to: ID; reference?: true }

/** Iterative traversal keeps very deeply nested imports off the JavaScript call stack. */
function findCycles(graph: Map<ID, Edge[]>, report: (path: ID[], references: number) => void) {
  const processed = new Set<ID>()
  const active = new Map<ID, number>()
  for (const root of graph.keys()) {
    if (processed.has(root)) continue
    const stack = [{ id: root, next: 0, references: 0 }]
    active.set(root, 0)
    while (stack.length) {
      const frame = stack[stack.length - 1]
      const edge = graph.get(frame.id)?.[frame.next++]
      if (!edge) {
        active.delete(frame.id)
        processed.add(frame.id)
        stack.pop()
        continue
      }
      const references = frame.references + Number(edge.reference === true)
      const index = active.get(edge.to)
      if (index !== undefined) {
        report([...stack.slice(index).map(({ id }) => id), edge.to], references - stack[index].references)
      } else if (!processed.has(edge.to)) {
        active.set(edge.to, stack.length)
        stack.push({ id: edge.to, next: 0, references })
      }
    }
  }
}

export function validateKnowledgeBase(input: unknown): ValidationResult {
  const issues: ValidationIssue[] = []
  const add = (code: ValidationIssue['code'], path: string, message: string) => issues.push({ code, path, message })
  if (!record(input)) return { ok: false, issues: [{ code: 'invalid-shape', path: '$', message: '需要 JSON 对象。' }] }
  if (input.schemaVersion !== schemaVersion) add('unsupported-version', 'schemaVersion', `需要版本 ${schemaVersion}。`)
  if (!nonempty(input.baseVersion)) add('invalid-shape', 'baseVersion', '需要非空基础数据版本。')

  const ids = new Map<ID, string>()
  for (const [name, check] of Object.entries(collections)) {
    const items = input[name]
    if (!Array.isArray(items)) {
      add('invalid-shape', name, '需要数组。')
      continue
    }
    for (const [index, item] of items.entries()) {
      const path = `${name}[${index}]`
      if (!record(item) || !nonempty(item.id) || !check(item)) add('invalid-shape', path, '记录字段或类型无效。')
      if (!record(item) || !nonempty(item.id)) continue
      const first = ids.get(item.id)
      if (first) add('duplicate-id', path, `与 ${first} 重复的 ID ${item.id}。`)
      else ids.set(item.id, path)
    }
  }
  if (issues.length) return { ok: false, issues }

  const data = input as unknown as KnowledgeBase
  const byId = <T extends { id: ID }>(items: T[]) => new Map(items.map((item) => [item.id, item]))
  const subjects = byId(data.subjects)
  const sources = byId(data.sources)
  const nodes = byId(data.nodes)
  const blocks = byId(data.blocks)
  const owners = new Map<ID, ID>()
  const graph = new Map<ID, Edge[]>()
  const referenceEdges: { from: ID; to: ID }[] = []

  function checkSources(refs: SourceRef[] | undefined, path: string) {
    for (const [index, ref] of (refs ?? []).entries()) {
      const source = sources.get(ref.sourceId)
      const refPath = `${path}.sources[${index}]`
      if (!source) add('dangling-reference', refPath, `来源 ${ref.sourceId} 不存在。`)
      const pages = ref.pages
      if (pages && (!pages.length || new Set(pages).size !== pages.length
        || (source?.pageCount !== undefined && pages.some((page) => page > source.pageCount!)))) {
        add('invalid-pages', refPath, '页码须存在、唯一且在来源页数内。')
      }
    }
  }

  function exists(target: Entry, path: string) {
    const collection = target.kind === 'node' ? nodes : blocks
    if (collection.has(target.id)) return true
    add('dangling-reference', path, `${target.kind} ${target.id} 不存在。`)
    return false
  }

  function assignOwner(owner: ID, id: ID, path: string) {
    const previous = owners.get(id)
    if (previous) add('invalid-hierarchy', path, `实体 ${id} 已归属于 ${previous}。`)
    else owners.set(id, owner)
  }

  for (const subject of data.subjects) {
    for (const id of subject.rootIds) {
      const path = `${subject.id}.rootIds`
      if (!exists({ kind: 'node', id }, path)) continue
      if (nodes.get(id)?.subjectId !== subject.id) add('invalid-hierarchy', path, `根节点 ${id} 学科不一致。`)
      assignOwner(subject.id, id, path)
    }
  }
  for (const node of data.nodes) {
    if (!subjects.has(node.subjectId)) add('dangling-reference', `${node.id}.subjectId`, `学科 ${node.subjectId} 不存在。`)
    checkSources(node.sources, node.id)
    const edges: Edge[] = []
    graph.set(node.id, edges)
    for (const [index, item] of node.entries.entries()) {
      const path = `${node.id}.entries[${index}]`
      if (!exists(item, path)) continue
      if (item.kind === 'node' && nodes.get(item.id)?.subjectId !== node.subjectId) {
        add('invalid-hierarchy', path, `子节点 ${item.id} 学科不一致。`)
      }
      assignOwner(node.id, item.id, path)
      edges.push({ to: item.id })
    }
  }
  for (const block of data.blocks) {
    checkSources(block.sources, block.id)
    if (block.payload.kind === 'reference' && block.payload.targetState !== 'missing' && exists(block.payload.target, `${block.id}.payload.target`)) {
      referenceEdges.push({ from: block.id, to: block.payload.target.id })
    }
  }
  for (const { id } of [...data.nodes, ...data.blocks]) {
    if (!owners.has(id)) add('invalid-hierarchy', id, '实体没有结构所有者。')
  }
  findCycles(graph, (path) => add('structure-cycle', path[0], path.join(' → ')))
  for (const { from, to } of referenceEdges) graph.set(from, [{ to, reference: true }])
  findCycles(graph, (path, references) => {
    if (references) add('reference-cycle', path[0], path.join(' → '))
  })

  const relationKeys = new Set<string>()
  for (const relation of data.relations) {
    checkSources(relation.sources, relation.id)
    for (const [endpoint, id] of [['from', relation.from], ['to', relation.to]] as const) {
      exists({ kind: 'node', id }, `${relation.id}.${endpoint}`)
    }
    const pair = relationEndpoints(relation.type, relation.from, relation.to)
    const key = JSON.stringify([relation.type, ...pair, relation.type === 'custom' ? relation.label : undefined])
    if (relation.from === relation.to || relationKeys.has(key) || pair[0] !== relation.from) {
      add('invalid-relation', relation.id, '关系自连、重复或对称端点未规范化。')
    }
    relationKeys.add(key)
  }
  return issues.length ? { ok: false, issues } : { ok: true, data }
}
