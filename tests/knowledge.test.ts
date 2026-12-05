import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { importLecture01, inputPath, readLecture01Ids } from '../scripts/import-lecture-01.ts'
import type { ContentBlock, KnowledgeBase, KnowledgeNode } from '../src/content/knowledge/model.ts'
import { relationEndpoints } from '../src/content/knowledge/model.ts'
import { createKnowledgeView } from '../src/content/knowledge/repository.ts'
import { validateKnowledgeBase } from '../src/content/knowledge/validate.ts'
import type { ValidationIssue } from '../src/content/knowledge/validate.ts'

const subjectId = 'subject'
const node = (id: string, entries: KnowledgeNode['entries'] = []): KnowledgeNode =>
  ({ id, subjectId, title: id, entries, review: 'pending' })
const content = (id: string, payload: ContentBlock['payload']): ContentBlock =>
  ({ id, payload, attribution: 'course', sources: [], review: 'pending' })

function base(): KnowledgeBase {
  return {
    schemaVersion: 1, baseVersion: 'fixture-1',
    subjects: [{ id: subjectId, title: 'Fixture', rootIds: ['root'] }],
    sources: [{ id: 'slides', kind: 'ppt', title: 'Slides', pageCount: 5 }],
    nodes: [
      node('root', [{ kind: 'block', id: 'before' }, { kind: 'node', id: 'child' }, { kind: 'block', id: 'after' }]),
      node('child', [{ kind: 'block', id: 'definition' }]),
    ],
    blocks: [
      content('before', { kind: 'text', markdown: 'Leading text' }),
      content('definition', { kind: 'text', markdown: 'Original text' }),
      content('after', { kind: 'reference', target: { kind: 'block', id: 'definition' }, display: 'expandable' }),
    ],
    relations: [],
  }
}

function rejects(value: unknown, code: ValidationIssue['code']) {
  const result = validateKnowledgeBase(value)
  assert.equal(result.ok, false)
  if (!result.ok) assert.ok(result.issues.some((issue) => issue.code === code), JSON.stringify(result.issues))
}

test('ordered node and block entries resolve before and after a child', () => {
  const data = base()
  const view = createKnowledgeView(JSON.parse(JSON.stringify(data)))
  const root = view.resolveEntry({ kind: 'node', id: 'root' })
  assert.equal(root?.kind, 'node')
  assert.deepEqual(root.value.entries.map(({ id }) => id), ['before', 'child', 'after'])
  assert.deepEqual(view.getOwner('root'), { id: subjectId, kind: 'subject' })
  assert.deepEqual(view.getOwner('definition'), { id: 'child', kind: 'node' })
})

test('reference follows the stable ID after a move and replacement of the effective snapshot', () => {
  const data = base()
  const before = createKnowledgeView(structuredClone(data)).resolveReference('after')
  data.nodes[1].entries.pop()
  data.nodes[1].title = 'Renamed'
  data.nodes[0].entries.unshift({ kind: 'block', id: 'definition' })
  data.blocks[1].payload = { kind: 'text', markdown: 'Edited text' }
  const view = createKnowledgeView(data)
  assert.deepEqual(before?.kind === 'block' && before.value.payload, { kind: 'text', markdown: 'Original text' })
  assert.deepEqual(view.resolveReference('after'), { kind: 'block', value: data.blocks[1] })
  assert.equal(view.getOwner('definition')?.id, 'root')
})

test('accepts 12,000 levels of structure without recursive validator calls', () => {
  const data = base()
  data.nodes = Array.from({ length: 12000 }, (_, index) =>
    node(`n${index}`, index === 11999 ? [] : [{ kind: 'node', id: `n${index + 1}` }]))
  data.subjects[0].rootIds = ['n0']
  data.blocks = []
  assert.equal(validateKnowledgeBase(data).ok, true)
})

test('rejects an unsupported schema, malformed payloads and globally duplicate IDs', () => {
  rejects({ ...base(), schemaVersion: 2 }, 'unsupported-version')
  const data = base()
  rejects({ ...data, blocks: [{ ...data.blocks[0], payload: { kind: 'table', headers: ['A', 'B'], rows: [['A']] } }] }, 'invalid-shape')
  data.sources[0].id = 'child'
  rejects(data, 'duplicate-id')
})

