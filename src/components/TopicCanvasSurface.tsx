import { useLanguage } from '../core/LanguageContext'
import { useEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import type { ID } from '../content/knowledge/model'
import { entryReadingHref, type CourseView } from '../content/knowledge/course-catalog'
import { cardHeight, cardLabels, cardWidth, cardsInRect, edgePath, groupBounds, nodeAtIfAvailable,
  rectBetween, worldPoint, zoomAt, type Camera, type Point, type TopicBoard } from '../content/knowledge/topic-canvas'

type Drag = { pointer: number; start: Point } & (
  | { kind: 'pan'; camera: Camera }
  | { kind: 'select'; camera: Camera; prior: ID[] }
  | { kind: 'move'; camera: Camera; ids: ID[] }
)

type Props = {
  board: TopicBoard
  view?: CourseView
  surface: RefObject<HTMLDivElement | null>
  selection: ID[]
  selectedGroup?: ID
  mode: 'pan' | 'select'
  select: (ids: ID[], group?: ID) => void
  moveCards: (ids: ID[], movement: Point) => void
  saveCamera: (camera: Camera) => void
  onRead: (courseId?: string) => void
}

export function TopicCanvasSurface({ board, view, surface, selection, selectedGroup, mode, select, moveCards, saveCamera, onRead }: Props) {
  const {t} = useLanguage()
  const drag = useRef<Drag | null>(null)
  const cameraRef = useRef(board.camera)
  const callbacks = useRef({ saveCamera })
  callbacks.current = { saveCamera }
  cameraRef.current = board.camera
  const [draft, setDraft] = useState<Point>()
  const current = drag.current
  const camera = current?.kind === 'pan' && draft ? { ...current.camera, x: current.camera.x + draft.x - current.start.x, y: current.camera.y + draft.y - current.start.y } : board.camera
  const moved = current?.kind === 'move' && draft ? new Set(current.ids) : undefined
  const cards = board.cards.map((card) => moved?.has(card.id) && current && draft
    ? { ...card, x: card.x + (draft.x - current.start.x) / camera.scale, y: card.y + (draft.y - current.start.y) / camera.scale } : card)
  const byId = new Map(cards.map((card) => [card.id, card]))
  const marker = `topic-arrow-${board.id.replace(/[^a-zA-Z0-9-]/g, '-')}`
  const selectionRect = current?.kind === 'select' && draft ? rectBetween(current.start, draft) : undefined
  const lanes = useMemo(() => {
    const groups = new Map<string, typeof board.edges>()
    for (const edge of board.edges) {
      const key = JSON.stringify([edge.from, edge.to].sort())
      const list = groups.get(key) ?? []
      list.push(edge)
      groups.set(key, list)
    }
    return [...groups.values()].flatMap((list) => list.map((edge, index) => ({
      edge, offset: (index - (list.length - 1) / 2) * (edge.from < edge.to ? 35 : -35),
    })))
  }, [board.edges])

  useEffect(() => {
    const element = surface.current
    if (!element) return
    let frame = 0
    let pending: Camera | undefined
    const wheel = (event: WheelEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('.topic-card-text') && !event.ctrlKey) return
      event.preventDefault()
      if (drag.current) return
      const rect = element.getBoundingClientRect()
      const cursor = { x: event.clientX - rect.left, y: event.clientY - rect.top }
      const previous = pending ?? cameraRef.current
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1)
      pending = zoomAt(previous, cursor, previous.scale * Math.exp(-delta / 520))
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => { if (pending) callbacks.current.saveCamera(pending); pending = undefined })
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => { element.removeEventListener('wheel', wheel); cancelAnimationFrame(frame) }
  }, [surface])

  function point(event: PointerEvent<HTMLElement>): Point {
    const bounds = surface.current!.getBoundingClientRect()
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
  }

  function start(event: PointerEvent<HTMLElement>, kind: Drag['kind'], ids: ID[] = []) {
    if (drag.current || (event.button !== 0 && event.button !== 1) || !surface.current) return
    event.preventDefault()
    event.stopPropagation()
    surface.current.focus({ preventScroll: true })
    surface.current.setPointerCapture(event.pointerId)
    const values = { pointer: event.pointerId, start: point(event), camera: board.camera }
    drag.current = kind === 'move' ? { ...values, kind, ids }
      : kind === 'select' ? { ...values, kind, prior: event.shiftKey ? selection : [] } : { ...values, kind }
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const operation = drag.current
    if (!operation || operation.pointer !== event.pointerId) return
    drag.current = null
    setDraft(undefined)
    if (event.type === 'pointercancel') return
    const end = point(event)
    const delta = { x: end.x - operation.start.x, y: end.y - operation.start.y }
    const clicked = Math.hypot(delta.x, delta.y) < 3
    if (operation.kind === 'pan' && !clicked) saveCamera({ ...operation.camera, x: operation.camera.x + delta.x, y: operation.camera.y + delta.y })
    if (operation.kind === 'move' && !clicked) moveCards(operation.ids, { x: delta.x / operation.camera.scale, y: delta.y / operation.camera.scale })
    if (operation.kind === 'select') {
      if (clicked) { select(operation.prior); return }
      const box = rectBetween(worldPoint(operation.camera, operation.start), worldPoint(operation.camera, end))
      select([...new Set([...operation.prior, ...cardsInRect(board.cards, box)])])
    }
    if (operation.kind === 'pan' && clicked) select([])
  }

  return <div ref={surface} className="topic-surface" data-mode={mode} tabIndex={0} aria-label={t("专题无限画布")}
    style={{ backgroundSize: `${24 * camera.scale}px ${24 * camera.scale}px`, backgroundPosition: `${camera.x}px ${camera.y}px` }}
    onPointerDown={(event) => start(event, event.button === 1 ? 'pan' : event.shiftKey || mode === 'select' ? 'select' : 'pan')}
    onPointerMove={(event) => { if (drag.current?.pointer === event.pointerId) setDraft(point(event)) }}
    onPointerUp={finish} onPointerCancel={finish}>
    <div className="topic-world" style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})` }}>
      {board.groups.map((group) => {
        const bounds = groupBounds(group.cards.flatMap((id) => byId.get(id) ?? []))
        return bounds && <div key={group.id} className="topic-group" data-group-id={group.id} data-selected={selectedGroup === group.id}
          style={{ left: bounds.x, top: bounds.y, width: bounds.width, height: bounds.height }}>
          <button type="button" onPointerDown={(event) => { select(group.cards, group.id); start(event, 'move', group.cards) }}
            onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') select(group.cards, group.id) }}>{group.title}</button>
        </div>
      })}
    </div>
    <svg className="topic-edges" aria-hidden="true">
      <defs><marker id={marker} markerWidth="8" markerHeight="7" refX="8" refY="3.5" orient="auto">
        <path d="M0 0L8 3.5L0 7Z" />
      </marker></defs>
      <g transform={`translate(${camera.x} ${camera.y}) scale(${camera.scale})`}>{lanes.map(({ edge, offset }) => {
        const from = byId.get(edge.from)
        const to = byId.get(edge.to)
        if (!from || !to) return null
        const { start, mid, end, label } = edgePath(from, to, offset)
        const short = Array.from(edge.label)
        const visible = Math.min(18, Math.floor((Math.hypot(end.x - start.x, end.y - start.y) - 8) / 12))
        return <g key={edge.id} data-topic-edge={edge.id}>
          <title>{edge.label}</title>
          <path d={`M${start.x} ${start.y} Q${mid.x} ${mid.y} ${end.x} ${end.y}`}
            markerEnd={edge.kind === 'arrow' ? `url(#${marker})` : undefined} />
          {edge.label && visible > 1 && <text x={label.x} y={label.y} textAnchor="middle">{short.length > visible ? short.slice(0, visible - 1).join('') + '…' : edge.label}</text>}
        </g>
      })}</g>
    </svg>
    <div className="topic-world" style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})` }}>
      {cards.map((card) => {
        const node = card.kind === 'knowledge' ? nodeAtIfAvailable(view, card.nodeId) : undefined
        const name = card.kind === 'knowledge' ? node?.title ?? t('知识节点不可用') : card.title
        const selected = selection.includes(card.id)
        return <article key={card.id} className="topic-card" data-topic-card={card.id} data-kind={card.kind} data-selected={selected}
          style={{ left: card.x, top: card.y, width: cardWidth, height: cardHeight }}
          onPointerDown={(event) => event.stopPropagation()}>
          <button type="button" className="topic-card-grip" title={name} aria-label={t("选取或拖动 {0}", name)}
            onPointerDown={(event) => {
              const ids = event.shiftKey ? (selected ? selection.filter((id) => id !== card.id) : [...selection, card.id])
                : selected ? selection : [card.id]
              select(ids)
              start(event, 'move', ids)
            }} onKeyDown={(event) => {
              if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); select([card.id]) }
            }}><small>{t(cardLabels[card.kind])}</small><strong>{name}</strong></button>
          <div className="topic-card-text">{card.kind === 'knowledge' && !node && <p className="topic-unavailable">{t("原节点暂不可用，个人分析仍保留。")}</p>}
            {card.text && <p>{card.text}</p>}</div>
          {node && view && <Link className="topic-open-source" to={entryReadingHref(view, { kind: 'node', id: node.id })}
            onClick={() => onRead(view.lectureFor(node.id)?.courseId)}>{view.lectureFor(node.id)?.title} {t("· 原知识单元")} <ArrowUpRight size={13} /></Link>}
        </article>
      })}
    </div>
    {selectionRect && <div className="topic-marquee" style={{ left: selectionRect.x, top: selectionRect.y, width: selectionRect.width, height: selectionRect.height }} />}
    {!cards.length && <p className="topic-empty-canvas">{t("从右侧添加知识引用或卡片，以此展开专题。")}</p>}
  </div>
}
