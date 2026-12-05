import { relationEndpoints, type ContentBlock, type Entry, type ID, type KnowledgeBase, type KnowledgeNode, type Relation } from './model.ts'
import { validateKnowledgeBase } from './validate.ts'

export type Slot = { lecture: ID; parent?: ID; before?: ID }
export type StructureAction =
  | { kind: 'add'; id: ID; title: string; slot: Slot }
  | { kind: 'rename'; id: ID; title: string }
  | { kind: 'move'; id: ID; slot: Slot }
  | { kind: 'merge'; id: ID; sources: ID[] }
  | { kind: 'split'; id: ID; newId: ID; title: string; entries: ID[]; slot: Slot }
  | { kind: 'delete'; id: ID; promote: boolean }

export type LectureRoots = Map<ID, { subjectId: ID; roots: ID[] }>
export type StructureState = {
  roots: LectureRoots
  redirects: Map<ID, ID>
  missing: Set<ID>
  reviewNodes: Set<ID>
  heldRelations: { edge: Relation; reason: string }[]
}

export function initialStructure(roots: LectureRoots): StructureState {
  return { roots, redirects: new Map(), missing: new Set(), reviewNodes: new Set(), heldRelations: [] }
}

export function resolveStructureId(state: Pick<StructureState,'redirects'|'missing'>, id: ID): ID | undefined {
  const seen = new Set<ID>()
  let current = id
  while (state.redirects.has(current)) {
    if (seen.has(current)) throw new Error('知识重定向出现循环。')
    seen.add(current)
    current = state.redirects.get(current)!
  }
  return state.missing.has(current) ? undefined : current
}

export function structureIndex(data: KnowledgeBase, roots: LectureRoots) {
  const nodes = new Map(data.nodes.map(node=>[node.id,node]))
  const parents = new Map<ID,ID>()
  const lectures = new Map<ID,ID>()
  for (const [lecture,meta] of roots) {
    const queue = [...meta.roots]
    for (let i=0;i<queue.length;i++) {
      const id = queue[i]
      if (lectures.has(id)) throw new Error('讲次目录包含重复或循环条目。')
      const node = nodes.get(id)
      if (!node || node.subjectId !== meta.subjectId) throw new Error('讲次根节点或学科归属无效。')
      lectures.set(id,lecture)
      for (const entry of node.entries) {
        parents.set(entry.id,id)
        if (entry.kind==='node') queue.push(entry.id)
        else lectures.set(entry.id,lecture)
      }
    }
  }
  return { nodes, parents, lectures }
}

const relationKey = (edge: Relation) => JSON.stringify([edge.type,...relationEndpoints(edge.type,edge.from,edge.to),edge.type==='custom'?edge.label:null])
export function projectStructureRelations(relations: Relation[], state: StructureState, available?:ReadonlySet<ID>, explicitlyReviewed:ReadonlySet<ID>=new Set()) {
  const projected = new Map<string,Relation>()
  const held: StructureState['heldRelations'] = []
  // Give explicit reviews on canonical relationships priority over implicit redirected proposals.
  const ordered = [...relations].sort((a,b) =>
    Number(state.redirects.has(a.from)||state.redirects.has(a.to))-Number(state.redirects.has(b.from)||state.redirects.has(b.to)))
  for (const edge of ordered) {
    const source = resolveStructureId(state,edge.from)
    const target = resolveStructureId(state,edge.to)
    if (!source || !target || source===target || (available && (!available.has(source)||!available.has(target)))) {
      held.push({edge,reason:source&&target&&source===target?'合并后成为自引关系':'关系端点已删除或暂不可用'})
      continue
    }
    const [from,to] = relationEndpoints(edge.type,source,target)
    const changed = source!==edge.from || target!==edge.to
    const key = relationKey({...edge,from,to})
    const old = projected.get(key)
    if (old) {
      held.push({edge,reason:'合并后与另一条关系重复，原始记录保留'})
      if (changed && old.status==='confirmed' && !explicitlyReviewed.has(old.id)) projected.set(key,{...old,status:'proposed'})
      continue
    }
    projected.set(key,{...edge,from,to,status: changed || (!explicitlyReviewed.has(edge.id) && (state.reviewNodes.has(from) || state.reviewNodes.has(to))) ? 'proposed' : edge.status})
  }
  return { relations:[...projected.values()],held }
}

