import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { ethicsReviewLecture as lecture } from '../src/content/knowledge/course-registry.ts'
import { schemaVersion, type BlockPayload, type ContentBlock, type KnowledgeBase, type KnowledgeNode, type ListItem, type SourceRef } from '../src/content/knowledge/model.ts'
import { validateKnowledgeBase } from '../src/content/knowledge/validate.ts'

const sourcePath = process.argv[2]
if (!sourcePath) throw new Error('请传入《法律职业伦理_整合复习稿.md》的路径。')
const raw = await readFile(sourcePath)
const lines = new TextDecoder('utf-8', { fatal: true }).decode(raw).replace(/\r\n?/g, '\n').split('\n')
const digest = (text: string | Buffer) => createHash('sha256').update(text).digest('hex')
const id = (key: string) => 'ethics-' + digest(lecture.id + ':' + key).slice(0, 28)
const partNames = [
  '一、司法制度与司法公正', '二、法律职业与法律职业伦理', '三、律师职业伦理', '四、法官职业伦理',
  '五、检察官职业伦理：题库补充', '六、凯奇莱案：案例分析重点', '七、最后一页冲刺背诵区', '八、资料来源与页码定位',
]
const provenance = [
  { key:'review', title:'课程复习整合稿', kind:'other' },
  { key:'example', title:'资料 A（课堂例题）', kind:'other' },
  { key:'notes-1', title:'资料 B（整理稿一）', kind:'other' },
  { key:'notes-2', title:'资料 C（整理稿二）', kind:'other' },
  { key:'screenshot', title:'资料 D（课堂截图）', kind:'other' },
] as const
// Only document identifiers and the internal report title are substituted in the public copy.
const introductions = [...(lines.find(line=>line.startsWith('> 资料范围：')) ?? '').matchAll(/《[^》]+》/g)].map(match=>match[0])
const sourceNames = lines.slice(lines.indexOf(`# ${partNames[7]}`)).filter(line=>line.startsWith('|')).slice(2)
  .map(line=>line.split('|')[1].trim())
const internalReport = lines.find(line=>line.startsWith('**整理说明：**'))?.match(/《[^》]+》/)?.[0]
assert.ok(introductions.length===4 && sourceNames.length===4 && internalReport,'资料名称或内部核验说明格式有变化。')
const privateLabels = [
  [introductions[0],provenance[1].title], [sourceNames[0],provenance[1].title],
  [introductions[1],provenance[2].title], [sourceNames[1],provenance[2].title],
  [introductions[2],provenance[3].title], [sourceNames[2],provenance[3].title],
  [introductions[3],provenance[1].title], ['课堂复习要点截图',provenance[4].title],
  [`| ${sourceNames[3]} |`, `| ${provenance[4].title} |`],
  [internalReport,'内部核验资料'], ['**整理说明：**','**复习稿编排：**'],
] as const
const publicLines = lines.map(line => privateLabels.reduce((result, [from,to]) => result.replaceAll(from,to), line))
const base: KnowledgeBase = {
  schemaVersion, baseVersion: 'ethics-review-v1',
  subjects: [{ id:lecture.subjectId, title:lecture.courseTitle, rootIds:[] }],
  sources: provenance.map(({key,...source}) => ({ id:id('source:'+key),...source })),
  nodes: [], blocks: [], relations: [],
}

