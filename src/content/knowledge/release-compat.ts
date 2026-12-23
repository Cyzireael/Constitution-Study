import type { ContentBlock, KnowledgeBase } from './model.ts'
import { canonicalBody, sameBody, type PersonalEdits, type UnitBody } from './personal-overlay.ts'
import type { StructureBook } from './structure-book.ts'

export type ReleaseCompatibility = { foundation: string; hidden: string[]; legacyPayloads: Record<string,string>; previousPayloads?: Record<string,string>; earlierPayloads?: Record<string,string> }

export async function restoreReleaseBook(base: KnowledgeBase, book: StructureBook, release: ReleaseCompatibility, hash: (value: string) => Promise<string>) {
  // Older journals retain the raw baseline. Only known payload hashes authorize substitution.
  if (book.foundation && book.foundation !== release.foundation) return book
  const originals = new Map(base.blocks.map(block => [block.id,block]))
  async function adaptEdits(edits: PersonalEdits): Promise<PersonalEdits> {
    const units = await Promise.all(edits.units.map(async edit => {
      const before = edit.expectedBase
      const old = new Map(before.blocks.map(block => [block.id,block]))
      const canonical = new Map(await Promise.all(before.blocks.map(async block => {
        const current = originals.get(block.id)
        // A previous public edition may have source citations. Keep them with the current base.
        const previous = release.previousPayloads?.[block.id]
        const digest = previous && await hash(canonicalBody(block.payload))
        if (current && digest && (digest === previous || digest === release.earlierPayloads?.[block.id])) {
          return [block.id,current] as const
        }
        if (current?.sources.length) return [block.id,block] as const
        const known = release.legacyPayloads[block.id]
        const matched = current && known && await hash(canonicalBody(block.payload)) === known
        const {verificationNote: _note, ...safe} = block
        return [block.id, matched ? {...safe,sources:[],payload:current.payload}
          : current ? {...safe,sources:[]} : block] as const
      })))
      function adapt(body: UnitBody): UnitBody {
        const blocks = body.blocks.map((block):ContentBlock => {
          const expected = canonical.get(block.id)
          const earlier = old.get(block.id)
          if (!expected || !earlier) return block
          if (sameBody(earlier,block)) return expected
          if (originals.get(block.id)?.sources.length) return block
          // Personal prose stays private and remains verbatim even when its baseline was cleaned.
          const {verificationNote: _note, ...safe} = block
          return originals.has(block.id) ? {...safe,sources:[]} : block
        })
        return {...body,blocks}
      }
      return {...edit,expectedBase:adapt(before),body:adapt(edit.body),
        history:edit.history.map(change => ({...change,body:adapt(change.body)}))}
    }))
    return {...edits,units}
  }
  return {...book,initial:await adaptEdits(book.initial),
    phases:await Promise.all(book.phases.map(async phase => ({...phase,body:await adaptEdits(phase.body)})))}
}