const titleOf = (title: string) => {
  const text = title.trim()
  if (!text || text.length>200) throw new Error('请输入 1–200 个字符的知识标题。')
  return text
}

export function applyStructure(data: KnowledgeBase, previous: StructureState, action: StructureAction) {
  const { nodes, parents, lectures } = structureIndex(data,previous.roots)
  const blocks = new Map(data.blocks.map(block=>[block.id,block]))
  const roots: LectureRoots = new Map([...previous.roots].map(([id,value])=>[id,{...value,roots:[...value.roots]}]))
  const state: StructureState = { roots,redirects:new Map(previous.redirects),missing:new Set(previous.missing),
    reviewNodes:new Set(previous.reviewNodes),heldRelations:[...previous.heldRelations] }
  const requireNode = (id: ID) => {
    const value = nodes.get(id)
    if (!value) throw new Error('知识单元已不存在，请重新选择。')
    return value
  }
  function descendants(id: ID) {
    const queue = [id]
    for (let i=0;i<queue.length;i++) {
      for (const entry of requireNode(queue[i]).entries) if (entry.kind==='node') queue.push(entry.id)
    }
    return queue
  }
  function reserved(id: ID) {
    return !id || nodes.has(id) || blocks.has(id) || state.redirects.has(id) || state.missing.has(id)
  }
  function location(id: ID): Slot {
    return { lecture:lectures.get(id)!,parent:parents.get(id) }
  }
  function entriesAt(slot:Slot): Entry[] {
    const lecture = roots.get(slot.lecture)
    if (!lecture) throw new Error('目标讲次不可用。')
    if (!slot.parent) return lecture.roots.map((id)=>({kind:'node',id}))
    if (lectures.get(slot.parent)!==slot.lecture) throw new Error('目标父节点已不在所选讲次。')
    return requireNode(slot.parent).entries
  }
  function replace(slot: Slot, entries: Entry[]) {
    if (slot.parent) nodes.set(slot.parent,{...requireNode(slot.parent),entries})
    else roots.get(slot.lecture)!.roots = entries.map(({id})=>id)
  }
  function place(slot: Slot,id: ID, forbidden: ID[] = []) {
    const target = roots.get(slot.lecture)
    const subjectId = requireNode(id).subjectId
    if (!target || target.subjectId!==subjectId || (slot.parent && forbidden.includes(slot.parent))) {
      throw new Error('目标必须位于同一学科，且不能是自身或后代。')
    }
    const entries = entriesAt(slot)
    const index = slot.before === undefined ? entries.length : entries.findIndex(({id})=>id===slot.before)
    if (index<0) throw new Error('目标插入锚点已不存在，请重新选择。')
    replace(slot,[...entries.slice(0,index),{kind:'node',id},...entries.slice(index)])
  }
  function detach(id: ID, replacements: Entry[] = []) {
    const slot = location(id)
    const entries = entriesAt(slot)
    if (!entries.some(entry=>entry.id===id)) throw new Error('知识单元原位置不可用。')
    replace(slot,entries.flatMap((entry)=>entry.id===id?replacements:[entry]))
  }
  function add(id: ID,title: string,subjectId: ID,entries: Entry[] = [],source?: KnowledgeNode) {
    if (reserved(id)) throw new Error('新增知识 ID 无效或重复。')
    nodes.set(id,{id,title:titleOf(title),subjectId,entries,review:source?.review??'pending',sources:source?.sources})
  }

  switch (action.kind) {
    case 'add': {
      const subject = roots.get(action.slot.lecture)?.subjectId
      if (!subject) throw new Error('目标讲次不可用。')
      add(action.id,action.title,subject)
      place(action.slot,action.id)
      break
    }
    case 'rename': {
      const node = requireNode(action.id)
      nodes.set(node.id,{...node,title:titleOf(action.title)})
      break
    }
    case 'move': {
      requireNode(action.id)
      if (action.slot.before===action.id && location(action.id).parent===action.slot.parent && location(action.id).lecture===action.slot.lecture) break
      const subtree = descendants(action.id)
      if (action.slot.parent && subtree.includes(action.slot.parent)) throw new Error('不能将节点移动到自身或后代。')
      detach(action.id)
      place(action.slot,action.id,subtree)
      break
    }
    case 'split': {
      const node = requireNode(action.id)
      const ids = new Set(action.entries)
      const moved = node.entries.filter((entry)=>ids.has(entry.id))
      if (!moved.length || moved.length!==ids.size || moved.length===node.entries.length) {
        throw new Error('请选择当前单元中要拆出的部分正文或子节点。')
      }
      const forbidden = moved.flatMap((entry)=>entry.kind==='node'?descendants(entry.id):[])
      if (action.slot.parent && forbidden.includes(action.slot.parent)) throw new Error('不能拆分到被移动的子树内。')
      nodes.set(node.id,{...node,entries:node.entries.filter((entry)=>!ids.has(entry.id))})
      add(action.newId,action.title,node.subjectId,moved,node)
      place(action.slot,action.newId,forbidden)
      state.reviewNodes.add(node.id)
      break
    }
    case 'merge': {
      const destination = requireNode(action.id)
      const sources = [...new Set(action.sources)]
      if (!sources.length || sources.length!==action.sources.length || sources.includes(destination.id)
        || sources.some((id)=>requireNode(id).subjectId!==destination.subjectId || descendants(id).includes(destination.id))) {
        throw new Error('合并目标不能同时作为来源，或位于任一来源的子树内。')
      }
      for (const id of sources) detach(id)
      const remaining = requireNode(destination.id)
      const added = sources.map(requireNode)
      const review = [remaining,...added].some((node)=>node.review==='needsVerification') ? 'needsVerification'
        : [remaining,...added].some((node)=>node.review==='pending') ? 'pending' : remaining.review
      nodes.set(destination.id,{...remaining,entries:[...remaining.entries,...added.flatMap((node)=>node.entries)],review,
        sources:[...remaining.sources??[],...added.flatMap((node)=>node.sources??[])],
        aliases:[...new Set([...remaining.aliases??[],...added.flatMap((node)=>[node.title,...node.aliases??[]])])],
      })
      for (const id of sources) { nodes.delete(id); state.redirects.set(id,destination.id) }
      break
    }
    case 'delete': {
      requireNode(action.id)
      const ids = action.promote ? [action.id] : descendants(action.id)
      detach(action.id,action.promote ? requireNode(action.id).entries.filter((entry)=>entry.kind==='node') : [])
      for (const id of ids) {
        for (const entry of requireNode(id).entries) {
          if (entry.kind==='block') { blocks.delete(entry.id); state.missing.add(entry.id) }
        }
        nodes.delete(id)
        state.missing.add(id)
      }
      break
    }
  }

  const projected = projectStructureRelations(data.relations,state)
  state.heldRelations.push(...projected.held)
  const next: KnowledgeBase = { ...data, nodes:[...nodes.values()], blocks:[], relations:projected.relations,
    subjects:data.subjects.map((subject)=>({...subject,rootIds:[...roots.values()].filter((lecture)=>lecture.subjectId===subject.id).flatMap((lecture)=>lecture.roots)})),
  }
  // Add surviving references one at a time only when a redirect could introduce a new cycle.
  const deferred: ContentBlock[] = []
  for (const block of blocks.values()) {
    if (block.payload.kind!=='reference') { next.blocks.push(block); continue }
    const payload = block.payload
    const target = resolveStructureId(state,payload.target.id)
    if (!target) next.blocks.push({...block,payload:{...payload,targetState:'missing'}})
    else if (target!==payload.target.id) {
      deferred.push({...block,payload:{...payload,target:{...payload.target,id:target},originalTarget:payload.originalTarget??payload.target,
        targetState:'review'}})
      next.blocks.push({...block,payload:{...payload,targetState:'missing'}})
    } else next.blocks.push(block)
  }
  function validate() {
    const checked = validateKnowledgeBase(next)
    if (!checked.ok) throw new Error(checked.issues[0]?.message ?? '知识结构校验失败。')
  }
  validate()
  for (const block of deferred) {
    const index = next.blocks.findIndex(({id})=>id===block.id)
    const previous = next.blocks[index]
    next.blocks[index] = block
    const checked = validateKnowledgeBase(next)
    if (!checked.ok) {
      if (checked.issues.some(({code})=>code!=='reference-cycle')) throw new Error(checked.issues[0].message)
      next.blocks[index] = previous
    }
  }
  return { data:next,state }
}
