import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import type { KnowledgeBase } from '../src/content/knowledge/model.ts'
import { createKnowledgeView } from '../src/content/knowledge/repository.ts'
import { createLecture01Repository } from '../src/content/knowledge/lecture01.ts'
import { addObject, comparisonObjects, copyPlan, createPlan, emptyComparisons, exportComparisons, importComparisons,
  objectOptions, parseComparisons, removeObject, reorder, setAnalysis } from '../src/content/knowledge/comparison.ts'

function base(): KnowledgeBase {
  return {
    schemaVersion: 1, baseVersion: 'test',
    subjects: [{ id: 'constitution', title: '宪法学', rootIds: ['first'] }, { id: 'civil', title: '民法学', rootIds: ['second'] }],
    nodes: [
      { id: 'first', subjectId: 'constitution', title: '原始标题', entries: [{ kind: 'block', id: 'text' }], review: 'pending' },
      { id: 'second', subjectId: 'civil', title: '另一学科', entries: [], review: 'pending' },
    ],
    blocks: [{ id: 'text', payload: { kind: 'text', markdown: '基础知识正文' }, attribution: 'course', sources: [], review: 'pending' }],
    sources: [], relations: [],
  }
}

test('selects across subjects and keeps columns and user cells linked by knowledge ID', () => {
  const view = createKnowledgeView(base())
  const plan = createPlan('plan')
  const columns = addObject(addObject(plan, 'first', view), 'second', view)
  assert.deepEqual(columns.nodeIds, ['first', 'second'])
  assert.deepEqual(addObject(columns, 'missing', view), columns)
  assert.deepEqual(addObject(columns, 'first', view), columns)
  assert.equal(objectOptions(view, columns.nodeIds, '', 'civil')[0].node.id, 'second')
  const oneRow = { ...columns, dimensions: [{ id: 'meaning', title: '含义', cells: [] }] }
  const analyzed = setAnalysis(oneRow, 'meaning', 'first', '个人分析')
  const moved = { ...analyzed, nodeIds: reorder(analyzed.nodeIds, 1, -1) }
  assert.deepEqual(moved.nodeIds, ['second', 'first'])
  assert.deepEqual(moved.dimensions[0].cells, [{ nodeId: 'first', analysis: '个人分析' }])
  assert.equal(setAnalysis(moved, 'meaning', 'first', '').dimensions[0].cells.length, 0)
})

test('renamed and moved nodes resolve from refreshed base, while invalid IDs keep the plan', async () => {
  const initial = base()
  let next = initial
  const repo = createLecture01Repository(async () => next)
  const firstView = await repo.getEffectiveView()
  const plan = addObject(addObject(createPlan('plan'), 'first', firstView), 'second', firstView)
  next = structuredClone(initial)
  next.nodes[0].title = '新标题'
  next.blocks[0].payload = { kind: 'text', markdown: '更新后的正文' }
  const root = next.nodes[0]
  next.nodes.push({ id: 'chapter', subjectId: root.subjectId, title: '新章节', review: 'pending', entries: [{ kind: 'node', id: root.id }] })
  next.subjects[0].rootIds = ['chapter']
  const updated = createKnowledgeView(await repo.refreshBase())
  assert.deepEqual(comparisonObjects(updated, plan.nodeIds).map(({ node }) => node?.title), ['新标题', '另一学科'])
  assert.equal(objectOptions(updated, plan.nodeIds, '新章节', '')[0].node.id, 'first')
  assert.deepEqual(updated.resolveEntry({ kind: 'block', id: 'text' })?.value, next.blocks[0])
  next = { ...next, subjects: next.subjects.slice(0, 1), nodes: next.nodes.filter(({ id }) => id !== 'second') }
  const missing = comparisonObjects(createKnowledgeView(await repo.refreshBase()), plan.nodeIds)
  assert.deepEqual(missing[1], { id: 'second', node: undefined })
  assert.deepEqual(plan.nodeIds, ['first', 'second'])
})

test('copy, removal, row ordering and backup are independent of original notes and node IDs', () => {
  const original = {
    ...createPlan('plan', '术语复习'), nodeIds: ['first', 'second'], notes: '个人备注', conclusion: '个人结论',
    dimensions: [{ id: 'a', title: '范围', cells: [{ nodeId: 'first', analysis: '个人分析' }] },
      { id: 'b', title: '法理', cells: [] }],
  }
  const rowIds = ['copy-a', 'copy-b']
  const copy = copyPlan(original, 'copy', () => rowIds.shift()!)
  const edited = removeObject({ ...copy, dimensions: reorder(copy.dimensions, 1, -1) }, 'first')
  assert.deepEqual(edited.nodeIds, ['second'])
  assert.deepEqual(edited.dimensions.map(({ id }) => id), ['copy-b', 'copy-a'])
  assert.equal(edited.dimensions[1].cells.length, 0)
  assert.equal(original.dimensions[0].cells.length, 1)
  const state = { ...emptyComparisons(), activeId: edited.id, plans: [original, edited] }
  const raw = exportComparisons(state)
  assert.deepEqual(importComparisons(raw), state)
  assert.ok(!raw.includes('基础知识正文') && !raw.includes('更新后的正文'))
})

test('backup rejects corrupt metadata and cells with no corresponding object without removing missing references', () => {
  assert.throws(() => importComparisons('not JSON'))
  assert.throws(() => importComparisons('{"format":"another-backup","version":1}'))
  const plan = { ...createPlan('plan'), nodeIds: ['historical-node'] }
  const state = { ...emptyComparisons(), activeId: plan.id, plans: [plan] }
  assert.deepEqual(parseComparisons(state), state)
  assert.throws(() => parseComparisons({ ...state, activeId: 'other' }))
  assert.throws(() => parseComparisons({ ...state, plans: [{ ...plan, nodeIds: ['a', 'a'] }] }))
  assert.throws(() => parseComparisons({ ...state, plans: [{ ...plan, dimensions: [
    { id: 'row', title: '含义', cells: [{ nodeId: 'other', analysis: '失配' }] },
  ] }] }))
})

test('the four real concepts and two case-containing nodes resolve from the accepted snapshot', async () => {
  const directory = new URL('../source-materials/lecture-01-generated/knowledge.json', import.meta.url)
  const data = JSON.parse(await readFile(directory, 'utf8')) as KnowledgeBase
  const view = createKnowledgeView(data)
  const concepts = ['原始意义的宪法', '立宪主义意义的宪法', '部门法意义的宪法', '根本法意义的宪法']
  const ids = data.nodes.map(({ id }) => id)
  let plan = createPlan('concepts')
  for (const concept of concepts) {
    const match = objectOptions(view, ids, concept, '').find(({ node }) => node.title.endsWith(concept))
    assert.ok(match)
    plan = addObject(plan, match.node.id, view)
  }
  assert.equal(plan.nodeIds.length, 4)
  const german = data.blocks.find(({ payload }) => payload.kind === 'case' && payload.markdown.includes('航空安全法案'))
  const japanese = data.blocks.find(({ payload }) => payload.kind === 'case' && payload.markdown.includes('杀害尊亲属'))
  assert.ok(german && japanese)
  const owners = [german, japanese].map(({ id }) => view.getOwner(id)?.id ?? '')
  assert.equal(new Set(owners).size, 2)
  assert.ok(comparisonObjects(view, owners).every(({ node }) => node))
})
