import { useLanguage } from '../core/LanguageContext'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Plus } from 'lucide-react'
import { ReadingEntry } from '../components/ReadingEntry'
import { useSubject } from '../core/SubjectContext'
import { watchCourseCatalog } from '../content/knowledge/course-browser'
import { entryReadingHref, type Catalog, type CourseView } from '../content/knowledge/course-catalog'
import { lectureFromPath } from '../content/knowledge/course-registry'
import { nodeAt } from '../content/knowledge/reading'
import type { ID, KnowledgeBase } from '../content/knowledge/model'
import { addObject, comparisonKey, comparisonObjects, copyPlan, createPlan, emptyComparisons, exportComparisons,
  importComparisons, maxBackupBytes, objectOptions, parseComparisons, removeObject, reorder, setAnalysis,
  type ComparisonPlan, type Comparisons } from '../content/knowledge/comparison'
import '../styles/comparison.css'

function readWorkspace() {
  let raw: string | null = null
  try {
    raw = window.localStorage.getItem(comparisonKey)
    return { raw, data: raw === null ? emptyComparisons() : parseComparisons(JSON.parse(raw)), problem: '' }
  } catch {
    return { raw, data: emptyComparisons(), problem: '无法读取本地比较方案。原记录已保留，可使用有效备份恢复。' }
  }
}

export function ComparisonPage() {
  const {t} = useLanguage()
  const [catalog, setCatalog] = useState<Catalog>()
  const [failure, setFailure] = useState('')
  const [request, setRequest] = useState(0)
  useEffect(() => watchCourseCatalog((next) => { setCatalog(next); setFailure('') },
    () => setFailure('无法加载最新知识库，请检查本地讲次快照。'), true), [request])

  if (!catalog) return <section className="empty-panel"><h1>{t("知识对比")}</h1>
    <p role={failure ? 'alert' : 'status'}>{t(failure) || t("正在加载知识库…")}</p>
    {failure && <button type="button" onClick={() => setRequest(request + 1)}>{t("重新加载")}</button>}
  </section>
  return <ComparisonWorkspace catalog={catalog} failure={failure} refresh={() => setRequest(request + 1)} />
}

