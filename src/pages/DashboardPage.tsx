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
import '../styles/editorial-home.css'

export function DashboardPage() {
  const { subject } = useSubject()
  return <SubjectHome key={subject.subjectId} subject={subject} />
}

function SubjectHome({ subject }: { subject: SubjectConfig }) {
  const { language, t } = useLanguage()
  const { theme } = useTheme()
  const heroTitle = subject.homepage.englishName.toUpperCase()
  const course = subject.enabled ? subject.courseData : null
  const lecture = subject.enabled ? registeredLectures.find(({ courseId }) => courseId === subject.subjectId) : undefined
  const readingPath = lecture?.path ?? '/reading'
  const accessToExercises = !lecture && !!course
  const studyEntries = [
    { path: readingPath, title: '课程阅读', description: '沿课程目录阅读知识单元。' },
    { path: '/exercises', title: '章节练习', description: '按章节检验理解。' },
    { path: '/subjective', title: '主观题训练', description: '练习论证与表达。' },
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
      setKnowledgeCount(nodes.filter(({ subjectId }) => subjectId === lecture.subjectId).length)
    }, () => setKnowledgeCount(undefined))
  }, [lecture])
  const statistics = [
    { label: '知识点', value: knowledgeCount ?? '—', unit: '个' },
    { label: '章节练习', value: course?.exercises.length ?? 0, unit: '题' },
    { label: '主观题', value: course?.subjectiveQuestions.length ?? 0, unit: '题' },
  ]

  return <div className="editorial-home">
    <section className="subject-hero" aria-labelledby="editorial-title">
      <div className="subject-hero-panel">
        {theme.id === 'cyberpunk' && <>
          <svg className="subject-hero-trace trace-top-left" width="136" height="48" viewBox="0 0 136 48" aria-hidden="true">
            <path d="M3 44V3H80V10H108" />
            <circle cx="3" cy="44" r="2" /><circle cx="108" cy="10" r="2" />
            <path d="M20 9H58M117 3H134" opacity=".62" />
          </svg>
          <svg className="subject-hero-trace trace-top-right" width="160" height="61" viewBox="0 0 160 61" aria-hidden="true">
            <path d="M4 4H94V12H149V40H137V57" />
            <circle cx="4" cy="4" r="2" /><circle cx="137" cy="57" r="2" />
            <path d="M116 4H157V35M106 18H139" opacity=".57" />
          </svg>
          <svg className="subject-hero-trace trace-left" width="12" height="98" viewBox="0 0 12 98" aria-hidden="true">
            <path d="M3 4V62H9V94" />
            <circle cx="3" cy="4" r="2" /><circle cx="9" cy="94" r="2" />
          </svg>
          <svg className="subject-hero-trace trace-right" width="46" height="93" viewBox="0 0 46 93" aria-hidden="true">
            <path d="M42 4V41H23V69H4" />
            <circle cx="4" cy="69" r="2" />
            <path d="M33 23V34H16V52M42 74V90" opacity=".56" />
          </svg>
          <svg className="subject-hero-trace trace-bottom" width="172" height="23" viewBox="0 0 172 23" aria-hidden="true">
            <path d="M4 4V18H76V10H146" />
            <circle cx="4" cy="4" r="2" /><circle cx="146" cy="10" r="2" />
            <path d="M90 20H134M152 20H170" opacity=".6" />
          </svg>
        </>}
        <div className="subject-hero-meta" lang="en">
          <span>SUBJECT / <span className="subject-hero-number">{subject.homepage.number}</span></span>
        </div>
        <div className="subject-hero-title">
          <h1 id="editorial-title" lang="en" style={{ '--subject-title-extra': Math.max(0, heroTitle.length - 12) } as CSSProperties}>
            {heroTitle}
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
        <dt>{t(label).toUpperCase()}</dt><dd>{value}{language === 'zh-CN' && <small>{unit}</small>}</dd>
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
