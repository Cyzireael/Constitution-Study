import { useLanguage } from '../core/LanguageContext'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { RotateCcw } from 'lucide-react'
import { readingOptionKey, type readReadingChoice } from '../content/knowledge/reading-choice'
import { renderInline } from './MarkdownContent'
import '../styles/reading-choice.css'

type Props = NonNullable<ReturnType<typeof readReadingChoice>> & {
  renderOptions: (options: ReactNode) => ReactNode
  renderExplanation: () => ReactNode
}

export function ReadingChoice({ options, answer, explanation, renderOptions, renderExplanation }: Props) {
  const {t} = useLanguage()
  const group = useId()
  const [selected, select] = useState<string>()
  const firstOption = useRef<HTMLInputElement>(null)
  const result = useRef<HTMLDivElement>(null)
  const attempted = useRef(false)
  const correct = selected !== undefined && answer.includes(selected)
  const status = !answer.length ? t("本题未提供可判定的标准答案") : correct ? t("回答正确") : t("回答错误")

  useEffect(() => {
    if (selected) result.current?.focus({ preventScroll: true })
    else if (attempted.current) firstOption.current?.focus({ preventScroll: true })
  }, [selected])

  return <>
    {renderOptions(<fieldset className="reading-choice-options" disabled={selected !== undefined}>
      <legend className="visually-hidden">{t("选择一个答案")}</legend>
      {options.map((option, index) => {
        const key = readingOptionKey(option)!
        const state = selected ? answer.includes(key) ? 'correct' : selected === key ? answer.length ? 'incorrect' : 'selected' : undefined : undefined
        return <label key={key} className="reading-choice-option" data-result={state}>
          <input ref={index === 0 ? firstOption : undefined} type="radio" name={group} value={key}
            checked={selected === key} onChange={() => { attempted.current = true; select(key) }} />
          <span>{renderInline(option, key)}</span>
        </label>
      })}
    </fieldset>)}
    {selected && <div className="reading-choice-feedback" data-result={answer.length ? correct ? 'correct' : 'incorrect' : undefined}
      ref={result} tabIndex={-1}>
      <p><strong>{status}</strong> {t("· 你的选择")} {selected}{!!answer.length && t(" · 正确答案 {0}", answer[0])}</p>
      {explanation && renderExplanation()}
      <button type="button" onClick={() => select(undefined)}><RotateCcw size={14} aria-hidden="true" />{t("重新作答")}</button>
    </div>}
  </>
}
