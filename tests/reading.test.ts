import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createLecture01Repository } from '../src/content/knowledge/lecture01.ts'
import type { ContentBlock } from '../src/content/knowledge/model.ts'
import { isImportedBlockCaption, nodeTrail, readingDestination } from '../src/content/knowledge/reading.ts'
import { readLecture01Ids } from '../scripts/import-lecture-01.ts'

const fixture = new URL('../source-materials/lecture-01-generated/knowledge.json', import.meta.url)

test('read-only repository validates and shares the exact pilot snapshot', async () => {
  let reads = 0
  const repository = createLecture01Repository(async () => {
    reads++
    return JSON.parse(await readFile(fixture, 'utf8'))
  })
  const [data, view, ids] = await Promise.all([repository.getBase(), repository.getEffectiveView(), readLecture01Ids()])
  assert.equal(reads, 1)
  assert.equal(data.nodes.length, 38)
  assert.equal(data.blocks.length, 103)
  assert.equal(view.resolveReference(ids['preamble-state-reference'])?.value.id, ids.preamble)
  assert.equal(view.resolveReference(ids['preamble-system-reference'])?.value.id, ids.preamble)
  assert.ok(data.relations.every(({ status }) => status === 'proposed'))
})

test('invalid local snapshot is rejected and can be retried', async () => {
  let reads = 0
  const repository = createLecture01Repository(async () => ++reads === 1 ? {} : JSON.parse(await readFile(fixture, 'utf8')))
  await assert.rejects(repository.getEffectiveView(), /未通过校验/)
  assert.ok(await repository.getEffectiveView())
  assert.equal(reads, 2)
})

test('a link retains the reading scope only when its target belongs to that unit', async () => {
  const repository = createLecture01Repository(async () => JSON.parse(await readFile(fixture, 'utf8')))
  const [view, ids] = await Promise.all([repository.getEffectiveView(), readLecture01Ids()])
  const target = { kind: 'block' as const, id: ids.preamble }
  assert.deepEqual(nodeTrail(view, ids.preamble), [ids.general, ids.concepts, ids.fundamental, ids['highest-provisions']])
  assert.deepEqual(readingDestination(view, target), { target: ids.preamble, unit: undefined })
  assert.deepEqual(readingDestination(view, target, ids.fundamental), { target: ids.preamble, unit: ids.fundamental })
  assert.deepEqual(readingDestination(view, target, ids.state), { target: ids.preamble, unit: ids['highest-provisions'] })
})

test('reading omits standalone import captions while preserving similar prose and personal content', () => {
  const block: ContentBlock = { id: 'caption', attribution: 'course', review: 'pending', sources: [],
    payload: { kind: 'text', markdown: '课件列举：' } }
  assert.equal(isImportedBlockCaption(block), true)
  assert.equal(isImportedBlockCaption({ ...block, payload: { kind: 'case', markdown: '课件记载：' } }), true)
  assert.equal(isImportedBlockCaption({ ...block, attribution: 'user' }), false)
  assert.equal(isImportedBlockCaption({ ...block, payload: { kind: 'heading', level: 3, text: '定义' } }), false)
  assert.equal(isImportedBlockCaption({ ...block, payload: { kind: 'norm', markdown: '课件列举：\n宪法第 5 条。' } }), false)
})
