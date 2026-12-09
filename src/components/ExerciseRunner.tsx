import { useLanguage } from '../core/LanguageContext'
import { ExerciseKnowledgeLabels } from './ExerciseKnowledgeLabels'
import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, BookmarkCheck, BookmarkPlus, RotateCcw } from 'lucide-react'
import type { ExerciseQuestion } from '../content/types'
import { isExerciseAnswerCorrect, loadExerciseProgress, loadWrongQuestionIds, recordExerciseAttempt, setWrongQuestion } from '../lib/exerciseRecords'

interface Props {
  subjectId: string
  questions: readonly ExerciseQuestion[]
  wrongBookMode?: boolean
  onWrongBookChange?: () => void
}

export function ExerciseRunner({ subjectId, questions, wrongBookMode = false, onWrongBookChange }: Props) {
  const {t} = useLanguage()
  const [index, setIndex] = useState(0)
  const [selections, setSelections] = useState<Record<string, string[]>>({})
  const [submitted, setSubmitted] = useState<Record<string, boolean>>({})
  const [incorrect, setIncorrect] = useState<Record<string, boolean>>({})
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [wrongIds, setWrongIds] = useState(() => loadWrongQuestionIds(subjectId))
  const [progress, setProgress] = useState(() => loadExerciseProgress(subjectId))
  const [storageError, setStorageError] = useState('')

  const question = questions[index]
  const wrongSet = useMemo(() => new Set(wrongIds), [wrongIds])

  if (!question) return <div className="knowledge-empty"><h2>{wrongBookMode ? t("錯題本是空的") : t("本章暫無練習題")}</h2><p>{wrongBookMode ? t("作答后可将题目加入错题本。") : t("该章节当前没有题目。")}</p></div>

  const selected = selections[question.id] ?? []
  const scenario = question.type === 'scenario'
  const draft = drafts[question.id] ?? ''
  const didSubmit = Boolean(submitted[question.id])
  const hasResult = incorrect[question.id] !== undefined
  const isCorrect = hasResult && !incorrect[question.id]
  const questionProgress = progress.attempts[question.id]
  const totalAttempts = Object.values(progress.attempts).reduce((sum, item) => sum + item.attempts, 0)
  const totalCorrect = Object.values(progress.attempts).reduce((sum, item) => sum + item.correct, 0)

  const toggleOption = (option: string) => {
    if (didSubmit) return
    setSelections((current) => {
      const values = current[question.id] ?? []
      const next = question.type === 'single'
        ? [option]
        : values.includes(option) ? values.filter((value) => value !== option) : [...values, option]
      return { ...current, [question.id]: next }
    })
  }

  const saveResult = (correct: boolean) => {
    setIncorrect((current) => ({ ...current, [question.id]: !correct }))
    const saved = recordExerciseAttempt(subjectId, question.id, correct)
    setProgress(loadExerciseProgress(subjectId))
    setStorageError(saved ? '' : t("答题结果未能保存，请检查浏览器存储权限。"))
  }

  const canSubmit = scenario ? draft.trim().length > 0 : selected.length > 0
  const submit = () => {
    if (didSubmit || !canSubmit) return
    setSubmitted((current) => ({ ...current, [question.id]: true }))
    if (!scenario) saveResult(isExerciseAnswerCorrect(question, selected))
  }

  const toggleWrong = (included: boolean) => {
    const saved = setWrongQuestion(subjectId, question.id, included)
    const nextIds = loadWrongQuestionIds(subjectId)
    if (saved) {
      setWrongIds(nextIds)
      setStorageError('')
      if (wrongBookMode && !included) onWrongBookChange?.()
    } else setStorageError('错题本记录未能保存，请检查浏览器存储权限。')
  }

  const redo = () => {
    setSubmitted((current) => ({ ...current, [question.id]: false }))
    setIncorrect((current) => {
      const next = { ...current }
      delete next[question.id]
      return next
    })
    setSelections((current) => ({ ...current, [question.id]: [] }))
    if (scenario) setDrafts((current) => ({ ...current, [question.id]: '' }))
  }

  return <section className="exercise-workspace" aria-label={t("章节练习答题区")}>
    <div className="exercise-session-meta"><span>{question.chapterTitle}</span><span>{index + 1} / {questions.length} {t("题")}</span><span>{t("历史正确率")} {totalAttempts ? `${Math.round(totalCorrect / totalAttempts * 100)}%` : '—'}</span></div>
    <article className="exercise-question-card">
      <div className="exercise-question-tags">
        {question.originalNumber && <span>{t('原题号 {0}', question.originalNumber)}</span>}
        {question.featured && <span>{t("★ 重点题")}</span>}
        <span>{scenario ? t("情境判断") : question.type === 'single' ? t("单项选择") : t("多项选择")}</span>
        {question.difficulty && <span>{t(question.difficulty)}</span>}
        {question.knowledgePointIds.length > 0 && <span><ExerciseKnowledgeLabels ids={question.knowledgePointIds} /></span>}
      </div>
      <h2 lang="zh-CN">{question.stem}</h2>
      {scenario ? <label className="exercise-scenario-answer">
        <span>{t("我的作答")}</span>
        <textarea rows={4} value={draft} readOnly={didSubmit} onChange={(event) => setDrafts((current) => ({ ...current, [question.id]: event.target.value }))} />
      </label> : <fieldset className="exercise-options" disabled={didSubmit}>
        <legend className="visually-hidden">{t("选择答案")}</legend>
        {question.options.map((option, optionIndex) => {
          const optionId = `${question.id}-${optionIndex}`
          const key = option.trim().match(/^([A-Z])[.．、]/)?.[1] ?? String(optionIndex)
          const chosen = selected.includes(key)
          const answer = question.answer.includes(key)
          const stateClass = didSubmit ? answer ? ' is-correct' : chosen ? ' is-wrong' : '' : ''
          return <label className={`exercise-option${chosen ? ' is-selected' : ''}${stateClass}`} key={optionId} htmlFor={optionId}>
            <input id={optionId} type={question.type === 'single' ? 'radio' : 'checkbox'} name={`answer-${question.id}`} checked={chosen} onChange={() => toggleOption(key)} />
            <span lang="zh-CN">{option}</span>
          </label>
        })}
      </fieldset>}
      {!didSubmit
        ? <button type="button" className="button button-primary exercise-submit" disabled={!canSubmit} onClick={submit}>{t(scenario ? "提交作答" : "提交答案")}</button>
        : <div className={`exercise-feedback${hasResult ? isCorrect ? ' correct' : ' incorrect' : ''}`}>
          <strong role="status">{scenario ? t("参考答案") : isCorrect ? t("回答正确") : t("回答错误")}</strong>
          {!scenario && <p>{t("正确答案：")}{question.answerDisplay ?? question.answer.join('、')}</p>}
          <p lang="zh-CN">{question.explanation}</p>
          {question.sourceNote && <p lang="zh-CN">{question.sourceNote}</p>}
          {scenario && <div className="exercise-feedback-actions">
            {hasResult
              ? <strong role="status">{t(isCorrect ? "自评：已掌握" : "自评：需复习")}</strong>
              : <>
                <button type="button" className="button button-secondary" onClick={() => saveResult(true)}>{t("自评：已掌握")}</button>
                <button type="button" className="button button-secondary" onClick={() => saveResult(false)}>{t("自评：需复习")}</button>
              </>}
          </div>}
          <div className="exercise-feedback-actions">
            <button type="button" className="button button-secondary" onClick={() => toggleWrong(!wrongSet.has(question.id))}>{wrongSet.has(question.id) ? <BookmarkCheck size={15} /> : <BookmarkPlus size={15} />}{wrongSet.has(question.id) ? t("已在错题本，点击移除") : t("加入错题本")}</button>
            <button type="button" className="button button-secondary" onClick={redo}><RotateCcw size={15} />{t("重新作答")}</button>
          </div>
        </div>}
      {questionProgress && <p className="exercise-attempt-note">{t('本题已作答 {0} 次，答对 {1} 次。', questionProgress.attempts, questionProgress.correct)}</p>}
    </article>
    {storageError && <p className="module-error" role="alert">{t(storageError)}</p>}
    <nav className="exercise-step-nav" aria-label={t("题目导航")}>
      <button type="button" className="button button-secondary" disabled={index === 0} onClick={() => setIndex((value) => value - 1)}><ArrowLeft size={15} />{t("上一题")}</button>
      <span aria-live="polite">{t('第 {0} 题', index + 1)}</span>
      <button type="button" className="button button-secondary" disabled={index >= questions.length - 1} onClick={() => setIndex((value) => value + 1)}>{t("下一题")}<ArrowRight size={15} /></button>
    </nav>
  </section>
}
