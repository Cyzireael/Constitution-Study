import { useLanguage } from '../core/LanguageContext'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { GraphCanvas } from '../components/GraphCanvas'
import { RelationEditor } from '../components/RelationEditor'
import { useSubject } from '../core/SubjectContext'
import { watchCourseCatalog } from '../content/knowledge/course-browser'
import { entryReadingHref, type Catalog } from '../content/knowledge/course-catalog'
import { changeCourseRelation, courseRelationsKey, readCourseRelations } from '../content/knowledge/course-relations'
import { buildGraph, graphLimit, projectGraph, relationLabels, scopeGraph, undirected } from '../content/knowledge/graph'
import { relationTypes, type ID, type Relation, type RelationType } from '../content/knowledge/model'
import { relationOverridesKey, type RelationChange } from '../content/knowledge/relation-overrides'
import '../styles/knowledge-graph.css'

export function KnowledgeGraphPage() {
  const {t} = useLanguage()
  const [catalog, setCatalog] = useState<Catalog>()
  const [failed, setFailed] = useState(false)
  useEffect(() => watchCourseCatalog((data) => { setCatalog(data); setFailed(false) }, () => setFailed(true)), [])
  if (!catalog) return <p role={failed ? 'alert' : 'status'}>{failed ? t("无法加载本地知识库，请检查本地讲次快照。") : t("正在加载知识图谱…")}</p>
  return <KnowledgeGraph catalog={catalog} />
}

const relationKeys = { legacy: relationOverridesKey, course: courseRelationsKey }
const readStorage = () => ({ legacy: localStorage.getItem(relationKeys.legacy), course: localStorage.getItem(relationKeys.course) })

function loadOverrides(catalog: Catalog) {
  try {
    const raw = readStorage()
    const projected = readCourseRelations(catalog,raw)
    return { raw, data:projected.data, held:projected.held, problem:'' }
  } catch (error) {
    return { raw: { legacy: null, course: null }, data: catalog.base, held:[],
      problem: error instanceof Error ? error.message : '本地关系存储不可用。' }
  }
}

