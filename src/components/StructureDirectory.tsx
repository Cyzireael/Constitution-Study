import { useLanguage } from '../core/LanguageContext'
import { useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { LanguageToggle } from './LanguageToggle'
import { ArrowDownToLine, Check, ChevronDown, ChevronRight, Ellipsis, GitMerge, GripVertical, History, Move,
  Pencil, Plus, Redo2, Scissors, Star, Trash2, Undo2, X } from 'lucide-react'
import type { Catalog } from '../content/knowledge/course-catalog'
import type { Entry, ID } from '../content/knowledge/model'
import { nodeAt, nodeTrail } from '../content/knowledge/reading'
import { courseRepository } from '../content/knowledge/course-browser'
import { readCourseRelations,courseRelationsKey } from '../content/knowledge/course-relations'
import { relationOverridesKey } from '../content/knowledge/relation-overrides'
import { comparisonKey,parseComparisons } from '../content/knowledge/comparison'
import { topicKey,parseTopicLibrary } from '../content/knowledge/topic-canvas'
import type { Lecture } from '../content/knowledge/course-registry'
import { structureIndex, type Slot, type StructureAction } from '../content/knowledge/structure'
import '../styles/reading-structure.css'

type Operation = 'sibling'|'child'|'move'|'merge'|'split'|'delete'|'history'
type Input = {kind:Operation;id?:ID}
type Props = { catalog:Catalog; lecture:Lecture; roots:ID[]; active?:ID; collapsed:ReadonlySet<ID>;
  href:(id:ID)=>string; reveal:(id:ID)=>void; toggle:(id:ID)=>void }
const mime = 'application/x-lgmm-knowledge-node'
let dragging: ID | undefined
type Placement = { id:ID; mode:'before'|'inside'|'after'; slot:Slot; label:string }

const names:Record<Operation,string> = { sibling:'新增同级',child:'新增子单元',move:'移动至',merge:'合并至此单元',split:'拆分单元',delete:'删除单元',history:'结构历史' }
const icons = {sibling:Plus,child:ArrowDownToLine,move:Move,merge:GitMerge,split:Scissors,delete:Trash2,history:History}
const description:Record<StructureAction['kind'],string> = {add:'新增',rename:'重命名',move:'移动',merge:'合并',split:'拆分',delete:'删除'}

function explainError(error:unknown) {
  return error instanceof Error ? error.message : '结构修改失败，当前知识库保持原样。'
}

export function StructureDirectory({catalog,lecture,roots,active,collapsed,href,reveal,toggle}:Props) {
  const {t} = useLanguage()
  const {structure}=catalog
  const view=catalog.learning?.view??catalog.view
  const index=useMemo(()=>structure && structureIndex(catalog.base,structure.state.roots),[catalog,structure])
  const [menu,setMenu]=useState<{id?:ID;x:number;y:number;anchor:HTMLElement}>()
  const [sheet,setSheet]=useState<Input>()
  const [rename,setRename]=useState<{id:ID;text:string;revision:number}>()
  const [notice,setNotice]=useState('')
  const [drop,setDrop]=useState<Placement>()
  const [busy,setBusy]=useState(false)
  const menuRef=useRef<HTMLDivElement>(null)
  const menuButton=useRef<HTMLElement|null>(null)

  useEffect(()=>{
    if(!menu) return
    menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true})
    const clickAway=(event:PointerEvent)=>{
      if(event.target instanceof Node && !menuRef.current?.contains(event.target) && !menu.anchor.contains(event.target)) setMenu(undefined)
    }
    const escape=(event:KeyboardEvent)=>{ if(event.key==='Escape') {setMenu(undefined);menu.anchor.focus({preventScroll:true})} }
    document.addEventListener('pointerdown',clickAway)
    document.addEventListener('keydown',escape)
    return ()=>{document.removeEventListener('pointerdown',clickAway);document.removeEventListener('keydown',escape)}
  },[menu])
  useEffect(()=>{
    const finish=()=>setDrop(undefined)
    window.addEventListener('dragend',finish)
    return ()=>window.removeEventListener('dragend',finish)
  },[])

  async function commit(operation:StructureAction|'undo'|'redo', revision=structure?.revision??0) {
    setBusy(true)
    setNotice('')
    try {
      await courseRepository.changeStructure(operation,revision)
      if(typeof operation!=='string' && 'slot' in operation && operation.slot.lecture===lecture.id && operation.slot.parent) reveal(operation.slot.parent)
      setNotice(typeof operation==='string' ? (operation==='undo'?'已撤销结构操作。':'已重做结构操作。') : '已保存结构修改。')
      return {ok:true} as const
    } catch(error) {const reason=explainError(error);setNotice(reason);return {ok:false,reason} as const}
    finally{setBusy(false)}
  }

  function slotNear(id:ID, mode:Placement['mode']):Slot {
    if (mode==='inside') return {lecture:lecture.id,parent:id}
    const parent=index?.parents.get(id)
    const entries=parent?index?.nodes.get(parent)?.entries:(catalog.lectures.get(lecture.id)?.roots??[]).map(id=>({kind:'node',id}))
    return {lecture:lecture.id,parent,before:mode==='before'?id:entries?.[(entries?.findIndex((entry)=>entry.id===id)??-1)+1]?.id}
  }

  function progress(event:DragEvent<HTMLDivElement>,id:ID) {
    if(!dragging || !event.dataTransfer.types.includes(mime) || !index) return
    const row=event.currentTarget.getBoundingClientRect()
    const ratio=(event.clientY-row.top)/Math.max(1,row.height)
    const mode=ratio<.3?'before':ratio>.7?'after':'inside'
    const slot=slotNear(id,mode)
    if(dragging===id || (slot.parent && nodeTrail(view,slot.parent).includes(dragging))) {setDrop(undefined);return}
    event.preventDefault()
    event.dataTransfer.dropEffect='move'
    const depth=slot.parent?nodeTrail(view,slot.parent).length+1:1
    const parent=slot.parent?index.nodes.get(slot.parent)?.title:lecture.title+t("根目录")
    const label=(mode==='before'?t("插到前面"):mode==='after'?t("插到后面"):t("移为子单元"))+t(" · {0} · 第 {1} 层", parent, depth)
    setDrop({id,mode,slot,label})
  }

  function openMenu(event:MouseEvent<HTMLElement>, id?:ID) {
    event.preventDefault()
    const anchor=event.currentTarget
    const rect=anchor.getBoundingClientRect()
    menuButton.current=anchor
    setMenu({id,anchor,x:Math.max(8,Math.min(event.clientX||rect.right,innerWidth-186)),
      y:Math.max(8,Math.min(event.clientY||rect.top,innerHeight-365))})
  }

  function openSheet(kind:Operation,id?:ID) {setMenu(undefined);setSheet({kind,id})}
  function render(ids:ID[]): ReactNode {
    return <ul>{ids.map((id)=>{
      const node=nodeAt(view,id)
      if(!node) return null
      const children=node.entries.flatMap((entry)=>entry.kind==='node'?[entry.id]:[])
      const open=!collapsed.has(id)
      return <li key={id}>
        <div className="reading-directory-row structure-directory-row" data-drop={drop?.id===id?drop.mode:undefined}
          onContextMenu={(event)=>openMenu(event,id)} onDragOver={(event)=>progress(event,id)}
          onDragLeave={(event)=>{ if(!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDrop((item)=>item?.id===id?undefined:item) }}
          onDrop={(event)=>{
            if(drop?.id!==id) return
            event.preventDefault()
            const source=event.dataTransfer.getData(mime)
            if(source && source===dragging) void commit({kind:'move',id:source,slot:drop.slot},structure?.revision)
            setDrop(undefined);dragging=undefined
          }}>
          {children.length>0 && <button className="reading-disclosure" type="button" aria-expanded={open} aria-label={`${open?t("折叠"):t("展开")} ${node.title}`} onClick={()=>toggle(id)}>
            {open?<ChevronDown size={15}/>:<ChevronRight size={15}/>}
          </button>}
          {rename?.id===id ? <form className="structure-rename" onSubmit={async(event)=>{
            event.preventDefault()
            if((await commit({kind:'rename',id,title:rename.text},rename.revision)).ok) setRename(undefined)
          }}>
            <input aria-label={t("知识单元新标题")} autoFocus required maxLength={200} value={rename.text}
              onChange={(event)=>setRename({...rename,text:event.currentTarget.value})}
              onKeyDown={(event)=>{if(event.key==='Escape'){event.preventDefault();setRename(undefined)}}}/>
            <button type="submit" title={t("保存标题")} aria-label={t("保存标题")} disabled={busy}><Check size={14}/></button>
            <button type="button" title={t("取消重命名")} aria-label={t("取消重命名")} onClick={()=>setRename(undefined)}><X size={14}/></button>
          </form> : <Link data-directory-id={id} aria-current={active===id?'location':undefined} to={href(id)}
            onClick={()=>reveal(id)} onKeyDown={(event)=>{
              if((event.shiftKey&&event.key==='F10')||event.key==='ContextMenu'){
                event.preventDefault()
                const rect=event.currentTarget.getBoundingClientRect()
                setMenu({id,anchor:event.currentTarget,x:Math.max(8,Math.min(rect.right,innerWidth-186)),y:Math.max(8,Math.min(rect.top,innerHeight-365))})
              }
            }}>{node.title}</Link>}
          {structure && rename?.id!==id && <div className="structure-row-actions">
            <button type="button" className="structure-drag" draggable title={t("拖动知识单元")} aria-label={t("拖动或移动 {0}", node.title)}
              onClick={()=>openSheet('move',id)} onDragStart={(event)=>{
                dragging=id;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData(mime,id)
              }} onDragEnd={()=>{dragging=undefined;setDrop(undefined)}}><GripVertical size={14}/></button>
            <button type="button" title={t("更多结构操作")} aria-label={t("更多结构操作 {0}", node.title)}
              aria-expanded={menu?.id===id} onClick={(event)=>openMenu(event,id)}><Ellipsis size={15}/></button>
          </div>}
          {drop?.id===id && <span className="structure-drop-label" role="status">{drop.label}</span>}
        </div>
        {children.length>0&&open&&render(children)}
      </li>
    })}</ul>
  }
  const selected=menu?.id?nodeAt(view,menu.id):undefined
  const starred = !!selected && catalog.favorites?.some(id => nodeAt(view,id)?.id === selected.id)
  const canUndo=!!structure?.cursor
  const canRedo=!!structure&&structure.cursor<structure.history.length

  return <>
    {structure?.problem&&<p className="structure-notice" role="alert">{structure.problem}</p>}
    {!!structure?.heldBodyCount&&<p className="structure-notice" role="status">{structure.heldBodyCount} {t("份正文修改保留在待重做的步骤中。")}</p>}
    {!!notice&&<p className="structure-notice" role="status">{t(notice)}</p>}
    {roots.length?render(roots):<div className="structure-empty">
      <p>{t("此讲暂无知识单元。")}</p>
      <button type="button" title={t("新增根知识单元")} aria-label={t("新增根知识单元")} onClick={()=>openSheet('sibling')}><Plus size={17}/></button>
      <button type="button" title={t("更多结构操作")} aria-label={t("更多结构操作")} onClick={(event)=>openMenu(event)}><Ellipsis size={17}/></button>
    </div>}
    {menu&&createPortal(<div ref={menuRef} className="structure-menu" aria-label={t("知识结构操作")} role="group" style={{left:menu.x,top:menu.y}}>
      {selected&&<>
        <button type="button" onClick={()=>{
          setMenu(undefined)
          menu.anchor.focus({preventScroll:true})
          void courseRepository.setFavorite(selected.id,!starred).catch(error=>setNotice(explainError(error)))
        }}><Star fill={starred ? 'currentColor' : 'none'} aria-hidden="true"/>{starred ? t("取消收藏") : t("收藏")}</button>
        <button type="button" onClick={()=>openSheet('sibling',selected.id)}><Plus/>{t("新增同级")}</button>
        <button type="button" onClick={()=>openSheet('child',selected.id)}><ArrowDownToLine/>{t("新增子单元")}</button>
        <button type="button" onClick={()=>{setMenu(undefined);setRename({id:selected.id,text:selected.title,revision:structure?.revision??0})}}><Pencil/>{t("重命名")}</button>
        {(['move','merge','split','delete'] as const).map((kind)=>{
          const Icon=icons[kind]
          return <button key={kind} type="button" onClick={()=>openSheet(kind,selected.id)}><Icon/>{t(names[kind])}</button>
        })}
      </>}
      <button type="button" disabled={!canUndo||busy} onClick={()=>{
        if(structure?.undoHoldsBody&&!window.confirm(t("此步骤之后保存的正文会保留在待重做步骤中。撤销后这些正文暂不显示。继续吗？"))) return
        setMenu(undefined);void commit('undo')
      }}><Undo2/>{t("撤销结构操作")}</button>
      <button type="button" disabled={!canRedo||busy} onClick={()=>{setMenu(undefined);void commit('redo')}}><Redo2/>{t("重做结构操作")}</button>
      <button type="button" onClick={()=>openSheet('history',menu.id)}><History/>{t("结构历史与备份")}</button>
    </div>,document.body)}
    {sheet&&<StructureSheet key={sheet.kind+sheet.id} catalog={catalog} lecture={lecture} input={sheet}
      defaultSlot={sheet.id?slotNear(sheet.id,sheet.kind==='child'?'inside':sheet.kind==='move'?'before':'after'):{lecture:lecture.id}}
      dismiss={()=>{setSheet(undefined);menuButton.current?.focus({preventScroll:true})}} commit={commit} />}
  </>
}

