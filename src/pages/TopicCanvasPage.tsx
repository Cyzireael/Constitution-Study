import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { useSubject } from '../core/SubjectContext'
import { watchCourseCatalog } from '../content/knowledge/course-browser'
import type { Catalog, CourseView } from '../content/knowledge/course-catalog'
import type { ID, KnowledgeBase } from '../content/knowledge/model'
import { TopicCanvasSurface } from '../components/TopicCanvasSurface'
import { TopicCanvasTools } from '../components/TopicCanvasTools'
import { boardContent, cardHeight, cardLabels, cardTitle, cardWidth, copyBoard, defaultCamera, emptyHistory, emptyLibrary,
  exportTopicLibrary, groupCards, importTopicLibrary, moveCards, newBoard, parseTopicLibrary, pushHistory, removeCards,
  stepHistory, topicBackupLimit, topicKey, worldPoint, zoomAt,
  type BoardContent, type Camera, type CanvasHistory, type TopicBoard, type TopicCard, type TopicLibrary } from '../content/knowledge/topic-canvas'
import '../styles/topic-canvas.css'

function loadLibrary() {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(topicKey)
    return { raw, library: raw === null ? emptyLibrary() : parseTopicLibrary(JSON.parse(raw)), problem: '' }
  } catch {
    return { raw, library: emptyLibrary(), problem: '本地专题数据读取失败。原记录已保留，可使用有效备份恢复。' }
  }
}

function download(library: TopicLibrary) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(new Blob([exportTopicLibrary(library)], { type: 'application/json' }))
  link.href = url
  link.download = 'LGMM-专题画布备份.json'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function TopicCanvasPage() {
  const [saved, setSaved] = useState(loadLibrary)
  const latest = useRef(saved)
  const [notice, setNotice] = useState('')
  const [backup, setBackup] = useState<TopicLibrary>()
  const file = useRef<HTMLInputElement>(null)
  const uploadSequence = useRef(0)
  const histories = useRef(new Map<ID, CanvasHistory>())
  const [catalog, setCatalog] = useState<Catalog>()
  const [knowledgeError, setKnowledgeError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const base = catalog?.learning?.base ?? catalog?.base
  const view = catalog?.learning?.view ?? catalog?.view
  const board = saved.library.boards.find(({ id }) => id === saved.library.activeId)
  const { subject, setSubject } = useSubject()

  useEffect(() => watchCourseCatalog((data) => { setCatalog(data); setKnowledgeError('') },
    () => setKnowledgeError('知识库暂不可用。个人卡片仍可编辑，已有知识引用和分析会保留。'), true), [refresh])

  function persist(library: TopicLibrary, message: string, restoring = false) {
    try {
      if (latest.current.problem && !restoring) throw new Error(latest.current.problem)
      if (localStorage.getItem(topicKey) !== latest.current.raw) throw new Error('另一页面刚保存了专题，请刷新后重试。')
      const verified = parseTopicLibrary(library)
      const raw = JSON.stringify(verified)
      localStorage.setItem(topicKey, raw)
      latest.current = { raw, library: verified, problem: '' }
      setSaved(latest.current)
      setNotice(message)
      return true
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '未能保存专题。')
      return false
    }
  }

  function saveBoard(next: TopicBoard, history?: CanvasHistory) {
    const library = latest.current.library
    if (!library.boards.some(({ id }) => id === next.id)) return false
    const stored = persist({ ...library, boards: library.boards.map((entry) => entry.id === next.id ? next : entry) }, '专题已保存。')
    if (stored && history) histories.current.set(next.id, history)
    return stored
  }

  function saveNew(next: TopicBoard) {
    persist({ ...saved.library, boards: [...saved.library.boards, next], activeId: next.id }, '专题已保存。')
  }

  function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!board) return
    const title = String(new FormData(event.currentTarget).get('boardTitle')).trim()
    if (title) saveBoard({ ...board, title })
  }

  async function previewBackup(input?: File) {
    const revision = ++uploadSequence.current
    setBackup(undefined)
    if (!input) return
    try {
      if (input.size > topicBackupLimit) throw new Error('备份文件超过 10 MB。')
      const parsed = importTopicLibrary(await input.text())
      if (revision !== uploadSequence.current) return
      setBackup(parsed)
      setNotice('备份已校验。')
    } catch (error) {
      if (revision === uploadSequence.current) setNotice(error instanceof Error ? error.message : '无法读取备份。')
    }
  }

  return <div className="topic-page">
    <header className="topic-header"><div><h1>专题画布</h1><p>用知识引用、卡片和连接梳理专题。</p></div>
      <div className="topic-actions">
        <button type="button" onClick={() => setRefresh((value) => value + 1)}>刷新知识原文</button>
        <button type="button" disabled={!!saved.problem} onClick={() => download(latest.current.library)}>备份全部专题</button>
        <button type="button" onClick={() => file.current?.click()}>导入备份</button>
        <input type="file" ref={file} hidden aria-label="专题画布备份文件" accept=".json,application/json" onChange={(event) => {
          void previewBackup(event.target.files?.[0]); event.target.value = ''
        }} />
      </div>
    </header>
    {saved.problem && <p role="alert">{saved.problem}</p>}
    {knowledgeError && <p role="alert">{knowledgeError}</p>}
    {backup && <section className="topic-panel" aria-label="专题备份恢复预览">
      <p>备份包含 {backup.boards.length} 张画布。确认后将替换本浏览器的全部专题。</p>
      <div className="topic-actions"><button type="button" onClick={() => {
        if (persist(backup, '已恢复专题备份。', true)) { histories.current.clear(); setBackup(undefined) }
      }}>确认恢复全部专题</button><button type="button" onClick={() => setBackup(undefined)}>取消恢复</button></div>
    </section>}
    <section className="topic-panel topic-boards" aria-label="专题管理">
      <label>专题<select value={board?.id ?? ''} onChange={(event) => persist({ ...saved.library, activeId: event.target.value || null }, '已切换专题。')}>
        <option value="">选择已有专题</option>{saved.library.boards.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
      </select></label>
      <button type="button" disabled={!!saved.problem} onClick={() => saveNew(newBoard(crypto.randomUUID()))}><Plus size={16} />新建专题</button>
      {board && <>
        <form key={board.id + board.title} onSubmit={rename}><label>专题名称<input name="boardTitle" required maxLength={120} defaultValue={board.title} /></label>
          <button type="submit">重命名</button></form>
        <button type="button" onClick={() => saveNew(copyBoard(board, () => crypto.randomUUID()))}>复制专题</button>
        <button type="button" onClick={() => {
          if (!window.confirm(`删除专题「${board.title}」及其中的个人内容？`)) return
          const boards = saved.library.boards.filter(({ id }) => id !== board.id)
          if (persist({ ...saved.library, boards, activeId: boards[0]?.id ?? null }, '已删除专题。')) histories.current.delete(board.id)
        }}>删除专题</button>
      </>}
    </section>
    <p className="topic-status" role="status">{notice || '画布改动自动保存。'}</p>
    {board && <BoardWorkspace key={board.id} board={board} base={base} view={view}
      history={histories.current.get(board.id) ?? emptyHistory()} save={saveBoard}
      onRead={(courseId) => { if (courseId && subject.subjectId !== courseId) setSubject(courseId) }} />}
  </div>
}

