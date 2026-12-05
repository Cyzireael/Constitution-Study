import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { verifyPublicKnowledge } from '../scripts/production-knowledge.ts'
import { batchLectureRelations, crossLectureRelations, lectureSnapshot, registeredLectures } from '../src/content/knowledge/course-registry.ts'
import { createCourseCatalog } from '../src/content/knowledge/course-catalog.ts'
import { createReleaseView } from '../src/content/knowledge/release-view.ts'
import { restoreReleaseBook } from '../src/content/knowledge/release-compat.ts'
import { commitStructure, parseStructureBook, replayBook, saveBookBody } from '../src/content/knowledge/structure-book.ts'
import { unitBody } from '../src/content/knowledge/personal-overlay.ts'

const sha = async (value: string) => createHash('sha256').update(value).digest('hex')
const json = async (path:string) => JSON.parse(await readFile(path,'utf8'))
const roots = (catalog: ReturnType<typeof createCourseCatalog>) => new Map([...catalog.lectures].map(([id,lecture]) =>
  [id,{roots:lecture.roots,subjectId:lecture.lecture.subjectId}]))

test('public artifacts preserve all twelve inputs, proposals and valid references', async () => {
  const {catalog,manifest} = await verifyPublicKnowledge()
  const publicView = createReleaseView(catalog.base,catalog.view,new Set(manifest.hidden))
  assert.equal(catalog.lectures.size,10)
  assert.equal(Object.keys(manifest.files).length,12)
  assert.equal(catalog.base.relations.length,138)
  assert.equal(publicView.base.nodes.length,427)
  assert.ok(catalog.base.relations.every(edge=>edge.status==='proposed' && !edge.sources))
  assert.ok(publicView.base.blocks.filter(block=>block.payload.kind==='reference').every(block=>publicView.view.resolveReference(block.id)))
})

test('a legacy journal can replay a cleaned source block together with a structure transaction', async context => {
  let snapshots: Map<string,unknown>
  try {
    snapshots = new Map(await Promise.all(registeredLectures.map(async ({id})=>[id,await json(lectureSnapshot(id))] as const)))
  } catch(error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return context.skip('需要本地正式输入')
    throw error
  }
  const old = createCourseCatalog(snapshots,[...await json(crossLectureRelations.snapshot),...await json(batchLectureRelations.snapshot)])
  const {catalog,manifest} = await verifyPublicKnowledge()
  const signature = await sha(JSON.stringify(old.base))
  assert.equal(signature,manifest.foundation)
  const node = old.base.nodes.find(item => item.entries.some(entry=>entry.id==='144dd33b-04b8-4c6f-908c-c4ccb2b95466'))!
  const before = unitBody(old.base,node.id)!
  const oldBlock = before.blocks.find(block=>block.id==='144dd33b-04b8-4c6f-908c-c4ccb2b95466')!
  assert.ok(oldBlock.sources.length)
  const releasedBlock = catalog.base.blocks.find(block=>block.id===oldBlock.id)!
  assert.notDeepEqual(oldBlock.payload,releasedBlock.payload)
  const book = saveBookBody(old.base,roots(old),parseStructureBook(null),signature,node.id,before,
    {...before,blocks:before.blocks.map(block=>block.id===oldBlock.id ? {...block,payload:{kind:'explanation',markdown:'个人修订测试'}} : block)},
    '2026-12-06',false)
  const changed = commitStructure(old.base,roots(old),book,signature,{kind:'rename',id:node.id,title:'个人结构测试'},book.revision,'2026-12-06')
  const original = JSON.stringify(changed)
  const restored = await restoreReleaseBook(catalog.base,changed,manifest,sha)
  assert.equal(JSON.stringify(changed),original)
  const replay = replayBook(catalog.base,roots(catalog),restored,manifest.foundation)
  assert.equal(replay.problem,'')
  assert.equal(replay.bodyConflicts.size,0)
  assert.equal(replay.data.nodes.find(item=>item.id===node.id)?.title,'个人结构测试')
  assert.deepEqual(replay.data.blocks.find(item=>item.id===oldBlock.id)?.payload,{kind:'explanation',markdown:'个人修订测试'})
  const incompatible = {...changed,foundation:'other-foundation'}
  assert.equal(await restoreReleaseBook(catalog.base,incompatible,manifest,sha),incompatible)
  assert.notEqual(replayBook(catalog.base,roots(catalog),incompatible,signature).problem,'')
})
