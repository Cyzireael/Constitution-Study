import { useLanguage } from '../core/LanguageContext'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Bold, Check, CirclePlus, Download, Ellipsis, Heading, History, Italic, Link2,
  List, ListOrdered, Plus, Quote, Redo2, RotateCcw, Table2, Trash2, Undo2, Upload, X } from 'lucide-react'
import { courseRepository } from '../content/knowledge/course-browser'
import { bodyDrafts, dirtyDraft, draftKey, savingDrafts, type BodyDraft } from '../content/knowledge/body-drafts'
import { sameBody, type UnitBody } from '../content/knowledge/personal-overlay'
import type { BlockPayload, ContentBlock, Entry, ID, KnowledgeNode, ListItem } from '../content/knowledge/model'
import type { KnowledgeView } from '../content/knowledge/repository'
import '../styles/reading-body-editor.css'

type Props = { node: KnowledgeNode; view: KnowledgeView; tab: string; renderChild: (entry: Entry) => ReactNode; readingView: KnowledgeView; close: () => void }
type Icon = typeof Bold
const maxUndo = 40

function IconButton({ icon: Glyph, label, action, disabled }: { icon: Icon; label: string; action: () => void; disabled?: boolean }) {
  return <button type="button" title={label} aria-label={label} disabled={disabled} onClick={action}>
    <Glyph size={16} strokeWidth={1.7} aria-hidden="true" />
  </button>
}

function readBody(node: KnowledgeNode, view: KnowledgeView): UnitBody {
  return { entries: node.entries, blocks: node.entries.flatMap((entry) => {
    const resolved = view.resolveEntry(entry)
    return resolved?.kind === 'block' ? [resolved.value] : []
  }) }
}

function setEntries(entries: Entry[], blocks: ContentBlock[]): UnitBody {
  const byId = new Map(blocks.map((block) => [block.id,block]))
  return { entries, blocks: entries.flatMap((entry) => entry.kind === 'block' ? [byId.get(entry.id)!] : []) }
}