const heading = /^(#{1,3}) +(.+)$/
const listItem = /^( *)([-+*]|\d+\.) +(.+)$/
const divider = /^---$/
const isEmpty = (line: string) => !line.trim() || divider.test(line)
const getCells = (line: string) => line.trim().slice(1,-1).split('|').map(value => value.trim())
type Mapping = { from: number; to: number; section: string; kind: 'title' | 'node' | BlockPayload['kind']; id?: string }
const mapping: Mapping[] = []
const seenLines = new Set<number>()
const duplicateKeys = new Map<string,number>()

function record(from: number, end: number, section: string, kind: Mapping['kind'], itemId?: string) {
  for (let line = from; line < end; line++) {
    assert.ok(!seenLines.has(line), `重复导入第 ${line + 1} 行`)
    seenLines.add(line)
  }
  mapping.push({ from:from+1,to:end,section,kind,id:itemId })
}

function readList(start: number, end: number, indent: number): { next: number; ordered: boolean; items: ListItem[] } {
  const first = listItem.exec(publicLines[start])!
  const ordered = first[2].endsWith('.')
  const items: ListItem[] = []
  let next = start
  while (next < end) {
    const current = listItem.exec(publicLines[next])
    if (!current || current[1].length !== indent || current[2].endsWith('.') !== ordered) break
    if (ordered) assert.equal(Number.parseInt(current[2],10),items.length+1,`有序列表编号异常，第 ${next+1} 行`)
    const item: ListItem = { markdown:current[3] }
    items.push(item)
    next++
    const child = next < end ? listItem.exec(publicLines[next]) : null
    if (child && child[1].length > indent) {
      const nested = readList(next,end,child[1].length)
      assert.equal(nested.ordered, false, '当前嵌套列表应为无序列表')
      item.children = nested.items
      next = nested.next
    }
  }
  return { next, ordered, items }
}

function refs(section: string, from: number, end: number): SourceRef[] {
  const refs: SourceRef[] = [{ sourceId:id('source:review'), locator:`${section} · 整合稿第 ${from+1}–${end} 行` }]
  if (section === partNames[6]) refs.push(
    { sourceId:id('source:example'), pages:[39,40] },
    { sourceId:id('source:screenshot'), locator:'法官条件主观题重点' },
  )
  return refs
}

function addBlock(node: KnowledgeNode, section: string, from: number, end: number, payload: BlockPayload) {
  const key = `block:${node.id}:${digest(JSON.stringify(payload))}`
  const copy = duplicateKeys.get(key) ?? 0
  duplicateKeys.set(key,copy+1)
  const blockId = id(key + ':' + copy)
  const sourceRefs = refs(section,from,end)
  if (section === partNames[7] && payload.kind === 'table') sourceRefs.push(
    { sourceId:id('source:example'), locator:'第1—40页；重点第32—40页' },
    { sourceId:id('source:notes-1'), locator:'第1—8页' },
    { sourceId:id('source:notes-2'), locator:'第1—4页' },
    { sourceId:id('source:screenshot'), locator:'截图' },
  )
  const attribution = section.startsWith(partNames[5]) ? 'case' : payload.kind === 'norm' ? 'norm' : 'course'
  const block: ContentBlock = { id:blockId,payload,attribution,sources:sourceRefs,review:'pending' }
  base.blocks.push(block)
  node.entries.push({ kind:'block', id:block.id })
  record(from,end,section,payload.kind,block.id)
}

function addBody(node: KnowledgeNode, section: string, start: number, end: number) {
  for (let next = start; next < end;) {
    const from = next++
    const line = publicLines[from]
    if (isEmpty(line)) continue
    if (line.startsWith('|')) {
      while (next < end && publicLines[next].startsWith('|')) next++
      const [headers,markers,...rows] = publicLines.slice(from,next).map(getCells)
      assert.ok(markers?.length === headers.length && markers.every(cell=>/^:?-{3,}:?$/.test(cell)) && rows.every(row=>row.length===headers.length), `第 ${from+1} 行表格无效`)
      addBlock(node,section,from,next,{kind:'table',headers,rows})
    } else if (listItem.test(line)) {
      const list = readList(from,end,0)
      assert.ok(list.next > from, `第 ${from+1} 行列表缩进无效`)
      next = list.next
      // Keep the Markdown markers when a numbered list contains bullets. The list model has one shared marker type.
      const payload: BlockPayload = list.ordered && list.items.some(item=>item.children)
        ? {kind:'text',markdown:publicLines.slice(from,next).join('\n')}
        : {kind:'list',ordered:list.ordered,items:list.items}
      addBlock(node,section,from,next,payload)
    } else if (line.startsWith('>')) {
      addBlock(node,section,from,next,{kind:'quote',markdown:line})
    } else {
      const localHeading = heading.exec(line)
      if (localHeading) {
        assert.equal(localHeading[2],'复习地图',`第 ${from+1} 行未登记的正文标题`)
        addBlock(node,section,from,next,{kind:'heading',text:localHeading[2],level:2})
        continue
      }
      while (next < end && !isEmpty(publicLines[next]) && !/^[|>]/.test(publicLines[next]) && !listItem.test(publicLines[next]) && !heading.test(publicLines[next])) next++
      const markdown = publicLines.slice(from,next).join('\n')
      const kind = section.startsWith(partNames[5]) ? 'case' : /《[^》]+》[^\n。]{0,25}第[^\n。]+条/.test(section+' '+markdown) ? 'norm' : 'text'
      addBlock(node,section,from,next,{kind,markdown})
    }
  }
}

const positions = publicLines.flatMap((line, index) => {
  const match = heading.exec(line)
  return match && index > 0 && match[2] !== '复习地图' ? [{ index, level:match[1].length, title:match[2] }] : []
})
assert.equal(publicLines[0], '# 法律职业伦理｜整合复习稿')
assert.deepEqual(positions.filter(item=>item.level===1).map(item=>item.title),partNames)
record(0,1,'课程标题','title')
const stack: { node: KnowledgeNode; section: string }[] = []
for (const [position, {index,level,title}] of positions.entries()) {
  stack.length = level-1
  const parent = stack.at(-1)
  assert.ok(level === 1 || parent, `第 ${index+1} 行标题层级跳跃`)
  const section = parent ? parent.section + ' / ' + title : title
  const node: KnowledgeNode = { id:id('node:'+section),subjectId:lecture.subjectId,title,entries:[],review:'pending',graphVisible:false,sources:refs(section,index,index+1) }
  base.nodes.push(node)
  stack.push({ node,section })
  if (parent) parent.node.entries.push({kind:'node',id:node.id})
  else base.subjects[0].rootIds.push(node.id)
  if (position === 0) addBody(node,'卷首资料范围与复习地图',1,index)
  record(index,index+1,section,'node',node.id)
  addBody(node,section,index+1,positions[position+1]?.index ?? publicLines.length)
}

const checked = validateKnowledgeBase(base)
assert.ok(checked.ok, !checked.ok ? JSON.stringify(checked.issues) : '')
const byBlock = new Map(base.blocks.map(block=>[block.id,block.payload]))
const byNode = new Map(base.nodes.map(node=>[node.id,node.title]))
const covered = publicLines.flatMap((line,index)=>isEmpty(line)?[]:[index])
assert.deepEqual([...seenLines].sort((a,b)=>a-b),covered)
for (const {from,to,kind,id:itemId} of mapping) {
  const span = publicLines.slice(from-1,to)
  if (kind === 'title') continue
  if (kind === 'node') { assert.equal(byNode.get(itemId!),heading.exec(span[0])?.[2]); continue }
  const payload = byBlock.get(itemId!)!
  if ('markdown' in payload) assert.equal(payload.markdown,span.join('\n'))
  else if (payload.kind === 'heading') assert.equal(payload.text,heading.exec(span[0])?.[2])
  else if (payload.kind === 'table') assert.deepEqual([payload.headers,...payload.rows],span.filter((_,i)=>i!==1).map(getCells))
  else if (payload.kind === 'list') {
    const items = (list: ListItem[], depth = 0): [string,number][] => list.flatMap(item=>[[item.markdown,depth], ...items(item.children??[],depth+1)])
    assert.deepEqual(items(payload.items),span.map(line=>{const match=listItem.exec(line)!;return [match[3], match[1].length ? 1 : 0]}))
  }
}

const file = `pages-public/local-knowledge/${lecture.id}.json`
const bytes = JSON.stringify(base)+'\n'
const manifestPath = 'production-knowledge.json'
const manifest = JSON.parse(await readFile(manifestPath,'utf8'))
manifest.files[`${lecture.id}.json`] = digest(bytes)
await writeFile(file,bytes,'utf8')
await writeFile(manifestPath,JSON.stringify(manifest)+'\n','utf8')

const reportDir = 'temp/ethics-review'
await mkdir(reportDir,{recursive:true})
const counts = Object.fromEntries([...new Set(base.blocks.map(block=>block.payload.kind))].map(kind=>[kind,base.blocks.filter(block=>block.payload.kind===kind).length]))
const report = [
  '# 法律职业伦理课程阅读导入核验', '',
  '## 总览', '',
  `- 源文件 SHA-256：\`${digest(raw)}\``,
  `- 课程快照 SHA-256：\`${digest(bytes)}\``,
  `- 已逐行核对 ${covered.length} 行，覆盖全部非空标题与正文行。空行和 ${lines.filter(line=>divider.test(line)).length} 处分节线由目录结构承接。`,
  `- ${base.subjects[0].rootIds.length} 个一级部分，${base.nodes.length} 个知识单元，${base.blocks.length} 个正文块，${base.relations.length} 条知识关系。`,
  `- 正文块明细：${Object.entries(counts).map(([kind,count])=>kind+' '+count).join('，')}。`,
  '- 卷首资料范围与复习地图位于第一部分开头，保留八个一级目录入口。',
  '- 列表保留嵌套和顺序，四张表保留原列、原行与单元格。Markdown 强调、课堂口径和责任限定按原文保留。',
  '- 第七部分保留五个小节，并按原文登记资料 A 第 39–40 页。其他未提供精确页码的单元以标题及复习稿行号定位。',
  '- 课程复习稿中的法律文本与案例陈述按原文导入，此报告仅核验原文与入库结果。', '',
  '## 逐节映射', '', '| 原文标题路径 | 原文行 | 导入对应 |', '|---|---|---|',
  ...mapping.filter(item=>item.kind==='title'||item.kind==='node'||item.kind==='heading').map(item=>{
    const index=mapping.indexOf(item)
    const next=mapping.find((other,i)=>i>index&&(other.kind==='node'||other.kind==='heading'))
    const end=item.kind==='title'?1:Math.max(item.to,(next?.from??lines.length)-1)
    return `| ${item.section}${item.kind==='heading'?' / 复习地图':''} | ${item.from}–${end} | ${item.id?'\x60'+item.id+'\x60':'专题标题'} |`
  }), '',
  '## 重点内容核对', '',
  '- 第一部分完整保留司法与行政六项特点表，以及独立性、被动性、普遍性和终极性的限定。',
  '- 第三部分保留律师保密范围和例外、2017 年第 38 条、2026 年第 41 条，以及利益冲突三种情形表、处理步骤和不同版本规则。',
  '- 第四部分保留第 12、13、20、22、23、24 条相关内容。第 12 条的学历与学位下设三项嵌套列表。',
  '- 第五部分的题库辨析作为阅读正文保留。章节练习与主观题数据为空。',
  '- 第六部分完整保留两个案件的区分、八项时间线、八行行为与原则表、六项谨慎判断和四步答题模板。官方认定、涉嫌犯罪线索、课堂讨论及机构与个人责任分别保留。',
  '- 第七部分保留独立目录及五个下级单元。第八部分保留四条资料记录原有的页码和定位。', '',
  '## 内部来源标识替换', '',
  ...privateLabels.map(([from,to])=>`- ${from.trim()} → ${to.trim()}`), '',
  'JSON 映射记录每个标题、正文块和表格的原文行范围及稳定 ID。', '',
].join('\n')
await writeFile(`${reportDir}/完整性核验报告.md`,report,'utf8')
await writeFile(`${reportDir}/源文数据映射.json`,JSON.stringify({ sourceHash:digest(raw), snapshotHash:digest(bytes), counts, mapping },null,2)+'\n','utf8')
console.log(JSON.stringify({ nodes:base.nodes.length, blocks:base.blocks.length, roots:base.subjects[0].rootIds.length, lines:covered.length, counts },null,2))
