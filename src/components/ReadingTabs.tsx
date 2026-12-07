import { useLanguage } from '../core/LanguageContext'
import { useEffect, useReducer, useRef, type CSSProperties, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Columns2, Plus, Rows2, Square, MoveHorizontal, X } from 'lucide-react'
import { workspaceKey, restoreWorkspace, workspaceReducer, otherSide, tabLimit, type Side, type Tab } from '../content/knowledge/workspace'
import { confirmDrafts } from '../content/knowledge/body-drafts'
import { firstLecture, lectureFromPath } from '../content/knowledge/course-registry'
import '../styles/reading-workspace.css'

type Props = {
  label: (tab: Tab) => string
  children: (tab: Tab, position: (scroll: number) => void) => ReactNode
}

function parseLocation(path: string, search: string) {
  const params = new URLSearchParams(search)
  const lecture = lectureFromPath(path)
  if (!lecture) return undefined
  return { at: params.get('at') ?? undefined, unit: params.get('unit') ?? undefined,
    lectureId: lecture.id === firstLecture.id ? undefined : lecture.id }
}

function loadWorkspace() {
  try { return restoreWorkspace(window.localStorage.getItem(workspaceKey)) }
  catch { return restoreWorkspace() }
}

export function ReadingTabs({ label, children }: Props) {
  const {t} = useLanguage()
  const [state, dispatch] = useReducer(workspaceReducer, undefined, loadWorkspace)
  const route = useLocation()
  const navigate = useNavigate()
  const consumed = useRef<string | undefined>(undefined)
  const grid = useRef<HTMLDivElement>(null)
  const activeId = state.active[state.focus]
  useEffect(() => {
    const incoming = `${route.key}:${route.pathname}${route.search}`
    if (consumed.current === incoming) return
    consumed.current = incoming
    const location = parseLocation(route.pathname, route.search)
    if (!location || (!location.at && !location.unit && route.pathname === firstLecture.path)) return
    if (new URLSearchParams(route.search).has('new') && state.tabs.length < tabLimit) {
      dispatch({ type: 'open', tab: { ...location, side: state.focus, id: crypto.randomUUID() } })
    } else if (activeId) dispatch({ type: 'update', id: activeId, location })
    if (window.location.hash === `#${route.pathname}${route.search}`) navigate(firstLecture.path, { replace: true })
  }, [route.key, route.pathname, route.search, state.focus, activeId, state.tabs.length, navigate])

  useEffect(() => {
    try { window.localStorage.setItem(workspaceKey, JSON.stringify(state)) }
    catch { /* Reading remains available without storage. */ }
  }, [state])

  const separated = state.layout !== 'single'
  const horizontal = state.layout === 'horizontal'

  function pane(side: Side) {
    const tabs = state.tabs.filter((tab) => tab.side === side)
    const active = tabs.find((tab) => tab.id === state.active[side])
    if (!active) return null
    return <section className="workspace-pane" data-pane={side} data-focused={state.focus === side} aria-label={side === 'left' ? t("主窗格") : t("第二窗格")}
      onFocus={() => dispatch({ type: 'focus', side })} onPointerDown={() => dispatch({ type: 'focus', side })}>
      <div className="workspace-tab-bar" aria-label={t("阅读标签")}>
        {tabs.map((tab) => <div className="workspace-tab" data-active={tab.id === active.id} key={tab.id}>
          <button type="button" aria-pressed={tab.id === active.id} title={label(tab)} onClick={() => dispatch({ type: 'select', tab })}>{label(tab)}</button>
          <button type="button" aria-label={t("关闭标签 {0}", label(tab))} disabled={state.tabs.length === 1}
            onClick={() => { if (confirmDrafts(tab.id,true)) dispatch({ type: 'close', id: tab.id }) }}><X size={14} /></button>
        </div>)}
        <button type="button" aria-label={side === 'left' ? t("主窗格新建标签") : t("第二窗格新建标签")} disabled={state.tabs.length >= tabLimit}
          onClick={() => dispatch({ type: 'open', tab: { id: crypto.randomUUID(), side, lectureId: active.lectureId } })}><Plus size={17} /></button>
        {separated && tabs.length > 1 && <button type="button" aria-label={t("移到另一窗格")}
          onClick={() => dispatch({ type: 'move', id: active.id })}><MoveHorizontal size={16} /></button>}
      </div>
      <div onClickCapture={(event) => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
        const anchor = event.target instanceof Element ? event.target.closest('a') : null
        if (!anchor || anchor.origin !== window.location.origin || !anchor.hash.startsWith('#/')) return
        const [path, search] = anchor.hash.slice(1).split('?')
        const location = parseLocation(path, search ?? '')
        if (!location || event.defaultPrevented) return
        event.preventDefault()
        if (!confirmDrafts(active.id)) return
        if (location.at === active.at && location.unit === active.unit && location.lectureId === active.lectureId) {
          const target = event.currentTarget.querySelector<HTMLElement>(`[data-reading-anchor="${CSS.escape(location.at ?? '')}"]`)
          const body = event.currentTarget.querySelector<HTMLElement>('.reading-pane')
          if (target && body) body.scrollTop += target.getBoundingClientRect().top - body.getBoundingClientRect().top - 14
        }
        dispatch({ type: 'update', id: active.id, location })
      }}>{children(active, (scroll) => dispatch({ type: 'position', id: active.id, at: active.at, unit: active.unit, lectureId: active.lectureId, scroll }))}</div>
    </section>
  }

  return <div className="course-workspace">
    <div className="workspace-tools" aria-label={t("窗格布局")}>
      <button type="button" aria-pressed={!separated} onClick={() => dispatch({ type: 'layout', layout: 'single' })}><Square size={15} />{t("单窗")}</button>
      <button type="button" aria-pressed={horizontal} onClick={() => dispatch({ type: 'layout', layout: 'horizontal', cloneId: crypto.randomUUID() })}><Columns2 size={16} />{t("左右分屏")}</button>
      <button type="button" aria-pressed={state.layout === 'vertical'} onClick={() => dispatch({ type: 'layout', layout: 'vertical', cloneId: crypto.randomUUID() })}><Rows2 size={16} />{t("上下分屏")}</button>
    </div>
    <div ref={grid} className="workspace-grid" data-layout={state.layout} style={{ '--split-ratio': `${state.ratio / (100 - state.ratio)}fr` } as CSSProperties}>
      {pane('left')}
      {separated && <div className="workspace-separator" role="separator" aria-label={t("调整分屏比例")} tabIndex={0}
        aria-orientation={horizontal ? 'vertical' : 'horizontal'} aria-valuemin={25} aria-valuemax={75} aria-valuenow={Math.round(state.ratio)}
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
          const bounds = grid.current?.getBoundingClientRect()
          if (!bounds) return
          const ratio = horizontal ? (event.clientX - bounds.left) / bounds.width : (event.clientY - bounds.top) / bounds.height
          dispatch({ type: 'ratio', ratio: ratio * 100 })
        }}
        onKeyDown={(event) => {
          const more = horizontal ? 'ArrowRight' : 'ArrowDown'
          const less = horizontal ? 'ArrowLeft' : 'ArrowUp'
          if (event.key !== more && event.key !== less) return
          event.preventDefault()
          dispatch({ type: 'ratio', ratio: state.ratio + (event.key === more ? 5 : -5) })
        }} />}
      {separated && pane(otherSide('left'))}
    </div>
  </div>
}
