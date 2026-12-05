import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createCourseCatalog, entryReadingHref } from '../src/content/knowledge/course-catalog.ts'
import { lectureSnapshot, crossLectureRelations, firstLecture, registeredLectures } from '../src/content/knowledge/course-registry.ts'
import { changeCourseRelation, readCourseRelations } from '../src/content/knowledge/course-relations.ts'
import { buildGraph, scopeGraph } from '../src/content/knowledge/graph.ts'
import { relationTypes, type KnowledgeBase, type Relation } from '../src/content/knowledge/model.ts'
import { appendRelationChange } from '../src/content/knowledge/relation-overrides.ts'
import { comparisonObjects } from '../src/content/knowledge/comparison.ts'
import { nodeAtIfAvailable } from '../src/content/knowledge/topic-canvas.ts'
import { buildSearchIndex, searchKnowledge } from '../src/content/knowledge/search.ts'
import { initialWorkspace, restoreWorkspace, workspaceReducer } from '../src/content/knowledge/workspace.ts'

const second = registeredLectures[1]
const sample = (prefix: string): KnowledgeBase => ({
  schemaVersion: 1,
  baseVersion: prefix,
  subjects: [{ id: firstLecture.subjectId, title: firstLecture.courseTitle, rootIds: [prefix + '-a', prefix + '-b'] }],
  sources: [],
  nodes: ['a', 'b'].map((suffix) => ({
    id: prefix + '-' + suffix, subjectId: firstLecture.subjectId, title: prefix + ' 共用标题',
    review: 'pending', entries: suffix === 'a' ? [{ id: prefix + '-text', kind: 'block' }] : [],
  })),
  blocks: [{ id: prefix + '-text', attribution: 'editorial', review: 'pending', sources: [],
    payload: { kind: 'text', markdown: '共同术语' } }],
  relations: [],
})
const inputs = (left = sample('left'), right = sample('right')) => new Map([[firstLecture.id, left], [second.id, right]])
const cross: Relation = { id: 'cross-edge', from: 'left-a', to: 'right-a', type: 'related', status: 'proposed' }
const types = new Set(relationTypes)

test('registers independent roots and resolves node and block destinations across lectures', () => {
  const catalog = createCourseCatalog(inputs(), [cross])
  assert.deepEqual(catalog.lectures.get(firstLecture.id)?.roots, ['left-a', 'left-b'])
  assert.deepEqual(catalog.lectures.get(second.id)?.roots, ['right-a', 'right-b'])
  assert.equal(catalog.base.subjects.length, 1)
  assert.equal(catalog.view.lectureFor('right-text')?.id, second.id)
  assert.equal(entryReadingHref(catalog.view, { kind: 'node', id: 'left-a' }), '/lecture-01?unit=left-a&at=left-a')
  assert.equal(entryReadingHref(catalog.view, { kind: 'block', id: 'right-text' }), '/course/lecture-02?unit=right-a&at=right-text')
  assert.throws(() => createCourseCatalog(inputs(sample('left'), sample('left'))), /ID/)
  assert.throws(() => createCourseCatalog(inputs(), [{ ...cross, to: 'absent' }]))
  assert.throws(() => createCourseCatalog(inputs(), [{ ...cross, to: 'left-b' }]), /不同讲次/)
})

test('search, comparison and canvas use the same stable IDs', () => {
  const { base, view } = createCourseCatalog(inputs(), [cross])
  const secondIndex = buildSearchIndex(base).filter((hit) => view.lectureFor(hit.id)?.id === second.id)
  assert.deepEqual(searchKnowledge(secondIndex, '共同术语').map(({ id }) => id), ['right-text'])
  assert.deepEqual(comparisonObjects(view, ['left-a', 'right-a']).map(({ node }) => node?.id), ['left-a', 'right-a'])
  assert.equal(nodeAtIfAvailable(view, 'right-a')?.title, 'right 共用标题')
})

test('single lecture and cross-lecture graph scopes retain review status', () => {
  const { base, view } = createCourseCatalog(inputs(), [cross])
  const lectureFor = (id: string) => view.lectureFor(id)?.id
  assert.equal(buildGraph(scopeGraph(base, lectureFor, second.id), true, types).nodes.size, 2)
  assert.equal(buildGraph(scopeGraph(base, lectureFor, second.id), true, types).edges.length, 0)
  const scoped = scopeGraph(base, lectureFor, 'cross')
  assert.deepEqual(buildGraph(scoped, false, types).edges, [])
  assert.deepEqual(buildGraph(scoped, true, types).edges, [cross])
})

