import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { lectureSnapshot, batchLectureRelations, crossLectureRelations, registeredLectures } from '../src/content/knowledge/course-registry.ts'
import { relationSelections } from './constitution-03-10-relations.mjs'
import { createCourseCatalog } from '../src/content/knowledge/course-catalog.ts'
import { relationEndpoints } from '../src/content/knowledge/model.ts'
import { validateKnowledgeBase } from '../src/content/knowledge/validate.ts'

const folder = process.argv.slice(2).find(value=>!value.startsWith('--')) ?? 'source-materials/constitution-03-10-reviewed'
const output = 'temp/2.4-import'
const labels = ['三','四','五','六','七','八','九','十']
const expected = [46,52,91,48,114,51,91,116]
const hash = (value) => createHash('sha256').update(value).digest('hex')
function id(key) {
  const h = hash('lgmm:constitution:2.4:' + key)
  return [h.slice(0,8),h.slice(8,12),'5'+h.slice(13,16),'8'+h.slice(17,20),h.slice(20,32)].join('-')
}
const readJson = async (path) => JSON.parse(await readFile(path,'utf8'))
const dump = (value) => JSON.stringify(value,null,2) + '\n'
const normalize = (value) => value.replace(/\s/g,'')
const heading = /^(#{1,6})\s+(.+)$/
const separator = /^ {0,3}-{3,}\s*$/
const tableRule = /^\s{2,}-{3,}(?:[ \t]+-{3,})+\s*$/
const listItem = /^(\s*)([-*+]|\d+[.)])\s+(.+)$/
const num = /\d+(?:\s*(?:-{1,3}|[–—至])\s*\d+)?/g
const pending = /待核验|待补充|仍需核对|仍待核|未核实|未核验|未外部核验|需(?:再|进一步|逐条)?核(?:验|实|对)/
const basePaths = [1,2].map((n) => 'source-materials/lecture-0'+n+'-generated/knowledge.json')
const [first, second] = await Promise.all(basePaths.map(readJson))
const subject = first.subjects[0]

function numbers(text, limit) {
  return [...new Set([...text.matchAll(num)].flatMap(([raw]) => {
    const [start,end = start] = raw.match(/\d+/g).map(Number)
    return start > 0 && end <= limit && end >= start ? Array.from({length:end-start+1},(_,i)=>start+i) : []
  }))].sort((a,b)=>a-b)
}
function cited(text, limit) {
  return numbers([...text.matchAll(/第\s*(\d+(?:\s*(?:-{1,3}|[–—、，,至])\s*\d+)*)\s*页/g)].map((match)=>match[1]).join(' '), limit)
}
function splitColumns(line, starts) {
  const cells = starts.map(()=> '')
  let x = 0
  let c = 0
  for (const ch of line) {
    while (c + 1 < starts.length && x >= starts[c+1]) c++
    if (x >= starts[0]) cells[c] += ch
    else assert.equal(ch.trim(),'','文字超出表格左边界')
    x += /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe6f\uff01-\uff60\uffe0-\uffe6]/u.test(ch) ? 2 : 1
  }
  const values = cells.map(cell=>cell.trim())
  assert.equal(normalize(values.join('')),normalize(line),'表格字符映射不完整')
  return values
}

