import type { ID, KnowledgeBase, KnowledgeNode, Relation, RelationType } from './model.ts'

export const graphLimit = 48
export const relationLabels: Record<RelationType, string> = {
  prerequisite: '前置', comparison: '对比', application: '适用', exception: '例外',
  basis: '依据', dispute: '争议', related: '关联', custom: '自定义',
}

export const undirected = (type: RelationType) => type === 'comparison' || type === 'dispute' || type === 'related'

export function buildGraph(data: KnowledgeBase, audit: boolean, types: ReadonlySet<RelationType>) {
  const nodes = new Map(data.nodes.filter(({ graphVisible }) => graphVisible !== false).map((node) => [node.id, node]))
  const edges = data.relations.filter((edge) =>
    (audit || edge.status === 'confirmed') && types.has(edge.type) && nodes.has(edge.from) && nodes.has(edge.to))
  const neighbors = new Map<ID, Set<ID>>()
  for (const { from, to } of edges) {
    for (const [key, neighbor] of [[from, to], [to, from]]) {
      let values = neighbors.get(key)
      if (!values) neighbors.set(key, values = new Set())
      values.add(neighbor)
    }
  }
  return { nodes, edges, neighbors }
}

export function scopeGraph(data: KnowledgeBase, lectureFor: (id: ID) => string | undefined, scope: string): KnowledgeBase {
  if (!scope) return data
  if (scope === 'cross') {
    const isVisible = new Set(data.nodes.filter(({ graphVisible }) => graphVisible !== false).map(({ id }) => id))
    const relations = data.relations.filter(({ from, to }) => isVisible.has(from) && isVisible.has(to) && lectureFor(from) !== lectureFor(to))
    const endpoints = new Set(relations.flatMap(({ from, to }) => [from, to]))
    return { ...data, nodes: data.nodes.filter(({ id }) => endpoints.has(id)), relations }
  }
  return { ...data, nodes: data.nodes.filter(({ id }) => lectureFor(id) === scope) }
}

type Graph = ReturnType<typeof buildGraph>

export function projectGraph(graph: Graph, options: {
  subject?: ID; center?: ID; folded?: boolean; expanded: ReadonlySet<ID>; page: number
}) {
  const { subject, center, expanded } = options
  const matches = (node: KnowledgeNode) => !subject || node.subjectId === subject
  const byDepth = new Map<ID, number>()
  const current = center ? graph.nodes.get(center) : undefined
  let page = 0
  let pages = 1
  let clipped = false
  if (current) {
    const queue = [current.id]
    byDepth.set(current.id, 0)
    for (let index = 0; index < queue.length; index++) {
      const id = queue[index]
      if (options.folded || (id !== current.id && !expanded.has(id))) continue
      for (const neighbor of graph.neighbors.get(id) ?? []) {
        if (byDepth.has(neighbor) || !matches(graph.nodes.get(neighbor)!)) continue
        if (queue.length >= graphLimit) { clipped = true; continue }
        byDepth.set(neighbor, byDepth.get(id)! + 1)
        queue.push(neighbor)
      }
    }
  } else {
    const filtered = [...graph.nodes.values()].filter(matches)
    pages = Math.max(1, Math.ceil(filtered.length / graphLimit))
    page = Math.min(Math.max(0, options.page), pages - 1)
    for (const node of filtered.slice(page * graphLimit, (page + 1) * graphLimit)) byDepth.set(node.id, 0)
  }
  return {
    items: [...byDepth].map(([id, depth]) => ({ node: graph.nodes.get(id)!, depth })),
    edges: graph.edges.filter(({ from, to }) => byDepth.has(from) && byDepth.has(to)),
    page, pages, clipped,
  }
}

const colWidth = 284
const rowHeight = 90
export const graphNodeWidth = 194
export const graphNodeHeight = 57

export function layoutGraph(items: ReturnType<typeof projectGraph>['items'], local: boolean) {
  const rows = new Map<number, number>()
  const points = new Map<ID, { x: number; y: number }>()
  let maxX = 0
  let maxY = 0
  for (const [index, { node, depth }] of items.entries()) {
    const row = local ? rows.get(depth) ?? 0 : Math.floor(index / 3)
    rows.set(depth, row + 1)
    const col = local ? depth : index % 3
    const x = 45 + colWidth * col
    const y = 40 + rowHeight * row
    points.set(node.id, { x, y })
    maxX = Math.max(maxX, x + graphNodeWidth + 46)
    maxY = Math.max(maxY, y + graphNodeHeight + 44)
  }
  return { points, width: Math.max(maxX, 650), height: Math.max(maxY, 390) }
}

export function parallelEdges(edges: Relation[]) {
  const groups = new Map<string, Relation[]>()
  for (const edge of edges) {
    const key = JSON.stringify([edge.from, edge.to].sort())
    const group = groups.get(key)
    if (group) group.push(edge)
    else groups.set(key, [edge])
  }
  return [...groups.values()].flatMap((group) => group.map((edge, index) => ({
    edge, offset: (index - (group.length - 1) / 2) * (edge.from < edge.to ? 27 : -27),
  })))
}
