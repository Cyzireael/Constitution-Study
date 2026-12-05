import type { ContentBlock, Entry, ID, KnowledgeNode } from './model.ts'
import type { KnowledgeView } from './repository.ts'

/** Some imported introductory captions are stored as separate blocks before the actual content. */
export function isImportedBlockCaption({ attribution, payload }: ContentBlock): boolean {
  return attribution !== 'user' && 'markdown' in payload && /^课件(?:[列例]举|记载)[：:]?$/.test(payload.markdown.trim())
}

export function nodeAt(view: KnowledgeView, id: ID): KnowledgeNode | undefined {
  const entry = view.resolveEntry({ kind: 'node', id })
  return entry?.kind === 'node' ? entry.value : undefined
}

export function nodeTrail(view: KnowledgeView, id: ID): ID[] {
  const trail: ID[] = []
  const node = nodeAt(view, id)
  if (node) trail.push(node.id)
  for (let owner = view.getOwner(node?.id ?? id); owner?.kind === 'node'; owner = view.getOwner(owner.id)) {
    trail.push(owner.id)
  }
  return trail.reverse()
}

export function readingDestination(view: KnowledgeView, target: Entry, unit?: ID) {
  const trail = nodeTrail(view, target.id)
  return { target: view.resolveEntry(target)?.value.id ?? target.id, unit: unit ? (trail.includes(unit) ? unit : trail.at(-1)) : undefined }
}
