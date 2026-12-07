import { useLanguage } from '../core/LanguageContext'
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Maximize, Minimize, Minus, Plus, RotateCcw, Pencil, Highlighter, Eraser, StickyNote, Hand, Undo2, Redo2, Trash2 } from 'lucide-react'
import type { KnowledgeMap, MapFormat } from '../lib/knowledgeMaps'
import { annotationPoint, emptyMapAnnotations, strokeHit, type InkPoint, type MapAnnotations, type MapStroke } from '../lib/mapAnnotations'
import { useMapAnnotations } from '../lib/useMapAnnotations'
import { MapAnnotationLayer, type AnnotationTool } from './MapAnnotationLayer'

interface View { x: number; y: number; scale: number }
interface Point { x: number; y: number }
const clamp = (scale: number) => Math.max(0.025, Math.min(4, scale))
const center = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

export function KnowledgeMapViewer({ map }: { map: KnowledgeMap }) {
  const {t} = useLanguage()
  const shell = useRef<HTMLDivElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const fullscreenButton = useRef<HTMLButtonElement>(null)
  const dimensions = useRef({ width: 0, height: 0 })
  const imageSize = useRef({ width: 0, height: 0 })
  const pointers = useRef(new Map<number, Point>())
  const viewRef = useRef<View>({ x: 0, y: 0, scale: 1 })
  const [view, setView] = useState(viewRef.current)
  const [format, setFormat] = useState<MapFormat>(map.format ?? 'svg')
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [dragging, setDragging] = useState(false)
  const annotations = useMapAnnotations(map.subjectId, map.lectureId)
  const [annotating, setAnnotating] = useState(false)
  const [tool, setTool] = useState<AnnotationTool>('pen')
  const [color, setColor] = useState('#c43b36')
  const [thickness, setThickness] = useState(3)
  const [draft, setDraft] = useState<MapStroke | null>(null)
  const draftRef = useRef<MapStroke | null>(null)
  const [previewData, setPreviewData] = useState<MapAnnotations | null>(null)
  const gesture = useRef<{ kind: 'draw' | 'erase' | 'move-note' | 'note'; pointer: number; data: MapAnnotations; previous: Point; noteId?: string; changed: boolean } | null>(null)
  const [editor, setEditor] = useState<{ id: string; x: number; y: number; text: string } | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [busySaving, setBusySaving] = useState(false)

  function finishGesture(cancel = false) {
    const g = gesture.current
    if (!g) return
    gesture.current = null
    if (!cancel) {
      if (g.kind === 'draw' && draftRef.current) annotations.commit({ ...g.data, strokes: [...g.data.strokes, draftRef.current] })
      else if ((g.kind === 'erase' || g.kind === 'move-note') && g.changed) annotations.commit(g.data)
    }
    draftRef.current = null
    setDraft(null)
    setPreviewData(null)
  }
  const finishRef = useRef(finishGesture)
  finishRef.current = finishGesture

  const update = useCallback((next: View) => {
    viewRef.current = next
    setView(next)
  }, [])

  const reset = useCallback(() => {
    const { width: w, height: h } = viewport.current?.getBoundingClientRect() ?? { width: 0, height: 0 }
    const image = imageSize.current
    if (!w || !h || !image.width || !image.height) return
    // Phones start with a readable part of the map, rather than a miniature of the whole sheet.
    const phone = w < 640
    const scale = clamp(phone ? Math.max(1000, w - 32) / image.width : Math.min((w - 32) / image.width, (h - 32) / image.height))
    update({ x: phone ? 16 : (w - image.width * scale) / 2, y: phone ? 16 : (h - image.height * scale) / 2, scale })
  }, [update])

  const zoom = useCallback((factor: number, from?: Point, to?: Point) => {
    finishRef.current()
    const before = viewRef.current
    const bounds = viewport.current?.getBoundingClientRect()
    if (!bounds || !imageSize.current.width) return
    const anchor = from ?? { x: bounds.width / 2, y: bounds.height / 2 }
    const target = to ?? anchor
    const scale = clamp(before.scale * factor)
    const ratio = scale / before.scale
    update({ x: target.x - (anchor.x - before.x) * ratio, y: target.y - (anchor.y - before.y) * ratio, scale })
  }, [update])

  useEffect(() => {
    const element = viewport.current
    if (!element) return
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      const box = element.getBoundingClientRect()
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? box.height : 1)
      zoom(Math.exp(-Math.max(-250, Math.min(250, delta)) * 0.003), { x: event.clientX - box.left, y: event.clientY - box.top })
    }
    element.addEventListener('wheel', wheel, { passive: false })
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      const old = dimensions.current
      dimensions.current = { width, height }
      if (old.width && old.height && imageSize.current.width) {
        update({ ...viewRef.current, x: viewRef.current.x + (width - old.width) / 2, y: viewRef.current.y + (height - old.height) / 2 })
      }
    })
    observer.observe(element)
    return () => { element.removeEventListener('wheel', wheel); observer.disconnect() }
  }, [update, zoom])

  useEffect(() => {
    const element = shell.current
    const change = () => {
      finishRef.current()
      setFullscreen(document.fullscreenElement === element)
      pointers.current.clear()
      setDragging(false)
      if (!document.fullscreenElement) fullscreenButton.current?.focus()
    }
    document.addEventListener('fullscreenchange', change)
    return () => {
      document.removeEventListener('fullscreenchange', change)
      if (element && document.fullscreenElement === element) void document.exitFullscreen().catch(() => {})
    }
  }, [])

  useEffect(() => {
    if (!fullscreen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.fullscreenElement) {
        setFullscreen(false)
        fullscreenButton.current?.focus()
      }
    }
    document.addEventListener('keydown', escape)
    return () => { document.body.style.overflow = previous; document.removeEventListener('keydown', escape) }
  }, [fullscreen])

  async function toggleFullscreen() {
    if (fullscreen) {
      if (document.fullscreenElement === shell.current) await document.exitFullscreen().catch(() => {})
      else { setFullscreen(false); fullscreenButton.current?.focus() }
      return
    }
    // iPhone browsers may lack the element Fullscreen API. A fixed overlay offers the same reader controls.
    if (shell.current?.requestFullscreen) {
      try { await shell.current.requestFullscreen(); return } catch { /* use viewport overlay */ }
    }
    setFullscreen(true)
  }

  function point(event: ReactPointerEvent): Point {
    const box = event.currentTarget.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }

  function pointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!loaded || (event.pointerType === 'mouse' && event.button !== 0)) return
    if ((event.target as HTMLElement).closest?.('button,textarea,input,select')) return
    event.preventDefault()
    event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, point(event))
    if (pointers.current.size > 1) {
      // A second finger cancels a tentative one-finger mark; both fingers now navigate.
      finishGesture(true)
      setDragging(true)
      return
    }
    if (annotating && tool !== 'pan' && annotations.ready) {
      const p = annotationPoint(point(event), viewRef.current, imageSize.current)
      const noteId = (event.target as HTMLElement).closest?.<HTMLElement>('[data-note-drag]')?.dataset.noteDrag
      const data = annotations.current.current
      if (noteId) {
        gesture.current = { kind: 'move-note', pointer: event.pointerId, data, previous: p, noteId, changed: false }
        setPreviewData(data)
      } else if (p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) {
        if (tool === 'note') gesture.current = { kind: 'note', pointer: event.pointerId, data, previous: p, changed: false }
        else if (tool === 'eraser') {
          const strokes = data.strokes.filter((s) => !strokeHit(s, p, p, 12 / viewRef.current.scale / imageSize.current.width, imageSize.current.height / imageSize.current.width))
          const next = { ...data, strokes }
          gesture.current = { kind: 'erase', pointer: event.pointerId, data: next, previous: p, changed: strokes.length !== data.strokes.length }
          setPreviewData(next)
        } else {
          const pressure = event.pointerType === 'pen' && event.pressure > 0 ? Math.max(.15, event.pressure) : .7
          const stroke: MapStroke = { id: crypto.randomUUID(), color, kind: tool === 'highlight' ? 'highlight' : 'pen', shape: ['line', 'circle', 'arrow'].includes(tool) ? tool as 'line' | 'circle' | 'arrow' : 'free', width: thickness * (tool === 'highlight' ? 6 : 1) / viewRef.current.scale / imageSize.current.width, points: [{ ...p, pressure }] }
          draftRef.current = stroke; setDraft(stroke)
          gesture.current = { kind: 'draw', pointer: event.pointerId, data, previous: p, changed: false }
        }
      }
      return
    }
    setDragging(true)
  }

  function pointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return
    event.preventDefault()
    const before = [...pointers.current.values()]
    pointers.current.set(event.pointerId, point(event))
    const after = [...pointers.current.values()]
    const g = gesture.current
    if (g && g.pointer === event.pointerId && after.length === 1) {
      const p = annotationPoint(point(event), viewRef.current, imageSize.current)
      if (g.kind === 'draw' && draftRef.current) {
        if (tool === 'line' || tool === 'circle' || tool === 'arrow') {
          const start = draftRef.current.points[0]
          const pressure = event.pointerType === 'pen' && event.pressure > 0 ? Math.max(.15, event.pressure) : .7
          let points: InkPoint[]
          if (tool === 'line') points = [start, { ...p, pressure }]
          else if (tool === 'circle') {
            const rx = Math.max(Math.abs(p.x - start.x), .0001), ry = Math.max(Math.abs(p.y - start.y), .0001)
            points = Array.from({ length: 49 }, (_, i) => { const theta = Math.PI * 2 * i / 48; return { x: start.x + Math.cos(theta) * rx, y: start.y + Math.sin(theta) * ry, pressure } })
          } else {
            const dx = (p.x - start.x) * imageSize.current.width, dy = (p.y - start.y) * imageSize.current.height
            const angle = Math.atan2(dy, dx), head = Math.min(Math.hypot(dx, dy) * .28, 18 / viewRef.current.scale), spread = Math.PI / 7
            const arrowPoint = (r: number) => ({ x: p.x - head * Math.cos(angle + r) / imageSize.current.width, y: p.y - head * Math.sin(angle + r) / imageSize.current.height, pressure })
            points = [start, { ...p, pressure }, arrowPoint(-spread), { ...p, pressure }, arrowPoint(spread)]
          }
          draftRef.current = { ...draftRef.current, points }; setDraft(draftRef.current)
          g.previous = p
          return
        }
        const samples = event.nativeEvent.getCoalescedEvents?.() ?? []
        const box = event.currentTarget.getBoundingClientRect()
        const points: InkPoint[] = (samples.length ? samples : [event.nativeEvent]).map((sample) => ({
          ...annotationPoint({ x: sample.clientX - box.left, y: sample.clientY - box.top }, viewRef.current, imageSize.current),
          pressure: sample.pointerType === 'pen' && sample.pressure > 0 ? Math.max(.15, sample.pressure) : .7,
        }))
        draftRef.current = { ...draftRef.current, points: [...draftRef.current.points, ...points] }
        setDraft(draftRef.current)
      } else if (g.kind === 'erase') {
        const strokes = g.data.strokes.filter((s) => !strokeHit(s, g.previous, p, 12 / viewRef.current.scale / imageSize.current.width, imageSize.current.height / imageSize.current.width))
        g.changed ||= strokes.length !== g.data.strokes.length
        g.data = { ...g.data, strokes }; setPreviewData(g.data)
      } else if (g.kind === 'move-note') {
        g.data = { ...g.data, notes: g.data.notes.map((note) => note.id === g.noteId ? { ...note, x: Math.max(0, Math.min(1 - note.width, note.x + p.x - g.previous.x)), y: Math.max(0, Math.min(.98, note.y + p.y - g.previous.y)) } : note) }
        g.changed = true; setPreviewData(g.data)
      }
      g.previous = p
      return
    }
    if (before.length >= 2) {
      const oldDistance = distance(before[0], before[1])
      if (oldDistance > 0) zoom(distance(after[0], after[1]) / oldDistance, center(before[0], before[1]), center(after[0], after[1]))
    } else {
      update({ ...viewRef.current, x: viewRef.current.x + after[0].x - before[0].x, y: viewRef.current.y + after[0].y - before[0].y })
    }
  }

  function pointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    const g = gesture.current
    if (g?.pointer === event.pointerId) {
      if (g.kind === 'note' && event.type !== 'pointercancel') setEditor({ id: crypto.randomUUID(), ...g.previous, text: '' })
      finishGesture(event.type === 'pointercancel')
    }
    pointers.current.delete(event.pointerId)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    setDragging(pointers.current.size > 0)
  }

  function imageError() {
    setLoaded(false)
    if (format === 'svg' && map.resources.png) setFormat('png')
    else setFailed(true)
  }

  return <div ref={shell} className={`map-viewer${fullscreen ? ' is-fullscreen' : ''}`}>
    <div className="map-tools" role="toolbar" aria-label={t("地图阅读工具")}>
      <strong className="map-tools-title">{map.title}</strong>
      <div className="map-tool-buttons">
        <button type="button" disabled={!loaded || !annotations.ready} aria-pressed={annotating} onClick={() => { finishGesture(); setAnnotating(!annotating) }}><Pencil size={18} />{t("批注模式")}{annotating ? t("：开") : t("：关")}</button>
        <button type="button" onClick={() => zoom(1 / 1.25)} disabled={!loaded} aria-label={t("缩小地图")} title="缩小"><Minus size={19} /></button>
        <output className="map-scale" aria-label={t("缩放比例")}>{loaded ? `${Math.round(view.scale * 100)}%` : '—'}</output>
        <button type="button" onClick={() => zoom(1.25)} disabled={!loaded} aria-label={t("放大地图")} title="放大"><Plus size={19} /></button>
        <button type="button" onClick={reset} disabled={!loaded} aria-label={t("恢复默认视图")} title={t("恢复默认视图")}><RotateCcw size={18} /><span>{t("重置")}</span></button>
        <button type="button" ref={fullscreenButton} onClick={() => void toggleFullscreen()} aria-label={fullscreen ? t("退出全屏") : t("全屏查看地图")} aria-pressed={fullscreen} title={fullscreen ? t("退出全屏") : t("全屏")}>{fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}<span>{fullscreen ? t("退出全屏") : t("全屏")}</span></button>
      </div>
    </div>
    {annotating && <div className="map-annotation-tools" role="toolbar" aria-label={t("批注工具")}>
      <div className="map-tool-buttons">{([
        ['pan', t("移动地图"), Hand], ['pen', t("画笔"), Pencil], ['line', t("画直线"), Pencil], ['circle', t("画圈"), Pencil], ['arrow', t("画箭头"), Pencil], ['highlight', t("荧光笔"), Highlighter], ['eraser', t("橡皮擦（整笔擦除）"), Eraser], ['note', t("文字便签"), StickyNote],
      ] as const).map(([value, label, Icon]) => <button type="button" key={value} aria-label={label} title={label} aria-pressed={tool === value} onClick={() => { finishGesture(); setTool(value) }}><Icon size={18} /><span>{value === 'pan' ? t("移动") : value === 'note' ? t("便签") : value === 'eraser' ? t("橡皮") : label}</span></button>)}
      <label className="map-color-label">{t("颜色")}<input type="color" aria-label={t("笔迹颜色")} value={color} list="map-ink-colors" onChange={(event) => setColor(event.target.value)} /></label>
      <datalist id="map-ink-colors">{['#c43b36', '#245ca6', '#277449', '#7d43a5', '#f2c94c', '#253746'].map((c) => <option key={c} value={c} />)}</datalist>
      <label>{t("粗细")}<select aria-label={t("笔画粗细")} value={thickness} onChange={(event) => setThickness(Number(event.target.value))}><option value={2}>{t("细")}</option><option value={3}>{t("中")}</option><option value={6}>{t("粗")}</option><option value={10}>{t("特粗")}</option></select></label>
      <button type="button" aria-label={t("撤销批注")} disabled={!annotations.history.undo} onClick={annotations.undo}><Undo2 size={18} /></button>
      <button type="button" aria-label={t("重做批注")} disabled={!annotations.history.redo} onClick={annotations.redo}><Redo2 size={18} /></button>
      <button type="button" aria-label={t("清空本讲笔记")} onClick={() => setConfirmClear(true)} disabled={!annotations.data.strokes.length && !annotations.data.notes.length}><Trash2 size={18} /></button></div>
      <p>{t("书写时单指绘制，双指移动/缩放；“移动”工具用于单指或鼠标平移。橡皮按整笔擦除。便签拖动标题栏，点击正文编辑。")}</p>
    </div>}
    <div className="map-save-status" role="status">{t(annotations.status)}<span>{t("仅此浏览器保存，清理网站数据会删除笔记。")}</span>{annotations.ready && <button type="button" onClick={annotations.exportBackup}>{t('导出备份')}</button>}</div>
    {annotations.error && <div className="map-resource-status" role="alert">{t(annotations.error)}{annotations.ready && <button type="button" onClick={annotations.retry}>{t("重试保存")}</button>}</div>}
    <p className="map-help" id="map-gesture-help">{t("滚轮缩放 · 拖动平移 · 触屏双指缩放 · 键盘 + / − 缩放，方向键移动，0 重置")}</p>
    {format === 'png' && map.resources.svg && !failed && <p className="map-resource-status" role="status">{t("矢量地图加载失败，已尝试使用 PNG 备用图片。")}</p>}
    <div ref={viewport} className={`map-viewport${dragging ? ' is-dragging' : ''}${annotating && tool !== 'pan' ? ' is-annotating' : ''}`} tabIndex={0} role="region" aria-label={t("{0}，可缩放和平移", map.title)} aria-describedby="map-gesture-help" aria-busy={!loaded && !failed}
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={pointerEnd} onLostPointerCapture={(event) => { if (gesture.current?.pointer === event.pointerId) finishGesture(true); pointers.current.delete(event.pointerId); setDragging(pointers.current.size > 0) }}
      onKeyDown={(event) => {
        if (!loaded) return
        if (event.ctrlKey || event.metaKey) {
          if (annotating && event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) annotations.redo(); else annotations.undo() }
          return
        }
        const movements: Record<string, Point> = { ArrowLeft: { x: 60, y: 0 }, ArrowRight: { x: -60, y: 0 }, ArrowUp: { x: 0, y: 60 }, ArrowDown: { x: 0, y: -60 } }
        if (['+', '=', '-', '0', ...Object.keys(movements)].includes(event.key)) event.preventDefault()
        if (event.key === '+' || event.key === '=') zoom(1.25)
        else if (event.key === '-') zoom(1 / 1.25)
        else if (event.key === '0') reset()
        else if (movements[event.key]) update({ ...viewRef.current, x: viewRef.current.x + movements[event.key].x, y: viewRef.current.y + movements[event.key].y })
      }}>
      {!failed && <div className="map-world" style={{ opacity: loaded ? 1 : 0, width: imageSize.current.width || undefined, height: imageSize.current.height || undefined, transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}><img key={format} src={map.resources[format]} alt={map.title} draggable={false} className="map-image" onError={imageError}
        onLoad={(event) => { imageSize.current = { width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight }; setLoaded(true); reset() }}
        style={{ width: imageSize.current.width || undefined, height: imageSize.current.height || undefined }} />
        {loaded && <MapAnnotationLayer data={previewData ?? annotations.data} draft={draft} width={imageSize.current.width} height={imageSize.current.height} selected={editor?.id ?? null} interactive={annotating && tool !== 'pan'} onSelect={(id) => { const note = annotations.current.current.notes.find((n) => n.id === id); if (note) setEditor({ id, x: note.x, y: note.y, text: note.text }) }} onDelete={(id) => annotations.commit({ ...annotations.current.current, notes: annotations.current.current.notes.filter((n) => n.id !== id) })} />}
      </div>}
      {!loaded && !failed && <div className="map-message" role="status">{t("正在加载地图…")}</div>}
      {failed && <div className="map-message" role="alert"><h2>{t("地图暂时无法打开")}</h2><p>{t("文件可能已移除或加载失败，请检查连接后重试，或返回目录查看其他讲次。")}</p><button type="button" className="button button-secondary" onClick={() => { setFailed(false); setFormat(map.format ?? 'svg') }}>{t("重新加载")}</button></div>}
    </div>
    {editor && <div className="map-note-editor" role="dialog" aria-modal="true" aria-label={t("编辑文字便签")} onKeyDown={(event) => { if (event.key === 'Escape') setEditor(null) }}>
      <label>{t("文字便签")}<textarea autoFocus rows={4} value={editor.text} maxLength={20000} onChange={(event) => setEditor({ ...editor, text: event.target.value })} /></label>
      <div><button type="button" className="button button-secondary" onClick={() => setEditor(null)}>{t("取消")}</button><button type="button" className="button button-primary" disabled={!editor.text.trim() || busySaving} onClick={() => {
        setBusySaving(true)
        const data = annotations.current.current
        const exists = data.notes.some((n) => n.id === editor.id)
        annotations.commit({ ...data, notes: exists ? data.notes.map((n) => n.id === editor.id ? { ...n, text: editor.text } : n) : [...data.notes, { ...editor, x: Math.min(.75, Math.max(0, editor.x)), y: Math.min(.95, Math.max(0, editor.y)), width: .22, fontSize: 14 / viewRef.current.scale / imageSize.current.width, color }] })
        setEditor(null); setBusySaving(false)
      }}>{t("保存便签")}</button></div>
    </div>}
    {confirmClear && <div className="map-note-editor" role="alertdialog" aria-modal="true" aria-label={t("确认清空本讲笔记")}><h2>{t("清空本讲全部笔记？")}</h2><p>{t("只删除当前讲次的笔迹和便签，不会修改地图。可在本次会话撤销。")}</p><div><button autoFocus type="button" className="button button-secondary" onClick={() => setConfirmClear(false)}>{t("取消")}</button><button type="button" className="button button-primary" onClick={() => { annotations.commit(emptyMapAnnotations()); setConfirmClear(false) }}>{t("确认清空")}</button></div></div>}
  </div>
}
