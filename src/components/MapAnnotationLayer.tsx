import { useLanguage } from '../core/LanguageContext'
import type { MapAnnotations, MapStroke } from '../lib/mapAnnotations'

export type AnnotationTool = 'pan' | 'pen' | 'line' | 'circle' | 'arrow' | 'highlight' | 'eraser' | 'note'

function Stroke({ stroke, width, height }: { stroke: MapStroke; width: number; height: number }) {
  const points = stroke.points
  if (stroke.kind === 'highlight') return <polyline points={points.map((p) => `${p.x * width},${p.y * height}`).join(' ')} fill="none" stroke={stroke.color} strokeWidth={stroke.width * width} strokeLinecap="round" strokeLinejoin="round" />
  return <g fill={stroke.color} stroke={stroke.color} strokeLinecap="round">
    {points.length === 1 && <circle cx={points[0].x * width} cy={points[0].y * height} r={Math.max(0.2, stroke.width * width * points[0].pressure / 2)} stroke="none" />}
    {points.slice(1).map((p, index) => <line key={index} x1={points[index].x * width} y1={points[index].y * height} x2={p.x * width} y2={p.y * height} strokeWidth={Math.max(0.4, stroke.width * width * (p.pressure + points[index].pressure) / 2)} />)}
  </g>
}

export function MapAnnotationLayer({ data, draft, width, height, selected, interactive, onSelect, onDelete }: {
  data: MapAnnotations; draft: MapStroke | null; width: number; height: number; selected: string | null; interactive: boolean
  onSelect: (id: string) => void; onDelete: (id: string) => void
}) {
  const {t} = useLanguage()
  const strokes = draft ? [...data.strokes, draft] : data.strokes
  return <>
    <svg className="map-ink-layer" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-label={t("个人笔迹")}>
      <g opacity={0.3}>{strokes.filter((s) => s.kind === 'highlight').map((s) => <Stroke key={s.id} stroke={s} width={width} height={height} />)}</g>
      {strokes.filter((s) => s.kind === 'pen').map((s) => <Stroke key={s.id} stroke={s} width={width} height={height} />)}
    </svg>
    {data.notes.map((note) => <div key={note.id} className={`map-sticky${selected === note.id ? ' is-selected' : ''}`} data-note-id={note.id}
      style={{ left: note.x * width, top: note.y * height, width: note.width * width, fontSize: note.fontSize * width, borderColor: note.color, pointerEvents: interactive ? 'auto' : 'none' }}>
      <div className="map-sticky-handle" data-note-drag={note.id} role="button" tabIndex={interactive ? 0 : -1} aria-label={t("移动便签")} onKeyDown={(event) => { if (event.key === 'Enter') onSelect(note.id) }}>{t("⠿ 拖动便签")}</div>
      <button type="button" className="map-sticky-text" disabled={!interactive} onClick={() => onSelect(note.id)}>{note.text || t("空白便签")}</button>
      {interactive && <div className="map-sticky-actions"><button type="button" onClick={() => onSelect(note.id)}>{t("编辑")}</button><button type="button" onClick={() => onDelete(note.id)}>{t("删除")}</button></div>}
    </div>)}
  </>
}