type Impact = { blocks:number; nodes:string[]; references:number; relationships:number; comparisons:number; cards:number; unknown:boolean; examples:string[] }
function readImpact(catalog:Catalog,input:Input,sources:ID[],chosen:ID[],promote:boolean):Impact {
  const result:Impact={blocks:0,nodes:[],references:0,relationships:0,comparisons:0,cards:0,unknown:false,examples:[]}
  const direct=input.id?nodeAt(catalog.view,input.id):undefined
  const affected=new Set(input.kind==='merge'?sources:direct?[direct.id]:[])
  const blocks=new Set<ID>()
  for(const id of affected) {
    const node=nodeAt(catalog.view,id)
    if(!node) continue
    result.nodes.push(node.title)
    if(input.kind==='merge') {
      for(const entry of node.entries) if(entry.kind==='block') blocks.add(entry.id)
      continue
    }
    for(const entry of node.entries) {
      if(input.kind==='split'&&!chosen.includes(entry.id)) continue
      if(entry.kind==='block') blocks.add(entry.id)
      else if(input.kind==='delete'&&!promote) affected.add(entry.id)
    }
  }
  if(input.kind==='split') for(const id of chosen) {
    const child=nodeAt(catalog.view,id)
    if(child) result.nodes.push(child.title)
  }
  const hit=(id:ID)=>affected.has(id)||blocks.has(id)||affected.has(catalog.view.resolveNodeId?.(id)??'')
  result.blocks=blocks.size
  const references=catalog.base.blocks.filter((item)=>item.payload.kind==='reference'&&!blocks.has(item.id)&&hit(item.payload.target.id))
  result.references=references.length
  for(const item of references) {
    const owner=catalog.view.getOwner(item.id)
    const title=owner && nodeAt(catalog.view,owner.id)?.title
    if(item.payload.kind==='reference') result.examples.push('正文引用 · '+(title??item.id)+' → '+(nodeAt(catalog.view,item.payload.target.id)?.title??item.payload.target.id))
  }
  result.relationships=catalog.base.relations.filter((edge)=>hit(edge.from)||hit(edge.to)).length
  try {
    const graph=readCourseRelations(catalog,{legacy:localStorage.getItem(relationOverridesKey),course:localStorage.getItem(courseRelationsKey)})
    const edges=graph.data.relations.filter((edge)=>hit(edge.from)||hit(edge.to))
    result.relationships=edges.length
    for(const edge of edges) result.examples.push('图谱 · '+(nodeAt(catalog.view,edge.from)?.title??edge.from)+' → '+(nodeAt(catalog.view,edge.to)?.title??edge.to))
    const comparison=localStorage.getItem(comparisonKey)
    if(comparison) {
      const plans=parseComparisons(JSON.parse(comparison)).plans.filter((plan)=>plan.nodeIds.some(hit))
      result.comparisons=plans.length
      for(const plan of plans) result.examples.push('对比方案 · '+plan.title)
    }
    const topic=localStorage.getItem(topicKey)
    if(topic) for(const board of parseTopicLibrary(JSON.parse(topic)).boards) {
      const count=board.cards.filter((card)=>card.kind==='knowledge'&&hit(card.nodeId)).length
      result.cards+=count
      if(count) result.examples.push('专题画布 · '+board.title+' · '+count+' 张卡')
    }
  } catch { result.unknown=true }
  return result
}