function compile(file, bytes, lecture, count) {
  const source = new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/\r\n/g,'\n')
  const lines = source.split('\n')
  const title = heading.exec(lines[0])?.[2]
  const place = lines.slice(1,5).join(' ').replace(/>\s*/g,'')
  const ppt = /文件名[：:]\s*(.+?\.pptx)[；;]/i.exec(place)?.[1]
  assert.ok(title && ppt && new RegExp('原始课件\\s*'+count+'\\s*页').test(place),file+' 元数据')
  const draftId = id(lecture+'/draft')
  const slideId = id(lecture+'/ppt')
  const externalId = id(lecture+'/external')
  const nodes = [], blocks = [], mapping = [], questions = [], suggestions = [], issues = [], verification = []
  const indexPages = new Set()
  const occurrences = new Map()
  const stack = []
  let part = false, numbered = false, section = 'source'
  function stable(key) {
    const n = (occurrences.get(key) ?? 0) + 1
    occurrences.set(key,n)
    return id(lecture+'/'+key+'/'+n)
  }
  function record(start,end,kind,entity) {
    mapping.push({ start:start+1,end:end+1,kind,id:entity })
  }
  const src = (sourceId,a,b,pages) => ({
    sourceId, locator:'Markdown 第 '+(a+1)+(a===b?'':'–'+(b+1))+' 行', ...(pages.length ? {pages} : {}),
  })
  function block(a,b,payload,text,attribution = 'editorial', kind = section) {
    const parent = stack.at(-1).node
    const pages = cited(text,count)
    const external = text.startsWith('【外部核验补充】')
    const review = (kind==='verification' || pending.test(text)) && kind!=='labels' ? 'needsVerification':'pending'
    const entry = { id:stable(parent.id+'/'+payload.kind+'/'+hash(text)), payload, attribution, review,
      sources:[src(draftId,a,b,[])] }
    if (external) {
      entry.sources.push(src(externalId,a,b,[]))
      if (pages.length) entry.sources.push({...src(slideId,a,b,pages),note:'核验对象所在课件页码'})
    } else if (kind==='learning' || pages.length || kind==='verification' || kind==='coverage') entry.sources.push(src(slideId,a,b,pages))
    blocks.push(entry)
    parent.entries.push({ kind:'block',id:entry.id })
    record(a,b,payload.kind,entry.id)
    if (kind==='learning' && (payload.kind === 'question' || (/[？?]/.test(text.replace(/\[[^\]]+\]\(https?:\/\/[^)]+\)/g,'')) && !external))) {
      questions.push({ nodeId:parent.id,blockId:entry.id,lines:[a+1,b+1],text, status:'candidate' })
    }
    if (kind==='relations' && /↔|→/.test(text)) suggestions.push({blockId:entry.id,line:a+1,text})
    return entry
  }
  function node(text,depth,line,visible) {
    while (stack.length && stack.at(-1).depth >= depth) stack.pop()
    const parent = stack.at(-1)?.node
    const node = { id:stable((parent?.id ?? 'root')+'/'+text),subjectId:subject.id,title:text,entries:[],
      graphVisible:visible,review:section==='verification'?'needsVerification':'pending',sources:[src(draftId,line,line,[])] }
    if (parent) parent.entries.push({kind:'node',id:node.id})
    nodes.push(node)
    stack.push({node,depth})
    record(line,line,'node',node.id)
  }
  node(title,0,0,true)

  for (let a=1; a<lines.length;) {
    const line = lines[a]
    if (!line.trim()) { a++; continue }
    const h = heading.exec(line)
    if (h) {
      const text=h[2], raw=h[1].length
      if (/^来源标记|^本讲整理状态/.test(text)) {
        section=text.startsWith('来源')?'labels':'notes'
        node(text,1,a,false)
      } else if (raw===1) {
        if (/跨知识关联/.test(text)) section='relations'
        else if (/待核验|待补充/.test(text)) section='verification'
        else if (/页码覆盖/.test(text)) section='coverage'
        else section='learning'
        if (/^第.+部分[\s　]/.test(text)) {
          part=true; numbered=false; node(text,1,a,true)
        } else if (/^\d+[.、]\s/.test(text)) {
          numbered=true; node(text,part?3:2,a,section==='learning')
        } else {
          numbered=false; node(text,section==='learning'&&part?2:1,a,section==='learning')
        }
      } else if (raw===2 || /案(?:[（(：]|$)|宗教课程案|西耶斯|施密特|美浓部达吉|芦部信喜/.test(text)) {
        const group = part?2:1
        node(text,group+(numbered?2:1)+(raw-2),a,section==='learning')
      } else {
        while (stack.at(-1).depth >= (part?2:1)+(numbered?2:1)+(raw-2)) stack.pop()
        block(a,a,{kind:'heading',text,level:raw},line)
      }
      a++
      continue
    }

    const framed = separator.test(line) && tableRule.test(lines[a+2] ?? '')
    if (framed || tableRule.test(lines[a+1] ?? '')) {
      const header = a + Number(framed)
      const rule = lines[header+1]
      const starts = [...rule.matchAll(/-{3,}/g)].map(match=>match.index)
      const headers = splitColumns(lines[header],starts)
      assert.ok(headers.every(Boolean),file+' 表头行 '+(header+1))
      let b=header+2
      const rows=[], rowLines=[]
      while (b < lines.length) {
        const value=lines[b]
        if (framed && separator.test(value)) { b++; break }
        if (!value.trim() && /^\s{2,}\S/.test(lines[b+1] ?? '')) { b++; continue }
        if (!/^\s{2,}\S/.test(value)) break
        const row=splitColumns(value,starts)
        if (!row[0] && rows.length) {
          row.forEach((cell,i)=>{ if(cell) rows.at(-1)[i] += (rows.at(-1)[i]?' ':'')+cell })
        } else { rows.push(row); rowLines.push(b+1) }
        b++
      }
      assert.ok(rows.length,file+' 空表 '+(header+1))
      const item=block(a,b-1,{kind:'table',headers,rows},lines.slice(a,b).join('\n'))
      if (section==='coverage' || section==='verification') {
        const pages=numbers(rows.map(row=>row[0]).join(' '),count)
        if (pages.length) item.sources.push(src(slideId,a,b-1,pages))
        if (section==='coverage') pages.forEach(page=>indexPages.add(page))
        else rows.forEach((row,i)=>verification.push({line:rowLines[i],blockId:item.id,text:row.join(' · ')}))
      }
      a=b
      continue
    }
    if (separator.test(line)) { record(a,a,'format'); a++; continue }
    const quote = line.startsWith('>')
    const item = listItem.exec(line)
    let b=a+1
    while (b < lines.length && lines[b].trim() && !heading.test(lines[b]) &&
      !separator.test(lines[b]) && !tableRule.test(lines[b+1]??'') &&
      (quote ? lines[b].startsWith('>') : !lines[b].startsWith('>') && !listItem.test(lines[b]))) b++
    const text=lines.slice(a,b).join('\n')
    const label = /^【([^】]+)】/.exec(text)?.[1] ?? ''
    const attribution = /外部|整理|待|视觉/.test(label)?'editorial':/规范/.test(label)?'norm':/学者|学说/.test(label)?'scholar':
      /案例/.test(label)?'case':/历史/.test(label)?'history':section==='learning'?'course':'editorial'
    const kind = quote || /引文/.test(label)?'quote':/问题|思考/.test(label) || /^\*\*(?:课件|学习|比较|讨论|复习)?问题|^\*\*待思考/.test(text)?'question':
      /视觉/.test(label)?'diagram':attribution==='norm'?'norm':attribution==='case'?'case':attribution==='scholar'?'theory':'text'
    if (item && section!=='relations' && section!=='verification' && section!=='coverage') {
      // Keep explicit starting numbers and soft-wraps in the audit record.
      block(a,b-1,{kind:'list',ordered:false,items:[{markdown:[(/^\d/.test(item[2]) ? item[2]+' ' : '')+item[3],...lines.slice(a+1,b).map(value=>value.trim())].join(' ')}]},text,attribution)
    } else {
      const entry=block(a,b-1,{kind,markdown:text},text,attribution)
      if(section==='verification') verification.push({line:a+1,blockId:entry.id,text})
    }
    a=b
  }
  const covered=new Set(mapping.flatMap(({start,end})=>Array.from({length:end-start+1},(_,i)=>start+i)))
  assert.deepEqual(lines.flatMap((value,i)=>value.trim()?[i+1]:[]).filter(line=>!covered.has(line)),[],file+' 存在遗漏')
  assert.equal(mapping.reduce((total,span)=>total+span.end-span.start+1,0),covered.size,'映射重叠')

  const blocksById=new Map(blocks.map(item=>[item.id,item]))
  const nodePages = new Map()
  for (const node of [...nodes].reverse()) {
    const pages=[...new Set(node.entries.flatMap(entry=>entry.kind==='node'?nodePages.get(entry.id)??[]:
      blocksById.get(entry.id)?.sources.find(ref=>ref.sourceId===slideId)?.pages??[]))].sort((a,b)=>a-b)
    nodePages.set(node.id,pages)
    if (pages.length) node.sources.push({ sourceId:slideId,pages })
  }
  const scopes = new Map()
  for (const node of nodes) {
    if (!node.graphVisible) continue
    const inherited = scopes.get(node.id) ?? []
    const ownIntro = []
    for (const entry of node.entries) {
      if (entry.kind === 'node') {
        scopes.set(entry.id, ownIntro.length ? [...new Set(ownIntro)] : inherited)
        continue
      }
      const item = blocksById.get(entry.id)
      const pages = item.sources.find(ref=>ref.sourceId===slideId)?.pages
      if (pages) ownIntro.push(...pages)
      else if (inherited.length && item.sources.some(ref=>ref.sourceId===slideId)) {
        item.sources.push({sourceId:slideId,pages:inherited,note:'上级知识单元标注范围；本段未单独标页'})
      }
    }
    if (!nodePages.get(node.id).length && inherited.length) {
      node.sources.push({sourceId:slideId,pages:inherited,note:'上级知识单元标注范围；本单元未单独标页'})
    }
  }
  const missing=Array.from({length:count},(_,i)=>i+1).filter(page=>!indexPages.has(page))
  if(missing.length) issues.push({ kind:'coverage-index',missing })
  const data={ schemaVersion:1,baseVersion:'constitution-'+lecture+'.1',subjects:[{...subject,rootIds:[nodes[0].id]}],
    sources:[{id:draftId,title:file,kind:'other'},{id:slideId,title:ppt,kind:'ppt',pageCount:count},
      {id:externalId,title:file+'｜外部核验补充及所列出处',kind:'other'}],nodes,blocks,relations:[] }
  return {data,audit:{file,hash:hash(bytes),lecture,count,coverage:indexPages.size,mapping,questions,suggestions,issues,verification,
    substantiveLines:lines.filter(value=>value.trim()).length}}
}