function KnowledgeGraph({ catalog }: { catalog: Catalog }) {
  const {t} = useLanguage()
  const [stored, setStored] = useState(() => loadOverrides(catalog))
  const { data } = stored
  const [scope, setScope] = useState('')
  const [params] = useSearchParams()
  const [audit, setAudit] = useState(false)
  const [types, setTypes] = useState(() => new Set<RelationType>(relationTypes))
  const [subject, setSubject] = useState('')
  const [page, setPage] = useState(0)
  const [query, setQuery] = useState('')
  const [localCenter, setLocalCenter] = useState<ID>()
  const [selected, setSelected] = useState<ID>()
  const [expanded, setExpanded] = useState(() => new Set<ID>())
  const [folded, setFolded] = useState(false)
  const [locate, setLocate] = useState(0)
  const [form, setForm] = useState<{ initial?: Relation }>()
  const [notice, setNotice] = useState('')
  const navigate = useNavigate()
  const { subject: currentSubject, setSubject: chooseSubject } = useSubject()
  const global = params.get('scope') === 'all'
  const learningData = useMemo(() => catalog.learning ? { ...data, nodes:catalog.learning.base.nodes } : data,[catalog,data])
  const graph = useMemo(() => buildGraph(scopeGraph(learningData, (id) => catalog.view.lectureFor(id)?.id, scope), audit, types),
    [catalog, learningData, audit, types, scope])
  const defaultCenter = graph.nodes.get(data.relations[0]?.from)?.id ?? graph.nodes.keys().next().value
  const requested = params.get('node')
  const intended = localCenter ?? (requested && (catalog.view.resolveNodeId ? catalog.view.resolveNodeId(requested) : requested))
  const center = global ? undefined : (intended && graph.nodes.has(intended) ? intended : defaultCenter)
  const active = selected ?? center
  const display = useMemo(() => projectGraph(graph, { subject, center, expanded, page, folded }),
    [graph, subject, center, expanded, page, folded])
  const names = useMemo(() => new Map(data.subjects.map(({ id, title }) => [id, title])), [data.subjects])
  const lectureName = (id: ID) => catalog.view.lectureFor(id)?.title ?? ''
  const name = (id: ID) => graph.nodes.get(id)?.title ?? learningData.nodes.find((node) => node.id === id)?.title ?? t("未找到节点")
  const queryText = query.trim().normalize('NFKC').toLowerCase()
  const suggestions = queryText ? [...graph.nodes.values()].filter((node) =>
    [node.title, ...(node.aliases ?? [])].some((title) => title.normalize('NFKC').toLowerCase().includes(queryText))).slice(0, 15) : []
  const eligible = new Set(display.items.map(({ node }) => node.id))
  const reviewed = (center ? graph.edges.filter((edge) => eligible.has(edge.from) && eligible.has(edge.to))
    : graph.edges.filter((edge) => !subject || graph.nodes.get(edge.from)?.subjectId === subject || graph.nodes.get(edge.to)?.subjectId === subject))
  const [relationPage, setRelationPage] = useState(0)
  const relationPages = Math.max(1, Math.ceil(reviewed.length / 16))
  const currentRelationPage = Math.min(relationPage, relationPages - 1)

  useEffect(() => {
    if (params.has('node')) setScope('')
    setLocalCenter(undefined)
    setSelected(undefined)
    setExpanded(new Set())
    setFolded(false)
    setPage(0)
  }, [params])

  useEffect(() => {
    setStored(loadOverrides(catalog))
    const refresh = (event: StorageEvent) => {
      if (event.key === relationKeys.legacy || event.key === relationKeys.course) setStored(loadOverrides(catalog))
    }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [catalog])

  function change(input: RelationChange, message: string) {
    if (stored.problem) throw new Error(stored.problem)
    const current = readStorage()
    if (current.legacy !== stored.raw.legacy || current.course !== stored.raw.course) throw new Error(t("另一个窗口刚修改了关系，请刷新后重试。"))
    const next = changeCourseRelation(catalog, current, input)
    const value = next.raw[next.scope]
    if (value !== null) localStorage.setItem(relationKeys[next.scope], value)
    setStored(loadOverrides(catalog))
    setNotice(message)
  }

  function manage(input: RelationChange, message: string) {
    try { change(input, message) }
    catch (error) { setNotice(error instanceof Error ? error.message : t("未能保存关系。")) }
  }

  function position(id: ID) {
    setSelected(id)
    setLocate((value) => value + 1)
    if (!global) { setLocalCenter(id); setExpanded(new Set()); setFolded(false) }
    else {
      const node = graph.nodes.get(id)
      const nextSubject = subject && node?.subjectId !== subject ? '' : subject
      setSubject(nextSubject)
      const items = [...graph.nodes.values()].filter((item) => !nextSubject || item.subjectId === nextSubject)
      setPage(Math.floor(items.findIndex((item) => item.id === id) / graphLimit))
    }
    setQuery('')
  }

  function openNode(id: ID) {
    const lecture = catalog.view.lectureFor(id)
    if (!lecture) return
    if (currentSubject.subjectId !== lecture.courseId) chooseSubject(lecture.courseId)
    navigate(entryReadingHref(catalog.view, { kind: 'node', id }))
  }

  function toggleExpansion(id: ID) {
    if (center === id) { setFolded((value) => !value); return }
    setExpanded((old) => {
      const next = new Set(old)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return <div className="knowledge-graph">
    <header className="graph-header"><div><h1>{t("知识图谱")}</h1><p>{center ? t("局部 · {0} · {1}", lectureName(center), name(center)) : t("全局 · 按学科和讲次浏览知识节点")}</p></div>
      <div className="graph-actions"><Link to={center ? `/graph?node=${encodeURIComponent(center)}` : '/graph'} aria-current={!global ? 'page' : undefined}>{t("局部图谱")}</Link>
        <Link to="/graph?scope=all" aria-current={global ? 'page' : undefined}>{t("全局图谱")}</Link>
        <button type="button" aria-pressed={audit} onClick={() => setAudit(!audit)}>{t("审核模式")}</button>
        <button type="button" disabled={!!stored.problem || data.nodes.length < 2} onClick={() => setForm({})}><Plus size={16} />{t("创建关系")}</button>
      </div></header>
    {stored.problem && <p role="alert">{t(stored.problem)}</p>}
    {requested && catalog.view.resolveNodeId && !catalog.view.resolveNodeId(requested) && <p role="status">{t("原图谱节点已删除或当前不可用。")}</p>}
    {audit && !!stored.held.length && <details><summary>{stored.held.length} {t("条保留但暂未显示的关系")}</summary><ul>{stored.held.map(({edge,reason})=>
      <li key={edge.id}>{edge.from} → {edge.to} · {reason}</li>)}</ul></details>}
    <div className="graph-layout">
      <aside className="graph-sidebar">
        <label>{t("查找知识节点")}<input type="search" value={query} placeholder={t("输入节点名称")} onChange={(event) => setQuery(event.target.value)} /></label>
        {queryText && <ul className="graph-search-results">{suggestions.length
          ? suggestions.map((node) => <li key={node.id}><button type="button" onClick={() => position(node.id)}>{lectureName(node.id)} · {node.title}</button></li>)
          : <li>{t("没有匹配节点")}</li>}</ul>}
        <label>{t("学科")}<select value={subject} onChange={(event) => { setSubject(event.target.value); setPage(0); setRelationPage(0) }}>
          <option value="">{t("全部学科")}</option>{data.subjects.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
        </select></label>
        <label>{t("讲次范围")}<select value={scope} onChange={(event) => {
          setScope(event.target.value); setLocalCenter(undefined); setSelected(undefined)
          setExpanded(new Set()); setFolded(false); setPage(0); setRelationPage(0)
        }}>
          <option value="">{t("全部讲次")}</option>{[...catalog.lectures.values()].map(({ lecture }) =>
            <option key={lecture.id} value={lecture.id}>{lecture.courseTitle} · {lecture.title}</option>)}
          {catalog.lectures.size > 1 && <option value="cross">{t("仅跨讲关系")}</option>}
        </select></label>
        <fieldset><legend>{t("关系类型与图例")}</legend>
          {relationTypes.map((type) => <label key={type} className="graph-filter">
            <input type="checkbox" checked={types.has(type)} onChange={(event) => {
              const checked = event.target.checked
              setTypes((old) => { const next = new Set(old); if (checked) next.add(type); else next.delete(type); return next })
            }} /><span data-type={type} className="graph-edge-key" />{t(relationLabels[type])} <small>{undirected(type) ? '↔' : '→'}</small>
          </label>)}
          <p className="graph-legend"><span />{t("实线 · 已确认")}</p><p className="graph-legend"><span data-dash="true" />{t("虚线 · 待审核")}</p>
        </fieldset>
        {active && <section className="graph-selection"><h2>{t("当前节点")}</h2>
          {eligible.has(active) ? <select aria-label={t("选择图谱节点")} value={active} onChange={(event) => setSelected(event.target.value)}>
            {display.items.map(({ node }) => <option key={node.id} value={node.id}>{lectureName(node.id)} · {node.title}</option>)}
          </select> : <p>{name(active)}</p>}
          <button type="button" onClick={() => openNode(active)}>{t("打开知识单元")}</button>
          <Link to={`/compare?add=${encodeURIComponent(active)}`}>{t("加入对比")}</Link>
          <button type="button" onClick={() => navigate(`/graph?node=${encodeURIComponent(active)}`)}>{t("以此为中心")}</button>
          {center && eligible.has(active) && <button type="button" onClick={() => toggleExpansion(active)}>
            {(center === active ? !folded : expanded.has(active)) ? t("折叠关联") : t("展开关联")}
          </button>}
        </section>}
      </aside>
      <div className="graph-body">
        <GraphCanvas key={center ?? 'all'} projection={display} center={center} selected={active} locate={locate}
          subjectName={(id) => names.get(id) ?? ''} onOpen={openNode} onSelect={setSelected} />
        <div className="graph-stats">
          <span>{display.items.length} {t("个节点 ·")} {display.edges.length} {t("条关系")}</span>
          {display.clipped && <span>{t("已达局部显示上限，筛选关系或另选中心可查看其余节点。")}</span>}
          {!display.edges.length && <span>{audit ? t("当前范围无匹配关系。") : t("当前范围无已确认关系，可打开审核模式。")}</span>}
          {global && display.pages > 1 && <span className="graph-pager">
            <button type="button" aria-label={t("上一页节点")} disabled={!display.page} onClick={() => setPage(display.page - 1)}><ChevronLeft size={16} /></button>
            {display.page + 1} / {display.pages}
            <button type="button" aria-label={t("下一页节点")} disabled={display.page + 1 >= display.pages} onClick={() => setPage(display.page + 1)}><ChevronRight size={16} /></button>
          </span>}
        </div>
      </div>
    </div>
    <section className="graph-relations" aria-label={t("关系管理")}><h2>{t("关系管理")}</h2>
      <p role="status">{t(notice) || (audit ? t("已显示当前范围的待审核关系。") : t("当前只显示已确认关系。"))}</p>
      {!reviewed.length ? <p>{t("当前范围没有可管理的关系。")}</p> : <ul>{reviewed.slice(currentRelationPage * 16, currentRelationPage * 16 + 16).map((edge) => {
        const rationale = edge.rationale
        return <li key={edge.id} data-relation-status={edge.status}>
          <div><strong>{lectureName(edge.from)} · {name(edge.from)} {undirected(edge.type) ? '↔' : '→'} {lectureName(edge.to)} · {name(edge.to)}</strong>
            <small>{t(relationLabels[edge.type])}{edge.label ? ` · ${edge.label}` : ''} · {edge.status === 'proposed' ? t("待审核") : t("已确认")}</small>
            {rationale && <p>{rationale}</p>}
          </div>
          <div className="graph-actions">
            <button type="button" disabled={!!stored.problem} onClick={() => setForm({ initial: edge })}>{t("编辑")}</button>
            {audit && edge.status === 'proposed' && <button type="button" disabled={!!stored.problem}
              onClick={() => manage({ kind: 'write', relation: { ...edge, status: 'confirmed' } }, t("已确认所选关系。"))}>{t("确认关系")}</button>}
            <button type="button" disabled={!!stored.problem} onClick={() => {
              if (window.confirm(t("删除这条知识关系？对应知识节点和正文会保留。"))) manage({ kind: 'remove', id: edge.id }, t("已删除所选关系。"))
            }}>{t("删除关系")}</button>
          </div>
        </li>})}</ul>}
      {relationPages > 1 && <div className="graph-pager">
        <button type="button" disabled={currentRelationPage === 0} onClick={() => setRelationPage(currentRelationPage - 1)}>{t("上一页关系")}</button>
        {currentRelationPage + 1} / {relationPages}
        <button type="button" disabled={currentRelationPage + 1 >= relationPages} onClick={() => setRelationPage(currentRelationPage + 1)}>{t("下一页关系")}</button>
      </div>}
    </section>
    {form && <RelationEditor data={learningData} lectureName={lectureName} from={active} initial={form.initial} onClose={() => setForm(undefined)} onSave={(relation) => {
      change({ kind: 'write', relation }, relation.status === 'proposed' ? t("已保存为待审核关系。") : t("已保存关系。"))
      if (relation.status === 'proposed') setAudit(true)
    }} />}
  </div>
}
