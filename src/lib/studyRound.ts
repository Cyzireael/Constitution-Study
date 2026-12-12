import type { ExerciseQuestion } from '../content/types.ts'
import { subjectStorageKey } from '../core/storage.ts'
import { loadExerciseProgress, loadWrongQuestionIds } from './exerciseRecords.ts'

export const modes = {
  sequential: '顺序练习', random: '随机练习', fresh: '未作答', featured: '★ 重点题',
  wrong: '错题练习', exam: '考试模式', review: '到期复习',
}
export type Mode = keyof typeof modes
export type ResponseState = { selected?: string[]; draft?: string; submitted?: boolean; correct?: boolean }
export type Round = { order: string[]; current: string; responses: Record<string, ResponseState>; handedIn?: boolean }

export function readPreference<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback }
  catch { return fallback }
}

export function savePreference(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true }
  catch { return false }
}

export function startRound(questions: readonly ExerciseQuestion[], subjectId: string, mode: Mode, resumeKey?: string): Round {
  const previous = resumeKey ? readPreference<Round | null>(resumeKey, null) : null
  const ids = questions.map(q => q.id)
  const wrong = new Set(loadWrongQuestionIds(subjectId))
  const eligible = questions.filter(q => mode === 'featured' ? q.featured : mode !== 'wrong' || wrong.has(q.id))
  const eligibleIds = new Set(eligible.map(q => q.id))
  if (previous && Array.isArray(previous.order) && previous.order.length && previous.responses
    && typeof previous.responses === 'object' && previous.order.every(id => eligibleIds.has(id))
    && previous.order.includes(previous.current) && previous.order.length === new Set(previous.order).size
    && (previous.order.length === eligible.length || mode === 'fresh' || mode === 'review')) {
    const complete = previous.order.every(id => previous.responses[id]?.correct !== undefined)
    if (!complete || (mode !== 'fresh' && mode !== 'review')) {
      return resumeKey?.includes(':book:') ? { ...previous, order: ids } : previous
    }
  }

  const { attempts } = loadExerciseProgress(subjectId)
  const order = eligible.filter(q => {
    const record = attempts[q.id]
    if (mode === 'fresh') return !record?.attempts
    if (mode === 'review') {
      if (!record?.lastAnsweredAt) return false
      const days = [1, 3, 7, 14, 30][Math.min(4, record.streak ?? 0)]
      return Date.now() - Date.parse(record.lastAnsweredAt) >= days * 86400000
    }
    return true
  }).map(q => q.id)
  if (mode === 'random') {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
  }
  return { order, current: order[0] ?? '', responses: {} }
}

export const practiceKey = (subjectId: string) => subjectStorageKey(subjectId, 'practice')
