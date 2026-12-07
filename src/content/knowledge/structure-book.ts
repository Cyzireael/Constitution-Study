import type { ID, KnowledgeBase } from './model.ts'
import { applyPersonalEdits, emptyPersonalEdits, mergePersonalEdits, parsePersonalEdits, sameBody,
  saveUnitBody, type PersonalEdits, type UnitBody } from './personal-overlay.ts'
import { applyStructure, initialStructure, type LectureRoots, type Slot, type StructureAction } from './structure.ts'

type Phase = { action: StructureAction; date: string; body: PersonalEdits }
export type StructureBook = { version: 2; revision: number; foundation?: string; initial: PersonalEdits; cursor: number; phases: Phase[]; favorites?: ID[] }

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value==='object' && !Array.isArray(value))
const isId = (value: unknown): value is string => typeof value==='string' && value.length>0 && value.length<=100
function slot(value: unknown): value is Slot {
  return isObject(value) && isId(value.lecture) && (value.parent===undefined||isId(value.parent)) && (value.before===undefined||isId(value.before))
}
function action(value: unknown): value is StructureAction {
  if (!isObject(value)||!isId(value.id)) return false
  const { kind,title,newId } = value
  switch (kind) {
    case 'add': return typeof title==='string' && slot(value.slot)
    case 'rename': return typeof title==='string'
    case 'move': return slot(value.slot)
    case 'split': return isId(newId) && typeof title==='string' && slot(value.slot) && Array.isArray(value.entries) && value.entries.every(isId)
    case 'merge': return Array.isArray(value.sources) && value.sources.every(isId)
    case 'delete': return typeof value.promote==='boolean'
    default: return false
  }
}
const decodeBody = (value: unknown) => parsePersonalEdits(JSON.stringify(value))

export function parseStructureBook(raw: string | null): StructureBook {
  const value: unknown = raw===null?undefined:JSON.parse(raw)
  if (raw===null || (isObject(value)&&value.version===1)) {
    return { version:2,revision:0,initial:parsePersonalEdits(raw),cursor:0,phases:[] }
  }
  if (!isObject(value) || value.version!==2 || typeof value.revision!=='number' || !Number.isSafeInteger(value.revision) || value.revision<0
    || typeof value.cursor!=='number' || !Number.isInteger(value.cursor) || !Array.isArray(value.phases) || value.cursor<0 || value.cursor>value.phases.length
    || (value.favorites !== undefined && (!Array.isArray(value.favorites) || !value.favorites.every(isId)))
    || (value.phases.length>0 && typeof value.foundation!=='string')) throw new Error('个人结构文件格式无效。')
  const phases = value.phases.map((item: unknown) => {
    if (!isObject(item)||!action(item.action)||typeof item.date!=='string') throw new Error('结构事务记录无效。')
    return { action:item.action,date:item.date,body:decodeBody(item.body) }
  })
  return { version:2,revision:value.revision,cursor:value.cursor,foundation:typeof value.foundation==='string'?value.foundation:undefined,
    phases,initial:decodeBody(value.initial),
    ...(value.favorites === undefined ? {} : {favorites:[...new Set(value.favorites as ID[])]}) }
}

export function replayBook(base: KnowledgeBase, roots: LectureRoots, book: StructureBook, foundation: string) {
  let state = initialStructure(roots)
  let layerBase = base
  let layerEdits = book.initial
  let applied = applyPersonalEdits(base,layerEdits)
  const changed = new Set(applied.changed)
  const bodyConflicts = new Map(applied.conflicts)
  let problem = ''
  let completed = 0
  if (book.phases.length && book.foundation!==foundation) problem = '课程基础快照有变化，结构历史和各步正文均已保留，未应用该批结构事务。'
  if (!problem) for (const phase of book.phases.slice(0,book.cursor)) {
    try {
      const next = applyStructure(applied.data,state,phase.action)
      const body = applyPersonalEdits(next.data,phase.body)
      layerBase = next.data
      state = next.state
      layerEdits = phase.body
      applied = body
      for (const id of applied.changed) changed.add(id)
      for (const [id,reason] of applied.conflicts) bodyConflicts.set(id,reason)
      completed++
    } catch (error) {
      problem = error instanceof Error ? error.message : '结构事务暂不能重放，个人记录已保留。'
      break
    }
  }
  return { data:applied.data, state, layerBase, layerEdits, changed, bodyConflicts, problem, completed }
}

export function commitStructure(base: KnowledgeBase, roots: LectureRoots, book: StructureBook, foundation: string, operation: StructureAction | 'undo' | 'redo', revision: number, date: string) {
  if (book.revision!==revision) throw new Error('另一窗口刚保存了知识修改，请重新打开操作菜单。')
  const current = replayBook(base,roots,book,foundation)
  if (current.problem) throw new Error(current.problem)
  let next: StructureBook
  if (operation==='undo' || operation==='redo') {
    const cursor = book.cursor+(operation==='undo'?-1:1)
    if (cursor<0||cursor>book.phases.length) throw new Error('没有可撤销或重做的结构步骤。')
    next = {...book,cursor,revision:book.revision+1}
  } else {
    if (book.phases.slice(book.cursor).some((phase)=>phase.body.units.length)) throw new Error('待重做的步骤中还有已保存正文，请先重做这些步骤。')
    const phases = [...book.phases.slice(0,book.cursor),{action:operation,date,body:emptyPersonalEdits()}]
    next = {...book,foundation,phases,cursor:phases.length,revision:book.revision+1}
  }
  const result = replayBook(base,roots,next,foundation)
  if (result.problem) throw new Error(result.problem)
  return next
}

export function saveBookBody(base: KnowledgeBase, roots: LectureRoots, book: StructureBook, foundation: string, id: ID, expected: UnitBody, body: UnitBody, date: string, resolveConflict: boolean) {
  const current = replayBook(base,roots,book,foundation)
  if (current.problem) throw new Error(current.problem)
  const edits = saveUnitBody(current.layerBase,current.layerEdits,id,expected,body,date,resolveConflict)
  if (edits===current.layerEdits) return book
  return book.cursor===0 ? {...book,initial:edits,revision:book.revision+1}
    : {...book,revision:book.revision+1,phases:book.phases.map((phase,i)=>i===book.cursor-1?{...phase,body:edits}:phase)}
}

export function mergeBooks(current: StructureBook, imported: StructureBook): StructureBook {
  const {favorites: currentFavorites, ...currentEdits} = current
  const {favorites: importedFavorites, ...importedEdits} = imported
  const favorites = [...new Set([...(currentFavorites ?? []), ...(importedFavorites ?? [])])]
  const kept = favorites.length === (currentFavorites?.length ?? 0) ? current : {...current,favorites}
  if (!imported.phases.length) {
    if (!imported.initial.units.length) return kept
    return {...kept,initial:mergePersonalEdits(current.initial,imported.initial),revision:current.revision+1}
  }
  if (!current.phases.length && !current.initial.units.length) return {...imported, favorites, revision:current.revision+1}
  if (sameBody({...currentEdits,revision:0},{...importedEdits,revision:0})) return kept
  throw new Error('导入与当前结构或正文记录有冲突。请导出当前数据，并在独立浏览器中核对导入文件。')
}