function ComparisonWorkspace({ catalog, failure, refresh }: { catalog: Catalog; failure: string; refresh: () => void }) {
  const {t} = useLanguage()
  const { base, view } = catalog.learning ?? catalog
  const [saved, setSaved] = useState(readWorkspace)
  const latest = useRef(saved)
  const [feedback, setFeedback] = useState('')
  const [pendingImport, setPendingImport] = useState<Comparisons>()
  const importButton = useRef<HTMLInputElement>(null)
  const importRevision = useRef(0)
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const plan = saved.data.plans.find((candidate) => candidate.id === saved.data.activeId)
  const inbound = params.get('add')
  const consumed = useRef<string | null>(null)

  function persist(transform: (data: Comparisons) => Comparisons, message: string, restore = false) {
    try {
      if (latest.current.problem && !restore) throw new Error(latest.current.problem)
      if (window.localStorage.getItem(comparisonKey) !== latest.current.raw) throw new Error(t("另一页面刚更新了比较方案，请刷新后重试。"))
      const next = parseComparisons(transform(latest.current.data))
      const raw = JSON.stringify(next)
      window.localStorage.setItem(comparisonKey, raw)
      latest.current = { raw, data: next, problem: '' }
      setSaved(latest.current)
      setFeedback(message)
      return true
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : t("无法保存比较方案。"))
      return false
    }
  }

  useEffect(() => {
    if (!inbound) { consumed.current = null; return }
    if (consumed.current === inbound) return
    consumed.current = inbound
    if (!nodeAt(view, inbound)) setFeedback('此知识节点已失效，未将它添加到比较方案。')
    else persist((library) => {
      const current = library.plans.find((entry) => entry.id === library.activeId)
      const updated = addObject(current ?? createPlan(crypto.randomUUID()), inbound, view)
      return { ...library, activeId: updated.id, plans: current
        ? library.plans.map((entry) => entry.id === current.id ? updated : entry)
        : [...library.plans, updated] }
    }, t("知识节点已加入当前方案。"))
    navigate('/compare', { replace: true })
  }, [inbound, navigate, view])

  function update(change: (plan: ComparisonPlan) => ComparisonPlan, message = t("方案已保存。")) {
    if (!plan) return
    persist((data) => ({ ...data, plans: data.plans.map((candidate) => candidate.id === plan.id ? change(candidate) : candidate) }), message)
  }

  function create() {
    const entry = createPlan(crypto.randomUUID())
    persist((data) => ({ ...data, plans: [...data.plans, entry], activeId: entry.id }), t("已创建比较方案。"))
  }

  function copy() {
    if (!plan) return
    const entry = copyPlan(plan, crypto.randomUUID(), () => crypto.randomUUID())
    persist((data) => ({ ...data, plans: [...data.plans, entry], activeId: entry.id }), t("已复制比较方案。"))
  }

  function remove() {
    if (!plan || !window.confirm(t("删除方案「{0}」及其中的个人分析？", plan.title))) return
    persist((data) => {
      const plans = data.plans.filter((item) => item.id !== plan.id)
      return { ...data, plans, activeId: plans[0]?.id ?? null }
    }, t("已删除该比较方案。"))
  }

  function backup() {
    const link = document.createElement('a')
    const url = URL.createObjectURL(new Blob([exportComparisons(latest.current.data)], { type: 'application/json' }))
    link.href = url
    link.download = 'LGMM-对比方案备份.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function checkFile(file?: File) {
    const revision = ++importRevision.current
    setPendingImport(undefined)
    if (!file) return
    try {
      if (file.size > maxBackupBytes) throw new Error(t("备份文件超过 10 MB。"))
      const imported = importComparisons(await file.text())
      if (revision !== importRevision.current) return
      setPendingImport(imported)
      setFeedback('备份已校验，请确认恢复。')
    } catch (error) {
      if (revision === importRevision.current) setFeedback(error instanceof Error ? error.message : t("无法读取比较备份。"))
    }
  }

  return <div className="comparison">
    <header className="comparison-header"><div><h1>{t("知识对比")}</h1><p>{t("比较维度和个人分析按方案保存，知识原文实时引用。")}</p></div>
      <div className="comparison-actions">
        <button type="button" onClick={refresh}>{t("刷新知识原文")}</button>
        <button type="button" onClick={backup} disabled={!!saved.problem}>{t("备份全部方案")}</button>
        <button type="button" onClick={() => importButton.current?.click()}>{t("导入备份")}</button>
        <input aria-label={t("比较方案备份文件")} hidden ref={importButton} type="file" accept=".json,application/json" onChange={(event) => {
          void checkFile(event.target.files?.[0]); event.target.value = ''
        }} />
      </div>
    </header>
    {failure && <p role="alert">{t(failure)} {t("当前显示最近一次成功加载的快照。")}</p>}
    {saved.problem && <p role="alert">{t(saved.problem)}</p>}
    {pendingImport && <section className="comparison-card" aria-label={t("备份恢复预览")}>
      <p>{t("此备份有")} {pendingImport.plans.length} {t("个方案。恢复会替换本浏览器中的比较方案。")}</p>
      <div className="comparison-actions"><button type="button" onClick={() => {
        if (persist(() => pendingImport, t("比较方案已从备份恢复。"), true)) setPendingImport(undefined)
      }}>{t("确认恢复全部方案")}</button><button type="button" onClick={() => setPendingImport(undefined)}>{t("取消恢复")}</button></div>
    </section>}
    <section className="comparison-card comparison-plans" aria-label={t("方案管理")}>
      <label>{t("比较方案")}<select value={plan?.id ?? ''} onChange={(event) => {
        const activeId = event.target.value || null
        persist((data) => ({ ...data, activeId }), t("已切换比较方案。"))
      }}><option value="">{t("选择已有方案")}</option>
        {saved.data.plans.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}</select></label>
      <button type="button" disabled={!!saved.problem} onClick={create}><Plus size={16} />{t("新建方案")}</button>
      {plan && <>
        <form key={plan.id + plan.title} onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault()
          const title = String(new FormData(event.currentTarget).get('title')).trim()
          if (!title) { setFeedback('请输入方案名称。'); return }
          update((current) => ({ ...current, title }), t("方案已重命名。"))
        }}><label>{t("方案名称")}<input name="title" defaultValue={plan.title} required maxLength={120} /></label><button type="submit">{t("重命名")}</button></form>
        <button type="button" onClick={copy}>{t("复制方案")}</button><button type="button" onClick={remove}>{t("删除方案")}</button>
      </>}
    </section>
    <p className="comparison-status" role="status">{t(feedback) || (plan ? t("修改会自动保存。") : t("新建方案，或从阅读与图谱中加入知识节点。"))}</p>
    {plan && <ComparisonEditor key={plan.id} plan={plan} base={base} view={view} update={update} />}
  </div>
}

type EditorProps = { plan: ComparisonPlan; base: KnowledgeBase; view: CourseView; update: (change: (plan: ComparisonPlan) => ComparisonPlan) => void }

