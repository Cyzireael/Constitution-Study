import type { CourseView } from './course-catalog.ts'
import type { ID } from './model.ts'
import { nodeAt } from './reading.ts'

export function setFavoriteIds(ids: readonly ID[], id: ID, on: boolean, resolve: (id: ID) => ID | undefined) {
  const target = resolve(id)
  const matches = (stored: ID) => stored === id || (!!target && resolve(stored) === target)
  if (on) return target && !ids.some(matches) ? [...ids,target] : ids
  return ids.some(matches) ? ids.filter(stored => !matches(stored)) : ids
}

export function favoriteRows(ids: readonly ID[], view: CourseView) {
  const seen = new Set<ID>()
  return ids.flatMap(id => {
    const node = nodeAt(view,id)
    const lecture = node && view.lectureFor(node.id)
    const key = lecture && node ? node.id : id
    if (seen.has(key)) return []
    seen.add(key)
    return [{id,node,lecture}]
  })
}
