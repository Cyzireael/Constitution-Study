import type { CourseView } from './course-catalog.ts'
import type { BlockPayload, Entry, ID, KnowledgeBase, ListItem } from './model.ts'

const processNode = /^(?:(?:第[一二三四五六七八九十]+部分|[一二三四五六七八九十]+、)\s*)?(?:整理说明|来源标记|本讲整理状态|当前整理状态|待核验(?:与待补充)?事项|原始(?:课件)?页码覆盖(?:索引|表)|仍需保留待核验的事项|核验范围说明|修订摘要)$/
const displayTitles = new Map([
  ['eee0fd56-be0b-4285-ba42-469a19f857c1','宪法的分类和渊源'],
  ['ed08c07f-74e9-443d-b2d3-a26d741481e9','案例与制度补充'],
  ['3ae0400e-0205-4cd3-a499-2786ed961c01','2.5 选择题'],
  ['022e432e-be78-4b18-9fa0-70c5b7d5e153','1.1 绘画案例'],
])
const displayTitle = (title:string) => title === '一、已作局部修订的事项' ? '案例与制度辨析' : title
const pageNumber = /\d+(?:\s*(?:[-–—]{1,3}|[、，,及与至])\s*\d+)*/
const page = '(?:原始)?(?:PPT\\s*|课件\\s*)?第\\s*' + pageNumber.source + '\\s*页'
const parentheticalPages = new RegExp('[（(]\\s*'+page+'(?:\\s*[、，,；;]\\s*'+page+')*\\s*[）)]','gi')
const inlinePages = new RegExp('[，,、]?\\s*'+page+'[：:]?','gi')
const label = /(?:\*\*)?【(?:课件[^】\n]*|教材观点|学[者说]观点(?:／[^】\n]*)?|(?:历史|案例|思想|视觉|规范)[^】\n]*材料(?:／课件内容)?|外部核验补充|核验修订|待核验|待补充|整理说明|理论限定)】(?:\*\*)?[：:]?/g
const processSentence = /(?:^|(?<=[。！？]))\s*(?:本稿(?:不|仍|只|暂|保留|统一|以)|整理稿(?:仅|不)|后续可在[^。！？]*补充后|保留为带日期的时事材料|表格旨在保存课件|修订时特别避免|课件未标注该段引文出处|后一句为图示关系的整理说明|原始视觉材料位于|图像本身的具体版本)[^。！？]*(?:[。！？]|$)/g
const processBlockIds = new Set([
  '25f38fd3-751c-49c4-a66d-67b790452909', // The source draft's plan to fill an empty section.
  '63a1b1af-583a-45c4-bc95-5b72b0b7ce76',
  '98ddc512-3f3b-4131-8f9d-0a60cd648694',
  '5caa2e36-99dc-4d96-aaf0-1b1f7b58054a',
  '244d78de-19ee-5bfb-8051-8d3106b79b24',
  '2dea313f-6ca7-4537-823c-7205cbf95b0b', // The process for recording relation suggestions.
])

