import { useState } from 'react'
import { ArrowRight, Map, CheckCircle2, Clock } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PageHeading } from '../components/PageHeading'
import { knowledgeMapCourses, knowledgeMapUrl } from '../lib/knowledgeMaps'
import '../styles/knowledge-maps.css'

export function KnowledgeMapsPage() {
  const [subjectId, setSubjectId] = useState(knowledgeMapCourses[0]?.subjectId ?? '')
  const course = knowledgeMapCourses.find((item) => item.subjectId === subjectId)
  return <>
    <PageHeading english="KNOWLEDGE MAPS" title="知识地图" description="查看各讲的整体知识结构和知识关联，沿着课程脉络复习。" />
    <section className="maps-course" aria-label="课程选择">
      <Map size={24} strokeWidth={1.5} aria-hidden="true" />
      <label>选择课程<select value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>
        {knowledgeMapCourses.map((item) => <option key={item.subjectId} value={item.subjectId}>{item.name}</option>)}
      </select></label>
      {course && <p>{course.maps.filter((map) => map.generated).length} / {course.maps.length} 讲已生成<span>选择讲次，打开独立阅读视图</span></p>}
    </section>
    <section aria-label={`${course?.name ?? ''}讲次目录`} className="maps-directory">
      {course?.maps.map((map) => <article className="maps-card" key={map.lectureId}>
        <span className="maps-number">{String(map.lectureNumber).padStart(2, '0')}</span>
        <div><h2>{map.title}</h2><span className="maps-status">{map.generated ? <><CheckCircle2 size={14} />已生成 · {map.resources.svg ? '矢量地图' : '图片地图'}</> : <><Clock size={14} />尚未生成</>}</span></div>
        {map.generated ? <Link className="button button-secondary maps-open" to={knowledgeMapUrl(map)} aria-label={`打开${map.title}`}>查看地图<ArrowRight size={16} /></Link> : <span className="maps-pending">等待整理</span>}
      </article>)}
      {!course && <div className="maps-notice">暂无可查看的课程地图。</div>}
    </section>
  </>
}
