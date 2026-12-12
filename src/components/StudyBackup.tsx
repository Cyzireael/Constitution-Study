import { useRef, useState } from 'react'
import { useLanguage } from '../core/LanguageContext'
import type { SubjectConfig } from '../core/subjects'
import { subjectStorageKey } from '../core/storage'
import { parseExerciseProgress, validSubjectiveData } from '../lib/exerciseRecords'

export function StudyBackup({ subject, onImport }: { subject: SubjectConfig; onImport: () => void }) {
  const { t } = useLanguage()
  const [message, setMessage] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const { subjectId, courseData } = subject
  const keys = ['exercise-progress', 'wrong-questions', 'subjective'].map(type => subjectStorageKey(subjectId, type))
  const exerciseIds = new Set(courseData?.exercises.map(q => q.id))
  const writtenIds = new Set(courseData?.subjectiveQuestions.map(q => q.id))

  function validate(data: unknown) {
    if (!data || typeof data !== 'object' || !('subjectId' in data) || data.subjectId !== subjectId ||
        !('version' in data) || data.version !== 1 || !('records' in data) || !Array.isArray(data.records)) return
    const [progress, wrong, written] = data.records
    if (progress?.version !== 1 || !progress.attempts || typeof progress.attempts !== 'object' || Array.isArray(progress.attempts)) return
    const parsed = parseExerciseProgress(progress)
    if (Object.keys(parsed.attempts).length !== Object.keys(progress.attempts).length ||
        Object.keys(parsed.attempts).some(id => !exerciseIds.has(id))) return
    if (wrong?.version !== 1 || !Array.isArray(wrong.ids) || !wrong.ids.every((id: string) => exerciseIds.has(id))) return
    if (!validSubjectiveData(written) || Object.keys(written.answers).some(id => !writtenIds.has(id))) return
    return { attempts: parsed.attempts, ids: wrong.ids as string[], answers: written.answers }
  }

  function current() {
    const defaults = [{ version: 1, attempts: {} }, { version: 1, ids: [] }, { version: 1, answers: {} }]
    const raw = keys.map(key => localStorage.getItem(key))
    const records = raw.map((value, i) => value === null ? defaults[i] : JSON.parse(value))
    const data = { version: 1, subjectId, records }
    const valid = validate(data)
    if (!valid) throw new Error('Invalid local records')
    return { data, valid, raw }
  }

  function download() {
    try {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([JSON.stringify(current().data)], { type: 'application/json' }))
      link.download = 'LGMM-' + subject.name + '.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    } catch { setMessage('本地记录异常或存储不可用。') }
  }

  async function restore(file: File) {
    let incoming
    try {
      if (file.size <= 10 * 1024 * 1024) incoming = validate(JSON.parse(await file.text()))
    } catch { incoming = undefined }
    if (!incoming) return setMessage('备份格式或学科不匹配。')
    if (!fileInput.current || !window.confirm(t('确认补充当前学科缺失的记录？'))) return
    try {
      const { valid, raw } = current()
      const next = [
        { version: 1, attempts: { ...incoming.attempts, ...valid.attempts } },
        { version: 1, ids: [...new Set([...valid.ids, ...incoming.ids])] },
        { version: 1, annotationVersion: 1, answers: { ...incoming.answers, ...valid.answers } },
      ].map(value => JSON.stringify(value))
      let written = 0
      try {
        for (const key of keys) {
          if (localStorage.getItem(key) !== raw[written]) throw new Error('Concurrent change')
          localStorage.setItem(key, next[written])
          written++
        }
      } catch (error) {
        for (let i = written - 1; i >= 0; i--) {
          if (localStorage.getItem(keys[i]) !== next[i]) continue
          const before = raw[i]
          if (before === null) localStorage.removeItem(keys[i])
          else localStorage.setItem(keys[i], before)
        }
        throw error
      }
      setMessage('导入完成，已保留已有记录。')
      onImport()
    } catch { setMessage('本地记录异常或存储不可用。') }
  }

  return <details className="study-reference">
    <summary>{t('本学科答题记录')}</summary>
    <p>{t('包含练习统计、错题本和主观题作答。导入仅补充缺失的题目记录。')}</p>
    <div className="study-controls">
      <button className="button button-secondary" onClick={download}>{t('导出记录')}</button>
      <button className="button button-secondary" onClick={() => fileInput.current?.click()}>{t('导入记录')}</button>
      <input hidden type="file" accept=".json" ref={fileInput} onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) void restore(file)
      }} />
      <span role="status">{t(message)}</span>
    </div>
  </details>
}
