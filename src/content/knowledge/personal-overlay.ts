import type { ContentBlock, Entry, ID, KnowledgeBase, KnowledgeNode } from './model.ts'
import type { KnowledgeOverlay } from './repository.ts'
import { hasContentPayload, validateKnowledgeBase } from './validate.ts'

export const personalOverlayKey = 'lgmm.knowledge.personal-body.v1'
const historyLimit = 5
export const emptyPersonalEdits = (): PersonalEdits => ({ version: 1, revision: 0, units: [] })
export type UnitBody = { entries: Entry[]; blocks: ContentBlock[] }
type Change = { date: string; body: UnitBody }
type UnitEdit = { id: ID; expectedBase: UnitBody; body: UnitBody; history: Change[] }
export type PersonalEdits = { version: 1; revision: number; units: UnitEdit[] }

const ordered = (value: unknown): unknown => Array.isArray(value) ? value.map(ordered) :
  value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => [key, ordered(item)])) : value
export const canonicalBody = (value: unknown) => JSON.stringify(ordered(value))
export const sameBody = (a: unknown, b: unknown) => canonicalBody(a) === canonicalBody(b)

export function unitBody(base: KnowledgeBase, id: ID): UnitBody | undefined {
  const node = base.nodes.find((item) => item.id === id)
  if (!node) return undefined
  const byId = new Map(base.blocks.map((block) => [block.id, block]))
  return { entries: node.entries, blocks: node.entries.flatMap((entry) => entry.kind === 'block' ? [byId.get(entry.id)!] : []) }
}

function bodyShape(value: unknown, validateContent = false): value is UnitBody {
  if (!value || typeof value !== 'object' || !('entries' in value) || !('blocks' in value)
    || !Array.isArray(value.entries) || !Array.isArray(value.blocks)) return false
  const { entries, blocks } = value as UnitBody
  return entries.every((item) => item && (item.kind === 'node' || item.kind === 'block') && typeof item.id === 'string')
    && blocks.every((item) => item && typeof item.id === 'string' && (!validateContent || hasContentPayload(item.payload)) && Array.isArray(item.sources)
      && typeof item.attribution === 'string' && typeof item.review === 'string')
    && new Set(entries.map(({ id }) => id)).size === entries.length
    && sameBody(entries.filter(({ kind }) => kind === 'block').map(({ id }) => id), blocks.map(({ id }) => id))
}

export function parsePersonalEdits(raw: string | null): PersonalEdits {
  if (raw === null) return emptyPersonalEdits()
  const data = JSON.parse(raw) as PersonalEdits
  if (!data || data.version !== 1 || !Number.isSafeInteger(data.revision) || data.revision < 0 || !Array.isArray(data.units)
    || !data.units.every((item) => item && typeof item.id === 'string' && bodyShape(item.expectedBase,true)
      && bodyShape(item.body,true) && Array.isArray(item.history) && item.history.length <= historyLimit
      && item.history.every((entry) => entry && typeof entry.date === 'string' && bodyShape(entry.body,true)))
    || new Set(data.units.map(({ id }) => id)).size !== data.units.length) throw new Error('个人正文文件格式无效。')
  return data
}

function formOverlay(base: KnowledgeBase, node: KnowledgeNode, original: UnitBody, draft: UnitBody): KnowledgeOverlay {
  if (!bodyShape(draft) || !sameBody(original.entries.filter(({ kind }) => kind === 'node'), draft.entries.filter(({ kind }) => kind === 'node'))) {
    throw new Error('正文修改必须保留子节点及其顺序。')
  }
  const previous = new Map(original.blocks.map((block) => [block.id, block]))
  const next = new Map(draft.blocks.map((block) => [block.id, block]))
  const overlay: KnowledgeOverlay = { schemaVersion: 1, baseVersion: base.baseVersion, revision: 0,
    nodes: [{ kind: 'replace', expectedBase: node, entity: { ...node, entries: draft.entries } }],
    blocks: [], subjects: [], sources: [], relations: [],
  }
  for (const block of draft.blocks) {
    const expectedBase = previous.get(block.id)
    if (!expectedBase) {
      if (base.blocks.some(({ id }) => id === block.id) || block.attribution !== 'user' || block.review !== 'pending'
        || !sameBody(block.sources, []) || block.verificationNote !== undefined) throw new Error('新增块必须使用独立标识和个人待审核归属。')
      overlay.blocks.push({ kind: 'add', entity: block })
    } else {
      const { payload, ...meta } = block
      const { payload: oldPayload, ...originalMeta } = expectedBase
      if (!sameBody(meta, originalMeta) || payload.kind !== oldPayload.kind) throw new Error('现有内容块的类型、来源和审核状态必须保留。')
      if (!sameBody(payload, oldPayload)) overlay.blocks.push({ kind: 'replace', expectedBase, entity: block })
    }
  }
  for (const expectedBase of original.blocks) if (!next.has(expectedBase.id)) overlay.blocks.push({ kind: 'tombstone', expectedBase })
  return overlay
}

