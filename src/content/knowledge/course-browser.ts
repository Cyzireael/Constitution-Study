import { createCourseCatalog, type Catalog } from './course-catalog'
import { batchLectureEndpoint, crossLectureEndpoint, registeredLectures } from './course-registry'
import { createKnowledgeView } from './repository'
import type { ID } from './model'
import { unitBody,personalOverlayKey,type UnitBody } from './personal-overlay'
import { commitStructure,mergeBooks,parseStructureBook,replayBook,saveBookBody,type StructureBook } from './structure-book'
import { resolveStructureId,structureIndex,type LectureRoots,type StructureAction } from './structure'
import { createReleaseView } from './release-view'
import { restoreReleaseBook } from './release-compat'
import release from '../../../production-knowledge.json'
import { setFavoriteIds } from './favorites'
import { withStructureDraftGuard } from './body-drafts'

async function loadResource(endpoint: string): Promise<unknown> {
  const response = await fetch(import.meta.env.BASE_URL + endpoint)
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('公开课程数据暂不可用：' + endpoint)
  }
  return response.json()
}

let cached: Promise<Catalog> | undefined

function getOfficialCatalog() {
  if (cached) return cached
  const request = Promise.all([
    Promise.all(registeredLectures.map(async ({id}) => [id,await loadResource('local-knowledge/'+id+'.json')] as const)),
    loadResource(crossLectureEndpoint), loadResource(batchLectureEndpoint),
  ]).then(([snapshots,cross,batch]) => {
    if (!Array.isArray(cross) || !Array.isArray(batch)) throw new Error('跨讲关系数据格式错误。')
    return createCourseCatalog(new Map(snapshots),[...cross,...batch])
  }).catch((error: unknown) => {
    if (cached === request) cached = undefined
    throw error
  })
  cached = request
  return request
}

const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())
window.addEventListener('storage', (event) => { if (event.key === personalOverlayKey || event.key === null) notify() })

const digest = (value: string) => crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
  .then(bytes => Array.from(new Uint8Array(bytes),value => value.toString(16).padStart(2,'0')).join(''))
const hidden = new Set(release.hidden)
const signature = release.foundation
const roots = (catalog: Catalog): LectureRoots => new Map([...catalog.lectures].map(([id,value])=>
  [id,{subjectId:value.lecture.subjectId,roots:value.roots}]))

type Effective = { official: Catalog; raw: string | null; result: Catalog; book: StructureBook;
  replay: ReturnType<typeof replayBook>; signature: string }
let effective: Effective | undefined
async function loadCurrent() {
  const official = await getOfficialCatalog()
  let raw: string | null = null
  let problem = ''
  let book: StructureBook
  try { raw = localStorage.getItem(personalOverlayKey); book = parseStructureBook(raw) }
  catch { book = parseStructureBook(null); problem = '个人知识修改暂不可读取。原始记录已保留。' }
  if (!problem && effective?.official === official && effective.raw === raw) return effective
  book = await restoreReleaseBook(official.base,book,release,digest)
  const replay = replayBook(official.base,roots(official),book,signature)
  const { data,state,changed } = replay
  const view = createKnowledgeView(data)
  const index = structureIndex(data,state.roots)
  const result: Catalog = { ...official,base:data,favorites:book.favorites,
    lectures:new Map([...official.lectures].map(([id,entry])=>[id,{...entry,roots:state.roots.get(id)?.roots ?? []}])),
    structure:{ state,revision:book.revision,cursor:book.cursor,history:book.phases.map(({action,date})=>({action,date})),
      heldBodyCount:book.phases.slice(book.cursor).reduce((count,phase)=>count+phase.body.units.length,0),
      undoHoldsBody:!!book.phases[book.cursor-1]?.body.units.length,
      originalRelations:official.base.relations,problem:problem || replay.problem,
    },
    view:{...view,
      lectureFor(id) {
        const canonical = resolveStructureId(state,id)
        const lecture = canonical && index.lectures.get(canonical)
        return lecture ? official.lectures.get(lecture)?.lecture : undefined
      },
      resolveNodeId(id) {
        const canonical = resolveStructureId(state,id)
        return canonical && index.nodes.has(canonical) ? canonical : undefined
      },
      resolveEntry(entry) {
        if (entry.kind==='block') return view.resolveEntry(entry)
        const id = resolveStructureId(state,entry.id)
        return id ? view.resolveEntry({kind:'node',id}) : undefined
      },
      getOwner(id) {
        const canonical = resolveStructureId(state,id)
        return canonical ? view.getOwner(canonical) : undefined
      },
      isPersonalBlock:(id)=>changed.has(id),
    },
  }
  result.learning = createReleaseView(result.base,result.view,hidden)
  const current = { official,raw,result,book,replay,signature }
  if (!problem) effective = current
  return current
}
async function getCatalog() { return (await loadCurrent()).result }

