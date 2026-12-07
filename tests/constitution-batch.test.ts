import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { readReadingChoice } from '../src/content/knowledge/reading-choice.ts'
import { createLearningPresentation, learningText } from '../src/content/knowledge/learning-presentation.ts'
import { createCourseCatalog } from '../src/content/knowledge/course-catalog.ts'
import { lectureSnapshot, batchLectureRelations, crossLectureRelations, constitutionReadingLectures as registeredLectures } from '../src/content/knowledge/course-registry.ts'
import { readCourseRelations } from '../src/content/knowledge/course-relations.ts'
import { appendRelationChange } from '../src/content/knowledge/relation-overrides.ts'
import type { KnowledgeBase, Relation } from '../src/content/knowledge/model.ts'

const root = new URL('../', import.meta.url)
const bytes = (path: string) => readFile(new URL(path,root))
const json = async (path: string) => JSON.parse((await bytes(path)).toString('utf8'))
const sha = (value: Buffer) => createHash('sha256').update(value).digest('hex')

test('constitution registers all ten canonical lecture URLs without changing the first two', () => {
  assert.equal(registeredLectures.length,10)
  assert.equal(new Set(registeredLectures.map(({id})=>id)).size,10)
  assert.equal(new Set(registeredLectures.map(({path})=>path)).size,10)
  assert.equal(registeredLectures[0].path,'/lecture-01')
  assert.equal(registeredLectures[1].path,'/course/lecture-02')
})