await mkdir(output,{recursive:true})
const names=await readdir(folder)
const imports=[]
const failures=[]
for (const [index, label] of labels.entries()) {
  const lecture='lecture-'+String(index+3).padStart(2,'0')
  const matches=names.filter(name=>name.startsWith('第'+label+'讲_')&&name.endsWith('.md'))
  try {
    assert.equal(matches.length,1,lecture)
    const item=compile(matches[0],await readFile(join(folder,matches[0])),lecture,expected[index])
    const result=validateKnowledgeBase(item.data)
    if (!result.ok) throw Error(JSON.stringify(result.issues))
    imports.push(item)
  } catch(error) { failures.push({lecture,message:String(error)}) }
}
const byLecture = new Map(imports.map(item=>[Number(item.audit.lecture.slice(-2)),item]))
const cross = []
const relationPairs = new Map()
for (const [number,{data,audit}] of byLecture) {
  const mappings = relationSelections[number]
  assert.equal(mappings.length,audit.suggestions.length,audit.file+' 关联条目数量')
  audit.suggestions.forEach((suggestion,i)=>{
    suggestion.relationIds=[]
    for (const [fromText,toLecture,toText,type='related'] of mappings[i]) {
      const from = data.nodes.filter(node=>node.graphVisible && node.title.includes(fromText))
      const to = byLecture.get(toLecture)?.data.nodes.filter(node=>node.graphVisible && node.title.includes(toText)) ?? []
      if (from.length!==1 || to.length!==1 || from[0].id===to[0].id) {
        audit.issues.push({kind:'relation-target',line:suggestion.line,fromText,toLecture,toText,
          matches:[from.map(node=>node.title),to.map(node=>node.title)]})
        continue
      }
      const [a,b]=relationEndpoints(type,from[0].id,to[0].id)
      const key=[type,a,b].join('/')
      const ref=data.blocks.find(block=>block.id===suggestion.blockId).sources[0]
      const present=relationPairs.get(key)
      if(present) present.sources.push(ref)
      else {
        const edge={id:id(key),from:a,to:b,type,status:'proposed',rationale:suggestion.text,sources:[ref]}
        relationPairs.set(key,edge)
        ;(number===toLecture ? data.relations : cross).push(edge)
      }
      suggestion.relationIds.push(relationPairs.get(key).id)
    }
    // Suggestions can name broad concepts or multiple examples. Keep the full source for review.
    suggestion.resolution=suggestion.relationIds.length?'mapped-pairs-review-remaining-scope':'unresolved'
  })
}