const mixedNotes = new Map([
  ['以下为课件所载时间线与各方立场，不是本稿独立核实的时事结论，也不表示修宪已经完成。','以下为课件所载时间线与各方立场，不表示修宪已经完成。'],
  ['因此，本稿不再无保留地把它列为柔性宪法例子，而是标记为分类存疑，等待与课程教材或教师口径核对。','因此，将其归为柔性宪法仍有疑问。'],
  ['修订时特别避免将该案扩大解释为"韩国所有重大政策都必须全民公决"，并提示该案存在不同意见。','该案存在不同意见，不能扩大解释为“韩国所有重大政策都必须全民公决”。'],
  ['整理时应将其与正式宪法条文规定的法定职权、程序区分开','应将其与正式宪法条文规定的法定职权、程序区分开'],
  ['课件所称"403 名工党议员中 379\n人支持"未能从本次查阅的英国政府官方资料中确认，因此不作为已核实事实保留。若课程需要该数字，应另行取得党内选举原始资料。','“403 名工党议员中 379 人支持”这一票数尚无确切结论。'],
])
const editorialSentence = /(?:生效日期的课件表述待史实核对|这是课件图示的文字化转录|课件未完整展开判决的其他理由，立法时间与裁判原文待核验|后一个问句为根据图示和案例提出的整理性问题|课件没有提供该案最终判决，不补写结局|法律名称、案情和历史资料待核验|具体判决及引语待史实核验|此处沿用课件的简化叙述，具体条文内容与例外未核验|正式稿暂不保留该数字作为确定事实；如需保留，应补充原始出处|原课件使用"雅克·达维特"，本稿统一采用常见中文译名|作品具体图片版本及馆藏来源尚未核验，因此不对课件图片来源作推断|课件未标注该段引文出处，本稿保留原文并标记来源页码|原著引文及具体学说归属仍待核对|具体条文差异仍待逐条核对)[。]/g

export function learningText(value:string) {
  for(const [note, prose] of mixedNotes) value=value.replace(note,prose)
  return value
    .replace(/【整理说明：([^】]+)】/g,'$1')
    .replace(/\*\*整理说明\*\*[：:]\s*/g,'')
    .replace(label,'')
    .replace(/(?:^|[。！？\n])\s*(?:核验来源|来源|出处)[：:][^\n]*/g,(source)=>/^[。！？\n]/.test(source)?source[0]:'')
    .replace(/(?:参见|详见|参考)\s*\[[^\]\r\n]+\]\(https?:\/\/[^)\s]+\)/g,'')
    .replace(/\[(?:官方判决|决定全文|现行法全文|判决文本|杭州政府公开报道)\]\(https?:\/\/[^)\s]+\)/g,'')
    .replace(/\[([^\]\r\n]+)\]\(https?:\/\/[^)\s]+\)/g,'$1')
    .replace(parentheticalPages,'')
    .replace(inlinePages,'')
    .replace(/\bhttps?:\/\/[^\s）。，；、]+/g,'')
    .replace(/(?:^|(?<=[。！？]))\s*(?:立法时间与裁判原文待核验|历史案情与引文仍待核验|未外部核验|待核验)[。！？]?/g,'')
    .replace(processSentence,'')
    .replace(editorialSentence,'')
    .replace(/(?:参见|参考|来源)[：:]\s*(?=[。；，、]|$)/g,'')
    .replace(/^[ \t]*(?:>\s*)?[，、；：:。 \t]*$/gm,'')
    .replace(/[ \t]+([。；，、：）])/g,'$1')
    .replace(/([。！？])(?:[。；，、])+|([：:])\s*。/g,'$1$2')
    .replace(/\n{3,}/g,'\n\n')
    .trim()
}

function cleanItems(items:ListItem[]):ListItem[] {
  return items.flatMap((item)=>{
    const markdown=learningText(item.markdown)
    const children=item.children?cleanItems(item.children):[]
    return markdown?[{markdown,...(children.length?{children}:{})}]:children
  })
}
function displayPayload(payload:BlockPayload):BlockPayload|undefined {
  if ('markdown' in payload) {
    const markdown=learningText(payload.markdown)
    return markdown?{ ...payload,markdown }:undefined
  }
  switch(payload.kind) {
    case 'heading': {
      const text=learningText(payload.text)
      return text?{...payload,text}:undefined
    }
    case 'list': {
      const items=cleanItems(payload.items)
      return items.length?{...payload,items}:undefined
    }
    case 'table': return {...payload,headers:payload.headers.map(learningText),rows:payload.rows.map(row=>row.map(learningText))}
    case 'image': return {...payload,alt:learningText(payload.alt),caption:payload.caption&&learningText(payload.caption)}
    case 'reference': return {...payload,label:payload.label&&learningText(payload.label)||undefined}
  }
}