export function applyPersonalEdits(base: KnowledgeBase, edits: PersonalEdits) {
  let data = base
  const conflicts = new Map<ID, string>()
  const changed = new Set<ID>()
  function attempt(edit: UnitEdit) {
    try {
      const original = unitBody(base, edit.id)
      const node = base.nodes.find(({ id }) => id === edit.id)
      if (!original || !node || !sameBody(original, edit.expectedBase)) throw new Error('课程基础内容有变化，个人修改已保留。')
      if (sameBody(original, edit.body)) return true
      const overlay = formOverlay(data, node, original, edit.body)
      const blocks = new Map(data.blocks.map((block) => [block.id, block]))
      const touched = new Set<ID>()
      for (const change of overlay.blocks) {
        if (change.kind === 'tombstone') { blocks.delete(change.expectedBase.id); touched.add(change.expectedBase.id) }
        else { blocks.set(change.entity.id, change.entity); touched.add(change.entity.id) }
      }
      const replacement = overlay.nodes[0]
      if (replacement.kind !== 'replace') throw new Error('无法应用正文修改。')
      const validated = validateKnowledgeBase({ ...data, blocks: [...blocks.values()],
        nodes: data.nodes.map((item) => item.id === edit.id ? replacement.entity : item) })
      if (!validated.ok) throw new Error(validated.issues[0]?.message ?? '正文校验失败。')
      data = validated.data
      touched.forEach((id) => changed.add(id))
      conflicts.delete(edit.id)
      return true
    } catch (error) {
      conflicts.set(edit.id, error instanceof Error ? error.message : '个人修改无法应用。')
      return false
    }
  }
  let pending = edits.units
  // A draft can reference a personal block from another unit saved later in the history.
  while (pending.length) {
    const remaining = pending.filter((edit) => !attempt(edit))
    if (remaining.length === pending.length) break
    pending = remaining
  }
  return { data, conflicts, changed }
}

export function saveUnitBody(base: KnowledgeBase, edits: PersonalEdits, id: ID, expected: UnitBody, body: UnitBody, date: string, resolveConflict = false) {
  const current = applyPersonalEdits(base, edits)
  const original = unitBody(base, id)
  const previous = edits.units.find((item) => item.id === id)
  if (!original || !sameBody(expected, unitBody(current.data,id)) || (current.conflicts.has(id) && !resolveConflict)) {
    throw new Error('该单元已在其他窗口修改，或基础内容有冲突。草稿仍在，请核对后再保存。')
  }
  if (!current.conflicts.has(id) && sameBody(expected, body)) return edits
  const entry = { id, expectedBase: original, body,
    history: [{ date, body: previous?.body ?? expected }, ...(previous?.history ?? [])].slice(0,historyLimit) }
  const units = previous ? edits.units.map((item) => item.id === id ? entry : item) : [...edits.units,entry]
  const next = { ...edits, revision: edits.revision+1, units }
  const checked = applyPersonalEdits(base, next)
  const problem = checked.conflicts.get(id) ?? [...checked.conflicts].find(([other]) => !current.conflicts.has(other))?.[1]
  if (problem) throw new Error(problem)
  return next
}

export function mergePersonalEdits(current: PersonalEdits, imported: PersonalEdits): PersonalEdits {
  const units = new Map(current.units.map((item) => [item.id,item]))
  for (const edit of imported.units) {
    const previous = units.get(edit.id)
    if (previous && !sameBody(previous,edit)) throw new Error('导入文件与已有单元修改冲突。请保留两份文件，先在原单元处理冲突。')
    units.set(edit.id,edit)
  }
  return { ...current, revision: current.revision+1, units: [...units.values()] }
}