const indexFile=names.find(name=>name.startsWith('README_'))
const indexLines=indexFile?(await readFile(join(folder,indexFile),'utf8')).split(/\r?\n/):[]
const indexSection=(start,end)=>{
  const a=indexLines.findIndex(line=>line.startsWith(start))
  const b=indexLines.findIndex(line=>line.startsWith(end))
  return indexLines.slice(a+1,b).flatMap((line,i)=>line.trim()? [{line:a+i+2,text:line}]:[])
}
const auxiliary = {
  relationNotes:indexSection('## 三、','## 四、'),
  comparisonQuestions:indexSection('## 四、','## 五、').filter(row=>/^\d+\.\s/.test(row.text)),
}
const comparisonEndpoints = [
  [[3,'制宪权的概念'],[3,'宪法修改的界限']],
  [[4,'宪法解释的概念与功能'],[3,'宪法修改的含义']],
  [[6,'一切权力属于人民原则'],[6,'权力监督与制约原则']],
  [[8,'1. 形式上的平等'],[8,'2. 实质上的平等']],
  [[7,'基本权利的概念'],[7,'基本权利的基本性质']],
  [[7,'5. 比例原则']],
  [[9,'三、表达自由'],[9,'七、宗教信仰自由']],
  [[10,'2. 财产权'],[10,'二、社会经济权利']],
]
auxiliary.comparisonQuestions.forEach((item,index)=>{
  item.status='candidate'
  item.targets=(comparisonEndpoints[index]??[]).flatMap(([lecture,title])=>{
    const matches=byLecture.get(lecture)?.data.nodes.filter(node=>node.title.includes(title))??[]
    return matches.length===1?[matches[0].id]:[]
  })
})
const indexSuggestions=auxiliary.relationNotes.filter(row=>/^-\s/.test(row.text))
const existingCross=await readJson(crossLectureRelations.snapshot)
const snapshots = new Map([['lecture-01',first],['lecture-02',second],...imports.map(item=>[item.audit.lecture,item.data])])
const catalog=createCourseCatalog(snapshots,[...existingCross,...cross])
for (const {audit} of imports) {
  for (const item of audit.questions) assert.ok(catalog.view.lectureFor(item.nodeId)?.id===audit.lecture && catalog.view.lectureFor(item.blockId)?.id===audit.lecture)
}
const summary={passed:imports.map(({data,audit})=>({
  lecture:audit.lecture, nodes:data.nodes.length,blocks:data.blocks.length,tables:data.blocks.filter(item=>item.payload.kind==='table').length,
  quotes:data.blocks.filter(item=>item.payload.kind==='quote').length, questions:audit.questions.length, verification:audit.verification.length,
  issueCount:audit.issues.length, suggestions:audit.suggestions.length,
  unresolved:audit.suggestions.filter(item=>!item.relationIds.length).length, mappedLines:audit.substantiveLines,pages:audit.coverage,sha256:audit.hash,
  within:data.relations.length, snapshotSha256:hash(dump(data)),
})),failures,cross:cross.length,indexSuggestions:indexSuggestions.length,indexQuestions:auxiliary.comparisonQuestions.length,existingCross:existingCross.length,
  totals:{nodes:catalog.base.nodes.length,blocks:catalog.base.blocks.length,relations:catalog.base.relations.length}}
