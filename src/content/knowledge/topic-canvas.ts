import type { ID } from './model.ts'
import type { KnowledgeView } from './repository.ts'
import { nodeAt } from './reading.ts'

export const topicKey = 'lgmm.knowledge.topic-canvases.v1'
export const topicBackupLimit = 10 * 1024 * 1024
export const cardWidth = 230
export const cardHeight = 136
export const cardLabels = { knowledge: '知识引用', text: '自由文本', question: '问题', conclusion: '结论' } as const
type PersonalKind = Exclude<keyof typeof cardLabels, 'knowledge'>

export type Point = { x: number; y: number }
export type Camera = Point & { scale: number }
export type Rect = Point & { width: number; height: number }
type CardBase = Point & { id: ID; text: string }
export type TopicCard = CardBase & ({ kind: 'knowledge'; nodeId: ID } | { kind: PersonalKind; title: string })
export type TopicEdge = { id: ID; from: ID; to: ID; kind: 'line' | 'arrow'; label: string }
export type TopicGroup = { id: ID; title: string; cards: ID[] }
export type BoardContent = { cards: TopicCard[]; edges: TopicEdge[]; groups: TopicGroup[] }
export interface TopicBoard extends BoardContent { id: ID; title: string; camera: Camera }
export interface TopicLibrary { version: 1; boards: TopicBoard[]; activeId: ID | null }
export type CanvasHistory = { past: BoardContent[]; future: BoardContent[] }

export const defaultCamera: Camera = { x: 36, y: 36, scale: 1 }
export const emptyLibrary = (): TopicLibrary => ({ version: 1, boards: [], activeId: null })
export const emptyHistory = (): CanvasHistory => ({ past: [], future: [] })
export const newBoard = (id: ID, title = '未命名专题'): TopicBoard =>
  ({ id, title, camera: { ...defaultCamera }, cards: [], edges: [], groups: [] })

export function cardTitle(card: TopicCard, view?: KnowledgeView) {
  return card.kind === 'knowledge' ? nodeAtIfAvailable(view, card.nodeId)?.title ?? '知识节点不可用' : card.title
}
export function nodeAtIfAvailable(view: KnowledgeView | undefined, id: ID) {
  return view ? nodeAt(view, id) : undefined
}

export function copyBoard(board: TopicBoard, makeId: () => ID): TopicBoard {
  const id = makeId()
  const remap = new Map(board.cards.map((card) => [card.id, makeId()]))
  return {
    id, title: `${board.title.slice(0, 116)}（副本）`, camera: { ...board.camera },
    cards: board.cards.map((card) => ({ ...card, id: remap.get(card.id)! })),
    edges: board.edges.map((edge) => ({ ...edge, id: makeId(), from: remap.get(edge.from)!, to: remap.get(edge.to)! })),
    groups: board.groups.map((group) => ({ ...group, id: makeId(), cards: group.cards.map((cardId) => remap.get(cardId)!) })),
  }
}

export function removeCards(content: BoardContent, ids: ReadonlySet<ID>): BoardContent {
  return { cards: content.cards.filter((card) => !ids.has(card.id)),
    edges: content.edges.filter((edge) => !ids.has(edge.from) && !ids.has(edge.to)),
    groups: content.groups.map((group) => ({ ...group, cards: group.cards.filter((id) => !ids.has(id)) })).filter((group) => group.cards.length >= 2) }
}

export function groupCards(content: BoardContent, id: ID, ids: ReadonlySet<ID>): BoardContent {
  const cards = content.cards.filter((card) => ids.has(card.id)).map((card) => card.id)
  if (cards.length < 2) return content
  const groups = content.groups.map((group) => ({ ...group, cards: group.cards.filter((card) => !ids.has(card)) }))
    .filter((group) => group.cards.length >= 2)
  return { ...content, groups: [...groups, { id, title: '新分组', cards }] }
}

export function moveCards(content: BoardContent, ids: ReadonlySet<ID>, delta: Point): BoardContent {
  if (!ids.size || (!delta.x && !delta.y)) return content
  return { ...content, cards: content.cards.map((card) => ids.has(card.id)
    ? { ...card, x: card.x + delta.x, y: card.y + delta.y } : card) }
}

export const boardContent = ({ cards, edges, groups }: TopicBoard): BoardContent => ({ cards, edges, groups })
export function pushHistory(history: CanvasHistory, before: BoardContent): CanvasHistory {
  return { past: [...history.past.slice(-59), before], future: [] }
}
export function stepHistory(history: CanvasHistory, current: BoardContent, direction: 'undo' | 'redo') {
  const content = direction === 'undo' ? history.past.at(-1) : history.future[0]
  if (!content) return undefined
  return { content, history: direction === 'undo'
    ? { past: history.past.slice(0, -1), future: [current, ...history.future] }
    : { past: [...history.past, current], future: history.future.slice(1) } }
}

export function worldPoint(camera: Camera, point: Point): Point {
  return { x: (point.x - camera.x) / camera.scale, y: (point.y - camera.y) / camera.scale }
}
export function zoomAt(camera: Camera, screen: Point, scale: number): Camera {
  const point = worldPoint(camera, screen)
  const next = Math.max(.2, Math.min(3, scale))
  return { x: screen.x - point.x * next, y: screen.y - point.y * next, scale: next }
}
export function rectBetween(a: Point, b: Point): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) }
}
export function cardsInRect(cards: TopicCard[], box: Rect): ID[] {
  return cards.filter((card) => card.x < box.x + box.width && card.x + cardWidth > box.x
    && card.y < box.y + box.height && card.y + cardHeight > box.y).map((card) => card.id)
}

