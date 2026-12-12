import { LanguageToggle } from './LanguageToggle'
import { useLanguage } from '../core/LanguageContext'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, X } from 'lucide-react'
import { courseRepository } from '../content/knowledge/course-browser'
import type { Catalog } from '../content/knowledge/course-catalog'
import { readingHref } from '../content/knowledge/course-registry'
import { buildSearchIndex, searchKnowledge, type SearchHit } from '../content/knowledge/search'
import { confirmDrafts } from '../content/knowledge/body-drafts'
import { useSubject } from '../core/SubjectContext'

const labels: Record<string, string> = { node: '标题', norm: '法条', case: '案例', table: '表格' }

export function CourseSearch() {
  const {t} = useLanguage()
  const dialog = useRef<HTMLDialogElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [loaded, setLoaded] = useState<{ catalog: Catalog; index: SearchHit[] }>()
  const [lectureId, setLectureId] = useState('')
  const [failed, setFailed] = useState(false)
  const { subject, setSubject } = useSubject()
  const navigate = useNavigate()
  const terms = query.trim().toLowerCase().split(/\s+/)
  const matches = (text: string) => terms.every(term => text.toLowerCase().includes(term))
  const practice = query.trim() && !lectureId ? [
    ...(subject.courseData?.exercises ?? []).filter(q => matches([q.originalNumber, q.stem, ...q.options].join(' ')))
      .map(q => ({ id: q.id, title: q.stem, path: '/exercises', label: '章节练习', number: q.originalNumber })),
    ...(subject.courseData?.subjectiveQuestions ?? []).filter(q => matches(q.originalNumber + ' ' + q.prompt))
      .map(q => ({ id: q.id, title: q.prompt, path: '/subjective', label: '主观题训练', number: q.originalNumber })),
  ].slice(0, 8) : []
  function openQuestion(item: typeof practice[number]) {
    if (!confirmDrafts()) return
    dialog.current?.close()
    navigate(item.path + '?question=' + encodeURIComponent(item.id))
  }
  const results = searchKnowledge(loaded?.index.filter((hit) => !lectureId || loaded.catalog.view.lectureFor(hit.id)?.id === lectureId) ?? [], query)

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== 'k' || event.isComposing) return
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input, textarea, select'))) return
      event.preventDefault()
      if (!dialog.current?.open) show()
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  })

  useEffect(() => courseRepository.subscribe(() => {
    if (dialog.current?.open) loadIndex()
    else setLoaded(undefined)
  }), [])

  function loadIndex() {
    setFailed(false)
    void courseRepository.getCatalog().then((catalog) => setLoaded({ catalog, index: buildSearchIndex(catalog.learning?.base ?? catalog.base) })).catch(() => setFailed(true))
  }

  function show() {
    dialog.current?.showModal()
    field.current?.focus()
    loadIndex()
  }

  function open(hit: SearchHit, newTab: boolean) {
    const lecture = loaded?.catalog.view.lectureFor(hit.id)
    if (!lecture || (!newTab && !confirmDrafts())) return
    if (subject.subjectId !== lecture.courseId) setSubject(lecture.courseId)
    dialog.current?.close()
    navigate(readingHref(lecture, { at: hit.id, newTab }))
  }

  return <>
    <button type="button" className="course-search-open" title={t("搜索") + " · Ctrl+K"} aria-label={t("搜索")} onClick={show}><Search size={17} /></button>
    <dialog ref={dialog} className="course-search" aria-labelledby="course-search-title">
      <header><h2 id="course-search-title">{t("全局搜索")}</h2><div className="course-search-header-actions"><LanguageToggle /><button type="button" aria-label={t("关闭搜索")} onClick={() => dialog.current?.close()}><X size={18} /></button></div></header>
      <form onSubmit={(event) => { event.preventDefault(); if (practice[0]) openQuestion(practice[0]); else if (results[0]) open(results[0], false) }}>
        <input ref={field} value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("搜索课程内容")} placeholder={t("搜索课程、题干或原题号")} />
      </form>
      {loaded && <label className="course-search-scope">{t("讲次")}
        <select value={lectureId} onChange={(event) => setLectureId(event.target.value)}>
          <option value="">{t("全部讲次")}</option>{[...loaded.catalog.lectures.values()].map(({ lecture }) =>
            <option key={lecture.id} value={lecture.id}>{lecture.courseTitle} · {lecture.title}</option>)}
        </select>
      </label>}
      <p role="status">{failed ? t("课程数据暂不可用，请重新打开搜索重试。") : !loaded ? t("正在加载课程知识库…") : !query.trim() ? t("输入要查找的课程内容") : results.length + practice.length ? t("显示 {0} 条结果", results.length + practice.length) : t("当前讲次范围内没有匹配结果。")}</p>
      <ul>{practice.map(item => <li key={item.id}>
        <button type="button" className="search-result" onClick={() => openQuestion(item)}>
          <strong>{subject.name} · {t(item.label)} {item.number}</strong>
          <small>{item.title.slice(0, 100)}</small>
        </button>
      </li>)}{results.map((hit) => {
        const lecture = loaded?.catalog.view.lectureFor(hit.id)
        const searchTerm = query.trim().split(/\s+/)[0]
        const found = hit.text.toLowerCase().indexOf(searchTerm.toLowerCase())
        const start = Math.max(0, found - 16)
        return <li key={hit.id}><button type="button" className="search-result" onClick={() => open(hit, false)}>
          <strong>{hit.title}</strong><small>{lecture && `${lecture.courseTitle} · ${lecture.title} · `}{t(labels[hit.kind] ?? '正文')}{hit.text && ` · ${start ? '…' : ''}${hit.text.slice(start, start + 90)}${hit.text.length > start + 90 ? '…' : ''}`}</small>
        </button><button type="button" aria-label={t("在新标签打开 {0}", hit.title)} onClick={() => open(hit, true)}>{t("新标签")}</button></li>
      })}</ul>
    </dialog>
  </>
}
