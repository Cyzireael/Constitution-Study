import type { ContentBlock, Entry, ID, KnowledgeBase, KnowledgeNode, Relation, Source, Subject } from './model.ts'
import { validateKnowledgeBase } from './validate.ts'

type ResolvedEntry = { kind: 'node'; value: KnowledgeNode } | { kind: 'block'; value: ContentBlock }
export type StructureOwner = { kind: 'subject' | 'node'; id: ID }

export interface KnowledgeView {
  getSubject(id: ID): Subject | undefined
  getSource(id: ID): Source | undefined
  resolveEntry(entry: Entry): ResolvedEntry | undefined
  resolveReference(blockId: ID): ResolvedEntry | undefined
  getOwner(id: ID): StructureOwner | undefined
}

/** Construct a view from the current effective snapshot. Retain IDs when replacing that snapshot. */
export function createKnowledgeView(input: unknown): KnowledgeView {
  const result = validateKnowledgeBase(input)
  if (!result.ok) throw new Error(result.issues.map(({ path, message }) => `${path} ${message}`).join('\n'))
  const { subjects, sources, nodes, blocks } = result.data
  const byId = <T extends { id: ID }>(items: T[]) => new Map(items.map((item) => [item.id, item]))
  const subjectIndex = byId(subjects)
  const sourceIndex = byId(sources)
  const nodeIndex = byId(nodes)
  const blockIndex = byId(blocks)
  const owners = new Map<ID, StructureOwner>()
  for (const subject of subjects) {
    for (const id of subject.rootIds) owners.set(id, { kind: 'subject', id: subject.id })
  }
  for (const node of nodes) {
    for (const entry of node.entries) owners.set(entry.id, { kind: 'node', id: node.id })
  }

  function resolveEntry(entry: Entry): ResolvedEntry | undefined {
    if (entry.kind === 'node') {
      const value = nodeIndex.get(entry.id)
      return value && { kind: 'node', value }
    }
    const value = blockIndex.get(entry.id)
    return value && { kind: 'block', value }
  }

  return {
    getSubject: (id) => subjectIndex.get(id),
    getSource: (id) => sourceIndex.get(id),
    resolveEntry,
    resolveReference(id) {
      const payload = blockIndex.get(id)?.payload
      return payload?.kind === 'reference' && payload.targetState !== 'missing' ? resolveEntry(payload.target) : undefined
    },
    getOwner: (id) => owners.get(id),
  }
}

type OverlayChange<T> =
  | { kind: 'add'; entity: T }
  | { kind: 'replace'; expectedBase: T; entity: T }
  | { kind: 'tombstone'; expectedBase: T }

export interface KnowledgeOverlay {
  schemaVersion: 1
  baseVersion: string
  revision: number
  subjects: OverlayChange<Subject>[]
  sources: OverlayChange<Source>[]
  nodes: OverlayChange<KnowledgeNode>[]
  blocks: OverlayChange<ContentBlock>[]
  relations: OverlayChange<Relation>[]
}

export interface LegacyKnowledgeMapping {
  subjectId: ID
  legacyStore: string
  oldId: string
  targets: Entry[]
  status: 'proposed' | 'confirmed' | 'unresolved'
  note?: string
}

export interface KnowledgeRepository {
  getBase(): Promise<KnowledgeBase>
  getEffectiveView(): Promise<KnowledgeView>
  getOverlay(): Promise<KnowledgeOverlay>
  saveOverlay(overlay: KnowledgeOverlay, expectedRevision: number): Promise<void>
}
