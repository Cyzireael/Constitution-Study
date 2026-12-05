import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import type { KnowledgeBase } from '../src/content/knowledge/model.ts'
import { buildSearchIndex, searchKnowledge } from '../src/content/knowledge/search.ts'
import { initialWorkspace, restoreWorkspace, workspaceReducer } from '../src/content/knowledge/workspace.ts'

test('reading workspace restores both pane selections, direction, ratio and positions', () => {
  let state = initialWorkspace()
  state = workspaceReducer(state, { type: 'update', id: 'first', location: { at: 'chapter-one', unit: 'chapter-one', scroll: 350 } })
  state = workspaceReducer(state, { type: 'layout', layout: 'horizontal', cloneId: 'second' })
  state = workspaceReducer(state, { type: 'update', id: 'second', location: { at: 'block-two', scroll: 440 } })
  state = workspaceReducer(state, { type: 'ratio', ratio: 65 })
  state = workspaceReducer(state, { type: 'focus', side: 'right' })
  assert.deepEqual(restoreWorkspace(JSON.stringify(state)), state)
  assert.equal(state.tabs[0].at, 'chapter-one')
  assert.equal(state.tabs[1].at, 'block-two')
})

test('moving and closing tabs keeps a valid active tab in each present pane', () => {
  let state = initialWorkspace()
  state = workspaceReducer(state, { type: 'layout', layout: 'vertical', cloneId: 'split' })
  state = workspaceReducer(state, { type: 'open', tab: { id: 'new', side: 'left' } })
  state = workspaceReducer(state, { type: 'move', id: 'new' })
  assert.deepEqual(state.active, { left: 'first', right: 'new' })
  state = workspaceReducer(state, { type: 'layout', layout: 'single' })
  assert.equal(state.active.left, 'new')
  state = workspaceReducer(state, { type: 'close', id: 'new' })
  assert.ok(state.tabs.some(({ id }) => id === state.active.left))
})

test('invalid persistence falls back without poisoning the workspace', () => {
  assert.deepEqual(restoreWorkspace('{'), initialWorkspace())
  assert.deepEqual(restoreWorkspace('{"version":99}'), initialWorkspace())
  const state = restoreWorkspace('{"version":1,"tabs":[{"id":"a","side":"left","scroll":-2},{"id":"a","side":"right"}],"active":{"right":"missing"},"ratio":900,"layout":"horizontal"}')
  assert.equal(state.ratio, 75)
  assert.equal(state.layout, 'single')
  assert.equal(state.tabs.length, 1)
  assert.equal(state.active.left, 'a')
  assert.equal(state.tabs[0].scroll, undefined)
})

test('real first lecture search resolves title, norm, case and table entries', async () => {
  const data = JSON.parse(await readFile(new URL('../source-materials/lecture-01-generated/knowledge.json', import.meta.url), 'utf8')) as KnowledgeBase
  const index = buildSearchIndex(data)
  assert.equal(searchKnowledge(index, '拉德布鲁赫公式')[0].kind, 'node')
  assert.ok(searchKnowledge(index, '中国宪法 序言').some(({ kind }) => kind === 'norm'))
  assert.ok(searchKnowledge(index, '国防部').some(({ kind }) => kind === 'case'))
  assert.ok(searchKnowledge(index, '四分之三').some(({ kind }) => kind === 'table'))
  assert.deepEqual(searchKnowledge(index, '找不到的文本 ABC987654'), [])
})

test('navigation clears the previous scroll and ignores a delayed event from the old target', () => {
  let state = workspaceReducer(initialWorkspace(), { type: 'position', id: 'first', scroll: 200 })
  state = workspaceReducer(state, { type: 'update', id: 'first', location: { at: 'next' } })
  assert.equal(state.tabs[0].scroll, undefined)
  state = workspaceReducer(state, { type: 'position', id: 'first', scroll: 300 })
  assert.equal(state.tabs[0].at, 'next')
  assert.equal(state.tabs[0].scroll, undefined)
})
