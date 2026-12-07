import { translate } from '../../core/ui-language'
import type { UnitBody } from './personal-overlay'
import { sameBody } from './personal-overlay'

export type BodyDraft = { expected: UnitBody; body: UnitBody; undo: UnitBody[]; redo: UnitBody[]; resetConflict?: boolean }
export const savingDrafts = new Set<string>()
const draftGuard = 'lgmm.knowledge.structure-draft-guard'
let requested = false
let releaseDraftGuard: (()=>void)|undefined
export const bodyDrafts = new class extends Map<string,BodyDraft> {
  override set(key:string,value:BodyDraft) { super.set(key,value); keepDraftGuard(); return this }
  override delete(key:string) { const deleted=super.delete(key); keepDraftGuard(); return deleted }
}()

function keepDraftGuard() {
  if (!bodyDrafts.size) { releaseDraftGuard?.(); return }
  if (requested || !navigator.locks) return
  requested=true
  void navigator.locks.request(draftGuard,{mode:'shared'},async () => {
    if (!bodyDrafts.size) return
    await new Promise<void>((resolve)=>{ releaseDraftGuard=resolve })
  }).finally(()=>{
    requested=false
    releaseDraftGuard=undefined
    if (bodyDrafts.size) keepDraftGuard()
  })
}

export async function withStructureDraftGuard<T>(work:()=>Promise<T>, check=true) {
  if (!check) return work()
  if (bodyDrafts.size || savingDrafts.size) throw new Error('请先保存或取消当前窗口的正文草稿。')
  if (!navigator.locks) throw new Error('浏览器暂无法安全保存结构修改。')
  return navigator.locks.request(draftGuard,{ifAvailable:true},async (lock)=>{
    if (!lock) throw new Error('另一窗口存在未保存的正文草稿，或正在调整结构。')
    return work()
  })
}
export const draftKey = (tab: string, node: string) => JSON.stringify([tab,node])
export const dirtyDraft = (draft: BodyDraft) => !!draft.resetConflict || !sameBody(draft.body,draft.expected)
const forTab = (key: string, tab?: string) => !tab || JSON.parse(key)[0] === tab

export function confirmDrafts(tab?: string, discard = false) {
  if ([...savingDrafts].some((key) => forTab(key,tab))) return false
  if (![...bodyDrafts].some(([key,draft]) => forTab(key,tab) && dirtyDraft(draft))) return true
  const language = document.documentElement.lang === 'en' ? 'en' : 'zh-CN'
  if (!window.confirm(translate(language, discard ? '此标签有未保存的正文修改。要放弃草稿并关闭吗？'
    : '有未保存的正文修改。离开后草稿仅保留在当前页面会话中，确定继续？'))) return false
  if (discard) for (const key of bodyDrafts.keys()) if (forTab(key,tab)) bodyDrafts.delete(key)
  return true
}

document.addEventListener('click', (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
  const anchor = event.target instanceof Element ? event.target.closest('a') : null
  if (!anchor || anchor.origin !== window.location.origin || !anchor.hash.startsWith('#/') || /^#\/(lecture-01|course\/)/.test(anchor.hash)) return
  if (!confirmDrafts()) { event.preventDefault(); event.stopPropagation() }
}, true)

window.addEventListener('beforeunload', (event) => {
  if (![...bodyDrafts.values()].some(dirtyDraft)) return
  event.preventDefault()
  event.returnValue = ''
})
