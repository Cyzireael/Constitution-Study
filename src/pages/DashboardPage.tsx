import { restoreWorkspace, workspaceKey } from '../content/knowledge/workspace'
import { loadExerciseProgress, loadSubjectiveAnswers, loadWrongQuestionIds } from '../lib/exerciseRecords'
import { ArrowUpRight } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { watchCourseCatalog } from '../content/knowledge/course-browser'
import { registeredLectures } from '../content/knowledge/course-registry'
import { useLanguage } from '../core/LanguageContext'
import { useSubject } from '../core/SubjectContext'
import { useTheme } from '../core/ThemeContext'
import type { SubjectConfig } from '../core/subjects'
import { loadKnowledgeAdditions } from '../lib/knowledgeAdditions'
import { CircuitPath, CyberCount, CyberTitle, usePanelTilt } from '../themes/cyberpunk/HomeProjection'
import '../styles/editorial-home.css'

export function DashboardPage() {
  const { subject } = useSubject()
  return <SubjectHome key={subject.subjectId} subject={subject} />
}

function SubjectHome({ subject }: { subject: SubjectConfig }) {
  const { language, t } = useLanguage()
  const { theme } = useTheme()
  const cyber = theme.id === 'cyberpunk'
  const heroRef = usePanelTilt(cyber)
  const heroTitle = subject.homepage.englishName.toUpperCase()
  const course = subject.enabled ? subject.courseData : null
  const lecture = subject.enabled ? registeredLectures.find(({ courseId }) => courseId === subject.subjectId) : undefined
  const [lastTab] = useState(() => {
    try {
      const state = restoreWorkspace(localStorage.getItem(workspaceKey))
      const active = state.active[state.focus]
      return state.tabs.find(tab => tab.id === active && registeredLectures.some(item =>
        item.courseId === subject.subjectId && item.id === (tab.lectureId ?? 'lecture-01')))
    } catch { return undefined }
  })
  const [lastTitle, setLastTitle] = useState('')
  const readingPath = lastTab && (lastTab.at || lastTab.unit || lastTab.scroll) ? '/reading' : lecture?.path ?? '/reading'
  const accessToExercises = !lecture && !!course
  const { attempts } = loadExerciseProgress(subject.subjectId)
  const completed = course?.exercises.filter(q => attempts[q.id]?.attempts).length ?? 0
  const mistakes = loadWrongQuestionIds(subject.subjectId).length
  const drafts = loadSubjectiveAnswers(subject.subjectId)
  const written = course?.subjectiveQuestions.filter(q => drafts[q.id]?.originalAnswer.trim()).length ?? 0
  const studyEntries = [
    { path: readingPath, title: '课程阅读', description: lastTitle ? t('继续阅读 · {0}', lastTitle) : '沿课程目录阅读知识单元。' },
    { path: '/exercises', title: '章节练习', description: completed ? t('已练 {0}/{1} · 错题 {2}', completed, course?.exercises.length, mistakes) : '按章节检验理解。' },
    { path: '/subjective', title: '主观题训练', description: written ? t('已作答 {0}/{1}', written, course?.subjectiveQuestions.length) : '练习论证与表达。' },
  ]
  const [knowledgeCount, setKnowledgeCount] = useState<number | undefined>(() => {
    if (lecture) return undefined
    if (!course) return 0
    const additions = loadKnowledgeAdditions(subject.subjectId).points
    return new Set([...course.knowledgePoints, ...additions].map(({ id }) => id)).size
  })
  useEffect(() => {
    if (!lecture) return
    return watchCourseCatalog((catalog) => {
      const nodes = catalog.learning?.base.nodes ?? catalog.base.nodes
      const last = nodes.find(node => node.id === (lastTab?.unit ?? lastTab?.at))
      if (last) setLastTitle(last.title)
      setKnowledgeCount(nodes.filter(({ subjectId }) => subjectId === lecture.subjectId).length)
    }, () => setKnowledgeCount(undefined))
  }, [lecture, lastTab])
  const statistics = [
    { label: '知识点', value: knowledgeCount ?? '—', unit: '个' },
    { label: '章节练习', value: course?.exercises.length ?? 0, unit: '题' },
    { label: '主观题', value: course?.subjectiveQuestions.length ?? 0, unit: '题' },
  ]

  return <div className="editorial-home">
    <section ref={heroRef} className="subject-hero" aria-labelledby="editorial-title">
      <div className="subject-hero-panel">
        {cyber && <>
          <span aria-hidden="true" className="signal-screen" />
          <svg className="subject-hero-trace trace-top-right" viewBox="0 0 360 148" aria-hidden="true">
            <path d="M0 0l18 18h142l16 16h110l46 46v42l28 28" opacity=".46" />
            <CircuitPath d="M52 26h104l16 16h110l42 42v32" />
            <path d="M126 34h26l16 16h110l38 38v12" opacity=".65" />
            <path d="M200 0l18 18h76l54 54h12M234 0l10 10h54l46 46h16" opacity=".55" />
            <path d="M190 26h100l50 50v22l20 20" strokeWidth="2" />
            <path d="M271 0h34l40 40h15V0Z" fill="currentColor" stroke="none" opacity=".32" />
            <path d="M72 12l8-8m0 8 8-8m0 8 8-8m0 8 8-8m0 8 8-8" strokeWidth="3" />
            <circle cx="52" cy="26" r="3" /><circle cx="126" cy="34" r="2" />
            <circle cx="324" cy="116" r="3" /><circle cx="316" cy="100" r="2" />
          </svg>
          <svg className="subject-hero-trace trace-bottom" viewBox="0 0 300 82" aria-hidden="true">
            <CircuitPath d="M0 0l34 34v12l16 16h116l12-12h62" />
            <path d="M0 12l26 26v12l20 20h124l12-12h34" opacity=".55" />
            <path d="M0 30l40 40v12M98 82l6-6h72l10-10h84l16 16" opacity=".65" />
            <path d="M0 48l34 34H0Z" fill="currentColor" stroke="none" opacity=".4" />
            <path d="M194 78l7-7m1 7 7-7m1 7 7-7m1 7 7-7" strokeWidth="3" />
            <circle cx="240" cy="50" r="3" /><circle cx="216" cy="58" r="2" />
          </svg>
        </>}
        <div className="subject-hero-meta" lang="en">
          <span>SUBJECT / <span className="subject-hero-number">{subject.homepage.number}</span></span>
        </div>
        <div className="subject-hero-title">
          <h1 id="editorial-title" lang="en" aria-label={cyber ? heroTitle : undefined}
            style={{ '--subject-title-extra': Math.max(0, heroTitle.length - 12) } as CSSProperties}>
            {cyber ? <CyberTitle title={heroTitle} /> : heroTitle}
          </h1>
        </div>
        <div className="subject-hero-footer" lang="en">
          <small>PERSONAL KNOWLEDGE SYSTEM</small>
          <Link className="subject-hero-access" to={accessToExercises ? '/exercises' : readingPath}
            aria-label={`ACCESS · ${t(accessToExercises ? '前往章节练习' : '开始课程阅读')}`}>
            ACCESS <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
    <dl className="editorial-index" aria-label={t('课程内容概览')}>
      {statistics.map(({label,value,unit}) => <div key={label}>
        <dt>{t(label).toUpperCase()}</dt>
        <dd>
          {cyber && typeof value === 'number' ? <CyberCount value={value} /> : value}
          {language === 'zh-CN' && <small>{unit}</small>}
        </dd>
      </div>)}
    </dl>
    <section className="editorial-paths" aria-labelledby="editorial-paths-title">
      <h2 id="editorial-paths-title">{t('复习路径')}</h2>
      <ol>{studyEntries.map(({path,title,description},index) => <li key={path}>
        <Link to={path}>
          <span className="editorial-path-number" aria-hidden="true">0{index + 1}</span>
          <div><h3>{t(title)}</h3><p>{t(description)}</p></div>
          <ArrowUpRight size={19} aria-hidden="true" />
        </Link>
      </li>)}</ol>
      {!course && !lecture && <p className="editorial-subject-status">{t('尚未添加课程')}</p>}
    </section>
  </div>
}