export function ReadingBodyEditor({ node, view, tab, renderChild, readingView, close }: Props) {
  const {t} = useLanguage()
  const key = draftKey(tab,node.id)
  const [draft,setDraft] = useState<BodyDraft>(() => {
    const body = readBody(node,view)
    return bodyDrafts.get(key) ?? { expected: body,body,undo: [],redo: [] }
  })
  const [meta,setMeta] = useState<Awaited<ReturnType<typeof courseRepository.getUnitEdit>>>()
  const [status,setStatus] = useState('')
  const [busy,setBusy] = useState(false)
  const [targets,setTargets] = useState<KnowledgeNode[]>([])
  const input = useRef<HTMLInputElement>(null)
  const editor = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    (editor.current?.querySelector<HTMLElement>('.reading-edit-block :is(textarea,input,select)') ?? editor.current)?.focus({ preventScroll:true })
  }, [])
  const field = useRef<{ el: HTMLTextAreaElement | HTMLInputElement } | undefined>(undefined)
  const busyRef = useRef(false)

  useEffect(() => {
    let active = true
    void courseRepository.getUnitEdit(node.id).then((value) => { if (active) setMeta(value) })
      .catch(() => { if (active) setStatus('无法读取个人修改状态。') })
    void courseRepository.getCatalog().then((catalog) => { if (active) setTargets((catalog.learning?.base??catalog.base).nodes) })
      .catch(() => { if (active) setTargets([]) })
    return () => { active = false }
  }, [node.id,view])

  function update(next: BodyDraft) {
    if (dirtyDraft(next)) bodyDrafts.set(key,next)
    else bodyDrafts.delete(key)
    setDraft(next)
  }

  function edit(body: UnitBody) {
    if (busyRef.current || sameBody(draft.body,body)) return
    update({ ...draft,body,undo: [...draft.undo,draft.body].slice(-maxUndo),redo: [] })
  }

  function step(direction: 'undo' | 'redo') {
    if (busyRef.current) return
    const stack = draft[direction]
    const next = stack.at(-1)
    if (!next) return
    const opposite = direction === 'undo' ? 'redo' : 'undo'
    update({ ...draft,body: next,[direction]: stack.slice(0,-1),[opposite]: [...draft[opposite],draft.body] })
  }

  function cancel() {
    if (busyRef.current || (dirtyDraft(draft) && !window.confirm(t("放弃此单元的未保存修改？")))) return
    bodyDrafts.delete(key)
    close()
  }

  async function save() {
    if (busyRef.current) return
    if (!dirtyDraft(draft)) { close(); return }
    busyRef.current = true
    savingDrafts.add(key)
    setBusy(true)
    setStatus('')
    try {
      await courseRepository.saveUnit(node.id,draft.expected,draft.body,draft.resetConflict)
      bodyDrafts.delete(key)
      close()
    } catch (error) { setStatus(error instanceof Error ? error.message : t("保存失败，已保留草稿。")) }
    finally { busyRef.current = false; savingDrafts.delete(key); setBusy(false) }
  }

  function add(payload: BlockPayload) {
    const block: ContentBlock = { id: crypto.randomUUID(), attribution: 'user', review: 'pending', sources: [], payload }
    edit({ entries: [...draft.body.entries,{ kind: 'block',id:block.id }], blocks: [...draft.body.blocks,block] })
  }

  function visible(entry: Entry) {
    return !!readingView.resolveEntry(entry) || (entry.kind==='block' && blockMap.get(entry.id)?.attribution==='user')
  }

  function move(from: number, to: number) {
    const entries = [...draft.body.entries]
    const [entry] = entries.splice(from,1)
    entries.splice(to,0,entry)
    edit(setEntries(entries,draft.body.blocks))
  }

  function format(mark: string) {
    const current = field.current
    if (!current?.el.isConnected) { setStatus('请先在正文输入框中选择文字。'); return }
    const { el } = current
    const start = el.selectionStart, end = el.selectionEnd
    if (start === null || end === null) return
    const text = el.value
    const prototype = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(prototype,'value')?.set?.call(el,text.slice(0,start)+mark+text.slice(start,end)+mark+text.slice(end))
    el.dispatchEvent(new Event('input',{bubbles:true}))
    el.focus({preventScroll:true})
    el.setSelectionRange(start+mark.length,end+mark.length)
    setStatus('')
  }

  function restoreOriginal() {
    if (!meta?.original || !window.confirm(t("载入此单元的原始正文？保存后生效。"))) return
    if (meta.conflict) update({ ...draft,body:meta.original,resetConflict:true,undo:[],redo:[] })
    else edit(meta.original)
  }

  function exportData() {
    try {
      const url = URL.createObjectURL(new Blob([courseRepository.exportEdits()], { type:'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'lgmm-personal-body.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url),1000)
    } catch { setStatus('无法读取个人正文备份。') }
  }

  async function importData(file?: File) {
    if (!file || !window.confirm(t("导入个人正文修改？遇到同一单元的不同修改时将停止导入。"))) return
    try {
      if (file.size > 8*1024*1024) throw new Error(t("备份超过 8 MB。"))
      await courseRepository.importEdits(await file.text())
      setStatus('已导入个人正文。若本单元出现新的修改，请关闭并重开以查看。')
    } catch (error) { setStatus(error instanceof Error ? error.message : t("导入失败。")) }
  }

  function bind(el: HTMLTextAreaElement | HTMLInputElement) { field.current = { el } }

  const originalBlocks = new Map(meta?.original?.blocks.map((block) => [block.id,block]))
  const blockMap = new Map(draft.body.blocks.map((block) => [block.id,block]))
  const positions = draft.body.entries.flatMap((entry,index) => visible(entry)?[index]:[])
  const replace = (id: ID,payload: BlockPayload) => edit({ ...draft.body,
    blocks:draft.body.blocks.map((item) => item.id === id ? { ...item,payload } : item) })

  return <div ref={editor} tabIndex={-1} className="reading-body-editor" onKeyDown={(event) => {
    if (event.target instanceof Element && event.target.closest('.reading-body-editor') !== event.currentTarget) return
    if (event.nativeEvent.isComposing || !(event.ctrlKey || event.metaKey)) return
    const key = event.key.toLowerCase()
    if (key !== 's' && key !== 'z') return
    event.preventDefault()
    event.stopPropagation()
    if (key === 's') void save()
    else step(event.shiftKey ? 'redo' : 'undo')
  }}>
    <div className="reading-edit-toolbar">
      <div className="reading-edit-tools" role="group" aria-label={t("正文编辑工具")}>
        <IconButton icon={Bold} label={t("加粗")} action={() => format('**')} />
        <IconButton icon={Italic} label={t("斜体")} action={() => format('*')} />
        <IconButton icon={CirclePlus} label={t("添加正文块")} action={() => add({kind:'text',markdown:''})} />
        <IconButton icon={Heading} label={t("添加正文标题")} action={() => add({kind:'heading',level:3,text:''})} />
        <IconButton icon={ListOrdered} label={t("添加有序列表")} action={() => add({kind:'list',ordered:true,items:[{markdown:''}]})} />
        <IconButton icon={List} label={t("添加无序列表")} action={() => add({kind:'list',ordered:false,items:[{markdown:''}]})} />
        <IconButton icon={Quote} label={t("添加引文")} action={() => add({kind:'quote',markdown:'> '})} />
        <IconButton icon={Table2} label={t("添加表格")} action={() => add({kind:'table',headers:['',''],rows:[['','']]})} />
        <IconButton icon={Link2} label={t("添加知识引用")} action={() => add({kind:'reference',target:{kind:'node',id:''},display:'expandable'})} />
        <IconButton icon={Undo2} label={t("撤销")} action={() => step('undo')} disabled={!draft.undo.length} />
        <IconButton icon={Redo2} label={t("重做")} action={() => step('redo')} disabled={!draft.redo.length} />
      </div>
      <div className="reading-edit-tools reading-edit-session" role="group" aria-label={t("编辑状态操作")}>
        <details className="reading-edit-more">
          <summary title={t("修改历史与备份")} aria-label={t("修改历史与备份")}><Ellipsis size={16} aria-hidden="true" /></summary>
          <div className="reading-edit-menu">
            <div className="reading-edit-tools">
              <IconButton icon={RotateCcw} label={t("恢复此单元原始正文")} action={restoreOriginal} disabled={!meta?.original} />
              <IconButton icon={Download} label={t("导出个人修改 JSON")} action={exportData} />
              {!sameBody(draft.expected,readBody(node,view)) && <IconButton icon={Redo2} label={t("以其他窗口的保存版本为基准继续编辑")} action={() => {
                if (window.confirm(t("确认以最新保存版本为基准保留当前草稿？再次保存会以当前草稿替换本单元。"))) {
                  update({ ...draft,expected:readBody(node,view) }); setStatus('已更新草稿的保存基线。')
                }
              }} />}
              <IconButton icon={Upload} label={t("导入个人修改 JSON")} action={() => input.current?.click()} />
              <input ref={input} hidden type="file" accept=".json,application/json" onChange={(event) => {
                const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void importData(file)
              }} />
            </div>
            {!!meta?.conflicts.length && <p role="status">{meta.conflicts.length} {t("个单元有冲突，导出可保留完整修改。")}</p>}
            {meta?.history.map((item,index) => <button type="button" key={index} className="reading-history-item"
              onClick={() => edit(item.body)} title={t("将此版本载入草稿")}>
              <History size={15} aria-hidden="true" />{new Date(item.date).toLocaleString()} · {item.body.blocks.length} {t("块")}
            </button>)}
          </div>
        </details>
        <IconButton icon={Check} label={t("保存正文")} action={() => void save()} disabled={busy} />
        <IconButton icon={X} label={t("取消编辑")} action={cancel} disabled={busy} />
      </div>
    </div>
    {(status || meta?.problem || meta?.conflict || !sameBody(draft.expected,readBody(node,view))) && <p role="status" className="reading-edit-status">
      {t(status || meta?.problem || meta?.conflict) || t("另一阅读窗口已有保存版本。当前草稿仍保留。")}
    </p>}
    {meta?.held && <details><summary>{t("查看因版本冲突保留的个人修改")}</summary><pre>{JSON.stringify(meta.held,null,2)}</pre></details>}
    {draft.body.entries.map((entry,index) => {
      if (entry.kind === 'node') return renderChild(entry)
      const block = blockMap.get(entry.id)!
      const position = positions.indexOf(index)
      if (position < 0) return null
      const previous = positions[position-1]
      const next = positions[position+1]
      const original = originalBlocks.get(block.id)
      const plainField = 'markdown' in block.payload || block.payload.kind === 'heading'
      return <div className={`reading-edit-block${plainField ? ' reading-edit-block-plain' : ''}`} key={block.id}>
        <BlockFields block={block} targets={targets} view={readingView} update={(payload) => replace(block.id,payload)} bind={bind} />
        <div className="reading-edit-tools reading-edit-block-actions" role="group" aria-label={t("内容块 {0}", position+1)}>
          <IconButton icon={ArrowUp} label={t("上移内容块")} action={() => move(index,previous)} disabled={previous===undefined} />
          <IconButton icon={ArrowDown} label={t("下移内容块")} action={() => move(index,next)} disabled={next===undefined} />
          <IconButton icon={Trash2} label={t("删除内容块")} action={() => edit(setEntries(draft.body.entries.filter(({id})=>id!==block.id),draft.body.blocks))} />
          {original && !sameBody(block.payload,original.payload) && <details className="reading-edit-more">
            <summary title={t("更多内容块操作")} aria-label={t("更多内容块操作")}><Ellipsis size={16} aria-hidden="true" /></summary>
            <div className="reading-edit-menu reading-edit-tools"><IconButton icon={RotateCcw} label={t("恢复此块原始内容")}
              action={() => replace(block.id,original.payload)} /></div>
          </details>}
        </div>
      </div>
    })}
    {meta?.original?.blocks.filter((block) => !blockMap.has(block.id)).map((block) =>
      <IconButton key={block.id} icon={RotateCcw} label={t("恢复已移除的原始块 {0}", meta.original!.blocks.findIndex(({id})=>id===block.id)+1)}
        action={() => {
          const entries = [...draft.body.entries]
          const original = meta.original!.entries
          const after = new Set(original.slice(original.findIndex(({id})=>id===block.id)+1).map(({id})=>id))
          const position = entries.findIndex(({id})=>after.has(id))
          entries.splice(position<0?entries.length:position,0,{kind:'block',id:block.id})
          edit(setEntries(entries,[...draft.body.blocks,block]))
        }} />)}
  </div>
}

