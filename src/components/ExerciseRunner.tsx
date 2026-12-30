import { AnswerMark, AnswerMeter, useAnswerImpact } from './AnswerImpact'
import { useLanguage } from '../core/LanguageContext'
import { ExerciseKnowledgeLabels } from './ExerciseKnowledgeLabels'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, BookmarkCheck, BookmarkPlus, RotateCcw } from 'lucide-react'
import type { ExerciseQuestion } from '../content/types'
import { isExerciseAnswerCorrect, loadExerciseProgress, loadWrongQuestionIds, recordAttempts, setWrongQuestion } from '../lib/exerciseRecords'
import { practiceKey, readPreference, savePreference, startRound, type Mode, type ResponseState } from '../lib/studyRound'
import readingMap from '../subjects/constitution/exercise-reading.json'

interface Props {
  subjectId: string
  questions: readonly ExerciseQuestion[]
  wrongBookMode?: boolean
  onWrongBookChange?: () => void
  mode?: Mode
  scope?: string
  target?: string
  onSize?: (size: number) => void
}

export function ExerciseRunner({ subjectId, questions, wrongBookMode = false, onWrongBookChange, mode = 'sequential', scope = 'book', target, onSize }: Props) {
  const { t } = useLanguage()
  const key = practiceKey(subjectId) + ':' + scope + ':' + mode
  const autoKey = practiceKey(subjectId) + ':auto'
  const [auto, setAuto] = useState(() => readPreference(autoKey, false))
  const [round, setRound] = useState(() => startRound(questions, subjectId, mode, key))
  const [wrongIds, setWrongIds] = useState(() => loadWrongQuestionIds(subjectId))
  const [progress, setProgress] = useState(() => loadExerciseProgress(subjectId))
  const [storageError, setStorageError] = useState('')
  const [roundError, setRoundError] = useState(false)
  const sheet = useRef<HTMLDetailsElement>(null)
  const workspace = useRef<HTMLElement>(null)

  useEffect(() => {
    if (target) setRound(current => current.order.includes(target) ? { ...current, current: target } : current)
  }, [target])
  useEffect(() => {
    if (round.current) setRoundError(!savePreference(key, round))
  }, [key, round])

  useEffect(() => { onSize?.(round.order.length) }, [onSize, round.order.length])
  const impact = useAnswerImpact(round.current)
  const question = questions.find(q => q.id === round.current)
  if (!question) return <div className="knowledge-empty"><p>{t('当前筛选下没有题目，试试其他章节或模式。')}</p></div>
  const { current, order, responses } = round
  const index = order.indexOf(current)
  const response = responses[current] ?? {}
  const selected = response.selected ?? []
  const scenario = question.type === 'scenario'
  const draft = response.draft ?? ''
  const didSubmit = Boolean(response.submitted)
  const hasResult = response.correct !== undefined
  const isCorrect = response.correct
  const exam = mode === 'exam' && !round.handedIn
  const questionProgress = progress.attempts[current]
  const records = order.map(id => progress.attempts[id]).filter(Boolean)
  const totalAttempts = records.reduce((sum, item) => sum + item.attempts, 0)
  const totalCorrect = records.reduce((sum, item) => sum + item.correct, 0)
  const completed = order.filter(id => responses[id]?.submitted).length
  const readingId = subjectId === 'constitution'
    ? (readingMap as Record<string, string>)[question.chapterId]
    : question.knowledgePointIds[0] ?? question.chapterId
  const canSubmit = scenario ? draft.trim().length > 0 : selected.length > 0

  function update(patch: ResponseState) {
    if (exam) setStorageError('')
    setRound(prev => ({ ...prev, responses: { ...prev.responses, [current]: { ...prev.responses[current], ...patch } } }))
  }
  function go(position: number) {
    setRound(prev => ({ ...prev, current: prev.order[position] }))
    if (sheet.current) sheet.current.open = false
    workspace.current?.scrollIntoView({ block: 'start' })
  }
  function toggleOption(option: string) {
    if (didSubmit) return
    const next = question?.type === 'single' ? [option]
      : selected.includes(option) ? selected.filter(id => id !== option) : [...selected, option]
    update({ selected: next })
  }
  function save(results: Parameters<typeof recordAttempts>[1]) {
    if (results.length && !recordAttempts(subjectId, results)) {
      setStorageError(t('答题结果未能保存，请检查浏览器存储权限。'))
      return false
    }
    setProgress(loadExerciseProgress(subjectId))
    const failed = auto && results.filter(item => !item.correct).map(item => setWrongQuestion(subjectId, item.questionId, true)).includes(false)
    setWrongIds(loadWrongQuestionIds(subjectId))
    setStorageError(failed ? t('错题本记录未能保存，请检查浏览器存储权限。') : '')
    return true
  }
  function saveResult(correct: boolean) {
    if (!save([{ questionId: current, correct, selected }])) return
    update({ submitted: true, correct })
    impact.grade(current, correct)
  }
  const submit = () => {
    if (didSubmit || !canSubmit) return
    if (scenario) update({ submitted: true })
    else saveResult(isExerciseAnswerCorrect(question, selected))
  }
  function handIn() {
    const pending = questions.filter(q => order.includes(q.id))
    const missing = pending.find(q => !(responses[q.id]?.draft?.trim() || responses[q.id]?.selected?.length))
    if (missing) {
      go(order.indexOf(missing.id))
      setStorageError(t('已定位到未答题目，请完成后交卷。'))
      return
    }
    if (!window.confirm(t('确认交卷并查看解析？'))) return
    const graded = pending.filter(q => q.type !== 'scenario').map(q => ({
      questionId: q.id, correct: isExerciseAnswerCorrect(q, responses[q.id].selected!), selected: responses[q.id].selected,
    }))
    if (!save(graded)) return
    const next = { ...responses }
    for (const id of order) next[id] = { ...next[id], submitted: true }
    for (const result of graded) next[result.questionId].correct = result.correct
    const first = next[order[0]].correct
    if (first !== undefined) impact.reveal({ id: order[0], correct: first })
    setRound({ ...round, responses: next, handedIn: true, current: order[0] })
    workspace.current?.scrollIntoView()
  }
  function toggleWrong(included: boolean) {
    if (!setWrongQuestion(subjectId, current, included)) {
      setStorageError(t('错题本记录未能保存，请检查浏览器存储权限。'))
      return
    }
    setWrongIds(loadWrongQuestionIds(subjectId))
    setStorageError('')
    if (wrongBookMode && !included) onWrongBookChange?.()
  }
  function redo() {
    impact.cancel()
    update({ submitted: false, selected: [], draft: '', correct: undefined })
  }

  return <section ref={workspace} className="exercise-workspace" aria-label={t("章节练习答题区")}>
    <details ref={sheet} className="study-sheet">
      <summary>
        <span>{question.chapterTitle}</span>
        <span>{index + 1} / {order.length} · {t('答题卡')}</span>
      </summary>
      <div className="study-controls">
        <span>{t('本轮已答 {0}/{1}', exam ? order.filter(id => responses[id]?.selected?.length || responses[id]?.draft?.trim()).length : completed, order.length)}</span>
        <span>{t('历史正确率')} {totalAttempts ? Math.round(totalCorrect / totalAttempts * 100) + '%' : '—'}</span>
        <span>{t('最近答对')} {records.filter(item => item.lastCorrect).length}/{order.length}</span>
        <label><input type="checkbox" checked={auto} onChange={() => {
          if (savePreference(autoKey, !auto)) setAuto(!auto)
          else setRoundError(true)
        }} /> {t('自动收录错题')}</label>
        <button className="button button-secondary" onClick={() => {
          if (!window.confirm(t('重新开始本轮？本轮草稿将清空，历史记录保留。'))) return
          const next = startRound(questions, subjectId, mode)
          impact.reset()
          setRound(next)
          if (!next.current) savePreference(key, null)
          setStorageError('')
        }}>{t('重新开始')}</button>
      </div>
      <div className="study-grid">{order.map((id, i) => {
        const item = responses[id]
        const state = item?.correct !== undefined ? item.correct ? '回答正确' : '回答错误'
          : item?.submitted ? '待自评' : item?.draft?.trim() || item?.selected?.length ? '已填写' : '未作答'
        return <button type="button" key={id} aria-current={id === current ? 'step' : undefined}
          title={t(state)} aria-label={t('第 {0} 题', i + 1) + ' · ' + t(state)}
          data-state={state} onClick={() => go(i)}>{i + 1}{item?.correct === true ? ' ✓' : item?.correct === false ? ' ×' : ''}</button>
      })}</div>
    </details>
    {roundError && <p role="alert">{t('本轮进度未能保存。')}</p>}
    <article className="exercise-question-card" data-impact={impact.hit ? impact.hit.correct ? 'right' : 'wrong' : undefined}>
      {!exam && <AnswerMeter {...impact} score={order.filter(id => responses[id]?.correct).length} total={order.length} />}
      <div className="exercise-question-tags">
        {wrongBookMode && <button className="study-remove" onClick={() => toggleWrong(false)}>{t('移出错题本')}</button>}
        {question.originalNumber && <span>{t('原题号 {0}', question.originalNumber)}</span>}
        {question.featured && <span>{t("★ 重点题")}</span>}
        <span>{scenario ? t("情境判断") : question.type === 'single' ? t("单项选择") : t("多项选择")}</span>
        {question.difficulty && <span>{t(question.difficulty)}</span>}
      </div>
      <h2 lang="zh-CN">{question.stem}</h2>
      {scenario ? <label className="exercise-scenario-answer">
        <span>{t("我的作答")}</span>
        <textarea rows={4} value={draft} readOnly={didSubmit} onChange={(event) => update({ draft: event.target.value })} />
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
            {impact.hit && (chosen !== answer || (chosen && impact.hit.correct)) && <AnswerMark correct={answer} />}
          </label>
        })}
      </fieldset>}
      {exam ? <button type="button" className="button button-primary exercise-submit" onClick={handIn}>{t('交卷')}</button> : !didSubmit
        ? <button type="button" className="button button-primary exercise-submit" disabled={!canSubmit} onClick={submit}>{t(scenario ? "提交作答" : "提交答案")}</button>
        : <div className={`exercise-feedback${hasResult ? isCorrect ? ' correct' : ' incorrect' : ''}`}>
          <strong role="status">{scenario ? t("参考答案") : isCorrect ? t("回答正确") : t("回答错误")}</strong>
          {!scenario && <p>{t("正确答案：")}{question.answerDisplay ?? question.answer.join('、')}</p>}
          <p lang="zh-CN">{question.explanation}</p>
          {question.id === 'ethics-exercise-P03' && <p className="study-caution">口径差异 · 题库保留课堂图示的豁免说法，课程阅读的冲刺背诵区采用“不得接受”。请对照两处材料复习。</p>}
          {readingId && <p className="study-reading">{t('回看课程')} · <ExerciseKnowledgeLabels ids={[readingId]} /></p>}
          {Array.isArray(questionProgress?.lastMistake) && questionProgress.lastMistake.length > 0 && !exam ? <p>{t('最近一次错选')} {questionProgress.lastMistake.join('、')}</p> : null}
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
            <button type="button" className="button button-secondary" onClick={() => toggleWrong(!wrongIds.includes(current))}>{wrongIds.includes(current) ? <BookmarkCheck size={15} /> : <BookmarkPlus size={15} />}{wrongIds.includes(current) ? t("已在错题本，点击移除") : t("加入错题本")}</button>
            <button type="button" className="button button-secondary" onClick={redo}><RotateCcw size={15} />{t("重新作答")}</button>
          </div>
        </div>}
      {questionProgress && <p className="exercise-attempt-note">{t('本题已作答 {0} 次，答对 {1} 次。', questionProgress.attempts, questionProgress.correct)} {questionProgress.streak ? t('连续答对 {0} 次', questionProgress.streak) : ''}</p>}
    </article>
    {storageError && <p className="module-error" role="alert">{t(storageError)}</p>}
    <nav className="exercise-step-nav" aria-label={t("题目导航")}>
      <button type="button" className="button button-secondary" disabled={index === 0} onClick={() => go(index - 1)}><ArrowLeft size={15} />{t("上一题")}</button>
      <span aria-live="polite">{t('第 {0} 题', index + 1)}</span>
      <button type="button" className="button button-secondary" disabled={index >= order.length - 1} onClick={() => go(index + 1)}>{t("下一题")}<ArrowRight size={15} /></button>
    </nav>
  </section>
}
