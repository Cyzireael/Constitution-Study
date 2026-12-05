import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createKnowledgeView } from '../src/content/knowledge/repository.ts'
import type { KnowledgeBase } from '../src/content/knowledge/model.ts'
import { boardContent, cardHeight, cardTitle, cardWidth, cardsInRect, copyBoard, edgePath, emptyHistory, exportTopicLibrary,
  groupBounds, groupCards, importTopicLibrary, moveCards, newBoard, parseTopicLibrary, pushHistory, rectBetween, removeCards,
  stepHistory, worldPoint, zoomAt, type TopicBoard, type TopicLibrary } from '../src/content/knowledge/topic-canvas.ts'

function sample(): TopicBoard {
  return { ...newBoard('first', '案例研究'), cards: [
    { kind: 'knowledge', id: 'source', nodeId: 'knowledge-id', x: -200, y: 100, text: '个人分析' },
    { kind: 'question', id: 'question', title: '我的问题', x: 100, y: 100, text: '问题正文' },
    { kind: 'conclusion', id: 'answer', title: '我的结论', x: 100, y: 330, text: '结论正文' },
  ], edges: [{ id: 'arrow', from: 'source', to: 'question', kind: 'arrow', label: '关联说明' }],
  groups: [{ id: 'group', title: '材料', cards: ['source', 'question'] }] }
}

test('canvas zoom remains anchored at the cursor and supports negative coordinates', () => {
  const initial = { x: 180, y: -90, scale: 1 }
  const cursor = { x: -25, y: 35 }
  const position = worldPoint(initial, cursor)
  const next = zoomAt(initial, cursor, 2)
  assert.deepEqual(worldPoint(next, cursor), position)
  assert.equal(zoomAt(next, cursor, .01).scale, .2)
  assert.equal(zoomAt(next, cursor, 99).scale, 3)
  assert.deepEqual(cardsInRect(sample().cards, rectBetween({ x: 350, y: 245 }, { x: -250, y: 70 })), ['source', 'question'])
})

test('group edits, linked motion and removal affect only selected canvas entities', () => {
  const initial = boardContent(sample())
  const moved = moveCards(initial, new Set(['source', 'question']), { x: -20, y: 40 })
  assert.deepEqual(moved.cards.slice(0, 2).map(({ x, y }) => [x, y]), [[-220, 140], [80, 140]])
  assert.equal(moved.cards[2], initial.cards[2])
  const grouped = groupCards(moved, 'new-group', new Set(['question', 'answer']))
  assert.deepEqual(grouped.groups.map(({ id, cards }) => [id, cards]), [['new-group', ['question', 'answer']]])
  assert.ok(groupBounds(grouped.cards)?.width)
  const deleted = removeCards(grouped, new Set(['question']))
  assert.deepEqual(deleted.cards.map(({ id }) => id), ['source', 'answer'])
  assert.deepEqual(deleted.edges, [])
  assert.deepEqual(deleted.groups, [])
})

test('undo and redo restore connections, groups and positions without changing the camera', () => {
  const before = boardContent(sample())
  const history = pushHistory(emptyHistory(), before)
  const after = removeCards(before, new Set(['source']))
  const undo = stepHistory(history, after, 'undo')!
  assert.deepEqual(undo.content, before)
  const redo = stepHistory(undo.history, before, 'redo')!
  assert.deepEqual(redo.content, after)
  assert.equal(pushHistory(undo.history, before).future.length, 0)
  assert.equal(stepHistory(emptyHistory(), before, 'undo'), undefined)
})

test('isolated topic copies remap cards, edges and groups and preserve the knowledge ID', () => {
  const original = sample()
  let counter = 0
  const copy = copyBoard(original, () => `copy-${++counter}`)
  assert.notEqual(copy.id, original.id)
  assert.notEqual(copy.cards[0].id, original.cards[0].id)
  assert.equal(copy.cards[0].kind === 'knowledge' && copy.cards[0].nodeId, 'knowledge-id')
  assert.equal(copy.edges[0].from, copy.cards[0].id)
  assert.deepEqual(copy.groups[0].cards, [copy.cards[0].id, copy.cards[1].id])
  const library: TopicLibrary = { version: 1, activeId: copy.id, boards: [original, copy] }
  assert.deepEqual(importTopicLibrary(exportTopicLibrary(library)), library)
})

test('backups reject malformed topology but preserve unresolved knowledge references and analysis', () => {
  const board = sample()
  const library: TopicLibrary = { version: 1, activeId: board.id, boards: [board] }
  assert.throws(() => importTopicLibrary('{"format":"comparison"}'))
  assert.throws(() => parseTopicLibrary({ ...library, activeId: 'missing' }))
  assert.throws(() => parseTopicLibrary({ ...library, boards: [{ ...board, edges: [{ ...board.edges[0], from: 'missing' }] }] }))
  assert.throws(() => parseTopicLibrary({ ...library, boards: [{ ...board, groups: [{ ...board.groups[0], cards: ['source', 'source'] }] }] }))
  assert.deepEqual(parseTopicLibrary(library), library)
  assert.equal(cardTitle(board.cards[0]), '知识节点不可用')
  assert.equal(board.cards[0].text, '个人分析')
})

test('knowledge titles resolve from the real snapshot, and the backup stores the ID without course text', async () => {
  const data = JSON.parse(await readFile(new URL('../source-materials/lecture-01-generated/knowledge.json', import.meta.url), 'utf8')) as KnowledgeBase
  const node = data.nodes.find((item) => item.title.endsWith('原始意义的宪法'))!
  const board = sample()
  const card = { ...board.cards[0], kind: 'knowledge' as const, nodeId: node.id }
  board.cards[0] = card
  assert.equal(cardTitle(card, createKnowledgeView(data)), node.title)
  const raw = exportTopicLibrary({ version: 1, activeId: board.id, boards: [board] })
  assert.ok(raw.includes(node.id) && !raw.includes(node.title))
  node.title = '更新后的名称'
  assert.equal(cardTitle(card, createKnowledgeView(data)), '更新后的名称')
})

test('connection endpoints align outside the source and destination card rectangles', () => {
  const [source, target] = sample().cards
  const line = edgePath(source, target, 0)
  assert.ok(line.start.x > source.x + cardWidth)
  assert.ok(line.end.x < target.x)
  assert.equal(line.start.y, source.y + cardHeight / 2)
})