test('rejects unowned or multiply owned entries, node cycles and subjects crossing the tree boundary', () => {
  const orphan = base()
  orphan.nodes[0].entries.pop()
  rejects(orphan, 'invalid-hierarchy')
  const duplicate = base()
  duplicate.subjects[0].rootIds.push('child')
  rejects(duplicate, 'invalid-hierarchy')
  const cycle = base()
  cycle.nodes[1].entries.push({ kind: 'node', id: 'root' })
  rejects(cycle, 'structure-cycle')
  const foreign = base()
  foreign.subjects.push({ id: 'another-subject', title: 'Another', rootIds: [] })
  foreign.nodes[1].subjectId = 'another-subject'
  rejects(foreign, 'invalid-hierarchy')
})

test('validates actual kinds, reference targets, relation endpoints and source page bounds', () => {
  const data = base()
  data.nodes[0].entries[1].kind = 'block'
  data.blocks[2].payload = { kind: 'reference', target: { kind: 'node', id: 'definition' }, display: 'link' }
  data.blocks[1].sources = [{ sourceId: 'slides', pages: [1, 6] }, { sourceId: 'unavailable' }]
  data.relations.push({ id: 'r1', from: 'root', to: 'definition', type: 'basis', status: 'proposed' })
  const result = validateKnowledgeBase(data)
  assert.equal(result.ok, false)
  if (!result.ok) {
    assert.deepEqual(result.issues.filter(({ code }) => code === 'dangling-reference').map(({ path }) => path), [
      'root.entries[1]', 'definition.sources[1]', 'after.payload.target', 'r1.to',
    ])
    assert.ok(result.issues.some(({ code }) => code === 'invalid-pages'))
  }
})

test('reports recursive references through a block or a containing node', () => {
  const direct = base()
  direct.blocks[1].payload = { kind: 'reference', target: { kind: 'block', id: 'after' }, display: 'expandable' }
  rejects(direct, 'reference-cycle')
  const indirect = base()
  indirect.blocks[2].payload = { kind: 'reference', target: { kind: 'node', id: 'root' }, display: 'expandable' }
  rejects(indirect, 'reference-cycle')
})

test('normalizes symmetric relations and accepts directed relations across subjects', () => {
  const data = base()
  data.nodes.push({ ...node('foreign'), subjectId: 'other' })
  data.subjects.push({ id: 'other', title: 'Another subject', rootIds: ['foreign'] })
  const [from, to] = relationEndpoints('related', 'root', 'child')
  assert.deepEqual([from, to], ['child', 'root'])
  data.relations.push(
    { id: 'r1', from, to, type: 'related', status: 'confirmed' },
    { id: 'r2', from: 'root', to: 'foreign', type: 'prerequisite', status: 'proposed' },
  )
  assert.equal(validateKnowledgeBase(data).ok, true)
  data.relations.push({ id: 'r3', from: to, to: from, type: 'related', status: 'proposed' })
  rejects(data, 'invalid-relation')
})

const source = () => readFile(process.env.LGMM_TEST_DRAFT ?? inputPath)

