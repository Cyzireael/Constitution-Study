import { ReadingMenu } from '../components/ReadingMenu'
import { useLanguage } from '../core/LanguageContext'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AlignLeft, Ellipsis, Check, ChevronDown, Columns3, FileText, LocateFixed, Network, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useSubject } from '../core/SubjectContext'
import { watchCourseCatalog } from '../content/knowledge/course-browser'
import type { Catalog, CourseView } from '../content/knowledge/course-catalog'
import { firstLecture, lectureFromPath, readingHref, registeredLectures, type Lecture } from '../content/knowledge/course-registry'
import { ReadingTabs } from '../components/ReadingTabs'
import type { Tab } from '../content/knowledge/workspace'
import { nodeAt, nodeTrail, readingDestination } from '../content/knowledge/reading'
import type { Entry, ID } from '../content/knowledge/model'
import { StructureDirectory } from '../components/StructureDirectory'
import { ReadingFavorites } from '../components/ReadingFavorites'
import { ReadingEntry } from '../components/ReadingEntry'
import '../styles/lecture-reading.css'

export function LectureReadingPage() {
  const {t} = useLanguage()
  const { subject, setSubject } = useSubject()
  const { lectureId } = useParams()
  const destination = lectureId ? lectureFromPath(`/course/${lectureId}`) : undefined
  useEffect(() => {
    if (destination && subject.subjectId !== destination.courseId) setSubject(destination.courseId)
  }, [destination, setSubject, subject.subjectId])
  if (lectureId && !registeredLectures.some(({ id }) => id === lectureId)) {
    return <div className="empty-panel"><h1>{t("讲次未登记")}</h1><Link to={firstLecture.path}>{t("返回课程阅读")}</Link></div>
  }
  const fallback = destination ?? registeredLectures.find(({ courseId }) => courseId === subject.subjectId)
  if (!fallback) {
    return <div className="empty-panel"><h1>{t("课程阅读")}</h1><p>{t("当前学科暂无可阅读讲次，请通过学科切换选择已登记的课程。")}</p></div>
  }
  return <LectureReader fallback={fallback} />
}

function LectureReader({ fallback }: { fallback: Lecture }) {
  const {t} = useLanguage()
  const [loaded, setLoaded] = useState<Catalog>()
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [closedDirectories, setClosedDirectories] = useState({ left: false, right: false })
  useEffect(() => watchCourseCatalog((catalog) => { setLoaded(catalog); setError(false) }, () => setError(true)), [attempt])

  if (error) return <div className="empty-panel" role="alert"><h1>{t("无法加载课程阅读")}</h1><p>{t("请检查本地已验收快照是否可用，再重新载入。")}</p><button type="button" onClick={() => { setError(false); setAttempt(attempt + 1) }}>{t("重新载入")}</button></div>
  if (!loaded) return <p role="status">{t("正在加载课程知识库…")}</p>
  const view = loaded.learning?.view ?? loaded.view
  const lectureForTab = ({ at, unit, lectureId }: Tab) => view.lectureFor(unit ?? at ?? '')
    ?? (lectureId ? registeredLectures.find(({ id }) => id === lectureId) : firstLecture) ?? fallback
  return <>
    <ReadingTabs fallback={fallback} label={(tab) => {
      const lecture = lectureForTab(tab)
      const id = tab.unit ?? tab.at
      const node = id && nodeTrail(view, id).at(-1)
      return (node && nodeAt(view, node)?.title) || lecture.courseTitle + lecture.title
    }}>{(tab, position) => {
      const lecture = lectureForTab(tab)
      const entry = loaded.lectures.get(lecture.id)
      return entry ? <ReadingWorkspace key={tab.id + ':' + lecture.id} lecture={lecture} roots={loaded.learning?.entries(entry.roots.map(id=>({kind:'node',id}))).map(({id})=>id)??entry.roots} view={view} catalog={loaded}
        lectures={[...loaded.lectures.values()].map((value) => value.lecture).filter((item) => item.courseId === lecture.courseId)}
        tab={tab} onScrollPosition={position} directoryOpen={!closedDirectories[tab.side]}
        onDirectoryToggle={() => setClosedDirectories((previous) => ({ ...previous, [tab.side]: !previous[tab.side] }))} /> : <section className="empty-panel" role="alert">
        <h1>{lecture.courseTitle}{lecture.title}</h1><p>{t("此讲次的本地快照暂不可用。")}</p>
        <Link to={readingHref(fallback)}>{t("返回课程阅读")}</Link>
      </section>
    }}</ReadingTabs>
  </>
}

