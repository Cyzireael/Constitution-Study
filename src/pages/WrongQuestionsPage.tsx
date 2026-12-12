import { useLanguage } from '../core/LanguageContext'
import { useMemo, useState } from 'react'
import { CircleAlert } from 'lucide-react'
import { PageHeading } from '../components/PageHeading'
import { ExerciseRunner } from '../components/ExerciseRunner'
import { useSubject } from '../core/SubjectContext'
import { loadWrongQuestionIds, loadExerciseProgress } from '../lib/exerciseRecords'
import type { ExerciseQuestion } from '../content/types'

export function WrongQuestionsPage() {
  const {t} = useLanguage()
  const { subject } = useSubject()
  const bank = (subject.courseData?.exercises ?? []) as ExerciseQuestion[]
  const [wrongIds, setWrongIds] = useState(() => loadWrongQuestionIds(subject.subjectId))
  const questions = useMemo(() => wrongIds.flatMap((id) => { const question = bank.find((item) => item.id === id); return question ? [question] : [] }), [bank, wrongIds])
  const [chapter, setChapter] = useState('')
  const [sort, setSort] = useState('recent')
  const visible = useMemo(() => {
    const { attempts } = loadExerciseProgress(subject.subjectId)
    const filtered = questions.filter(q => !chapter || q.chapterId === chapter)
    const errors = (id: string) => (attempts[id]?.attempts ?? 0) - (attempts[id]?.correct ?? 0)
    return filtered.sort((a, b) => sort === 'errors' ? errors(b.id) - errors(a.id)
      : (attempts[b.id]?.lastAnsweredAt ?? '').localeCompare(attempts[a.id]?.lastAnsweredAt ?? ''))
  }, [questions, chapter, sort, subject.subjectId])
  return <>
    <PageHeading english="WRONG QUESTIONS" title={t("错题本")} description={t("按稳定题目 ID 汇集需要复习的题目，可从题库中重新作答。")} />
    <section className="wrong-book-toolbar"><div><CircleAlert size={18} /><span>{questions.length} {t("道错题")}</span></div>{questions.length > 0 && <div className="study-controls">
        <select aria-label={t('课程章节')} value={chapter} onChange={e => setChapter(e.target.value)}>
          <option value="">{t('全部章节')}</option>
          {[...new Map(questions.map(q => [q.chapterId, q.chapterTitle]))].map(([id,title]) => <option key={id} value={id}>{title}</option>)}
        </select>
        <select aria-label={t('排序')} value={sort} onChange={e => setSort(e.target.value)}>
          <option value="recent">{t('最近作答')}</option><option value="errors">{t('错误次数')}</option>
        </select>
      </div>}</section>
    {visible.length ? <ExerciseRunner key={visible.map(q => q.id).join('|') + sort} scope={'book:' + chapter + sort} subjectId={subject.subjectId} questions={visible} wrongBookMode onWrongBookChange={() => {
      setWrongIds(loadWrongQuestionIds(subject.subjectId))
      if (visible.length === 1) setChapter('')
    }} /> : <div className="knowledge-empty"><CircleAlert size={23} /><h2>{t("错题本是空的")}</h2><p>{t("在章节练习提交答案后，可以主动将题目加入错题本。")}</p></div>}
  </>
}
