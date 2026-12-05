import type { ID, KnowledgeBase, Relation } from './model.ts'
import { relationEndpoints } from './model.ts'
import { validateKnowledgeBase } from './validate.ts'

export const relationOverridesKey = 'lgmm.knowledge.relation-overrides.v1'
export type RelationChange = ({ kind: 'write'; relation: Relation } | { kind: 'remove'; id: ID }) & { structureScope?: string }
type Overrides = { version: 1; baseVersion: string; changes: RelationChange[] }

export function applyRelationChanges(base: KnowledgeBase, changes: RelationChange[]): KnowledgeBase {
  const relations = new Map(base.relations.map((edge) => [edge.id, edge]))
  for (const change of changes) {
    if (change.kind === 'remove') relations.delete(change.id)
    else {
      const edge = change.relation
      const [from, to] = relationEndpoints(edge.type, edge.from, edge.to)
      relations.set(edge.id, { ...edge, from, to })
    }
  }
  const checked = validateKnowledgeBase({ ...base, relations: [...relations.values()] })
  if (!checked.ok) throw new Error(checked.issues[0]?.message ?? '关系校验失败。')
  return checked.data
}

export function readRelationChanges(base: KnowledgeBase, raw: string | null, compatibleBases: readonly string[] = [], validate = true): RelationChange[] {
  if (raw === null) return []
  try {
    const saved = JSON.parse(raw) as Overrides
    if (saved.version !== 1 || (saved.baseVersion !== base.baseVersion && !compatibleBases.includes(saved.baseVersion)) || !Array.isArray(saved.changes)) throw new Error()
    for (const change of saved.changes) {
      if (change?.structureScope !== undefined && typeof change.structureScope !== 'string') throw new Error()
      if (change?.kind === 'remove' && typeof change.id === 'string') continue
      if (change?.kind !== 'write' || !change.relation || typeof change.relation.id !== 'string') throw new Error()
    }
    const changes = base.sources.length ? saved.changes : saved.changes.map((change): RelationChange =>
      change.kind === 'write' && change.relation.sources?.length ? {...change,relation:{...change.relation,sources:[]}} : change)
    if (validate) applyRelationChanges(base, changes)
    return changes
  } catch {
    throw new Error('本地关系修改无法读取或基础版本已变更。已保留原记录，请核对后再编辑。')
  }
}

export function appendRelationChange(base: KnowledgeBase, changes: RelationChange[], next: RelationChange) {
  const key = (change: RelationChange) => change.kind === 'write' ? change.relation.id : change.id
  const id = key(next)
  const updated = changes.filter((change) => key(change) !== id)
  // A relation created locally can be discarded without leaving a redundant tombstone.
  if (next.kind === 'write' || base.relations.some((edge) => edge.id === id)) updated.push(next)
  const data = applyRelationChanges(base, updated)
  const storage: Overrides = { version: 1, baseVersion: base.baseVersion, changes: updated }
  return { updated, data, raw: JSON.stringify(storage) }
}
