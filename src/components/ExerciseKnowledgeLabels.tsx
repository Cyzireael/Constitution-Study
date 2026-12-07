import { useLanguage } from '../core/LanguageContext'
import { Fragment, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { entryReadingHref, type CourseView } from '../content/knowledge/course-catalog'
import { watchCourseCatalog } from '../content/knowledge/course-browser'
import { nodeAt } from '../content/knowledge/reading'

// The shipped exercise bank uses legacy Lxx IDs. A canonical mapping must be supplied explicitly.
const legacy = (id:string) => /^L\d{2}-/i.test(id)

export function ExerciseKnowledgeLabels({ ids, separator = ' · ' }: { ids:string[]; separator?:string }) {
  const {t} = useLanguage()
  const [view,setView]=useState<CourseView>()
  const needsLookup=ids.some((id)=>!legacy(id))
  useEffect(()=> {
    if(needsLookup) return watchCourseCatalog((catalog)=>setView(catalog.learning?.view??catalog.view),()=>setView(undefined))
  },[needsLookup])
  return <>{ids.map((id,i)=>{
    const node=needsLookup&&view&&!legacy(id)?nodeAt(view,id):undefined
    return <Fragment key={id+'-'+i}>{i>0&&separator}{node&&view?
      <Link to={entryReadingHref(view,{kind:'node',id})}>{node.title}{node.id!==id?t("（原单元已合并）"):''}</Link>:
      <>{id}{view&&!legacy(id)?t("（知识单元已删除或不可用）"):''}</>}</Fragment>
  })}</>
}