function ReadingWorkspace({ lecture, lectures, roots, view, catalog, tab, onScrollPosition, directoryOpen: wideOpen, onDirectoryToggle }: {
  lecture: Lecture; lectures: Lecture[]; roots: ID[]; view: CourseView; catalog: Catalog; tab: Tab; onScrollPosition: (scroll: number) => void
  directoryOpen: boolean; onDirectoryToggle: () => void
}) {
  const {t} = useLanguage()
  const unit = tab.unit ? nodeAt(view,tab.unit)?.id : undefined
  const selectedUnit = unit && view.lectureFor(unit)?.id===lecture.id ? unit : undefined
  const at = tab.at && (view.resolveEntry({kind:'node',id:tab.at})?.value.id ?? view.resolveEntry({kind:'block',id:tab.at})?.value.id)
  const unavailable = (tab.unit&&!unit) || (tab.at&&!at)
  const requested = at && view.lectureFor(at)?.id===lecture.id ? at : selectedUnit??roots[0]
  const trail = requested ? nodeTrail(view, requested) : []
  const target = selectedUnit && !trail.includes(selectedUnit) ? selectedUnit : trail.length ? requested : roots[0]
  const targetNode = target ? nodeTrail(view, target).at(-1) : undefined
  const [active, setActive] = useState(targetNode)
  const [collapsed, setCollapsed] = useState(() => new Set<ID>())
  const directoryId = useId()
  const directory = useRef<HTMLElement>(null)
  const pane = useRef<HTMLElement>(null)
  const frame = useRef(0)
  const [compact, setCompact] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const directoryOpen = compact ? drawerOpen : wideOpen
  useLayoutEffect(() => {
    const container = pane.current?.closest('.workspace-pane')
    if (!container) return
    const observer = new ResizeObserver(([entry]) => {
      setCompact(entry.contentRect.width <= 780)
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [])
  const directoryToggleLabel = t(directoryOpen ? '收起课程目录' : '展开课程目录')

  function href(id?: ID, scopedUnit?: ID) {
    return readingHref((id && view.lectureFor(id)) || lecture, { at: id, unit: scopedUnit })
  }

  function reveal(id: ID) {
    setCollapsed((previous) => {
      const next = new Set(previous)
      for (const ancestor of nodeTrail(view, id)) next.delete(ancestor)
      return next
    })
  }

  useLayoutEffect(() => {
    cancelAnimationFrame(frame.current)
    if (!target || !pane.current) return
    const container = pane.current
    const element = container.querySelector<HTMLElement>(`[data-reading-anchor="${CSS.escape(target)}"]`)
    if (tab.scroll !== undefined) { container.scrollTop = tab.scroll; return }
    if (element && container.contains(element)) {
      container.scrollTop += element.getBoundingClientRect().top - container.getBoundingClientRect().top - 14
      setActive(targetNode)
    } else container.scrollTop = 0
  }, [selectedUnit, target, targetNode])

  useEffect(() => {
    if (!targetNode) return
    const ancestors = nodeTrail(view, targetNode)
    setCollapsed((previous) => {
      if (!ancestors.some((id) => previous.has(id))) return previous
      const next = new Set(previous)
      for (const id of ancestors) next.delete(id)
      return next
    })
  }, [targetNode, view])
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  function readPosition() {
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      const container = pane.current
      if (!container) return
      if (Math.abs(container.scrollTop - (tab.scroll ?? -2)) >= 1) onScrollPosition(container.scrollTop)
      const point = container.getBoundingClientRect().top + 35
      const headings = Array.from(container.querySelectorAll<HTMLElement>('[data-reading-position]'))
      const current = headings.filter((heading) => heading.getBoundingClientRect().top <= point).at(-1) ?? headings[0]
      if (current) setActive(current.dataset.readingPosition)
    })
  }

  function locateCurrent() {
    if (!active) return
    reveal(active)
    requestAnimationFrame(() => {
      const button = directory.current?.querySelector<HTMLElement>(`[data-directory-id="${CSS.escape(active)}"]`)
      const list = directory.current?.querySelector<HTMLElement>('.reading-directory-list')
      if (!button || !list) return
      list.scrollTop += button.getBoundingClientRect().top - list.getBoundingClientRect().top - 12
      button.focus({ preventScroll: true })
    })
  }

  function referenceHref(entry: Entry) {
    const destination = readingDestination(view, entry, selectedUnit)
    return href(destination.target, destination.unit)
  }

  return <div className="lecture-reading">
    <header className="reading-header">
      <div className="reading-title">
        {lectures.length > 1 ? <ReadingMenu className="lecture-menu" label={t("切换讲次，当前{0}", lecture.title)}
          trigger={<h1>{lecture.courseTitle}{lecture.title}<ChevronDown size={18} /></h1>}>
          {lectures.map(item => <Link key={item.id} to={readingHref(item)} aria-current={lecture.id === item.id ? 'page' : undefined}>
            {item.title}{lecture.id === item.id && <Check size={15} />}
          </Link>)}
        </ReadingMenu> : <h1>{lecture.courseTitle}{lecture.title}</h1>}
        <p>{active ? nodeAt(view, active)?.title : lecture.courseTitle}</p>
      </div>
      <div className="reading-controls">
        {compact && <button type="button" className="compact-directory" title={directoryToggleLabel}
          aria-label={directoryToggleLabel} aria-controls={directoryId} aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen(!drawerOpen)}><PanelLeftOpen size={17} /></button>}
        <ReadingMenu className="mode-menu" label={t('阅读模式') + ' · ' + t(selectedUnit ? '独立单元' : '连续阅读')}
          trigger={<>{t(selectedUnit ? '独立单元' : '连续阅读')}<ChevronDown size={14} /></>}>
          <Link className="reading-control" to={href(active)} aria-current={!selectedUnit ? 'true' : undefined}>
            <AlignLeft aria-hidden="true" />{t("连续阅读")}
          </Link>
          <Link className="reading-control" to={href(active ?? roots[0], active ?? roots[0])} aria-current={selectedUnit ? 'true' : undefined}>
            <FileText aria-hidden="true" />{t("独立单元")}
          </Link>
        </ReadingMenu>
        <ReadingFavorites ids={catalog.favorites ?? []} view={view} lectures={lectures}
          href={id=>href(id,selectedUnit ? id : undefined)}/>
        <ReadingMenu className="knowledge-menu" label={t('知识工具')} trigger={<Ellipsis size={19} />}>
          <Link className="reading-control" title={t("局部图谱")} to={active ? `/graph?node=${encodeURIComponent(active)}` : '/graph'}>
            <Network aria-hidden="true" />{t("图谱")}
          </Link>
          {active && <Link className="reading-control" title={t("加入对比")} to={`/compare?add=${encodeURIComponent(active)}`}>
            <Columns3 aria-hidden="true" />{t("对比")}
          </Link>}
        </ReadingMenu>
      </div>
    </header>
    <div className="reading-layout" data-compact={compact || undefined} onKeyDown={event => {
      if (compact && drawerOpen && event.key === 'Escape') {
        setDrawerOpen(false)
        event.currentTarget.parentElement?.querySelector<HTMLButtonElement>('.compact-directory')?.focus()
      }
    }} data-directory-closed={!directoryOpen || undefined}>
      {compact && drawerOpen && <button className="directory-shade" aria-label={t('收起课程目录')} onClick={() => setDrawerOpen(false)} />}
      <div className="reading-directory-shell">
        {(!compact || drawerOpen) && <button type="button" className="reading-control reading-directory-toggle" aria-label={directoryToggleLabel}
          title={directoryToggleLabel} aria-expanded={directoryOpen} aria-controls={directoryId} onClick={compact ? () => setDrawerOpen(!drawerOpen) : onDirectoryToggle}>
          {directoryOpen ? <PanelLeftClose aria-hidden="true" /> : <PanelLeftOpen aria-hidden="true" />}
        </button>}
        <nav onClick={event => {
          if (compact && event.target instanceof Element && event.target.closest('a')) setDrawerOpen(false)
        }} ref={directory} id={directoryId} inert={!directoryOpen} className="reading-directory" aria-label={t("{0}目录", lecture.title)}>
          <div className="reading-directory-header"><h2>{t("目录")}</h2><button type="button" onClick={locateCurrent}><LocateFixed size={15} />{t("定位当前")}</button></div>
          <div className="reading-directory-list"><StructureDirectory catalog={catalog} lecture={lecture} roots={roots}
            active={active} collapsed={collapsed} reveal={reveal} href={(id)=>href(id,selectedUnit?id:undefined)}
            toggle={(id)=>setCollapsed((previous)=>{
              const next=new Set(previous)
              if(next.has(id)) next.delete(id)
              else next.add(id)
              return next
            })}/></div>
        </nav>
      </div>
      <section inert={compact && drawerOpen} ref={pane} className="reading-pane" aria-label={t("阅读正文")} tabIndex={0} onScroll={readPosition}>
        {unavailable && <p role="status" className="structure-missing">{t("原阅读位置已删除或当前不可用。可从目录选择其他单元。")}</p>}
        {tab.unit && selectedUnit && tab.unit!==selectedUnit && <p role="status" className="structure-missing">{t("原单元已合并，现显示合并目标。")}</p>}
        {(selectedUnit ? [selectedUnit] : roots).map((id) => <ReadingEntry key={id} entry={{ kind: 'node', id }}
          view={view} editView={catalog.view} editable anchorPrefix={tab.id} referenceHref={referenceHref} unitHref={(nodeId) => href(nodeId, nodeId)} depth={0} />)}
      </section>
    </div>
  </div>
}