export function groupBounds(cards: TopicCard[]): Rect | undefined {
  if (!cards.length) return
  const minX = Math.min(...cards.map(({ x }) => x))
  const minY = Math.min(...cards.map(({ y }) => y))
  return { x: minX - 16, y: minY - 32, width: Math.max(...cards.map(({ x }) => x)) - minX + cardWidth + 32,
    height: Math.max(...cards.map(({ y }) => y)) - minY + cardHeight + 48 }
}

export function edgePath(from: TopicCard, to: TopicCard, offset: number) {
  const a = { x: from.x + cardWidth / 2, y: from.y + cardHeight / 2 }
  const b = { x: to.x + cardWidth / 2, y: to.y + cardHeight / 2 }
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
  const mid = { x: (a.x + b.x) / 2 - (b.y - a.y) * offset / length,
    y: (a.y + b.y) / 2 + (b.x - a.x) * offset / length }
  const attach = (point: Point) => {
    const dx = mid.x - point.x
    const dy = mid.y - point.y
    const ratio = 1 / Math.max(1, Math.abs(dx) / (cardWidth / 2 + 2), Math.abs(dy) / (cardHeight / 2 + 2))
    return { x: point.x + dx * ratio, y: point.y + dy * ratio }
  }
  const start = attach(a)
  const end = attach(b)
  return { start, end, mid, label: { x: (start.x + end.x + 2 * mid.x) / 4, y: (start.y + end.y + 2 * mid.y) / 4 - 7 } }
}

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const identifier = (value: unknown): value is ID => typeof value === 'string' && value.length > 0 && value.trim() === value
const name = (value: unknown): value is string => typeof value === 'string' && value.length <= 120 && !!value.trim()
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const unique = (items: unknown[]) => new Set(items).size === items.length
function invalid(): never { throw new Error('专题画布格式无效，或存在失配的卡片、连接和分组。') }

export function parseTopicLibrary(value: unknown): TopicLibrary {
  if (!record(value) || value.version !== 1 || !Array.isArray(value.boards)) return invalid()
  const boards = value.boards.map((board): TopicBoard => {
    if (!record(board) || !identifier(board.id) || !name(board.title) || !record(board.camera)
      || !finite(board.camera.x) || !finite(board.camera.y) || !finite(board.camera.scale)
      || board.camera.scale < .2 || board.camera.scale > 3
      || !Array.isArray(board.cards) || !Array.isArray(board.edges) || !Array.isArray(board.groups)) return invalid()
    const cards = board.cards.map((card): TopicCard => {
      if (!record(card) || !identifier(card.id) || !finite(card.x) || !finite(card.y) || typeof card.text !== 'string') return invalid()
      const shared = { id: card.id, x: card.x, y: card.y, text: card.text }
      if (card.kind === 'knowledge' && identifier(card.nodeId)) return { ...shared, kind: 'knowledge', nodeId: card.nodeId }
      if ((card.kind === 'text' || card.kind === 'question' || card.kind === 'conclusion') && name(card.title)) {
        return { ...shared, kind: card.kind, title: card.title }
      }
      return invalid()
    })
    const cardIds = new Set(cards.map(({ id }) => id))
    const edges = board.edges.map((edge): TopicEdge => {
      if (!record(edge) || !identifier(edge.id) || !identifier(edge.from) || !identifier(edge.to) || edge.from === edge.to
        || !cardIds.has(edge.from) || !cardIds.has(edge.to) || (edge.kind !== 'arrow' && edge.kind !== 'line')
        || typeof edge.label !== 'string' || edge.label.length > 120) return invalid()
      return { id: edge.id, from: edge.from, to: edge.to, kind: edge.kind, label: edge.label }
    })
    const grouped = new Set<ID>()
    const groups = board.groups.map((group): TopicGroup => {
      if (!record(group) || !identifier(group.id) || !name(group.title) || !Array.isArray(group.cards)
        || group.cards.length < 2 || !group.cards.every(identifier)) return invalid()
      for (const id of group.cards) {
        if (!cardIds.has(id) || grouped.has(id)) return invalid()
        grouped.add(id)
      }
      return { id: group.id, title: group.title, cards: group.cards }
    })
    if (!unique([...cards, ...edges, ...groups].map(({ id }) => id))) return invalid()
    return { id: board.id, title: board.title, camera: { x: board.camera.x, y: board.camera.y, scale: board.camera.scale }, cards, edges, groups }
  })
  if (!unique(boards.map(({ id }) => id)) || (value.activeId !== null
    && (!identifier(value.activeId) || !boards.some(({ id }) => id === value.activeId)))) return invalid()
  return { version: 1, boards, activeId: value.activeId }
}

export function exportTopicLibrary(library: TopicLibrary) {
  return JSON.stringify({ format: 'lgmm-topic-canvas-backup', version: 1, library: parseTopicLibrary(library) }, null, 2)
}

export function importTopicLibrary(raw: string) {
  let value: unknown
  try { value = JSON.parse(raw) } catch { return invalid() }
  if (!record(value) || value.format !== 'lgmm-topic-canvas-backup' || value.version !== 1) return invalid()
  return parseTopicLibrary(value.library)
}