test('pinned draft imports deterministically and its occupied lines, appendices and 61 pages are covered', async () => {
  const [draft, ids] = await Promise.all([source(), readLecture01Ids()])
  const actual = importLecture01(draft, ids)
  const { database, audit } = actual
  const lines = draft.toString('utf8').split(/\r?\n/)
  assert.deepEqual(importLecture01(draft, ids), actual)
  assert.equal(validateKnowledgeBase(JSON.parse(JSON.stringify(database))).ok, true)
  assert.deepEqual(audit.coverage, { nonblankLines: lines.filter((line) => line.trim()).length, unmappedLines: [] })
  assert.deepEqual(audit.appendix.coverage.flatMap(({ pages }) => pages), Array.from({ length: 61 }, (_, i) => i + 1))
  assert.deepEqual(audit.appendix.sections.map((section) => section.split('\n')[0]), [lines[525], lines[566], lines[576]])
  assert.deepEqual(database.subjects[0].rootIds, [ids.intro, ids.general])
  assert.deepEqual(database.sources.find(({ kind }) => kind === 'ppt')?.pageCount, 61)
  assert.ok(database.nodes.every(({ review, title }) => review === 'pending' && !title.includes('附录')))
  assert.ok(database.blocks.every(({ review }) => review !== 'reviewed'))
  const blocks = new Map(database.blocks.map((block) => [block.id, block]))
  for (const { id, span } of audit.evidence) {
    const payload = blocks.get(id)?.payload
    if (!payload || !('markdown' in payload)) continue
    const [first, last] = typeof span === 'number' ? [span, span] : span
    assert.equal(payload.markdown, lines.slice(first - 1, last).join('\n'))
  }
  assert.throws(() => importLecture01(Buffer.concat([draft, Buffer.from('\n')]), ids), /校验值已变化/)
})

test('cases, concepts, diagrams and regulations retain their roles, pages and order', async () => {
  const { database } = importLecture01(await source(), await readLecture01Ids())
  const ids = await readLecture01Ids()
  const nodes = new Map(database.nodes.map((item) => [item.id, item]))
  const blocks = new Map(database.blocks.map((item) => [item.id, item]))
  const block = (key: string) => {
    const item = blocks.get(ids[key])
    assert.ok(item, key)
    return item
  }
  assert.deepEqual(nodes.get(ids.aviation)?.entries.map(({ id }) => id), [
    ids['aviation-background'], ids['aviation-judgment'], ids['aviation-reasoning'], ids['aviation-limitation'], ids['aviation-editor-note'],
  ])
  assert.ok(['original', 'constitutionalism', 'branch', 'fundamental'].every((key) => nodes.has(ids[key])))
  assert.equal(block('concept-self-check').payload.kind, 'question')
  assert.equal(block('concept-table').attribution, 'editorial')
  const table = block('amendment-table').payload
  assert.ok(table.kind === 'table')
  assert.deepEqual(table.rows.map(([country]) => country), ['中国', '美国', '日本'])
  assert.equal(block('radbruch-formula').payload.kind, 'formula')
  const outline = block('constitution-outline').payload
  assert.ok(outline.kind === 'list')
  assert.equal(outline.items[3].children?.length, 8)
  assert.equal(block('japan-news').payload.kind, 'currentAffairs')
  assert.equal(block('japan-news').review, 'needsVerification')
  assert.deepEqual(block('japan-news').sources.find(({ pages }) => pages)?.pages, [50])
  assert.equal(block('textbook-propositions').attribution, 'textbook')
  assert.equal(block('dual-basis-propositions').attribution, 'course')
  assert.equal(database.blocks.filter(({ payload }) => payload.kind === 'diagram').length, 4)
})

test('preamble and concept references resolve, while missing and ambiguous relation proposals stay in audit', async () => {
  const ids = await readLecture01Ids()
  const { database, audit } = importLecture01(await source(), ids)
  const view = createKnowledgeView(database)
  const references = database.blocks.filter(({ payload }) => payload.kind === 'reference')
  assert.ok(references.every(({ id }) => view.resolveReference(id)))
  assert.equal(view.resolveReference(ids['preamble-state-reference'])?.value.id, ids.preamble)
  assert.equal(view.resolveReference(ids['preamble-system-reference'])?.value.id, ids.preamble)
  assert.ok(database.relations.every(({ status }) => status === 'proposed'))
  assert.equal(database.relations.filter(({ type, from, to }) =>
    type === 'comparison' && [from, to].every((id) => [ids.original, ids.constitutionalism, ids.branch, ids.fundamental].includes(id))).length, 6)
  assert.ok(audit.pendingRelations.some(({ reason, target }) => reason === 'missing-target' && target.includes('刑法学')))
  assert.ok(audit.pendingRelations.some(({ reason, candidate }) => reason === 'block-endpoint' && candidate?.kind === 'block'))
  assert.ok(audit.relationSuggestions.every(({ line, relations }) => relations.length || audit.pendingRelations.some((item) => item.line === line)))
})
