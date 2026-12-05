import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createCourseCatalog } from '../src/content/knowledge/course-catalog.ts'
import { lectureSnapshot, crossLectureRelations, firstLecture, registeredLectures } from '../src/content/knowledge/course-registry.ts'
import type { KnowledgeBase } from '../src/content/knowledge/model.ts'

const root = new URL('../', import.meta.url)
const preflight = new URL('temp/lecture-02-preflight/', root)
const second = registeredLectures.find(({ id }) => id === 'lecture-02')!
const expectedHash = '0518b53a44abff7b65899e473d16ec340485e0cf3a8fe3c83f3dfa1af64ce53e'
const [firstBytes, candidate, previewBytes] = await Promise.all([
  readFile(new URL(lectureSnapshot(firstLecture.id), root)),
  readFile(new URL('knowledge.json', preflight)),
  readFile(new URL('merge-preview.json', preflight), 'utf8'),
])
if (createHash('sha256').update(candidate).digest('hex') !== expectedHash) {
  throw new Error('第二讲候选快照与已校验版本不一致。')
}
const snapshots = new Map([
  [firstLecture.id, JSON.parse(firstBytes.toString('utf8')) as unknown],
  [second.id, JSON.parse(candidate.toString('utf8')) as unknown],
])
const initial = createCourseCatalog(snapshots)
const preview = JSON.parse(previewBytes) as KnowledgeBase
const existingIds = new Set(initial.base.relations.map(({ id }) => id))
const proposals = preview.relations.filter(({ id }) => !existingIds.has(id))
if (proposals.length !== 5 || proposals.some(({ status }) => status !== 'proposed')) {
  throw new Error('跨讲关系应为预检报告中的五项待审核建议。')
}
const combined = createCourseCatalog(snapshots, proposals)
const targets = [
  [new URL(lectureSnapshot(second.id), root), candidate],
  [new URL(crossLectureRelations.snapshot, root), Buffer.from(JSON.stringify(proposals, null, 2) + '\n')],
] as const

const missing = await Promise.all(targets.map(async ([path, bytes]) => {
  try {
    if (!(await readFile(path)).equals(bytes)) throw new Error(`现有快照内容不同，需先人工核对：${path.pathname}`)
    return false
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return true
  }
}))
await mkdir(new URL('.', targets[0][0]), { recursive: true })
for (const [index, [path, bytes]] of targets.entries()) {
  if (missing[index]) await writeFile(path, bytes, { flag: 'wx' })
}
console.log(`已核对两讲共 ${combined.base.nodes.length} 个节点、${combined.base.blocks.length} 个内容块、${proposals.length} 条跨讲待审核建议。`)