/** Presentation only. The repository, editors, and personal history retain the original entities. */
export function createLearningPresentation(official:KnowledgeBase,effective:KnowledgeBase,view:CourseView) {
  const hiddenNodes=new Set<ID>(), hiddenBlocks=new Set(processBlockIds)
  const officialNodes=new Map(official.nodes.map(node=>[node.id,node]))
  const officialBlocks=new Map(official.blocks.map(block=>[block.id,block]))
  for(const node of official.nodes) {
    if(!processNode.test(node.title)) continue
    const pending=[node]
    while(pending.length) {
      const next=pending.pop()!
      if(hiddenNodes.has(next.id)) continue
      hiddenNodes.add(next.id)
      for(const entry of next.entries) {
        if(entry.kind==='block') hiddenBlocks.add(entry.id)
        else { const child=officialNodes.get(entry.id);if(child) pending.push(child) }
      }
    }
  }
  for(const block of official.blocks) {
    const payload=block.payload
    if(!('markdown' in payload)) continue
    const text=payload.markdown
    if(/^(?:>\s*)?(?:\*\*)?(?:课程主题：|依据文件名：|(?:核验来源|来源|出处)[：:])/.test(text)
      || /^【待核验】[^。]+(?:未外部核验|待核验)[。]?$/.test(text)
      || /^【待补充】[^。]+。本稿不从一般知识补写该部分。$/.test(text)) hiddenBlocks.add(block.id)
  }
  const blocks=new Map(effective.blocks.flatMap((block)=>{
    if(hiddenBlocks.has(block.id)&&!view.isPersonalBlock?.(block.id)) return []
    const payload=officialBlocks.has(block.id)?displayPayload(block.payload):block.payload
    return payload?[[block.id,{...block,payload}] as const]:[]
  }))
  const rawNodes=new Map(effective.nodes.map(node=>[node.id,node]))
  const entries=(input:Entry[]):Entry[]=>input.flatMap((entry):Entry[]=>{
    if(entry.kind==='block') return blocks.has(entry.id)?[entry]:[]
    if(!hiddenNodes.has(entry.id)) return [entry]
    // A personal unit or note moved into a removed editorial branch remains readable.
    return entries(rawNodes.get(entry.id)?.entries??[])
  })
  const nodes=new Map(effective.nodes.filter(node=>!hiddenNodes.has(node.id)).map(node=>{
    const title=officialNodes.get(node.id)?.title===node.title
      ? displayTitles.get(node.id)??displayTitle(learningText(node.title)) : node.title
    return [node.id,{...node,title:title||node.title,entries:entries(node.entries)}] as const
  }))
  const owners=new Map<ID,ReturnType<CourseView['getOwner']>>()
  for(const subject of effective.subjects) for(const entry of entries(subject.rootIds.map(id=>({kind:'node',id})))) {
    owners.set(entry.id,{kind:'subject',id:subject.id})
  }
  for(const node of nodes.values()) for(const entry of node.entries) owners.set(entry.id,{kind:'node',id:node.id})
  const visibleView:CourseView={...view,
    resolveEntry(entry) {
      if(entry.kind==='block') {const value=owners.has(entry.id)&&blocks.get(entry.id);return value?{kind:'block',value}:undefined}
      const raw=view.resolveEntry(entry)
      const value=raw&&nodes.get(raw.value.id)
      return value&&{kind:'node',value}
    },
    getOwner(id) {return owners.get(id)??(view.resolveNodeId?.(id)?owners.get(view.resolveNodeId(id)!):undefined)},
    resolveReference(id) {
      const raw=view.resolveReference(id)
      return raw&&visibleView.resolveEntry({kind:raw.kind,id:raw.value.id})
    },
    resolveNodeId(id) {
      const resolved=view.resolveNodeId?.(id)??id
      return nodes.has(resolved)?resolved:undefined
    },
  }
  return { view:visibleView,entries,base:{...effective,nodes:[...nodes.values()],blocks:[...blocks.values()].filter(block=>owners.has(block.id))} }
}