async function writePersonal(update: (base: Catalog,book:StructureBook,signature:string)=>StructureBook|Promise<StructureBook>) {
  const official = await getOfficialCatalog()
  if (!navigator.locks) throw new Error('浏览器无法安全保存个人知识修改。请使用支持本地写入锁的浏览器。')
  return navigator.locks.request(personalOverlayKey, async () => {
    const before = localStorage.getItem(personalOverlayKey)
    const book = await restoreReleaseBook(official.base,parseStructureBook(before),release,digest)
    const next = await update(official,book,signature)
    if (next !== book) {
      if (localStorage.getItem(personalOverlayKey) !== before) throw new Error('另一窗口刚更新了个人知识，请重试。')
      localStorage.setItem(personalOverlayKey,JSON.stringify(next))
      effective = undefined
      notify()
    }
  })
}

export function watchCourseCatalog(receive: (catalog: Catalog) => void, reject: () => void, refresh = false) {
  let generation = 0
  const load = (reload = false) => {
    if (reload) cached = undefined
    const request = ++generation
    void getCatalog().then((catalog) => { if (request === generation) receive(catalog) })
      .catch(() => { if (request === generation) reject() })
  }
  const listener = () => load()
  listeners.add(listener)
  load(refresh)
  return () => { generation++; listeners.delete(listener) }
}

export const courseRepository = {
  getCatalog,
  refreshCatalog() { cached=undefined; return getCatalog() },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
  async getUnitEdit(id: ID) {
    const { official,replay,result } = await loadCurrent()
    const saved = replay.layerEdits.units.find((item)=>item.id===id)
    const foundation = unitBody(replay.layerBase,id)
    const originals = new Map(official.base.blocks.map((block)=>[block.id,block]))
    const original = foundation && {
      entries:foundation.entries.filter((entry)=>entry.kind==='node'||originals.has(entry.id)),
      blocks:foundation.blocks.filter((block)=>originals.has(block.id)).map((block)=>{
        const raw=originals.get(block.id)
        if (!raw || raw.payload.kind!==block.payload.kind) return block
        // Retain structural reference marks and target resolution when restoring prose.
        return block.payload.kind==='reference' ? block : {...block,payload:raw.payload}
      }),
    }
    const conflict = replay.bodyConflicts.get(id)
    return { original, history:saved?.history??[],held:conflict?saved?.body:undefined,
      conflict,conflicts:[...replay.bodyConflicts],problem:result.structure?.problem??'' }
  },
  saveUnit(id: ID,expected:UnitBody,body:UnitBody,resolveConflict=false) {
    return writePersonal((catalog,book,signature)=>saveBookBody(catalog.base,roots(catalog),book,signature,id,expected,body,new Date().toISOString(),resolveConflict))
  },
  changeStructure(operation: StructureAction|'undo'|'redo', revision:number) {
    return withStructureDraftGuard(() => writePersonal((catalog,book,signature)=>
      commitStructure(catalog.base,roots(catalog),book,signature,operation,revision,new Date().toISOString())))
  },
  async setFavorite(id: ID, on: boolean) {
    if (!navigator.locks) throw new Error('当前浏览器无法安全保存收藏。')
    await navigator.locks.request(personalOverlayKey, async () => {
      const current = await loadCurrent()
      const book = parseStructureBook(current.raw)
      const favorites = book.favorites ?? []
      const view = current.result.learning?.view ?? current.result.view
      const next = setFavoriteIds(favorites,id,on,entry => view.resolveNodeId?.(entry))
      if (next === favorites) return
      if (localStorage.getItem(personalOverlayKey) !== current.raw) throw new Error('个人数据刚刚更新，请重试。')
      localStorage.setItem(personalOverlayKey,JSON.stringify({...book,favorites:next}))
      effective = undefined
      notify()
    })
  },
  exportEdits() {
    return localStorage.getItem(personalOverlayKey) ?? JSON.stringify(parseStructureBook(null))
  },
  importEdits(raw:string) {
    const imported = parseStructureBook(raw)
    return withStructureDraftGuard(() => writePersonal(async (catalog,book,signature)=>{
      const next = mergeBooks(book,await restoreReleaseBook(catalog.base,imported,release,digest))
      if (next.initial === book.initial && next.phases === book.phases) return next
      const before = replayBook(catalog.base,roots(catalog),book,signature)
      const validation = replayBook(catalog.base,roots(catalog),next,signature)
      if (validation.problem && next.foundation===signature) throw new Error(validation.problem)
      for (const [id,reason] of validation.bodyConflicts) {
        if (!reason.includes('课程基础内容有变化') || (book.cursor>0&&!before.bodyConflicts.has(id))) throw new Error(reason)
      }
      return next
    }), imported.phases.length>0)
  },
}
