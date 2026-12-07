import { firstLecture, readingHref, registeredLectures, type Lecture } from './course-registry.ts'
import type { Entry, ID, KnowledgeBase, Subject } from './model.ts'
import { createKnowledgeView, type KnowledgeView } from './repository.ts'
import { validateKnowledgeBase } from './validate.ts'
import type { StructureAction, StructureState } from './structure.ts'
import type { createReleaseView } from './release-view.ts'
import { nodeTrail } from './reading.ts'

export type CourseView = KnowledgeView & { lectureFor(id: ID): Lecture | undefined; isPersonalBlock?(id: ID): boolean; resolveNodeId?(id: ID): ID | undefined }
export type Catalog = ReturnType<typeof createCourseCatalog> & { favorites?: readonly ID[]; learning?: ReturnType<typeof createReleaseView>; structure?: {
  state:StructureState; revision:number; cursor:number; history:{action:StructureAction;date:string}[];
  heldBodyCount:number; undoHoldsBody:boolean; problem:string; originalRelations:KnowledgeBase['relations'];
} }

export function entryReadingHref(view: CourseView, entry: Entry) {
  const target = view.resolveEntry(entry)?.value.id ?? entry.id
  const lecture = view.lectureFor(target) ?? firstLecture
  return readingHref(lecture, { at: target, unit: nodeTrail(view, target).at(-1) })
}

export function createCourseCatalog(snapshots: ReadonlyMap<Lecture['id'], unknown>, crossRelations: unknown = []) {
  if (!Array.isArray(crossRelations)) throw new Error('跨讲关系数据格式错误。')
  const subjects = new Map<ID, Subject>()
  const owners = new Map<ID, Lecture>()
  const lectures = new Map<Lecture['id'], { lecture: Lecture; base: KnowledgeBase; roots: ID[] }>()
  const nodes: KnowledgeBase['nodes'] = []
  const blocks: KnowledgeBase['blocks'] = []
  const sources: KnowledgeBase['sources'] = []
  const relations: KnowledgeBase['relations'] = []

  for (const lecture of registeredLectures) {
    if (!snapshots.has(lecture.id)) continue
    const checked = validateKnowledgeBase(snapshots.get(lecture.id))
    if (!checked.ok) throw new Error(`${lecture.courseTitle}${lecture.title}数据校验失败。`)
    const base = checked.data
    const subject = base.subjects[0]
    if (base.subjects.length !== 1 || subject.id !== lecture.subjectId) throw new Error('讲次与学科登记不一致。')
    const prev = subjects.get(subject.id)
    if (prev && prev.title !== subject.title) throw new Error('同一学科的名称不一致。')
    subjects.set(subject.id, { ...subject, rootIds: [...(prev?.rootIds ?? []), ...subject.rootIds] })
    lectures.set(lecture.id, { lecture, base, roots: subject.rootIds })
    for (const { id } of [...base.nodes, ...base.blocks]) {
      if (owners.has(id)) throw new Error(`知识条目 ID 重复：${id}`)
      owners.set(id, lecture)
    }
    nodes.push(...base.nodes)
    blocks.push(...base.blocks)
    sources.push(...base.sources)
    relations.push(...base.relations)
  }

  const legacy = lectures.get(firstLecture.id)?.base
  if (!legacy) throw new Error('本地第一讲快照不可用。')
  const checked = validateKnowledgeBase({
    schemaVersion: legacy.schemaVersion,
    baseVersion: [...lectures].map(([id, value]) => `${id}:${value.base.baseVersion}`).join('|'),
    subjects: [...subjects.values()], nodes, blocks, sources, relations: [...relations, ...crossRelations],
  })
  if (!checked.ok) throw new Error(checked.issues.map(({ path, message }) => `${path} ${message}`).join('\n'))
  for (const edge of checked.data.relations.slice(relations.length)) {
    if (owners.get(edge.from) === owners.get(edge.to)) throw new Error('跨讲关系的端点必须属于不同讲次。')
  }
  const view: CourseView = { ...createKnowledgeView(checked.data), lectureFor: (id) => owners.get(id) }
  return { base: checked.data, lectures, legacy, view }
}