type BlockProps = { block: ContentBlock; targets: KnowledgeNode[]; view: KnowledgeView;
  update: (payload: BlockPayload) => void; bind: (el: HTMLTextAreaElement | HTMLInputElement) => void }

function BlockFields({ block,targets,view,update,bind }: BlockProps) {
  const {t} = useLanguage()
  const payload = block.payload
  function area(value: string, write: (value:string)=>void,label:string) {
    return <textarea aria-label={label} rows={Math.min(12,Math.max(2,value.split('\n').length))} value={value}
      onFocus={(e)=>bind(e.currentTarget)} onSelect={(e)=>bind(e.currentTarget)}
      onChange={(e)=>{ bind(e.currentTarget); write(e.currentTarget.value) }} />
  }
  function line(value: string, write: (value:string)=>void,label:string) {
    return <input aria-label={label} value={value} onFocus={(e)=>bind(e.currentTarget)}
      onSelect={(e)=>bind(e.currentTarget)} onChange={(e)=>{ bind(e.currentTarget); write(e.currentTarget.value) }} />
  }
  if ('markdown' in payload) return area(payload.markdown,(markdown)=>update({...payload,markdown}),t("正文 · {0}", payload.kind))
  switch (payload.kind) {
    case 'heading': return line(payload.text,(text)=>update({...payload,text}),t("正文标题"))
    case 'image': return <>{line(payload.alt,(alt)=>update({...payload,alt}),t("图像替代文字"))}
      {area(payload.caption??'',(caption)=>update({...payload,caption}),t("图注"))}</>
    case 'list': {
      const ListTag = payload.ordered ? 'ol' : 'ul'
      function items(list: ListItem[], write:(items:ListItem[])=>void): ReactNode {
        return <><ListTag>{list.map((item,i)=><li key={i}>
          {area(item.markdown,(markdown)=>write(list.map((old,k)=>k===i?{...old,markdown}:old)),t("列表项 {0}", i+1))}
          {item.children && items(item.children,(children)=>write(list.map((old,k)=>k===i?{...old,children}:old)))}
          <div className="reading-edit-tools">
            <IconButton icon={Plus} label={t("新增子列表项")} action={()=>write(list.map((old,k)=>k===i?{...old,children:[...(old.children??[]),{markdown:''}]}:old))} />
            <IconButton icon={Trash2} label={t("删除列表项")} disabled={list.length<2} action={()=>write(list.filter((_,k)=>i!==k))} />
          </div>
        </li>)}</ListTag><div className="reading-edit-tools"><IconButton icon={Plus} label={t("新增列表项")} action={()=>write([...list,{markdown:''}])} /></div></>
      }
      return items(payload.items,(items)=>update({...payload,items}))
    }
    case 'table': return <>
      <div className="reading-table-scroll"><table><thead><tr>{payload.headers.map((cell,i)=><th key={i}>
        {line(cell,(value)=>update({...payload,headers:payload.headers.map((old,k)=>k===i?value:old)}),t("表头第 {0} 列", i+1))}
        <div className="reading-edit-tools"><IconButton icon={Trash2} label={t("删除第 {0} 列", i+1)} disabled={payload.headers.length<2}
          action={()=>update({...payload,headers:payload.headers.filter((_,k)=>k!==i),rows:payload.rows.map(row=>row.filter((_,k)=>k!==i))})} /></div>
      </th>)}</tr></thead><tbody>{payload.rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{line(cell,(value)=>
        update({...payload,rows:payload.rows.map((old,k)=>k===i?old.map((item,l)=>l===j?value:item):old)}),t("第 {0} 行第 {1} 列", i+1, j+1))}</td>)}
        <td><div className="reading-edit-tools"><IconButton icon={Trash2} label={t("删除第 {0} 行", i+1)}
          action={()=>update({...payload,rows:payload.rows.filter((_,k)=>k!==i)})} /></div></td></tr>)}</tbody></table></div>
      <div className="reading-edit-tools">
        <IconButton icon={Plus} label={t("添加表格行")} action={()=>update({...payload,rows:[...payload.rows,payload.headers.map(()=>'')]})} />
        <IconButton icon={Table2} label={t("添加表格列")} action={()=>update({...payload,headers:[...payload.headers,''],rows:payload.rows.map(row=>[...row,''])})} />
      </div>
    </>
    case 'reference': {
      const target = payload.target
      const owner = target.kind==='block' ? view.getOwner(target.id)?.id : target.id
      const targetNode = targets.find((item)=>item.id===owner)
      return <>
        <label>{t("引用单元")}<select value={owner??''} onChange={(e)=>update({...payload,target:{kind:'node',id:e.currentTarget.value},targetState:undefined,originalTarget:undefined})}>
          <option value="">{t("选择真实知识单元")}</option>{targets.map((node)=><option key={node.id} value={node.id}>{node.title}</option>)}
        </select></label>
        {targetNode && <label>{t("引用范围")}<select value={target.kind==='block'?target.id:''}
          onChange={(e)=>{const id=e.currentTarget.value; update({...payload,target:id?{kind:'block',id}:{kind:'node',id:targetNode.id},targetState:undefined,originalTarget:undefined})}}>
          <option value="">{t("整个单元")}</option>{targetNode.entries.filter(({kind})=>kind==='block').map((entry,index)=>
            <option value={entry.id} key={entry.id}>{t("内容块")} {index+1}</option>)}
        </select></label>}
        <label>{t("展示方式")}<select value={payload.display} onChange={(e)=>update({...payload,display:e.currentTarget.value==='link'?'link':'expandable'})}>
          <option value="expandable">{t("可展开")}</option><option value="link">{t("链接")}</option>
        </select></label>
        {line(payload.label??'',(label)=>update({...payload,label:label||undefined}),t("引用显示文字"))}
      </>
    }
  }
}