test('legacy approvals and deletions survive with independent cross-lecture edits', () => {
  const baseline = sample('left')
  const old: Relation = { id: 'old', from: 'left-a', to: 'left-b', type: 'related', status: 'proposed' }
  const previous: Relation = { ...old, id: 'deleted', type: 'comparison' }
  baseline.relations = [old, previous]
  const confirmed = appendRelationChange(baseline, [], { kind: 'write', relation: { ...old, status: 'confirmed' } })
  const removed = appendRelationChange(baseline, confirmed.updated, { kind: 'remove', id: previous.id })
  const catalog = createCourseCatalog(inputs(baseline), [cross])
  const raw = { legacy: removed.raw, course: null }
  assert.deepEqual(readCourseRelations(catalog, raw).data.relations, [{ ...old, status: 'confirmed' }, cross])
  const crossChange = changeCourseRelation(catalog, raw, { kind: 'write', relation: { ...cross, status: 'confirmed' } })
  assert.equal(crossChange.scope, 'course')
  assert.equal(crossChange.raw.legacy, raw.legacy)
  assert.equal(crossChange.data.relations.find(({ id }) => id === cross.id)?.status, 'confirmed')
  const deleteCross = changeCourseRelation(catalog, crossChange.raw, { kind: 'remove', id: cross.id })
  assert.equal(deleteCross.data.relations.some(({ id }) => id === cross.id), false)
  const firstOnly = createCourseCatalog(new Map([[firstLecture.id, baseline]]))
  assert.deepEqual(readCourseRelations(firstOnly, crossChange.raw).data.relations, [{ ...old, status: 'confirmed' }])
  const legacyEdit = changeCourseRelation(catalog, crossChange.raw, { kind: 'remove', id: old.id })
  assert.equal(legacyEdit.scope, 'legacy')
  assert.equal(legacyEdit.raw.course, crossChange.raw.course)
})

test('lecture for each pane survives restore and rejects a delayed fresh-tab scroll from another lecture', () => {
  let state = workspaceReducer(initialWorkspace(), { type: 'layout', layout: 'horizontal', cloneId: 'right' })
  state = workspaceReducer(state, { type: 'update', id: 'right', location: { lectureId: second.id } })
  state = workspaceReducer(state, { type: 'position', id: 'right', scroll: 500 })
  assert.equal(state.tabs[1].scroll, undefined)
  state = workspaceReducer(state, { type: 'position', id: 'right', lectureId: second.id, scroll: 90 })
  const restored = restoreWorkspace(JSON.stringify(state))
  assert.equal(restored.tabs[0].lectureId, undefined)
  assert.equal(restored.tabs[1].lectureId, second.id)
  assert.equal(restored.tabs[1].scroll, 90)
})

test('local publication preserves both accepted snapshots and all proposed relations', async (context) => {
  const root = new URL('../', import.meta.url)
  const read = (path: string) => readFile(new URL(path, root))
  const first = await read(lectureSnapshot(firstLecture.id))
  let secondBytes: Buffer
  try { secondBytes = await read(lectureSnapshot(second.id)) }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return context.skip('第二讲本地快照需要通过登记脚本安装')
  }
  const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
  assert.equal(sha(first), 'd53720667237272bb4cc4d53d7b3f6df08f5afedcef00f695a147edcef435d28')
  assert.equal(sha(secondBytes), '0518b53a44abff7b65899e473d16ec340485e0cf3a8fe3c83f3dfa1af64ce53e')
  const crossEdges = JSON.parse((await read(crossLectureRelations.snapshot)).toString('utf8')) as Relation[]
  const catalog = createCourseCatalog(inputs(JSON.parse(first.toString('utf8')), JSON.parse(secondBytes.toString('utf8'))), crossEdges)
  assert.equal(catalog.base.nodes.length, 157)
  assert.equal(catalog.base.blocks.length, 422)
  assert.equal(catalog.base.relations.length, 62)
  assert.ok(catalog.base.relations.every(({ status }) => status === 'proposed'))
  assert.equal(crossEdges.length, 5)
})
