/// <reference lib="dom" />

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import type { CourseContent, ExerciseQuestion } from '../src/content/types.ts'
import { loadExerciseProgress, loadWrongQuestionIds, recordExerciseAttempt, setWrongQuestion, isExerciseAnswerCorrect } from '../src/lib/exerciseRecords.ts'

const course = JSON.parse(readFileSync(new URL('../src/subjects/legal-professional-ethics/course.json', import.meta.url), 'utf8')) as CourseContent
const constitution = JSON.parse(readFileSync(new URL('../src/subjects/constitution/exercises.json', import.meta.url), 'utf8')) as ExerciseQuestion[]
const reading = JSON.parse(readFileSync(new URL('../pages-public/local-knowledge/ethics-review.json', import.meta.url), 'utf8'))
const bank = course.exercises
const ethicsId = 'legal-professional-ethics'

test('ethics exercise categories match the source order and reading chapters', () => {
  const groups = new Map<string, ExerciseQuestion[]>()
  for (const question of bank) {
    const group = groups.get(question.chapterTitle) ?? []
    group.push(question)
    groups.set(question.chapterTitle, group)
  }
  assert.deepEqual([...groups].map(([title, questions]) => [title, questions.length]), [
    ['司法制度、司法公正与司法效率', 24],
    ['法律职业与职业伦理总论', 9],
    ['法官职业伦理与审判制度', 26],
    ['检察官职业伦理与检察制度', 8],
    ['律师职业伦理及执业权利保障', 10],
    ['情境判断', 4],
  ])
  const roots = reading.subjects[0].rootIds
  assert.deepEqual([...groups.values()].map(([first]) => first.chapterId), [roots[0], roots[1], roots[3], roots[4], roots[2], 'ethics-exercise-scenarios'])
  assert.equal(new Set(bank.map((q) => q.id)).size, 81)
  assert.equal(new Set(bank.map((q) => q.stem)).size, 81)
  assert.equal(new Set(bank.map((q) => q.originalNumber)).size, 81)
  const choices = bank.filter((q) => q.type !== 'scenario')
  assert.deepEqual(choices.map((q) => Number(q.originalNumber)).sort((a, b) => a - b), Array.from({ length: 78 }, (_, i) => i + 1).filter((n) => n !== 27))
  assert.deepEqual(bank.filter((q) => q.featured).map((q) => q.originalNumber), ['7', '8'])
  assert.equal(bank.filter((q) => q.answerDisplay?.includes('（旧题）')).length, 4)
  assert.ok(bank.every((q) => q.id === `ethics-exercise-${q.originalNumber}` && q.stem.trim() && q.explanation.trim()))
  assert.equal(constitution.length, 45)
  assert.ok(constitution.every((q) => !bank.some(({ id }) => id === q.id)))
  assert.deepEqual(course.subjectiveQuestions, [])
})

test('choices require exact matching and scenarios are graded by self-assessment', () => {
  assert.equal(bank.filter((q) => q.type === 'single').length, 42)
  assert.equal(bank.filter((q) => q.type === 'multiple').length, 35)
  for (const question of bank.filter((q) => q.type !== 'scenario')) {
    const letters = question.options.map((option) => option.match(/^([A-Z])[.．、]/)?.[1])
    assert.equal(letters.length, new Set(letters).size)
    assert.ok(question.answer.every((letter) => letters.includes(letter)))
    assert.equal(question.type === 'single', question.answer.length === 1)
    assert.ok(isExerciseAnswerCorrect(question, [...question.answer].reverse()))
    assert.ok(!isExerciseAnswerCorrect(question, question.answer.slice(1)))
    if (question.answer.length > 1) {
      assert.ok(!isExerciseAnswerCorrect(question, question.answer.map(() => question.answer[0])))
    }
  }
  const scenarios = bank.filter((q) => q.type === 'scenario')
  assert.deepEqual(scenarios.map((q) => q.originalNumber), ['P01', 'P02', 'P03', 'P04'])
  for (const question of scenarios) {
    assert.deepEqual(question.options, [])
    assert.deepEqual(question.answer, [])
    assert.ok(!isExerciseAnswerCorrect(question, []))
    assert.match(question.sourceNote ?? '', /^来源：/)
  }
  assert.match(scenarios[2].explanation, /整理2认为不能。.*不可仅据旧图示执业。/)
})

test('exercise attempts, redoing and mistake book entries are scoped to the subject', (t) => {
  const storage = new Map<string, string>()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value) },
  } } })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const id = bank[0].id
  assert.ok(recordExerciseAttempt(ethicsId, id, false))
  assert.ok(setWrongQuestion(ethicsId, id, true))
  assert.ok(recordExerciseAttempt(ethicsId, id, true))
  assert.deepEqual(loadWrongQuestionIds(ethicsId), [id])
  assert.deepEqual(loadWrongQuestionIds('constitution'), [])
  assert.deepEqual(loadExerciseProgress('constitution').attempts, {})
  const { attempts, correct, lastCorrect } = loadExerciseProgress(ethicsId).attempts[id]
  assert.deepEqual([attempts, correct, lastCorrect], [2, 1, true])
  assert.ok(setWrongQuestion(ethicsId, id, false))
  assert.deepEqual(loadWrongQuestionIds(ethicsId), [])
})
