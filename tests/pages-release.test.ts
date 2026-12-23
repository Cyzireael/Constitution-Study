import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { verifyPublicKnowledge } from '../scripts/production-knowledge.ts'
import { batchLectureRelations, constitutionReadingLectures, crossLectureRelations, ethicsReviewLecture, firstLecture, lectureSnapshot } from '../src/content/knowledge/course-registry.ts'
import { buildSearchIndex, searchKnowledge } from '../src/content/knowledge/search.ts'
import { createCourseCatalog } from '../src/content/knowledge/course-catalog.ts'
import { createReleaseView } from '../src/content/knowledge/release-view.ts'
import { restoreReleaseBook } from '../src/content/knowledge/release-compat.ts'
import { commitStructure, parseStructureBook, replayBook, saveBookBody } from '../src/content/knowledge/structure-book.ts'
import { canonicalBody, unitBody } from '../src/content/knowledge/personal-overlay.ts'

const sha = async (value: string) => createHash('sha256').update(value).digest('hex')
const json = async (path:string) => JSON.parse(await readFile(path,'utf8'))
const roots = (catalog: ReturnType<typeof createCourseCatalog>) => new Map([...catalog.lectures].map(([id,lecture]) =>
  [id,{roots:lecture.roots,subjectId:lecture.lecture.subjectId}]))

test('public artifacts preserve all twelve inputs, proposals and valid references', async () => {
  const {catalog,manifest} = await verifyPublicKnowledge()
  const publicView = createReleaseView(catalog.base,catalog.view,new Set(manifest.hidden))
  assert.equal([...catalog.lectures.values()].filter(({ lecture })=>lecture.courseId===firstLecture.courseId).length,10)
  assert.equal(Object.keys(manifest.files).length,13)
  assert.equal(catalog.base.relations.length,138)
  assert.equal(publicView.base.nodes.filter(({subjectId})=>subjectId===firstLecture.subjectId).length,427)
  assert.ok(catalog.base.relations.every(edge=>edge.status==='proposed' && !edge.sources))
  assert.ok(publicView.base.blocks.filter(block=>block.payload.kind==='reference').every(block=>publicView.view.resolveReference(block.id)))
})

test('published ethics revision is searchable, retains reading structure and stays outside the graph', async () => {
  const {catalog,manifest} = await verifyPublicKnowledge()
  const {base,roots:sectionRoots} = catalog.lectures.get(ethicsReviewLecture.id)!
  const titles = new Map(base.nodes.map(node=>[node.id,node.title]))
  assert.equal(sectionRoots.length,8)
  assert.equal(titles.get(sectionRoots[5]),'六、凯奇莱案：案例分析重点')
  assert.equal(titles.get(sectionRoots[6]),'七、最后一页冲刺背诵区')
  assert.equal(base.nodes.find(node=>node.id===sectionRoots[6])?.entries.filter(entry=>entry.kind==='node').length,5)
  assert.deepEqual(base.blocks.flatMap(({payload})=>payload.kind==='table'?[payload.rows.length]:[]),[6,3,8,4])
  assert.equal(base.relations.length,0)
  assert.ok(base.nodes.every(node=>node.graphVisible===false && node.subjectId===ethicsReviewLecture.subjectId && node.sources?.length))
  const index = buildSearchIndex(catalog.base)
  for (const query of ['凯奇莱案','王见刚','现行法条号提示','第41条','涉嫌犯罪线索已移交公安机关立案侦查','重点第32—40页']) {
    assert.ok(searchKnowledge(index,query).some(hit=>catalog.view.lectureFor(hit.id)?.id===ethicsReviewLecture.id),query)
  }
  const unit = base.nodes.find(node=>node.title==='1. 司法的概念')!
  const previous = unitBody(catalog.base,unit.id)!
  const change = saveBookBody(catalog.base,roots(catalog),parseStructureBook(null),manifest.foundation,unit.id,previous,
    {...previous,blocks:previous.blocks.map(block=>({...block,payload:{kind:'text',markdown:'本地正文修改'}}))},'2026-12-07',false)
  const restored = await restoreReleaseBook(catalog.base,change,manifest,sha)
  const replay = replayBook(catalog.base,roots(catalog),restored,manifest.foundation)
  assert.equal(replay.bodyConflicts.size,0)
  assert.deepEqual(unitBody(replay.data,unit.id)?.blocks[0].sources,previous.blocks[0].sources)
})

test('a legacy journal can replay a cleaned source block together with a structure transaction', async context => {
  let snapshots: Map<string,unknown>
  try {
    snapshots = new Map(await Promise.all(constitutionReadingLectures.map(async ({id})=>[id,await json(lectureSnapshot(id))] as const)))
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

test('review text keeps lecture distinctions and omits editorial caveats', async () => {
  const {catalog,manifest} = await verifyPublicKnowledge()
  const {base} = createReleaseView(catalog.base,catalog.view,new Set(manifest.hidden))
  const text = JSON.stringify(base.blocks.map(block => block.payload))
  assert.doesNotMatch(JSON.stringify([base.nodes,base.blocks]),/课件/)
  assert.doesNotMatch(text,/尚无确切结论|不擅自补写|正式引用时应|不能据此推断|课件未给出|已被法院判决有罪/)
  assert.match(text,/宪法惯例是否属于法律、能否作为合宪性审查依据/)
  assert.match(text,/不成文宪法并非完全没有成文文件/)
  assert.match(text,/涉嫌犯罪线索已移交公安机关/)
})

test('previous public wording can change without replacing personal text or source references', async () => {
  const {catalog,manifest} = await verifyPublicKnowledge()
  const base = structuredClone(catalog.base)
  const block = base.blocks.find(b => b.sources.length && b.payload.kind==='text' && !manifest.hidden.includes(b.id))!
  const owner = base.nodes.find(n => n.entries.some(entry => entry.id===block.id))!
  block.payload = {kind:'text',markdown:'旧版正文'}
  const previous = unitBody(base,owner.id)!
  const draft = structuredClone(previous)
  draft.blocks.find(b=>b.id===block.id)!.payload = {kind:'text',markdown:'个人笔记'}
  const book = saveBookBody(base,roots(catalog),parseStructureBook(null),manifest.foundation,
    owner.id,previous,draft,'2026-12-13',false)
  const release = {...manifest,previousPayloads:{[block.id]:await sha(canonicalBody(block.payload))}}
  const restored = await restoreReleaseBook(catalog.base,book,release,sha)
  const replay = replayBook(catalog.base,roots(catalog),restored,manifest.foundation)
  assert.equal(replay.bodyConflicts.size,0)
  assert.deepEqual(unitBody(replay.data,owner.id),draft)
  assert.deepEqual(book.initial.units[0].expectedBase,previous)
})
