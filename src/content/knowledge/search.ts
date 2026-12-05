import type { BlockPayload, KnowledgeBase, ListItem } from './model.ts'

function listText(items: ListItem[]): string {
  return items.map((item) => [item.markdown, item.children ? listText(item.children) : ''].join(' ')).join(' ')
}

function blockText(payload: BlockPayload): string {
  if ('markdown' in payload) return payload.markdown
  switch (payload.kind) {
    case 'list': return listText(payload.items)
    case 'table': return [...payload.headers, ...payload.rows.flat()].join(' ')
    case 'heading': return payload.text
    case 'image': return [payload.alt, payload.caption].join(' ')
    case 'reference': return ''
  }
}

export interface SearchHit { id: string; title: string; kind: string; text: string }
const compact = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s/g, '')

export function buildSearchIndex(data: KnowledgeBase): SearchHit[] {
  const owners = new Map(data.nodes.flatMap((node) => node.entries.map((entry) => [entry.id, node.title] as const)))
  return [
    ...data.nodes.map((node) => ({ id: node.id, title: node.title, kind: 'node', text: node.aliases?.join(' ') ?? '' })),
    ...data.blocks.flatMap(({ id, payload }) => {
      const text = blockText(payload).replace(/[*`#>]/g, '').replace(/\s+/g, ' ').trim()
      return text ? [{ id, title: owners.get(id) ?? '', kind: payload.kind, text }] : []
    }),
  ]
}

export function searchKnowledge(index: SearchHit[], query: string): SearchHit[] {
  const terms = query.trim().split(/\s+/).map(compact).filter(Boolean)
  if (!terms.length) return []
  return index.flatMap((hit) => {
    const title = hit.kind === 'node' ? compact(hit.title) : ''
    const body = compact(hit.text)
    if (!terms.every((term) => title.includes(term) || body.includes(term))) return []
    const score = terms.every((term) => title.includes(term)) ? 3 : ['norm', 'case'].includes(hit.kind) ? 2 : 1
    return [{ hit, score }]
  }).sort((a, b) => b.score - a.score).slice(0, 30).map(({ hit }) => hit)
}
