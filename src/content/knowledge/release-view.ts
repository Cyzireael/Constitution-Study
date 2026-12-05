import type { CourseView } from './course-catalog.ts'
import type { ContentBlock, Entry, ID, KnowledgeBase } from './model.ts'

export function createReleaseView(base: KnowledgeBase, view: CourseView, hidden: ReadonlySet<ID>) {
  const raw = new Map(base.nodes.map(node => [node.id,node]))
  const entries = (input: Entry[]): Entry[] => input.flatMap((entry): Entry[] => {
    if (!hidden.has(entry.id)) return [entry]
    if (entry.kind === 'block') return view.isPersonalBlock?.(entry.id) ? [entry] : []
    return entries(raw.get(entry.id)?.entries ?? [])
  })
  const nodes = new Map(base.nodes.filter(node => !hidden.has(node.id)).map(node =>
    [node.id,{ ...node, entries:entries(node.entries) }] as const))
  const blocks = new Map<ID,ContentBlock>(base.blocks.filter(block => !hidden.has(block.id) || view.isPersonalBlock?.(block.id))
    .map(block => [block.id,block]))
  const owners = new Map<ID,NonNullable<ReturnType<CourseView['getOwner']>>>()
  for (const subject of base.subjects) for (const entry of entries(subject.rootIds.map(id => ({kind:'node',id})))) {
    owners.set(entry.id,{kind:'subject',id:subject.id})
  }
  for (const node of nodes.values()) for (const entry of node.entries) owners.set(entry.id,{kind:'node',id:node.id})
  const resolveNodeId = (id: ID) => {
    const canonical = view.resolveNodeId ? view.resolveNodeId(id) : id
    return canonical && nodes.has(canonical) ? canonical : undefined
  }
  const visible: CourseView = {
    ...view, resolveNodeId,
    getOwner: id => owners.get(id) ?? owners.get(resolveNodeId(id) ?? id),
    resolveEntry(entry) {
      if (entry.kind === 'block') {
        const value = blocks.get(entry.id)
        return value && {kind:'block',value}
      }
      const value = nodes.get(resolveNodeId(entry.id) ?? '')
      return value && {kind:'node',value}
    },
    resolveReference(id) {
      const target = view.resolveReference(id)
      return target && visible.resolveEntry({kind:target.kind,id:target.value.id})
    },
  }
  return {view:visible,entries,base:{...base,nodes:[...nodes.values()],blocks:[...blocks.values()]}}
}