test('the local ten-lecture import retains source coverage and accepts saved 2.3 graph changes', async (context) => {
  const [one,two,...batch] = registeredLectures
  const legacy = new Map<string,KnowledgeBase>([[one.id,await json(lectureSnapshot(one.id))],[two.id,await json(lectureSnapshot(two.id))]])
  let data: { passed: { lecture: string; sha256: string; snapshotSha256: string; mappedLines: number; pages: number; }[]; failures: unknown[] }
  try { data = await json('source-materials/constitution-03-10-generated/summary.json') }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return context.skip('需要先在本地登记完整八讲内容')
  }
  assert.deepEqual(data.failures,[])
  assert.equal(sha(await bytes(lectureSnapshot(one.id))),'d53720667237272bb4cc4d53d7b3f6df08f5afedcef00f695a147edcef435d28')
  assert.equal(sha(await bytes(lectureSnapshot(two.id))),'0518b53a44abff7b65899e473d16ec340485e0cf3a8fe3c83f3dfa1af64ce53e')
  const older: Relation[] = await json(crossLectureRelations.snapshot)
  const prior = createCourseCatalog(legacy,older)
  const restored = appendRelationChange(prior.base,[],{kind:'write',relation:{...older[0],status:'confirmed'}})
  const all = new Map(legacy)
  for (const lecture of batch) {
    const info = data.passed.find(item=>item.lecture===lecture.id)!
    assert.equal(sha(await bytes(lectureSnapshot(lecture.id))),info.snapshotSha256)
    const audit = await json(lectureSnapshot(lecture.id).replace('knowledge.json','audit.json'))
    const raw = await bytes('source-materials/constitution-03-10-reviewed/'+audit.file)
    assert.equal(sha(raw),info.sha256)
    const lines = raw.toString('utf8').replace(/^\uFEFF/,'').split(/\r?\n/)
    const covered = new Set<number>()
    for (const span of audit.mapping) {
      for (let line=span.start; line<=span.end; line++) { assert.ok(!covered.has(line)); covered.add(line) }
    }
    assert.equal(lines.filter(value=>value.trim()).length,info.mappedLines)
    assert.ok(lines.every((value,index)=>!value.trim()||covered.has(index+1)))
    const snapshot: KnowledgeBase = await json(lectureSnapshot(lecture.id))
    const nodes = new Map(snapshot.nodes.map(item=>[item.id,item]))
    const blocks = new Map(snapshot.blocks.map(item=>[item.id,item]))
    const compact = (value: string) => value.replace(/\s/g,'')
    for (const span of audit.mapping) {
      const source = lines.slice(span.start-1,span.end)
      if (span.kind === 'format') { assert.match(source[0],/^\s*-{3,}\s*$/); continue }
      if (span.kind === 'node') {
        assert.equal(nodes.get(span.id)?.title,source[0].replace(/^#{1,6}\s+/,''))
        continue
      }
      const payload = blocks.get(span.id)?.payload
      assert.ok(payload)
      if ('markdown' in payload) assert.equal(payload.markdown,source.join('\n'))
      if (payload.kind === 'heading') assert.equal(payload.text,source[0].replace(/^#{1,6}\s+/,''))
      if (payload.kind === 'list') {
        assert.equal(compact(payload.items[0].markdown),compact(source.join(' ').replace(/^\s*[-*+]\s+/,'')))
      }
      if (payload.kind === 'table') {
        // Wrapped cells are joined by column. Verify the same characters survive that permutation.
        const data = [payload.headers,...payload.rows].flat().join('')
        const text = source.filter(value=>!/^\s*-+(?:\s+-+)*\s*$/.test(value)).join('')
        assert.deepEqual([...compact(data)].sort(),[...compact(text)].sort())
      }
    }
    const ppt = snapshot.sources.find(item=>item.kind==='ppt')
    assert.equal(ppt?.pageCount,info.pages)
    assert.equal(ppt?.assetPath,undefined)
    assert.ok(snapshot.blocks.every(item=>item.review!=='reviewed'))
    all.set(lecture.id,snapshot)
  }
  const added: Relation[] = await json(batchLectureRelations.snapshot)
  const catalog = createCourseCatalog(all,[...older,...added])
  assert.equal(catalog.lectures.size,10)
  assert.ok(added.every(item=>item.status==='proposed'))
  const graph = readCourseRelations(catalog,{legacy:null,course:restored.raw})
  assert.equal(graph.data.relations.find(item=>item.id===older[0].id)?.status,'confirmed')
  assert.equal(graph.data.nodes.length,catalog.base.nodes.length)
  assert.notEqual(graph.data.baseVersion,prior.base.baseVersion)
})

test('legacy exercise bank keeps all 55 questions and has no dangling knowledge IDs', async () => {
  const path='src/subjects/constitution/'
  const course=await json(path+'course.json')
  const extra=await json(path+'lectures-02-07.json')
  const additional=await json(path+'lectures-02-06-additional.json')
  const active = new Set([...course.knowledgePoints,...extra.knowledgePoints,...additional.knowledgePoints].map(item=>item.id))
  const objective=await json(path+'exercises.json')
  const subjective=await json(path+'subjective-questions.json')
  assert.equal(objective.length,45)
  assert.equal(subjective.length,10)
  assert.ok([...objective,...subjective].every(q=>q.knowledgePointIds.every((id:string)=>active.has(id))))
  assert.equal(active.size,41)
})

test('learning presentation removes editorial material across all ten lectures without editing snapshots', async (context) => {
  const snapshots = new Map<string, KnowledgeBase>()
  try {
    for (const lecture of registeredLectures) snapshots.set(lecture.id, await json(lectureSnapshot(lecture.id)))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return context.skip('需要先在本地登记完整十讲内容')
  }
  const catalog = createCourseCatalog(snapshots)
  const previous = JSON.stringify(catalog.base)
  const presentation = createLearningPresentation(catalog.base, catalog.base, catalog.view)
  const nodes = new Map(presentation.base.nodes.map((node) => [node.id,node]))
  const blocks = new Map(presentation.base.blocks.map((block) => [block.id,block]))
  let count = 0
  for (const { roots, base } of catalog.lectures.values()) {
    const visible = base.nodes.filter((node) => nodes.has(node.id))
    assert.ok(visible.length > 10)
    const entries = presentation.entries(roots.map((id) => ({kind:'node',id})))
    assert.ok(entries.length)
    const stack = [...entries]
    const seen = new Set<string>()
    while (stack.length) {
      const entry = stack.pop()!
      assert.ok(!seen.has(entry.id))
      seen.add(entry.id)
      const resolved = presentation.view.resolveEntry(entry)
      assert.ok(resolved)
      if (resolved.kind === 'node') {
        count++
        assert.doesNotMatch(resolved.value.title,/整理说明|来源标记|页码覆盖|待核验事项/)
        const original = catalog.view.resolveEntry(entry)
        assert.equal(original?.kind,'node')
        if (original?.kind === 'node') assert.deepEqual(resolved.value.entries,presentation.entries(original.value.entries))
        stack.push(...resolved.value.entries)
      } else {
        const payload = resolved.value.payload
        const studyText = JSON.stringify(payload)
        assert.doesNotMatch(studyText,/整理说明|来源标记|本稿|核验来源|原始页码|\.(?:pptx?|pdf)\b/i)
        if ('markdown' in payload) assert.ok(payload.markdown.trim())
      }
    }
    assert.equal(seen.size,visible.length + base.blocks.filter((block) => blocks.has(block.id)).length)
  }
  assert.equal(count,nodes.size)
  assert.equal(JSON.stringify(catalog.base),previous)
  assert.equal(presentation.base.sources,catalog.base.sources)
  for (const { id, payload } of presentation.base.blocks) {
    if (payload.kind === 'reference') assert.ok(presentation.view.resolveReference(id))
  }

  const tracked = catalog.base.nodes.find((node) => node.title === '整理说明')!
  const study = catalog.base.blocks.find((block) => block.id === '144dd33b-04b8-4c6f-908c-c4ccb2b95466')!
  assert.equal(presentation.view.resolveEntry({kind:'node',id:tracked.id}),undefined)
  assert.match(JSON.stringify(blocks.get(study.id)?.payload),/命题预期答案应为.*B/s)
  const note = { ...study, id:'personal-demo', attribution:'user' as const, payload:{ kind:'text' as const, markdown:'信息整理和储存。' } }
  const effective = { ...catalog.base, nodes:catalog.base.nodes.map((node) => node.id===tracked.id
    ? {...node,entries:[...node.entries,{kind:'block' as const,id:note.id}]} : node),
    blocks:[...catalog.base.blocks,note] }
  const edited = createLearningPresentation(catalog.base,effective,catalog.view)
  assert.deepEqual(edited.view.resolveEntry({kind:'block',id:note.id})?.value,note)
})

test('learning text preserves legal references, subject matter and mixed quoted content', () => {
  assert.equal(learningText('【课件内容】《德国基本法》第25条（第 35 页）。'),'《德国基本法》第25条。')
  assert.equal(learningText('知情权包括信息整理和储存。'),'知情权包括信息整理和储存。')
  assert.equal(learningText('日本法院认为应保护人格尊严。来源：[资料](https://example.test)。'),'日本法院认为应保护人格尊严。')
  assert.equal(learningText('现行条文应以[国家行政法规库](https://example.test)为准。'),'现行条文应以国家行政法规库为准。')
})

test('the second lecture choice adapts the original three adjacent blocks', async () => {
  const lecture = registeredLectures[1]
  const snapshot: KnowledgeBase = await json(lectureSnapshot(lecture.id))
  const choice = snapshot.nodes.find((node) => node.title.includes('课件中的选择题'))!
  const blocks = choice.entries.flatMap(({id}) => snapshot.blocks.filter((block) => block.id === id))
  const stemIndex = blocks.findIndex(({payload}) => payload.kind === 'question')
  const [stem, options, feedback] = blocks.slice(stemIndex).map(({payload}) => payload)
  const original = JSON.stringify(blocks)
  const result = readReadingChoice(stem,options,feedback)
  assert.deepEqual(result?.options,[
    'A. 成文宪法，都是刚性宪法。','B. 不成文宪法，均属于柔性宪法。',
    'C. 刚性宪法不一定是成文宪法。','D. 柔性宪法都是不成文宪法。',
  ])
  assert.deepEqual(result?.answer,['B'])
  assert.equal(result?.explanation,feedback.kind === 'explanation' ? feedback.markdown : undefined)
  assert.equal(JSON.stringify(blocks),original)
})

test('reading choice leaves unstructured questions alone and never guesses incomplete answers', () => {
  const stem = {kind:'question',markdown:'单选题'} as const
  const list = {kind:'list',ordered:false,items:[{markdown:'A. 甲'},{markdown:'B. 乙'}]} as const
  const options = {...list,items:[...list.items]}
  const explanation = (markdown:string) => ({kind:'explanation' as const, markdown})
  assert.equal(readReadingChoice(stem),undefined)
  assert.equal(readReadingChoice(stem,{...options,items:[{markdown:'A. 甲'},{markdown:'A. 乙'}]}),undefined)
  assert.deepEqual(readReadingChoice(stem,options),{options:['A. 甲','B. 乙'],answer:[],explanation:''})
  assert.deepEqual(readReadingChoice(stem,options,explanation('只有说明。'))?.answer,[])
  assert.deepEqual(readReadingChoice(stem,options,explanation('答案：D。'))?.answer,[])
  assert.deepEqual(readReadingChoice(stem,options,explanation('答案：A、B。'))?.answer,[])
  assert.deepEqual(readReadingChoice(stem,options,explanation('**正确答案：B**'))?.answer,['B'])
})
