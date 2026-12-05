import type { Catalog } from './course-catalog.ts'
import { projectStructureRelations } from './structure.ts'
import { validateKnowledgeBase } from './validate.ts'
import { relationEndpoints } from './model.ts'
import { firstLecture } from './course-registry.ts'
import { appendRelationChange, applyRelationChanges, readRelationChanges, type RelationChange } from './relation-overrides.ts'

export const courseRelationsKey = 'lgmm.knowledge.course-relation-overrides.v1'
export type SavedRelations = { legacy: string | null; course: string | null }

function withLegacy(catalog: Catalog, changes: RelationChange[]) {
  const legacy = applyRelationChanges(catalog.legacy, changes)
  const originalIds = new Set(catalog.legacy.relations.map(({ id }) => id))
  const original = catalog.structure?.originalRelations ?? catalog.base.relations
  return { ...catalog.base, relations: [...legacy.relations, ...original.filter(({ id }) => !originalIds.has(id))] }
}

const structureScope = (catalog: Catalog) => catalog.structure?.history.slice(0,catalog.structure.cursor).map(({ action,date }) => date+':'+action.kind+':'+action.id+'|').join('') ?? ''

export function readCourseRelations(catalog: Catalog, raw: SavedRelations) {
  const legacy = readRelationChanges(catalog.legacy, raw.legacy)
  const combined = withLegacy(catalog, legacy)
  // Adding lectures preserves the verified 2.3 course overlay when its two original snapshots are intact.
  const previous = 'lecture-01:constitution-lecture-01.1|lecture-02:constitution-lecture-02.preflight.1'
  const originalVersions = catalog.lectures.get('lecture-01')?.base.baseVersion === 'constitution-lecture-01.1'
    && catalog.lectures.get('lecture-02')?.base.baseVersion === 'constitution-lecture-02.preflight.1'
  const course = catalog.lectures.size > 1 || catalog.structure ? readRelationChanges(combined, raw.course, originalVersions ? [previous] : [], !catalog.structure) : []
  if (!catalog.structure) return { legacy,course,data:applyRelationChanges(combined,course),held: [] }
  const scope = structureScope(catalog)
  const relations = new Map(combined.relations.map((edge)=>[edge.id,edge]))
  const reviewed = new Set<string>()
  for (const change of course) {
    if (change.structureScope && !scope.startsWith(change.structureScope)) continue
    if (change.kind==='remove') relations.delete(change.id)
    else {
      relations.set(change.relation.id,change.relation)
      if (change.structureScope && change.relation.status==='confirmed') {
        const since = change.structureScope.split('|').length-1
        const altered = catalog.structure.history.slice(since,catalog.structure.cursor)
          .some(({action})=>action.kind==='split' && [change.relation.from,change.relation.to].includes(action.id))
        if (!altered) reviewed.add(change.relation.id)
      }
    }
  }
  const projected = projectStructureRelations([...relations.values()],catalog.structure.state,new Set(catalog.base.nodes.map(({id})=>id)),reviewed)
  const data = { ...catalog.base,relations:projected.relations }
  if (!validateKnowledgeBase(data).ok) throw new Error('图谱关系未通过有效知识库校验。')
  return { legacy,course,data,held:projected.held }
}

export function changeCourseRelation(catalog: Catalog, raw: SavedRelations, change: RelationChange) {
  const { legacy, course, data } = readCourseRelations(catalog, raw)
  const id = change.kind === 'write' ? change.relation.id : change.id
  const activeScope = structureScope(catalog)
  if (catalog.structure?.history.length) {
    const relations = data.relations.filter((edge)=>edge.id!==id)
    if (change.kind==='write') {
      const [from,to]=relationEndpoints(change.relation.type,change.relation.from,change.relation.to)
      change={...change,relation:{...change.relation,from,to}}
      relations.push(change.relation)
    }
    const checked = validateKnowledgeBase({...data,relations})
    if (!checked.ok) throw new Error(checked.issues[0]?.message??'关系未通过校验。')
    const applicable = (item:RelationChange) => (item.kind==='write'?item.relation.id:item.id)===id && item.structureScope===activeScope
    const next = [...course.filter((item)=>!applicable(item)),{...change,structureScope:activeScope}]
    const updated={...raw,course:JSON.stringify({version:1,baseVersion:catalog.base.baseVersion,changes:next})}
    return {scope:'course' as const,raw:updated,data:readCourseRelations(catalog,updated).data}
  }
  const previous = data.relations.find((edge) => edge.id === id)
  const legacyOnly = (edge?: typeof previous) => edge && [edge.from, edge.to].every((node) => catalog.view.lectureFor(node)?.id === firstLecture.id)
  const inCourse = catalog.base.relations.some((edge) => edge.id === id && !catalog.legacy.relations.some((old) => old.id === id))
    || course.some((item) => (item.kind === 'write' ? item.relation.id : item.id) === id)
  const changeLegacy = !inCourse && (change.kind === 'write' ? legacyOnly(change.relation) : legacyOnly(previous))
  const scope: keyof SavedRelations = changeLegacy ? 'legacy' : 'course'
  const next = changeLegacy ? appendRelationChange(catalog.legacy, legacy, change)
    : appendRelationChange(withLegacy(catalog, legacy), course, change)
  const updated = { ...raw, [scope]: next.raw }
  return { scope, raw: updated, data: readCourseRelations(catalog, updated).data }
}
