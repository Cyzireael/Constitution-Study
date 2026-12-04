import { useCallback, useEffect, useRef, useState } from 'react'
import { emptyMapAnnotations, type MapAnnotations } from './mapAnnotations'
import { loadMapNotes, mapNotesKey, saveMapNotes } from './mapNotesStore'

export function useMapAnnotations(subjectId: string, lectureId: string) {
  const key = mapNotesKey(subjectId, lectureId)
  const [data, setData] = useState(emptyMapAnnotations)
  const [ready, setReady] = useState(false)
  const [status, setStatus] = useState('正在读取笔记…')
  const [error, setError] = useState('')
  const [history, setHistory] = useState({ undo: false, redo: false })
  const current = useRef(data)
  const past = useRef<MapAnnotations[]>([])
  const future = useRef<MapAnnotations[]>([])
  const revision = useRef(0)
  const pending = useRef<MapAnnotations | null>(null)
  const saving = useRef(false)
  const failed = useRef(false)
  const alive = useRef(true)

  const persist = useCallback(async () => {
    if (saving.current || failed.current) return
    saving.current = true
    while (pending.current) {
      const snapshot = pending.current
      pending.current = null
      try {
        revision.current = await saveMapNotes(key, snapshot, revision.current)
      } catch (cause) {
        pending.current ??= snapshot
        failed.current = true
        if (alive.current) {
          setError(cause instanceof Error ? cause.message : '本地保存失败，请检查浏览器存储空间或权限。')
          setStatus('尚未保存，请保留此页面并导出备份')
        }
        break
      }
    }
    saving.current = false
    if (!failed.current && alive.current) setStatus('已保存到此浏览器')
  }, [key])

  useEffect(() => {
    alive.current = true
    let cancelled = false
    loadMapNotes(key).then((record) => {
      if (cancelled) return
      current.current = record.data
      setData(record.data)
      revision.current = record.revision
      setReady(true)
      setStatus('已保存到此浏览器')
    }).catch((cause) => {
      if (!cancelled) { setError(cause instanceof Error ? cause.message : '笔记读取失败。为保护原有数据，批注暂不可用。'); setStatus('读取失败，未覆盖原始笔记') }
    })
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (pending.current || saving.current) { event.preventDefault(); event.returnValue = '' }
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => { cancelled = true; alive.current = false; window.removeEventListener('beforeunload', beforeUnload) }
  }, [key])

  const apply = useCallback((next: MapAnnotations) => {
    current.current = next
    setData(next)
    pending.current = next
    setStatus('正在保存…')
    void persist()
  }, [persist])

  const commit = useCallback((next: MapAnnotations) => {
    if (!ready || next === current.current) return
    past.current = [...past.current.slice(-29), current.current]
    future.current = []
    apply(next)
    setHistory({ undo: true, redo: false })
  }, [apply, ready])

  const undo = useCallback(() => {
    const previous = past.current.pop()
    if (!previous) return
    future.current.push(current.current)
    apply(previous)
    setHistory({ undo: past.current.length > 0, redo: true })
  }, [apply])
  const redo = useCallback(() => {
    const next = future.current.pop()
    if (!next) return
    past.current.push(current.current)
    apply(next)
    setHistory({ undo: true, redo: future.current.length > 0 })
  }, [apply])

  const retry = () => {
    failed.current = false
    setError('')
    setStatus('正在保存…')
    void persist()
  }
  const exportBackup = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, subjectId, lectureId, data: current.current }, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url; a.download = `${subjectId}-${lectureId}-笔记.json`; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return { data, current, ready, status, error, history, commit, undo, redo, retry, exportBackup }
}