type SheetProps = {catalog:Catalog;lecture:Lecture;input:Input;defaultSlot:Slot;dismiss:()=>void;
  commit:(action:StructureAction|'undo'|'redo',revision?:number)=>Promise<{ok:true}|{ok:false;reason:string}>}
function StructureSheet({catalog,lecture,input,defaultSlot,dismiss,commit}:SheetProps) {
  const {t} = useLanguage()
  const dialog=useRef<HTMLDialogElement>(null)
  const file=useRef<HTMLInputElement>(null)
  const revision=useRef(catalog.structure?.revision??0)
  const [slot,setSlot]=useState(defaultSlot)
  const [title,setTitle]=useState('')
  const [source,setSource]=useState('')
  const [sources,setSources]=useState<ID[]>([])
  const [chosen,setChosen]=useState<ID[]>([])
  const [query,setQuery]=useState('')
  const [mode,setMode]=useState<'subtree'|'promote'>('subtree')
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)
  const node=input.id?nodeAt(catalog.view,input.id):undefined
  const presentation=catalog.learning?.view??catalog.view
  const label=(id:ID)=>nodeAt(presentation,id)?.title??id
  const pickPosition=['sibling','child','move','split'].includes(input.kind)
  const needsTitle=input.kind==='sibling'||input.kind==='child'||input.kind==='split'
  const orderEntries=slot.parent?nodeAt(catalog.view,slot.parent)?.entries??[]:
    (catalog.lectures.get(slot.lecture)?.roots??[]).map((id)=>({kind:'node' as const,id}))
  const locationName=slot.parent?label(slot.parent):(catalog.lectures.get(slot.lecture)?.lecture.title??t("讲次"))+t("根目录")
  const chooseLabel=(entry:Entry,index:number)=>{
    if(entry.kind==='node') return (index+1)+t(" · 单元 · ")+label(entry.id)
    const block=presentation.resolveEntry(entry)
    const payload=block?.kind==='block'?block.value.payload:undefined
    const snippet=payload&&('markdown' in payload?payload.markdown:'text' in payload?payload.text:payload.kind)
    return (index+1)+t(" · 正文块")+(snippet?' · '+snippet.replace(/\s+/g,' ').slice(0,48):'')
  }
  const candidateNodes=(catalog.learning?.base??catalog.base).nodes.filter((item)=>item.subjectId===lecture.subjectId)
  const affected=useMemo(()=>readImpact(catalog,input,sources,chosen,mode==='promote'),[catalog,input,sources,chosen,mode])
  useEffect(()=>{dialog.current?.showModal()},[])
  function currentAction():StructureAction|undefined {
    const id=node?.id
    switch(input.kind) {
      case 'sibling':
      case 'child': return {kind:'add',id:crypto.randomUUID(),slot,title}
      case 'move': return id?{kind:'move',id,slot}:undefined
      case 'merge': return id?{kind:'merge',id,sources}:undefined
      case 'split': return id?{kind:'split',id,newId:crypto.randomUUID(),title,entries:chosen,slot}:undefined
      case 'delete': return id?{kind:'delete',id,promote:mode==='promote'}:undefined
      case 'history': return undefined
    }
  }
  function exportData() {
    try {
      const url=URL.createObjectURL(new Blob([courseRepository.exportEdits()],{type:'application/json'}))
      const link=document.createElement('a');link.href=url;link.download='lgmm-personal-knowledge.json';link.click()
      setTimeout(()=>URL.revokeObjectURL(url),1000)
    } catch(error){setMessage(explainError(error))}
  }
  async function importData(value?:File) {
    if(!value||!window.confirm(t("将此文件的个人知识修改导入当前浏览器？"))) return
    try {
      if(value.size>8*1024*1024) throw new Error(t("备份超过 8 MB。"))
      await courseRepository.importEdits(await value.text())
      setMessage('已导入。目录将显示可应用的个人修改。')
    } catch(error){setMessage(explainError(error))}
  }

  return <dialog ref={dialog} className="structure-sheet" aria-labelledby="structure-sheet-title" onCancel={(event)=>{event.preventDefault();if(!busy)dismiss()}}>
    <form onSubmit={async(event)=>{
      event.preventDefault()
      const action=currentAction()
      if(!action||busy) return
      setBusy(true)
      const result=await commit(action,revision.current)
      if(result.ok) dismiss()
      else {setBusy(false);setMessage(result.reason)}
    }}>
      <header><h2 id="structure-sheet-title">{input.kind==='history'?t("结构历史与备份"):t(names[input.kind])}</h2>
        <div className="structure-sheet-actions">
          <LanguageToggle />
          <button type="button" className="structure-icon" title={t("关闭")} aria-label={t("关闭结构操作")} disabled={busy} onClick={dismiss}><X size={18}/></button>
        </div>
      </header>
      {node&&input.kind!=='history'&&<p>{node.title}</p>}
      {needsTitle&&<label>{t("新单元标题")}<input required maxLength={200} value={title} onChange={(event)=>setTitle(event.currentTarget.value)}/></label>}
      {pickPosition&&<fieldset><legend>{t("插入位置")}</legend>
        <label>{t("讲次")}<select value={slot.lecture} onChange={(event)=>setSlot({lecture:event.currentTarget.value})}>
          {[...catalog.lectures.values()].filter((item)=>item.lecture.subjectId===lecture.subjectId).map(({lecture})=>
            <option key={lecture.id} value={lecture.id}>{lecture.title}</option>)}
        </select></label>
        <label>{t("父节点")}<select value={slot.parent??''} onChange={(event)=>setSlot({...slot,parent:event.currentTarget.value||undefined,before:undefined})}>
          <option value="">{t("讲次根目录")}</option>
          {candidateNodes.filter((item)=>catalog.view.lectureFor(item.id)?.id===slot.lecture)
            .filter((item)=>input.kind!=='move'||!nodeTrail(catalog.view,item.id).includes(input.id??''))
            .map((item)=><option key={item.id} value={item.id}>{'　'.repeat(Math.min(8,nodeTrail(catalog.view,item.id).length-1))}{item.title}</option>)}
        </select></label>
        <label>{t("混排顺序")}<select value={slot.before??''} onChange={(event)=>setSlot({...slot,before:event.currentTarget.value||undefined})}>
          {orderEntries.map((entry,index)=><option value={entry.id} key={entry.id}>{t("在")} {chooseLabel(entry,index)} {t("前")}</option>)}
          <option value="">{t("追加到全部条目之后")}</option>
        </select></label>
        <p className="structure-help">{locationName} {t("· 第")} {slot.parent?nodeTrail(catalog.view,slot.parent).length+1:1} {t("层")}</p>
      </fieldset>}
      {input.kind==='merge'&&<fieldset><legend>{t("选择要并入目标的单元")}</legend>
        <label>{t("查找合并来源")}<input value={query} onChange={(event)=>setQuery(event.currentTarget.value)}/></label>
        <label>{t("来源单元")}<select value={source} onChange={(event)=>setSource(event.currentTarget.value)}>
          <option value="">{t("选择实际单元")}</option>{candidateNodes.filter((item)=>item.id!==node?.id&&!sources.includes(item.id)&&
            (!node||!nodeTrail(catalog.view,node.id).includes(item.id))&&item.title.toLowerCase().includes(query.trim().toLowerCase())).map((item)=>
            <option key={item.id} value={item.id}>{catalog.view.lectureFor(item.id)?.title} · {item.title}</option>)}
        </select></label>
        <button type="button" disabled={!source} onClick={()=>{setSources([...sources,source]);setSource('')}}><Plus size={16}/>{t("加入合并")}</button>
        <ol>{sources.map((id)=><li key={id}>{label(id)} <button type="button" className="structure-icon" title={t("移除选择")}
          aria-label={t("移除 ")+label(id)} onClick={()=>setSources(sources.filter((value)=>value!==id))}><X size={14}/></button></li>)}</ol>
        <p className="structure-help">{t("按选择顺序追加内容。来源单元旧 ID 保留重定向，相关关系重新进入审核。")}</p>
      </fieldset>}
      {input.kind==='split'&&<fieldset><legend>{t("拆到新单元的内容")}</legend>
        {node?.entries.map((entry,index)=><label className="structure-check" key={entry.id}><input type="checkbox"
          checked={chosen.includes(entry.id)} onChange={()=>setChosen(chosen.includes(entry.id)?chosen.filter((id)=>id!==entry.id):[...chosen,entry.id])}/>
          {chooseLabel(entry,index)}</label>)}
        <p className="structure-help">{t("保留条目的原顺序和 ID。原单元引用继续指向原单元，图谱可检查相关关系。")}</p>
      </fieldset>}
      {input.kind==='delete'&&<fieldset><legend>{t("子节点处理")}</legend>
        <label className="structure-check"><input type="radio" name="delete-mode" checked={mode==='subtree'} onChange={()=>setMode('subtree')}/>{t("删除整个子树")}</label>
        <label className="structure-check"><input type="radio" name="delete-mode" checked={mode==='promote'} onChange={()=>setMode('promote')}/>{t("提升直接子节点到原位置")}</label>
        <p className="structure-help">{t("对比与画布保留原引用位置和个人分析。确实缺失的知识引用会标出原因。")}</p>
      </fieldset>}
      {(['merge','split','delete'] as const).some((kind)=>kind===input.kind)&&<section className="structure-impact" aria-label={t("影响预览")}>
        <h3>{t("影响预览")}</h3>
        <p>{affected.nodes.length} {t("个单元 ·")} {affected.blocks} {t("个直接正文块 ·")} {affected.references} {t("处正文引用 ·")} {affected.relationships} {t("条图谱关系")}</p>
        <p>{affected.comparisons} {t("个对比方案 ·")} {affected.cards} {t("张画布卡片")}{affected.unknown?t(" · 部分本地资产暂无法统计"):''}</p>
        {!!affected.nodes.length&&<details><summary>{t("查看涉及的单元")}</summary><ul>{affected.nodes.map((item,i)=><li key={i}>{item}</li>)}</ul></details>}
        {!!affected.examples.length&&<details><summary>{t("查看相关引用与个人资产")}</summary><ul>{affected.examples.map((item,i)=><li key={i}>{item}</li>)}</ul></details>}
        {input.kind==='merge'&&sources.map((id)=>{
          const added=nodeAt(catalog.view,id)
          return added&&<details key={id}><summary>{added.title} · {added.entries.length} {t("个直接条目")}</summary>
            <ol>{added.entries.map((entry,i)=><li key={entry.id}>{chooseLabel(entry,i)}</li>)}</ol></details>
        })}
        {input.kind==='split'&&node&&<Link to={'/graph?node='+encodeURIComponent(node.id)}>{t("在图谱中检查原单元")}</Link>}
      </section>}
      {input.kind==='history'&&<>
        <div className="structure-history-actions"><button type="button" onClick={exportData}>{t("导出个人 JSON")}</button>
          <button type="button" onClick={()=>file.current?.click()}>{t("导入个人 JSON")}</button>
          <input hidden ref={file} type="file" accept=".json,application/json" onChange={(event)=>{
            const selected=event.currentTarget.files?.[0];event.currentTarget.value='';void importData(selected)
          }}/></div>
        <ol className="structure-history">{catalog.structure?.history.map(({action,date},i)=><li key={i}>
          {t(description[action.kind])} · {label(action.id)} · {new Date(date).toLocaleString()} · {i<(catalog.structure?.cursor??0)?t("已应用"):t("待重做")}
        </li>)}</ol>
      </>}
      {message&&<p role="alert">{t(message)}</p>}
      {input.kind!=='history'&&<footer><button type="button" onClick={dismiss} disabled={busy}>{t("取消")}</button>
        <button className="structure-confirm" type="submit" disabled={busy|| (input.kind==='merge'&&!sources.length)
          ||(input.kind==='split'&&(!chosen.length||chosen.length===node?.entries.length))}>{t("确认{0}", t(names[input.kind]))}</button></footer>}
    </form>
  </dialog>
}
