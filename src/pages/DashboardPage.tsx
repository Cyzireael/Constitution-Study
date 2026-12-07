import { ArrowUpRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { watchCourseCatalog } from '../content/knowledge/course-browser'
import { firstLecture } from '../content/knowledge/course-registry'
import { useLanguage } from '../core/LanguageContext'
import { useSubject } from '../core/SubjectContext'
import { useTheme } from '../core/ThemeContext'
import heroImage from '../assets/editorial-hero.png'
import '../styles/editorial-home.css'

const studyEntries = [
  { path: firstLecture.path, title: '课程阅读', description: '沿课程目录阅读知识单元。' },
  { path: '/exercises', title: '章节练习', description: '按章节检验理解。' },
  { path: '/subjective', title: '主观题训练', description: '练习论证与表达。' },
] as const

export function DashboardPage() {
  const { language, t } = useLanguage()
  const { subject } = useSubject()
  const { theme } = useTheme()
  const course = subject.courseData!
  const [publicNodes, setPublicNodes] = useState<number>()
  const constitution = subject.subjectId === firstLecture.courseId
  const courseEntry = constitution ? firstLecture.path : '/exercises'
  useEffect(() => {
    if (constitution) return watchCourseCatalog(catalog => setPublicNodes(catalog.learning?.base.nodes.length ?? catalog.base.nodes.length), () => setPublicNodes(undefined))
  }, [constitution])
  const statistics = [
    { label: '知识点', value: constitution ? publicNodes ?? '—' : course.knowledgePoints.length, unit: '个' },
    { label: '章节练习', value: course.exercises.length, unit: '题' },
    { label: '主观题', value: course.subjectiveQuestions.length, unit: '题' },
  ]

  return <div className="editorial-home">
    {theme.id === 'cyberpunk' && constitution ? (
      <section className="cyberpunk-subject-hero" aria-labelledby="editorial-title">
        <div className="cyberpunk-subject-hero-panel">
          <div className="cyberpunk-subject-hero-meta" lang="en">
            <span>SUBJECT / <span className="cyberpunk-subject-hero-number">001</span></span>
            <span className="cyberpunk-subject-hero-status">CLASSIFIED</span>
          </div>
          <div className="cyberpunk-subject-hero-title">
            <h1 id="editorial-title" lang="zh-CN">{subject.name}</h1>
            <p lang="en">CONSTITUTIONAL LAW</p>
          </div>
          <div className="cyberpunk-subject-hero-footer" lang="en">
            <small>PERSONAL KNOWLEDGE SYSTEM</small>
            <Link className="cyberpunk-subject-hero-access" to={courseEntry} aria-label={`ACCESS · ${t('开始课程阅读')}`}>
              ACCESS <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    ) : (
      <section className="editorial-cover" aria-labelledby="editorial-title">
        <div className="editorial-cover-heading">
          <span>{t('学习主页')}</span>
          <h1 id="editorial-title">{subject.name}</h1>
        </div>
        <div className="editorial-cover-folds" aria-hidden="true"><span /></div>
        <img className="editorial-cover-art" src={heroImage} alt="" width={78} height={78} />
        <Link className="editorial-cover-link" to={courseEntry}>
          {t(constitution ? '开始课程阅读' : '前往章节练习')}<ArrowUpRight size={17} aria-hidden="true" />
        </Link>
      </section>
    )}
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
    </section>
  </div>
}
