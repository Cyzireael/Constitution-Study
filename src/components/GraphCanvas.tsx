import { useLanguage } from '../core/LanguageContext'
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Minus, Plus, Focus } from 'lucide-react'
import { graphNodeHeight as height, graphNodeWidth as width, layoutGraph, parallelEdges, relationLabels, undirected, type projectGraph } from '../content/knowledge/graph'
import type { ID, RelationType } from '../content/knowledge/model'

type Point = { x: number; y: number }
type Projection = ReturnType<typeof projectGraph>
const colors: Record<RelationType, string> = {
  prerequisite: '#4c97d4', comparison: '#ad82d0', application: '#2aa782', exception: '#d68148',
  basis: '#b88d22', dispute: '#d16c88', related: '#778fa6', custom: '#3eacb8',
}
const edgeLimit = 120

function attachment(point: Point, toward: Point) {
  const dx = toward.x - point.x
  const dy = toward.y - point.y
  const factor = 1 / Math.max(1, Math.abs(dx) / (width / 2), Math.abs(dy) / (height / 2))
  return { x: point.x + dx * factor, y: point.y + dy * factor }
}

export function GraphCanvas({ projection, center, selected, locate, subjectName, onOpen, onSelect }: {
  projection: Projection; center?: ID; selected?: ID; locate: number
  subjectName: (id: ID) => string; onOpen: (id: ID) => void; onSelect: (id: ID) => void
}) {
  const {t} = useLanguage()
  const [zoom, setZoom] = useState(1)
  const [positions, setPositions] = useState<Record<ID, Point>>({})
  const viewport = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id?: ID; point: Point; original: Point; moved: boolean; pointer: number } | undefined>(undefined)
  const layout = useMemo(() => layoutGraph(projection.items, !!center), [projection.items, center])
  const drawn = useMemo(() => parallelEdges(projection.edges.slice(0, edgeLimit)), [projection.edges])
  const points = new Map(layout.points)
  for (const [id, point] of Object.entries(positions)) if (points.has(id)) points.set(id, point)
  const extents = [...points.values()].reduce((extent, point) => ({
    x: Math.max(extent.x, point.x + width + 38), y: Math.max(extent.y, point.y + height + 38),
  }), { x: Math.max(750, layout.width), y: Math.max(450, layout.height) })
  const located = selected ? points.get(selected) : undefined

  useEffect(() => {
    if (!locate || !located || !viewport.current) return
    const box = viewport.current
    box.scrollLeft = (located.x + width / 2) * zoom - box.clientWidth / 2
    box.scrollTop = (located.y + height / 2) * zoom - box.clientHeight / 2
  // Locate only on explicit requests, not while repositioning a node.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locate])

  function down(event: PointerEvent<SVGElement>, id?: ID) {
    if (event.button !== 0) return
    const box = viewport.current
    const original = id ? points.get(id) : { x: box?.scrollLeft ?? 0, y: box?.scrollTop ?? 0 }
    if (!original) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id, original, point: { x: event.clientX, y: event.clientY }, moved: false, pointer: event.pointerId }
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    const current = drag.current
    if (!current || current.pointer !== event.pointerId) return
    const dx = event.clientX - current.point.x
    const dy = event.clientY - current.point.y
    if (!current.moved && Math.hypot(dx, dy) < 5) return
    current.moved = true
    if (current.id) {
      const id = current.id
      setPositions((old) => ({ ...old, [id]: { x: Math.max(10, current.original.x + dx / zoom), y: Math.max(10, current.original.y + dy / zoom) } }))
    } else if (viewport.current) {
      viewport.current.scrollLeft = current.original.x - dx
      viewport.current.scrollTop = current.original.y - dy
    }
  }

  function finish(event: PointerEvent<SVGSVGElement>) {
    const current = drag.current
    if (!current || current.pointer !== event.pointerId) return
    drag.current = undefined
    if (event.type === 'pointercancel' || !current.id) return
    if (current.moved) onSelect(current.id)
    else onOpen(current.id)
  }

  function scale(value: number) { setZoom(Math.max(.35, Math.min(2.25, value))) }
  function reset() {
    setZoom(1)
    setPositions({})
    viewport.current?.scrollTo(0, 0)
  }

  return <section className="graph-viewport-panel" aria-label={t("交互图谱")}>
    <div className="graph-viewport-tools">
      <button type="button" aria-label={t("缩小图谱")} onClick={() => scale(zoom / 1.2)}><Minus size={16} /></button>
      <output aria-label={t("缩放比例")}>{Math.round(zoom * 100)}%</output>
      <button type="button" aria-label={t("放大图谱")} onClick={() => scale(zoom * 1.2)}><Plus size={16} /></button>
      <button type="button" onClick={reset}><Focus size={16} />{t("重置视图")}</button>
      {projection.edges.length > edgeLimit && <span>{t("显示")} {edgeLimit} / {projection.edges.length} {t("条边，可缩小筛选范围。")}</span>}
    </div>
    <div className="graph-viewport" ref={viewport} tabIndex={0} aria-label={t("可滚动图谱画布")}>
      <svg width={extents.x * zoom} height={extents.y * zoom} viewBox={`0 0 ${extents.x} ${extents.y}`}
        onPointerDown={down} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} aria-label={t("知识节点和关系")}>
        <defs>{Object.entries(colors).map(([key, color]) => <marker key={key} id={`graph-arrow-${key}`} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
          <path d="M0 0L8 4L0 8z" fill={color} />
        </marker>)}</defs>
        {drawn.map(({ edge, offset }) => {
          const from = points.get(edge.from)!
          const to = points.get(edge.to)!
          const a = { x: from.x + width / 2, y: from.y + height / 2 }
          const b = { x: to.x + width / 2, y: to.y + height / 2 }
          const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
          const pivot = { x: (a.x + b.x) / 2 - (b.y - a.y) * offset / length, y: (a.y + b.y) / 2 + (b.x - a.x) * offset / length }
          const start = attachment(a, pivot)
          const end = attachment(b, pivot)
          const label = edge.label || t(relationLabels[edge.type])
          const name = `${label}${edge.status === 'proposed' ? t(" · 待审核") : ''}`
          const related = edge.from === selected || edge.to === selected
          return <g key={edge.id} className="graph-edge" data-status={edge.status} data-edge-id={edge.id}>
            <title>{name}</title>
            <path d={`M${start.x},${start.y} Q${pivot.x},${pivot.y} ${end.x},${end.y}`}
              stroke={colors[edge.type]} markerEnd={undirected(edge.type) ? undefined : `url(#graph-arrow-${edge.type})`} />
            {(drawn.length <= 10 || (related && drawn.length <= 20)) && <text x={(start.x + end.x + 2 * pivot.x) / 4}
              y={(start.y + end.y + 2 * pivot.y) / 4 - 5} textAnchor="middle">{Array.from(label).slice(0, 7).join("")}</text>}
          </g>
        })}
        {projection.items.map(({ node }) => {
          const point = points.get(node.id)!
          const characters = Array.from(node.title)
          const first = characters.slice(0, 13).join('')
          const second = characters.slice(13, 26).join('') + (characters.length > 26 ? '…' : '')
          return <g key={node.id} transform={`translate(${point.x} ${point.y})`} data-graph-node={node.id} className="graph-node"
            data-center={center === node.id} data-selected={selected === node.id} role="link" tabIndex={0}
            aria-label={t("打开 {0} · {1}", node.title, subjectName(node.subjectId))}
            onPointerDown={(event) => down(event, node.id)} onFocus={() => onSelect(node.id)}
            onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(node.id) } }}>
            <title>{node.title} · {subjectName(node.subjectId)}</title>
            <rect width={width} height={height} rx="8" />
            <text x="12" y={second ? 23 : 34}>{first}{second && <tspan x="12" dy="18">{second}</tspan>}</text>
          </g>
        })}
      </svg>
    </div>
  </section>
}
