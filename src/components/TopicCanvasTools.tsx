import { useMemo, useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import type { KnowledgeBase, ID } from '../content/knowledge/model'
import { entryReadingHref, type CourseView } from '../content/knowledge/course-catalog'
import { lectureFromPath } from '../content/knowledge/course-registry'
import { objectOptions } from '../content/knowledge/comparison'
import { ReadingEntry } from './ReadingEntry'
import { cardTitle, nodeAtIfAvailable, type BoardContent, type TopicBoard, type TopicCard, type TopicEdge, type TopicGroup } from '../content/knowledge/topic-canvas'

type Props = {
  board: TopicBoard; base?: KnowledgeBase; view?: CourseView; selection: ID[]; selectedGroup?: TopicGroup
  add: (kind: TopicCard['kind'], nodeId?: ID) => void
  edit: (change: (content: BoardContent) => BoardContent, mergeKey?: string) => void
  beforeTyping: () => void
  group: () => void; remove: () => void; onRead: (courseId?: string) => void
}

export function TopicCanvasTools({ board, base, view, selection, selectedGroup, add, edit, beforeTyping, group, remove, onRead }: Props) {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState('')
  const [page, setPage] = useState(0)
  const [edgeId, setEdgeId] = useState<ID | null>()
  const [error, setError] = useState('')
  const [openedSource, setOpenedSource] = useState<ID>()
  const card = selection.length === 1 ? board.cards.find(({ id }) => id === selection[0]) : undefined
  const edge = board.edges.find(({ id }) => id === edgeId)
  const nodes = useMemo(() => view && base ? objectOptions(view, base.nodes.map(({ id }) => id), query, '') : [],
    [base, query, view])
  const pageCount = Math.max(1, Math.ceil(nodes.length / 25))
  const shownPage = Math.min(page, pageCount - 1)
  const shown = nodes.slice(shownPage * 25, (shownPage + 1) * 25)

  function editCard(update: (card: TopicCard) => TopicCard, mergeKey?: string) {
    if (!card) return
    edit((content) => ({ ...content, cards: content.cards.map((item) => item.id === card.id ? update(item) : item) }), mergeKey)
  }

  function saveEdge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const from = String(fields.get('from'))
    const to = String(fields.get('to'))
    if (from === to || !board.cards.some(({ id }) => id === from) || !board.cards.some(({ id }) => id === to)) {
      setError('请选择两个不同的现有卡片。')
      return
    }
    const kind = fields.get('kind') === 'arrow' ? 'arrow' : 'line'
    const next: TopicEdge = { id: edge?.id ?? crypto.randomUUID(), from, to, kind, label: String(fields.get('label')).trim() }
    edit((content) => ({ ...content, edges: edge ? content.edges.map((item) => item.id === edge.id ? next : item) : [...content.edges, next] }))
    setEdgeId(undefined)
    setError('')
  }

  function name(id: ID) {
    const item = board.cards.find((card) => card.id === id)
    return item ? cardTitle(item, view) : '卡片暂不可用'
  }

  return <aside className="topic-panel topic-tools" aria-label="专题画布编辑">
    <section aria-label="添加卡片"><h2>添加卡片</h2>
      <div className="topic-actions">
        <button type="button" onClick={() => add('text')}><Plus size={14} />自由文本</button>
        <button type="button" onClick={() => add('question')}><Plus size={14} />问题</button>
        <button type="button" onClick={() => add('conclusion')}><Plus size={14} />结论</button>
      </div>
      <label>查找知识节点<input type="search" value={query} placeholder="搜索学科中的节点或章节" onChange={(event) => {
        setQuery(event.target.value); setPicked(''); setPage(0)
      }} /></label>
      <label>引用知识节点<select value={picked} onChange={(event) => setPicked(event.target.value)}>
        <option value="">{view ? (shown.length ? '选择知识节点' : '没有匹配节点') : '知识库暂不可用'}</option>
        {shown.map(({ node }) => <option key={node.id} value={node.id}>{view?.getSubject(node.subjectId)?.title} · {view?.lectureFor(node.id)?.title} · {node.title}</option>)}
      </select></label>
      <div className="topic-actions">
        <button type="button" disabled={!picked} onClick={() => { add('knowledge', picked); setPicked('') }}>加入画布</button>
        {pageCount > 1 && <>
          <button type="button" disabled={!shownPage} onClick={() => { setPage(shownPage - 1); setPicked('') }}>上一页节点</button>
          <button type="button" disabled={shownPage + 1 >= pageCount} onClick={() => { setPage(shownPage + 1); setPicked('') }}>下一页节点</button>
        </>}
      </div>
    </section>
    {(selection.length > 0 || selectedGroup) && <section aria-label="选中内容">
      <h2>选择与分组</h2><p>已选 {selection.length} 张卡片</p>
      <div className="topic-actions">
        {selection.length >= 2 && !selectedGroup && <button type="button" onClick={group}>创建分组</button>}
        {selectedGroup && <button type="button" onClick={() => edit((content) =>
          ({ ...content, groups: content.groups.filter(({ id }) => id !== selectedGroup.id) }))}>解散分组</button>}
        {selection.length > 0 && <button type="button" onClick={remove}>删除所选卡片</button>}
      </div>
      {selectedGroup && <label>分组名称<input key={selectedGroup.id + selectedGroup.title} defaultValue={selectedGroup.title} maxLength={120}
        onBlur={(event) => {
          const title = event.target.value.trim()
          if (!title) { event.target.value = selectedGroup.title; return }
          if (title === selectedGroup.title) return
          edit((content) => ({ ...content, groups: content.groups.map((item) => item.id === selectedGroup.id ? { ...item, title } : item) }))
        }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }} /></label>}
      {card && <>
        {card.kind === 'knowledge' && view && nodeAtIfAvailable(view, card.nodeId) && <details key={card.id}
          onToggle={(event) => setOpenedSource(event.currentTarget.open ? card.id : undefined)}>
          <summary>查看知识原文</summary>
          {openedSource === card.id && <div className="topic-source-preview" onClickCapture={(event) => {
            const link = event.target instanceof Element ? event.target.closest('a') : null
            onRead(link && link.origin === window.location.origin ? lectureFromPath(link.hash.slice(1).split('?')[0])?.courseId : undefined)
          }}>
            {view.resolveNodeId?.(card.nodeId) && view.resolveNodeId(card.nodeId)!==card.nodeId && <p>原知识单元已合并，以下为合并目标。</p>}
            <ReadingEntry entry={{ kind: 'node', id: card.nodeId }} view={view} preview anchorPrefix={card.id} depth={0}
              unitHref={(id) => entryReadingHref(view, { kind: 'node', id })}
              referenceHref={(entry) => entryReadingHref(view, entry)} />
          </div>}
        </details>}
        {card.kind !== 'knowledge' && <label>卡片标题<input key={card.id + card.title} defaultValue={card.title} maxLength={120}
          onBlur={(event) => {
            const title = event.target.value.trim()
            if (!title) { event.target.value = card.title; return }
            if (title !== card.title) editCard((item) => item.kind === 'knowledge' ? item : { ...item, title })
          }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }} /></label>}
        <label>{card.kind === 'knowledge' ? '个人分析' : '卡片正文'}<textarea value={card.text} rows={4} onFocus={beforeTyping} onBlur={beforeTyping}
          onChange={(event) => { const text = event.target.value; editCard((item) => ({ ...item, text }), card.id) }} /></label>
      </>}
    </section>}
    <section aria-label="自定义连接"><h2>自定义连接</h2>
      <button type="button" disabled={board.cards.length < 2} onClick={() => { setError(''); setEdgeId(null) }}>新建连接</button>
      {edgeId !== undefined && <form key={edgeId ?? 'new-edge'} onSubmit={saveEdge}>
        <label>起点<select required name="from" defaultValue={edge?.from ?? selection[0] ?? ''}>
          <option value="">选择卡片</option>{board.cards.map((item) => <option value={item.id} key={item.id}>{cardTitle(item, view)}</option>)}</select></label>
        <label>终点<select required name="to" defaultValue={edge?.to ?? selection[1] ?? ''}>
          <option value="">选择卡片</option>{board.cards.map((item) => <option value={item.id} key={item.id}>{cardTitle(item, view)}</option>)}</select></label>
        <label>连接样式<select name="kind" defaultValue={edge?.kind ?? 'arrow'}><option value="arrow">箭头</option><option value="line">连线</option></select></label>
        <label>关系说明<input name="label" maxLength={120} defaultValue={edge?.label} placeholder="可留空" /></label>
        {error && <p role="alert">{error}</p>}
        <div className="topic-actions"><button type="submit">保存连接</button><button type="button" onClick={() => setEdgeId(undefined)}>取消连接编辑</button></div>
      </form>}
      <ul className="topic-link-list">{board.edges.map((item) => <li key={item.id}>
        <span>{name(item.from)} {item.kind === 'arrow' ? '→' : '—'} {name(item.to)}{item.label && ` · ${item.label}`}</span>
        <div className="topic-actions">
          <button type="button" onClick={() => { setError(''); setEdgeId(item.id) }}>编辑连接</button>
          <button type="button" onClick={() => {
            if (edgeId === item.id) setEdgeId(undefined)
            edit((content) => ({ ...content, edges: content.edges.filter(({ id }) => id !== item.id) }))
          }}>删除连接</button>
        </div>
      </li>)}</ul>
    </section>
  </aside>
}