function ComparisonEditor({ plan, base, view, update }: EditorProps) {
  const {t} = useLanguage()
  const [query, setQuery] = useState('')
  const [subject, setSubject] = useState('')
  const [candidate, setCandidate] = useState('')
  const [openPreview, setOpenPreview] = useState(() => new Set<ID>())
  const [pickerPage, setPickerPage] = useState(0)
  const { subject: currentSubject, setSubject: chooseSubject } = useSubject()
  const objects = comparisonObjects(view, plan.nodeIds)
  const choices = useMemo(() => objectOptions(view, base.nodes.map(({ id }) => id), query, subject),
    [base.nodes, query, subject, view])
  const available = choices.filter(({ node }) => !plan.nodeIds.includes(node.id))
  const pages = Math.max(1, Math.ceil(available.length / 20))
  const page = Math.min(pickerPage, pages - 1)
  const options = available.slice(page * 20, (page + 1) * 20)
  const unitHref = (id: ID) => entryReadingHref(view, { kind: 'node', id })
  const title = (id: ID) => nodeAt(view, id)?.title ?? t("知识节点已失效（{0}）", id)
  const selectReadingSubject = (courseId?: string) => { if (courseId && currentSubject.subjectId !== courseId) chooseSubject(courseId) }

  function moveObject(index: number, delta: number) {
    update((current) => ({ ...current, nodeIds: reorder(current.nodeIds, index, delta) }))
  }

  function deleteObject(id: ID) {
    if (plan.dimensions.some((row) => row.cells.some((cell) => cell.nodeId === id))
      && !window.confirm(t("移除此知识对象及这一列的个人分析？知识原文会保留。"))) return
    update((current) => removeObject(current, id))
  }

  function addDimension(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const title = String(new FormData(form).get('dimension')).trim()
    if (!title) return
    update((current) => ({ ...current, dimensions: [...current.dimensions, { id: crypto.randomUUID(), title, cells: [] }] }))
    form.reset()
  }

  return <>
    <div className="comparison-managers">
      <section className="comparison-card" aria-label={t("知识对象")}><h2>{t("知识对象")}</h2>
        <div className="comparison-actions">
          <label>{t("学科")}<select value={subject} onChange={(event) => { setSubject(event.target.value); setPickerPage(0); setCandidate('') }}>
            <option value="">{t("全部学科")}</option>{base.subjects.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
          </select></label>
          <label>{t("搜索节点")}<input type="search" value={query} placeholder={t("节点名称或章节")} onChange={(event) => {
            setQuery(event.target.value); setCandidate(''); setPickerPage(0)
          }} /></label>
        </div>
        <form className="comparison-actions" onSubmit={(event) => {
          event.preventDefault()
          if (!options.some(({ node }) => node.id === candidate)) return
          update((current) => addObject(current, candidate, view))
          setCandidate('')
        }}>
          <label>{t("可选知识节点")}<select value={candidate} onChange={(event) => setCandidate(event.target.value)}>
            <option value="">{options.length ? t("选择知识节点") : t("没有匹配的可添加节点")}</option>
            {options.map(({ node, hierarchy }) => <option key={node.id} value={node.id}>{view.getSubject(node.subjectId)?.title} · {view.lectureFor(node.id)?.title} · {node.title}{hierarchy ? `（${hierarchy}）` : ''}</option>)}
          </select></label>
          <button type="submit" disabled={!candidate}>{t("添加对象")}</button>
        </form>
        {pages > 1 && <div className="comparison-actions">
          <button type="button" disabled={page === 0} onClick={() => { setPickerPage(page - 1); setCandidate('') }}>{t("上一页节点")}</button>
          <span>{page + 1} / {pages}</span>
          <button type="button" disabled={page === pages - 1} onClick={() => { setPickerPage(page + 1); setCandidate('') }}>{t("下一页节点")}</button>
        </div>}
        <ol className="comparison-order">{objects.map(({ id, node }, index) => <li key={id}><span>{title(id)}</span>
          {!node && <span className="comparison-missing">{t("保留已写分析")}</span>}
          <div className="comparison-actions">
            <button type="button" disabled={index === 0} aria-label={t("向左移动 {0}", title(id))} onClick={() => moveObject(index, -1)}><ArrowLeft size={15} /></button>
            <button type="button" disabled={index === objects.length - 1} aria-label={t("向右移动 {0}", title(id))} onClick={() => moveObject(index, 1)}><ArrowRight size={15} /></button>
            <button type="button" onClick={() => deleteObject(id)} aria-label={t("移除对象 {0}", title(id))}>{t("移除")}</button>
          </div>
        </li>)}</ol>
      </section>
      <section className="comparison-card" aria-label={t("比较维度")}><h2>{t("比较维度")}</h2>
        <form className="comparison-actions" onSubmit={addDimension}>
          <label>{t("新增维度")}<input name="dimension" placeholder={t("例如：适用范围")} maxLength={120} required /></label>
          <button type="submit"><Plus size={15} />{t("添加维度")}</button>
        </form>
        <ol className="comparison-order">{plan.dimensions.map((row, index) => <li key={row.id}>
          <input key={row.title} defaultValue={row.title} aria-label={t("编辑维度 {0}", row.title)} maxLength={120}
            onBlur={(event) => {
              const next = event.target.value.trim()
              if (!next) { event.target.value = row.title; return }
              if (next !== row.title) update((current) => ({ ...current, dimensions: current.dimensions.map((item) =>
                item.id === row.id ? { ...item, title: next } : item) }))
            }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }} />
          <div className="comparison-actions">
            <button type="button" disabled={index === 0} aria-label={t("上移维度 {0}", row.title)} onClick={() => update((current) =>
              ({ ...current, dimensions: reorder(current.dimensions, index, -1) }))}><ArrowUp size={15} /></button>
            <button type="button" disabled={index === plan.dimensions.length - 1} aria-label={t("下移维度 {0}", row.title)} onClick={() => update((current) =>
              ({ ...current, dimensions: reorder(current.dimensions, index, 1) }))}><ArrowDown size={15} /></button>
            <button type="button" aria-label={t("删除维度 {0}", row.title)} onClick={() => {
              if (row.cells.length && !window.confirm(t("删除这个维度及其个人分析？"))) return
              update((current) => ({ ...current, dimensions: current.dimensions.filter((item) => item.id !== row.id) }))
            }}>{t("删除")}</button>
          </div>
        </li>)}</ol>
      </section>
    </div>
    {objects.length < 2 && <p>{t("添加两个或更多知识节点开始比较。")}</p>}
    {objects.length > 0 && <section className="comparison-card"><h2>{t("比较表")}</h2>
      <div className="comparison-table-scroll" tabIndex={0} role="region" aria-label={t("可横向滚动的比较表")}>
        <table className="comparison-table"><caption className="visually-hidden">{t("知识原文与个人比较分析")}</caption>
          <thead><tr><th scope="col">{t("比较维度")}</th>{objects.map(({ id, node }) => <th key={id} scope="col">
            {node ? <><Link to={unitHref(id)} onClick={() => selectReadingSubject(view.lectureFor(id)?.courseId)}>{node.title}</Link><small>{view.getSubject(node.subjectId)?.title} · {view.lectureFor(id)?.title}{node.id!==id?t(" · 原单元已合并"):''}</small></>
              : <span className="comparison-missing">{title(id)}</span>}
          </th>)}</tr></thead>
          <tbody><tr><th scope="row">{t("知识原文")}</th>{objects.map(({ id, node }) => <td key={id}>{node ? <details onToggle={(event) => {
            const open = event.currentTarget.open
            setOpenPreview((old) => { const next = new Set(old); if (open) next.add(id); else next.delete(id); return next })
          }}><summary>{t("查看原文")}</summary>{openPreview.has(id) && <div className="comparison-original" onClickCapture={(event) => { const link = event.target instanceof Element ? event.target.closest('a') : null
              selectReadingSubject(link && link.origin === window.location.origin ? lectureFromPath(link.hash.slice(1).split('?')[0])?.courseId : undefined) }}>
            <ReadingEntry entry={{ kind: 'node', id }} view={view} preview anchorPrefix={plan.id} depth={0} unitHref={unitHref}
              referenceHref={(entry) => entryReadingHref(view, entry)} />
          </div>}</details> : t("原节点已删除或当前知识库无法解析。")}</td>)}</tr>
          {plan.dimensions.map((row) => <tr key={row.id}><th scope="row">{row.title}</th>
            {objects.map(({ id }) => <td key={id}><textarea aria-label={t("{0} · {1} · 个人分析", row.title, title(id))} rows={3} placeholder={t("可留空")}
              value={row.cells.find((cell) => cell.nodeId === id)?.analysis ?? ''}
              onChange={(event) => { const value = event.target.value; update((current) => setAnalysis(current, row.id, id, value)) }} /></td>)}</tr>)}</tbody>
        </table>
      </div>
    </section>}
    <section className="comparison-card comparison-reflection"><h2>{t("个人备注与结论")}</h2>
      <label>{t("备注")}<textarea rows={3} value={plan.notes} onChange={(event) => { const notes = event.target.value; update((current) => ({ ...current, notes })) }} /></label>
      <label>{t("结论")}<textarea rows={3} value={plan.conclusion} onChange={(event) => { const conclusion = event.target.value; update((current) => ({ ...current, conclusion })) }} /></label>
    </section>
  </>
}