function BoardWorkspace({ board, base, view, history, save, onRead }: {
  board: TopicBoard; base?: KnowledgeBase; view?: CourseView; history: CanvasHistory
  save: (board: TopicBoard, history?: CanvasHistory) => boolean; onRead: (courseId?: string) => void
}) {
  const surface = useRef<HTMLDivElement>(null)
  const [selection, setSelection] = useState<ID[]>([])
  const [selectedGroup, setSelectedGroup] = useState<ID>()
  const [mode, setMode] = useState<'pan' | 'select'>('pan')
  const [search, setSearch] = useState('')
  const [focusCard, setFocusCard] = useState('')
  const merge = useRef<string | undefined>(undefined)
  const actual = selection.filter((id) => board.cards.some((card) => card.id === id))
  const group = board.groups.find(({ id }) => id === selectedGroup)

  function select(ids: ID[], groupId?: ID) {
    setSelection(ids)
    setSelectedGroup(groupId)
    merge.current = undefined
  }

  function edit(change: (content: BoardContent) => BoardContent, mergeKey?: string) {
    const before = boardContent(board)
    const next = change(before)
    if (next === before) return
    const nextHistory = mergeKey && merge.current === mergeKey ? history : pushHistory(history, before)
    if (save({ ...board, ...next }, nextHistory)) merge.current = mergeKey
  }

  function undo(direction: 'undo' | 'redo') {
    const result = stepHistory(history, boardContent(board), direction)
    if (!result || !save({ ...board, ...result.content }, result.history)) return
    select(actual.filter((id) => result.content.cards.some((card) => card.id === id)))
  }

  function camera(next: Camera) {
    if (next.x !== board.camera.x || next.y !== board.camera.y || next.scale !== board.camera.scale) save({ ...board, camera: next })
  }

  function midpoint() { return { x: (surface.current?.clientWidth ?? 820) / 2, y: (surface.current?.clientHeight ?? 580) / 2 } }

  function add(kind: TopicCard['kind'], nodeId?: ID) {
    const origin = worldPoint(board.camera, { x: 45, y: 65 })
    const columns = Math.max(1, Math.floor((midpoint().x * 2 - 58) / ((cardWidth + 65) * board.camera.scale)))
    let x = origin.x
    let y = origin.y
    for (let slot = 1; board.cards.some((card) => Math.abs(card.x - x) < cardWidth + 35 && Math.abs(card.y - y) < cardHeight + 35); slot++) {
      x = origin.x + (slot % columns) * (cardWidth + 65)
      y = origin.y + Math.floor(slot / columns) * (cardHeight + 65)
    }
    const props = { id: crypto.randomUUID(), x, y, text: '' }
    const card = kind === 'knowledge' ? nodeId && { ...props, kind, nodeId } : { ...props, kind, title: cardLabels[kind] }
    if (!card) return
    edit((content) => ({ ...content, cards: [...content.cards, card] }))
    select([card.id])
  }

  function locate() {
    const card = board.cards.find(({ id }) => id === focusCard)
    if (!card) return
    const center = midpoint()
    const { scale } = board.camera
    camera({ scale, x: center.x - (card.x + cardWidth / 2) * scale, y: center.y - (card.y + cardHeight / 2) * scale })
    select([card.id])
    surface.current?.focus()
  }

  const results = board.cards.filter((card) => [cardTitle(card, view), card.text].join(' ').normalize('NFKC').toLowerCase()
    .includes(search.trim().normalize('NFKC').toLowerCase()))
  return <div className="topic-workspace" onKeyDown={(event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.nativeEvent.isComposing
      || (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input,select,textarea')))) return
    const key = event.key.toLowerCase()
    if (key !== 'z' && key !== 'y') return
    event.preventDefault()
    undo(key === 'y' || event.shiftKey ? 'redo' : 'undo')
  }}>
    <div className="topic-actions topic-toolbar" aria-label="画布工具">
      <button type="button" aria-pressed={mode === 'pan'} onClick={() => setMode('pan')}>平移</button>
      <button type="button" aria-pressed={mode === 'select'} onClick={() => setMode('select')}>区域框选</button>
      <button type="button" aria-label="缩小画布" onClick={() => camera(zoomAt(board.camera, midpoint(), board.camera.scale / 1.2))}>−</button>
      <output aria-label="画布缩放">{Math.round(board.camera.scale * 100)}%</output>
      <button type="button" aria-label="放大画布" onClick={() => camera(zoomAt(board.camera, midpoint(), board.camera.scale * 1.2))}>+</button>
      <button type="button" onClick={() => camera({ ...defaultCamera })}>重置视图</button>
      <button type="button" disabled={!history.past.length} onClick={() => undo('undo')}>撤销</button>
      <button type="button" disabled={!history.future.length} onClick={() => undo('redo')}>重做</button>
      <label>画布内搜索<input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setFocusCard('') }} /></label>
      <label>定位卡片<select value={focusCard} onChange={(event) => setFocusCard(event.target.value)}><option value="">{results.length ? '选择卡片' : '无匹配卡片'}</option>
        {results.map((card) => <option key={card.id} value={card.id}>{cardTitle(card, view)}</option>)}</select></label>
      <button type="button" disabled={!focusCard} onClick={locate}>定位</button>
    </div>
    <div className="topic-layout">
      <TopicCanvasSurface board={board} view={view} surface={surface} selection={actual} selectedGroup={group?.id} mode={mode}
        select={select} moveCards={(ids, delta) => edit((content) => moveCards(content, new Set(ids), delta))}
        saveCamera={camera} onRead={onRead} />
      <TopicCanvasTools board={board} base={base} view={view} selection={actual} selectedGroup={group}
        add={add} edit={edit} onRead={onRead} beforeTyping={() => { merge.current = undefined }}
        group={() => { const id = crypto.randomUUID(); edit((content) => groupCards(content, id, new Set(actual))); select(actual, id) }}
        remove={() => {
          if (!window.confirm(`删除所选 ${actual.length} 张卡片及其连接？`)) return
          edit((content) => removeCards(content, new Set(actual))); select([])
        }} />
    </div>
  </div>
}
