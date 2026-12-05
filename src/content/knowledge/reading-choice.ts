import type { ExerciseQuestion } from '../types.ts'
import type { BlockPayload } from './model.ts'

type ReadingChoice = Pick<ExerciseQuestion, 'options' | 'answer' | 'explanation'>

const optionLabel = /^([A-Z])[.．、:：)]\s*\S/
const answerLabel = /^(?:正确答案|参考答案|标准答案|答案)\s*[:：]\s*([A-Z])(?=$|[\s。；;，,.])/m
const expectedAnswer = /命题预期答案应为\s*([A-Z])(?=$|[\s。；;，,.])/

/** Adapts existing adjacent question, option list and explanation blocks without rewriting them. */
export function readReadingChoice(stem?: BlockPayload, list?: BlockPayload, feedback?: BlockPayload): ReadingChoice | undefined {
  if (stem?.kind !== 'question' || !stem.markdown.trim() || list?.kind !== 'list' || list.items.length < 2) return
  if (list.items.some((item) => item.children?.length)) return
  const options = list.items.map((item) => item.markdown)
  const keys = options.map(readingOptionKey)
  if (keys.some((key) => !key) || new Set(keys).size !== keys.length) return
  const explanation = feedback?.kind === 'explanation' ? feedback.markdown : ''
  const plain = explanation.replaceAll('**', '')
  const match = plain.match(answerLabel) ?? plain.match(expectedAnswer)
  const candidate = match?.[1]
  const after = match && plain.slice((match.index ?? 0) + match[0].length)
  const multiple = after && /^\s*[,，、/]?\s*[A-Z](?=$|[\s。；;，,.、/])/.test(after)
  return { options, answer: candidate && keys.includes(candidate) && !multiple ? [candidate] : [], explanation }
}

export function readingOptionKey(option: string) {
  return option.trim().match(optionLabel)?.[1]
}
