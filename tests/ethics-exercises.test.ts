/// <reference lib="dom" />

import { startRound } from '../src/lib/studyRound.ts'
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
  assert.equal(course.subjectiveQuestions.length, 15)
  course.subjectiveQuestions.forEach((question, index) => {
    assert.equal(question.originalNumber, 'S' + String(index + 1).padStart(2, '0'))
    assert.match(question.reference ?? '', /来源：/)
    assert.ok(!bank.some(({ id }) => id === question.id))
  })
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
  assert.equal(startRound(bank, ethicsId, 'fresh').order.length, 81)
  assert.equal(startRound(bank, ethicsId, 'featured').order.length, 2)
  assert.ok(recordExerciseAttempt(ethicsId, id, false))
  assert.ok(setWrongQuestion(ethicsId, id, true))
  assert.ok(recordExerciseAttempt(ethicsId, id, true))
  assert.deepEqual(startRound(bank, ethicsId, 'wrong').order, [id])
  assert.equal(startRound(bank, ethicsId, 'fresh').order.length, 80)
  assert.equal(startRound(bank, ethicsId, 'review').order.length, 0)
  assert.equal(loadExerciseProgress(ethicsId).attempts[id].streak, 1)
  assert.deepEqual(loadWrongQuestionIds(ethicsId), [id])
  assert.deepEqual(loadWrongQuestionIds('constitution'), [])
  assert.deepEqual(loadExerciseProgress('constitution').attempts, {})
  const { attempts, correct, lastCorrect } = loadExerciseProgress(ethicsId).attempts[id]
  assert.deepEqual([attempts, correct, lastCorrect], [2, 1, true])
  assert.ok(setWrongQuestion(ethicsId, id, false))
  assert.deepEqual(loadWrongQuestionIds(ethicsId), [])
})

test('restoring a shuffled round keeps the order and partially written response', (t) => {
  const round = startRound(bank, ethicsId, 'random')
  assert.equal(new Set(round.order).size, bank.length)
  round.current = round.order[4]
  round.responses[round.current] = { draft: 'unfinished' }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => JSON.stringify(round) } })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  assert.deepEqual(startRound(bank, ethicsId, 'random', 'practice'), round)
  assert.equal(startRound(bank.slice(0, 4), ethicsId, 'random', 'practice').order.length, 4)
})

test('review links resolve inside the intended course', () => {
  const mapping = JSON.parse(readFileSync(new URL('../src/subjects/constitution/exercise-reading.json', import.meta.url), 'utf8'))
  for (const chapter of new Set(constitution.map(question => question.chapterId))) {
    const lecture = chapter.slice(1, 3)
    const snapshot = JSON.parse(readFileSync(new URL('../pages-public/local-knowledge/lecture-' + lecture + '.json', import.meta.url), 'utf8'))
    assert.ok(snapshot.nodes.some((node: { id: string }) => node.id === mapping[chapter]))
  }
  for (const question of [...bank, ...course.subjectiveQuestions]) {
    const id = question.knowledgePointIds[0] ?? question.chapterId
    assert.ok(reading.nodes.some((node: { id: string }) => node.id === id))
  }
})
