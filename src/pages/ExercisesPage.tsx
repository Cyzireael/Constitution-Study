import { StudyBackup } from '../components/StudyBackup'
import { useLanguage } from '../core/LanguageContext'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { modes, practiceKey, readPreference, savePreference, type Mode } from '../lib/studyRound'
import { ChevronDown, PenLine } from 'lucide-react'
import { PageHeading } from '../components/PageHeading'
import { ExerciseRunner } from '../components/ExerciseRunner'
import { useSubject } from '../core/SubjectContext'
import type { ExerciseQuestion } from '../content/types'

const ALL_CHAPTERS = '全部章节'

export function ExercisesPage() {
  const {t} = useLanguage()
  const { subject } = useSubject()
  const questions = (subject.courseData?.exercises ?? []) as ExerciseQuestion[]
  const chapters = useMemo(() => [...new Map(questions.map((question) => [question.chapterId, question.chapterTitle])).entries()], [questions])
  const [roundSize, setRoundSize] = useState<number>()
  const [revision, setRevision] = useState(0)
  const [params, setParams] = useSearchParams()
  const target = questions.find(q => q.id === params.get('question'))
  const key = practiceKey(subject.subjectId)
  const [initial] = useState(() => readPreference(key, { chapter: '', mode: 'sequential' as Mode }))
  const [chapterId, setChapterId] = useState(chapters.some(([id]) => id === initial.chapter) ? initial.chapter : ALL_CHAPTERS)
  const [mode, setMode] = useState<Mode>(Object.hasOwn(modes, initial.mode) ? initial.mode : 'sequential')
  useEffect(() => {
    if (target) {
      setChapterId(ALL_CHAPTERS)
      setMode('sequential')
    }
  }, [target])
  useEffect(() => { savePreference(key, { chapter: chapterId, mode }) }, [chapterId, mode, key])
  const filtered = useMemo(() => questions.filter((question) => chapterId === ALL_CHAPTERS || question.chapterId === chapterId), [questions, chapterId])

  return <>
    <PageHeading english="CHAPTER EXERCISES" title={t("章节练习")} description={t(mode === 'exam' ? '交卷后统一查看解析，情境题自行评分。' : '练习进度自动保存在当前浏览器。')} />
    <section className="exercise-toolbar" aria-label={t("章节练习筛选")}>
      <label className="chapter-filter"><span>{t("课程章节")}</span><span className="chapter-select-wrap"><select value={chapterId} onChange={(event) => { setParams({}, { replace: true }); setChapterId(event.target.value) }} aria-label={t("选择练习章节")}><option value={ALL_CHAPTERS}>{t(ALL_CHAPTERS)}</option>{chapters.map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select><ChevronDown size={15} aria-hidden="true" /></span></label>
      <label className="chapter-filter"><span className="chapter-select-wrap">
        <select aria-label={t('练习模式')} value={mode} onChange={event => {
          setParams({}, { replace: true })
          setMode(event.target.value as Mode)
        }}>
          {Object.entries(modes).filter(([id]) => id !== 'featured' || questions.some(q => q.featured)).map(([id, label]) =>
            <option key={id} value={id}>{t(label)}</option>)}
        </select><ChevronDown size={15} aria-hidden="true" />
      </span></label>
      <span className="exercise-question-count">{t(mode === 'sequential' || mode === 'exam' || mode === 'random' ? '当前章节' : '本轮')} <strong>{roundSize ?? filtered.length}</strong> {t("题")}</span>
    </section>
    {filtered.length
      ? <ExerciseRunner key={chapterId + ':' + mode + revision} mode={mode} onSize={setRoundSize} scope={chapterId} target={target?.id} subjectId={subject.subjectId} questions={filtered} />
      : <div className="knowledge-empty"><PenLine size={23} /><h2>{t("当前章节暂无练习题")}</h2><p>{t("可切换章节查看其他练习。")}</p></div>}
    {questions.length > 0 && <StudyBackup subject={subject} onImport={() => setRevision(value => value + 1)} />}
  </>
}
