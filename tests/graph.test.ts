import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { buildGraph, graphLimit, layoutGraph, parallelEdges, projectGraph, undirected } from '../src/content/knowledge/graph.ts'
import { relationTypes, type KnowledgeBase, type Relation } from '../src/content/knowledge/model.ts'
import { appendRelationChange, applyRelationChanges, readRelationChanges } from '../src/content/knowledge/relation-overrides.ts'

const types = new Set(relationTypes)
const edge = (id: string, from: string, to: string, type: Relation['type'] = 'basis', status: Relation['status'] = 'confirmed'): Relation =>
  ({ id, from, to, type, status })

function sample(): KnowledgeBase {
  return {
    schemaVersion: 1, baseVersion: 'test', subjects: [
      { id: 'constitutional', title: '宪法学', rootIds: ['a', 'b'] }, { id: 'civil', title: '民法学', rootIds: ['c', 'd'] },
    ],
    sources: [], blocks: [], nodes: ['a', 'b', 'c', 'd'].map((id, i) =>
      ({ id, title: id, subjectId: i < 2 ? 'constitutional' : 'civil', entries: [], review: 'pending' })),
    relations: [edge('one', 'a', 'b'), edge('two', 'b', 'c', 'application'), edge('three', 'b', 'd', 'exception', 'proposed')],
  }
}

test('the real pilot has no formal edges and keeps all 43 proposed relations for explicit audit', async () => {
  const base = JSON.parse(await readFile(new URL('../source-materials/lecture-01-generated/knowledge.json', import.meta.url), 'utf8')) as KnowledgeBase
  assert.equal(buildGraph(base, false, types).edges.length, 0)
  assert.equal(buildGraph(base, true, types).edges.length, 43)
  assert.equal(base.relations.filter(({ status }) => status === 'proposed').length, 43)
})

test('local graph reveals adjacent nodes, expands by hop and collapses without editing the base', () => {
  const graph = buildGraph(sample(), false, types)
  const initial = projectGraph(graph, { center: 'a', expanded: new Set(), page: 0 })
  assert.deepEqual(initial.items.map(({ node }) => node.id), ['a', 'b'])
  const expanded = projectGraph(graph, { center: 'a', expanded: new Set(['b']), page: 0 })
  assert.deepEqual(expanded.items.map(({ node, depth }) => [node.id, depth]), [['a', 0], ['b', 1], ['c', 2]])
  const sameSubject = projectGraph(graph, { center: 'a', subject: 'constitutional', expanded: new Set(['b']), page: 0 })
  assert.deepEqual(sameSubject.items.map(({ node }) => node.id), ['a', 'b'])
  assert.equal(projectGraph(graph, { center: 'a', folded: true, expanded: new Set(['b']), page: 0 }).items.length, 1)
})

test('global filters respect subject, status and type; a cross-subject edge exists when both ends are visible', () => {
  const graph = buildGraph(sample(), true, new Set(['application']))
  const all = projectGraph(graph, { expanded: new Set(), page: 0 })
  assert.deepEqual(all.edges.map(({ id }) => id), ['two'])
  const filtered = projectGraph(graph, { subject: 'civil', expanded: new Set(), page: 0 })
  assert.deepEqual(filtered.items.map(({ node }) => node.id), ['c', 'd'])
  assert.deepEqual(filtered.edges, [])
  assert.equal(undirected('comparison'), true)
  assert.equal(undirected('application'), false)
})

test('create, confirm, edit and delete preserve the base and accept different semantics between the same endpoints', () => {
  const base = sample()
  const added = edge('new', 'c', 'b', 'comparison', 'proposed')
  const created = appendRelationChange(base, [], { kind: 'write', relation: added })
  assert.equal(created.data.relations.find(({ id }) => id === 'new')?.from, 'b')
  assert.equal(buildGraph(created.data, false, types).edges.length, 2)
  assert.deepEqual(readRelationChanges(base, created.raw), created.updated)
  const confirmed = appendRelationChange(base, created.updated, { kind: 'write', relation: { ...added, status: 'confirmed' } })
  const parallel = parallelEdges(confirmed.data.relations.filter(({ id }) => id === 'new' || id === 'two'))
  assert.notEqual(parallel[0].offset, parallel[1].offset)
  const edited = appendRelationChange(base, confirmed.updated, { kind: 'write', relation: { ...added, rationale: '复核', status: 'proposed' } })
  const deleted = appendRelationChange(base, edited.updated, { kind: 'remove', id: 'new' })
  assert.deepEqual(deleted.data.relations, base.relations)
  assert.deepEqual(deleted.data.nodes, base.nodes)
  assert.deepEqual(deleted.data.blocks, base.blocks)
  assert.throws(() => readRelationChanges({ ...base, baseVersion: 'changed' }, created.raw))
})

test('duplicate, missing-target, self-loop and globally conflicting IDs are rejected', () => {
  const base = sample()
  for (const invalid of [edge('dup', 'a', 'b'), edge('missing', 'a', 'absent'), edge('loop', 'a', 'a'), edge('a', 'a', 'c')]) {
    assert.throws(() => applyRelationChanges(base, [{ kind: 'write', relation: invalid }]))
  }
})

test('graph projection bounds rendered positions for 10,000 nodes and 29,994 edges', (context) => {
  const total = 10000
  const nodes: KnowledgeBase['nodes'] = Array.from({ length: total }, (_, i) => ({
    id: `node-${i}`, title: `节点 ${i}`, subjectId: 'constitutional', entries: [], review: 'pending',
  }))
  const relations = nodes.flatMap(({ id }, i) => [1, 2, 3].flatMap((step) =>
    i + step < total ? [edge(`rel-${i}-${step}`, id, nodes[i + step].id)] : []))
  const start = performance.now()
  const graph = buildGraph({ ...sample(), nodes, relations }, false, types)
  const global = projectGraph(graph, { expanded: new Set(), page: 100 })
  const local = projectGraph(graph, { center: nodes[0].id, expanded: new Set(nodes.map(({ id }) => id)), page: 0 })
  const layout = layoutGraph(local.items, true)
  context.diagnostic(`index + two projections + local layout: ${Math.round(performance.now() - start)} ms`)
  assert.equal(global.items.length, graphLimit)
  assert.equal(global.items[0].node.id, 'node-4800')
  assert.equal(local.items.length, graphLimit)
  assert.equal(layout.points.size, graphLimit)
  assert.equal(local.clipped, true)
  assert.equal(relations.length, 29994)
})
