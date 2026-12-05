export type ID = string
export type Entry = { kind: 'node' | 'block'; id: ID }

export const schemaVersion = 1
export const reviews = ['pending', 'reviewed', 'needsVerification'] as const
export type Review = typeof reviews[number]
export const attributions = [
  'course', 'textbook', 'scholar', 'norm', 'case', 'history', 'currentAffairs', 'editorial', 'user',
] as const
export type Attribution = typeof attributions[number]
export const sourceKinds = ['ppt', 'pdf', 'book', 'web', 'other'] as const

export interface Subject {
  id: ID
  title: string
  rootIds: ID[]
}

export interface Source {
  id: ID
  title: string
  kind: typeof sourceKinds[number]
  assetPath?: string
  url?: string
  pageCount?: number
}

export interface SourceRef {
  sourceId: ID
  pages?: number[]
  locator?: string
  note?: string
}

export interface KnowledgeNode {
  id: ID
  subjectId: ID
  title: string
  entries: Entry[]
  aliases?: string[]
  graphVisible?: boolean
  review: Review
  sources?: SourceRef[]
}

export const markdownKinds = [
  'text', 'quote', 'norm', 'case', 'explanation', 'question', 'diagram', 'formula', 'theory', 'currentAffairs',
] as const
export type BlockPayload =
  | { kind: typeof markdownKinds[number]; markdown: string }
  | { kind: 'heading'; text: string; level: number }
  | { kind: 'list'; ordered: boolean; items: ListItem[] }
  | { kind: 'table'; headers: string[]; rows: string[][] }
  | { kind: 'image'; assetPath: string; alt: string; caption?: string }
  | { kind: 'reference'; target: Entry; display: 'link' | 'expandable'; label?: string; targetState?: 'missing' | 'review'; originalTarget?: Entry }

export interface ListItem {
  markdown: string
  children?: ListItem[]
}

export interface ContentBlock {
  id: ID
  payload: BlockPayload
  attribution: Attribution
  sources: SourceRef[]
  review: Review
  verificationNote?: string
}

export const relationTypes = [
  'prerequisite', 'comparison', 'application', 'exception', 'basis', 'dispute', 'related', 'custom',
] as const
export type RelationType = typeof relationTypes[number]

export interface Relation {
  id: ID
  from: ID
  to: ID
  type: RelationType
  label?: string
  rationale?: string
  status: 'proposed' | 'confirmed'
  sources?: SourceRef[]
}

export interface KnowledgeBase {
  schemaVersion: typeof schemaVersion
  baseVersion: string
  subjects: Subject[]
  sources: Source[]
  nodes: KnowledgeNode[]
  blocks: ContentBlock[]
  relations: Relation[]
}

export function relationEndpoints(type: RelationType, from: ID, to: ID): [ID, ID] {
  const symmetric = type === 'comparison' || type === 'dispute' || type === 'related'
  return symmetric && to < from ? [to, from] : [from, to]
}
