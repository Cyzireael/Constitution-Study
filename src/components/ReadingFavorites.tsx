import { useLanguage } from '../core/LanguageContext'
import { useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Star, X } from 'lucide-react'
import { LanguageToggle } from './LanguageToggle'
import { courseRepository } from '../content/knowledge/course-browser'
import type { CourseView } from '../content/knowledge/course-catalog'
import type { Lecture } from '../content/knowledge/course-registry'
import type { ID } from '../content/knowledge/model'
import { favoriteRows } from '../content/knowledge/favorites'
import '../styles/reading-favorites.css'

type Props = { ids: readonly ID[]; view: CourseView; lectures: Lecture[]; href: (id: ID) => string }

export function ReadingFavorites({ids,view,lectures,href}: Props) {
  const {t} = useLanguage()
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  const [open,setOpen] = useState(false)
  const [scope,setScope] = useState('')
  const [error,setError] = useState('')
  const rows = open ? favoriteRows(ids,view).filter(row => !scope || row.lecture?.id === scope) : []

  return <>
    <button type="button" className="reading-control reading-favorites-trigger" title={t("收藏夹")} aria-label={t("收藏夹")}
      aria-haspopup="dialog" aria-expanded={open} onClick={() => {
        setError('')
        dialog.current?.showModal()
        setOpen(true)
      }}><Star aria-hidden="true" /></button>
    <dialog className="reading-favorites" ref={dialog} aria-labelledby={heading} onClose={()=>setOpen(false)}>
      <header>
        <h2 id={heading}>{t("收藏夹")}</h2>
        <LanguageToggle />
        <button type="button" autoFocus aria-label={t("关闭收藏夹")} title={t("关闭收藏夹")} onClick={()=>dialog.current?.close()}><X size={17} aria-hidden="true"/></button>
      </header>
      <label>{t("讲次")} <select value={scope} onChange={event=>setScope(event.currentTarget.value)}>
        <option value="">{t("全部讲次")}</option>
        {lectures.map(lecture=><option value={lecture.id} key={lecture.id}>{lecture.title}</option>)}
      </select></label>
      {error && <p role="alert">{t(error)}</p>}
      {!rows.length ? <p>{scope ? t("本讲暂无收藏。") : t("暂无收藏。")}</p> : <ul>
        {rows.map(({id,node,lecture})=><li key={id}>
          {node && lecture
            ? <Link to={href(node.id)} onClick={event=>{
              if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) dialog.current?.close()
            }}>{node.title}<small>{lecture.title}</small></Link>
            : <span>{t("知识单元已失效")}<small>{id}</small></span>}
          <button type="button" title={t("取消收藏")} aria-label={t("取消收藏 {0}", node?.title ?? id)} onClick={()=>{
            setError('')
            void courseRepository.setFavorite(node?.id ?? id,false).catch(() => setError('收藏未能更新，请重试。'))
          }}><Star size={16} fill="currentColor" aria-hidden="true"/></button>
        </li>)}
      </ul>}
    </dialog>
  </>
}