await writeFile(join(output,'summary.json'),dump(summary))
await writeFile(join(output,'auxiliary-audit.json'),dump(auxiliary))
await writeFile(join(output,'cross-lecture-relations.json'),dump(cross))

async function expectedFile(path,contents) {
  try { assert.equal(hash(await readFile(path)),hash(contents),path+' 已有不同文件，需人工复核') }
  catch (error) { if(error.code!=='ENOENT') throw error; return false }
  return true
}
const writes=[]
for (const {data,audit} of imports) {
  const root=join(output,audit.lecture)
  await mkdir(root,{recursive:true})
  await writeFile(join(root,'knowledge.json'),dump(data))
  await writeFile(join(root,'audit.json'),dump(audit))
  const path=lectureSnapshot(audit.lecture)
  const dir=path.slice(0,path.lastIndexOf('/'))
  writes.push([path,dump(data)],[dir+'/audit.json',dump(audit)])
}
writes.push([batchLectureRelations.snapshot,dump(cross)],
  ['source-materials/constitution-03-10-generated/auxiliary-audit.json',dump(auxiliary)],
  ['source-materials/constitution-03-10-generated/summary.json',dump(summary)])
if(process.argv.includes('--publish')) {
  const already=await Promise.all(writes.map(([path,contents])=>expectedFile(path,contents)))
  for(const [i,[path,contents]] of writes.entries()) {
    if(already[i]) continue
    await mkdir(path.slice(0,path.lastIndexOf('/')),{recursive:true})
    await writeFile(path,contents,{flag:'wx'})
  }
}
console.log(JSON.stringify(summary,null,2))
if(failures.length) process.exitCode=1
