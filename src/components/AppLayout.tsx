import { PointerField } from '../themes/cyberpunk/PointerField'
import { useEffect, useRef, useState } from 'react'
import { BookMarked, ChevronDown, ChevronRight, Menu, X } from 'lucide-react'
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
  const drawer = useRef<HTMLDialogElement>(null)
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 850px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 850px)')
    const resize = () => setCompact(media.matches)
    media.addEventListener('change', resize)
    return () => media.removeEventListener('change', resize)
  }, [])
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

  const sidebar = <aside className="sidebar" onClick={event => {
      if (event.target instanceof Element && event.target.closest('a')) drawer.current?.close()
    }}>
        {compact && <button type="button" className="nav-dismiss" aria-label={t('关闭导航')} onClick={() => drawer.current?.close()}><X size={18} /></button>}
        <Link className="brand" to="/" aria-label={t('{0}，返回学习主页',appConfig.displayName)}>
          <span className="brand-mark"><BookMarked size={25} strokeWidth={1.5} /></span>
          <span><strong>{appConfig.displayName}</strong><small>{t(theme.id === 'cyberpunk' ? '老子才是老大' : '个人法学研习')}</small></span>
        </Link>
        <label className="subject-picker">
          <span>{t('当前学科')}</span>
          <span className="subject-picker-control"><select value={subject.subjectId} onChange={(event) => setSubject(event.target.value)} aria-label={t('切换学习学科')}>
            {subjects.map((item) => <option key={item.subjectId} value={item.subjectId}>{item.enabled ? item.name : t('{0}（待添加）',item.name)}</option>)}
          </select><ChevronDown size={15} aria-hidden="true" /></span>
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
      </aside>

  return (
    <div className={isCyberpunkHome ? 'app-shell cyberpunk-study-home' : 'app-shell'}>
      {theme.id === 'cyberpunk' && <PointerField />}
      <a className="skip-link" href="#main-content">{t('跳转到主要内容')}</a>
      {compact ? <dialog className="nav-drawer" ref={drawer} aria-label={t('主导航')} onClick={event => {
        if (event.target === event.currentTarget) drawer.current?.close()
      }}>{sidebar}</dialog> : sidebar}
      <div className="workspace">
        <header className="topbar">
          {compact ? <div className="compact-navigation">
            <button type="button" aria-label={t('主导航')} aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}><Menu size={19} /></button>
            <Link to="/">LGMM</Link>
            <label><select value={subject.subjectId} aria-label={t('切换学习学科')} onChange={event => setSubject(event.target.value)}>
              {subjects.map(item => <option key={item.subjectId} value={item.subjectId}>{item.name}</option>)}
            </select><ChevronDown size={13} /></label>
          </div> : legacyPage ? <span /> : <div className="breadcrumb"><strong>{t(currentPage?.label ?? '页面未找到')}</strong></div>}
          <div className="topbar-actions"><CourseSearch /><ThemePicker /><LanguageToggle /></div>
        </header>
        <main id="main-content" ref={mainRef} tabIndex={-1} className={`main-content${location.pathname.startsWith('/mindmaps/') ? ' maps-main-content' : ''}`}><Outlet /></main>
        <footer className="site-footer"><span>{appConfig.displayName} · {subject.name} · {t('学习空间')}</span>{isStudyHome ? <span className="editorial-signature">{t('老子才是老大')}</span> : <span>{t('依据课程资料，保持审慎求知。')}</span>}</footer>
      </div>
    </div>
  )
}
