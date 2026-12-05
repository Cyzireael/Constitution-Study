import type { KnowledgeRepository } from './repository.ts'
import { createKnowledgeView } from './repository.ts'
import { validateKnowledgeBase } from './validate.ts'

export function createLecture01Repository(load: () => Promise<unknown>): Pick<KnowledgeRepository, 'getBase' | 'getEffectiveView'> & {
  refreshBase: KnowledgeRepository['getBase']
} {
  let snapshot: ReturnType<KnowledgeRepository['getBase']> | undefined
  function getBase() {
    if (snapshot) return snapshot
    const request = load().then((value) => {
      const checked = validateKnowledgeBase(value)
      if (!checked.ok) throw new Error('第一讲试点数据未通过校验。')
      return checked.data
    }).catch((error: unknown) => {
      if (snapshot === request) snapshot = undefined
      throw error
    })
    snapshot = request
    return snapshot
  }
  return {
    getBase,
    getEffectiveView: async () => createKnowledgeView(await getBase()),
    refreshBase() { snapshot = undefined; return getBase() },
  }
}
