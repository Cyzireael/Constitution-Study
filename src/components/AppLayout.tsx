import { useEffect, useRef } from 'react'
import { BookMarked, ChevronDown, ChevronRight, Circle, GraduationCap } from 'lucide-react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { navigation } from '../app/navigation'
import { firstLecture, lectureFromPath } from '../content/knowledge/course-registry'
import { appConfig } from '../config/app'
import { useSubject } from '../core/SubjectContext'
import { ThemePicker } from './ThemePicker'
import { CourseSearch } from './CourseSearch'
import { LanguageToggle } from './LanguageToggle'
import { useLanguage } from '../core/LanguageContext'
import { useTheme } from '../core/ThemeContext'

export function AppLayout() {
  const {t} = useLanguage()
  const { theme } = useTheme()
  const location = useLocation()
  const mainRef = useRef<HTMLElement>(null)
  const initialRender = useRef(true)
  const { subject, subjects, setSubject } = useSubject()
  const navigationPath = location.pathname === '/reading' || lectureFromPath(location.pathname) ? firstLecture.path : location.pathname
  const currentPage = navigation.find((item) => item.path === navigationPath || (item.path !== '/' && navigationPath.startsWith(`${item.path}/`)))

  const isStudyHome = location.pathname === '/'
  const isCyberpunkHome = isStudyHome && theme.id === 'cyberpunk'
  const legacyPage = /^\/(knowledge|mindmaps)(\/|$)/.test(location.pathname)
  useEffect(() => {
    document.title = `${t(currentPage?.label ?? (legacyPage ? '历史页面' : '页面未找到'))} · ${subject.name} · ${appConfig.displayName}`
  }, [currentPage, legacyPage, subject.name, t])
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    if (!initialRender.current) mainRef.current?.focus()
    initialRender.current = false
  }, [location.pathname, subject])

  return (
    <div className={isCyberpunkHome ? 'app-shell cyberpunk-study-home' : 'app-shell'}>
      <a className="skip-link" href="#main-content">{t('跳转到主要内容')}</a>
      <aside className="sidebar">
        <Link className="brand" to="/" aria-label={t('{0}，返回学习主页',appConfig.displayName)}>
          <span className="brand-mark"><BookMarked size={25} strokeWidth={1.5} /></span>
          <span><strong>{appConfig.displayName}</strong><small>{t(isCyberpunkHome ? '老子才是老大' : '个人法学研习')}</small></span>
        </Link>
        <label className="subject-picker">
          <span>{t('当前学科')}</span>
          <span className="subject-picker-control"><select value={subject.subjectId} onChange={(event) => setSubject(event.target.value)} aria-label={t('切换学习学科')}>
            {subjects.map((item) => <option key={item.subjectId} value={item.subjectId}>{item.enabled ? item.name : t('{0}（待添加）',item.name)}</option>)}
          </select><ChevronDown size={15} aria-hidden="true" /></span>
          {!isCyberpunkHome && <small className={`subject-state${subject.enabled ? ' enabled' : ''}`}>{t(subject.enabled ? '当前学科' : '课程待添加')}</small>}
        </label>
        <div className="nav-label">{t('我的学习空间')}</div>
        <nav className="primary-nav" aria-label={t('主导航')}>
          {navigation.map(({ path, label, icon: Icon }) => (
            <Link key={path} to={path} aria-current={path === currentPage?.path ? 'page' : undefined}
              className={`nav-link${path === currentPage?.path ? ' active' : ''}`}>
              <Icon size={19} strokeWidth={1.6} /><span>{t(label)}</span><ChevronRight className="nav-chevron" size={14} />
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          {!isCyberpunkHome && <div className="sidebar-note"><GraduationCap size={21} strokeWidth={1.5} /><span>{t('从课程出发')}<br /><strong>{t('让知识有迹可循')}</strong></span></div>}
          <div className="personal-label"><span className="avatar">{t('我')}</span><span>{t('个人复习空间')}<small>{t('专注于你的学习节奏')}</small></span></div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          {legacyPage ? <span /> : <div className="breadcrumb"><span>{t('我的学习空间')}</span><ChevronRight size={14} /><strong>{t(currentPage?.label ?? '页面未找到')}</strong></div>}
          <div className="topbar-actions"><span className="local-badge"><Circle size={6} fill="currentColor" />{subject.name}</span><CourseSearch /><ThemePicker /><LanguageToggle /></div>
        </header>
        <main id="main-content" ref={mainRef} tabIndex={-1} className={`main-content${location.pathname.startsWith('/mindmaps/') ? ' maps-main-content' : ''}`}><Outlet /></main>
        <footer className="site-footer"><span>{appConfig.displayName} · {subject.name} · {t('学习空间')}</span>{isStudyHome ? <span className="editorial-signature">{t('老子才是老大')}</span> : <span>{t('依据课程资料，保持审慎求知。')}</span>}</footer>
      </div>
    </div>
  )
}
