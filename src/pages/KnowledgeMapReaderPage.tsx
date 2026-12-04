import { ArrowLeft, ArrowRight } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { KnowledgeMapViewer } from '../components/KnowledgeMapViewer'
import { knowledgeMapCourses, knowledgeMapUrl } from '../lib/knowledgeMaps'
import '../styles/knowledge-maps.css'

export function KnowledgeMapReaderPage() {
  const { subjectId, lectureId } = useParams()
  const course = knowledgeMapCourses.find((item) => item.subjectId === subjectId)
  const index = course?.maps.findIndex((map) => map.lectureId === lectureId) ?? -1
  const map = index >= 0 ? course?.maps[index] : undefined
  const previous = index > 0 ? course?.maps[index - 1] : undefined
  const next = course?.maps[index + 1]
  return <div className="maps-reader">
    <Link className="maps-back" to="/mindmaps"><ArrowLeft size={17} />返回知识地图</Link>
    <header className="maps-reader-heading"><span className="eyebrow">{course?.name ?? '知识地图'}</span><h1>{map?.title ?? '未找到这张地图'}</h1></header>
    {map?.generated ? <KnowledgeMapViewer key={`${subjectId}/${lectureId}`} map={map} /> : <div className="maps-notice" role="status">{map ? '本讲地图尚未生成，请稍后查看。' : '该讲次不存在，请返回目录选择其他讲次。'}</div>}
    {map && <nav className="maps-pagination" aria-label="讲次切换">
      {previous ? <Link to={knowledgeMapUrl(previous)}><ArrowLeft size={18} /><span>上一讲<small>{previous.title}</small></span></Link> : <span />}
      {next ? <Link to={knowledgeMapUrl(next)}><span>下一讲<small>{next.title}</small></span><ArrowRight size={18} /></Link> : <span />}
    </nav>}
  </div>
}
