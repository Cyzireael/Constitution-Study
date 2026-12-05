export const workspaceKey = 'lgmm.lecture-workspace.v1'
export const tabLimit = 24
export type Side = 'left' | 'right'
export type Layout = 'single' | 'horizontal' | 'vertical'
export type Tab = { id: string; side: Side; at?: string; unit?: string; lectureId?: string; scroll?: number }
export type Workspace = {
  version: 1; tabs: Tab[]; focus: Side; active: Partial<Record<Side, string>>; layout: Layout; ratio: number
}
export type WorkspaceAction =
  | { type: 'open'; tab: Tab }
  | { type: 'select'; tab: Tab }
  | { type: 'close' | 'move'; id: string }
  | { type: 'update'; id: string; location: Pick<Tab, 'at' | 'unit' | 'lectureId' | 'scroll'> }
  | { type: 'position'; id: string; at?: string; unit?: string; lectureId?: string; scroll: number }
  | { type: 'layout'; layout: Layout; cloneId?: string }
  | { type: 'ratio'; ratio: number }
  | { type: 'focus'; side: Side }

export const initialWorkspace = (): Workspace => ({
  version: 1, tabs: [{ id: 'first', side: 'left' }], focus: 'left', active: { left: 'first' }, layout: 'single', ratio: 50,
})

export const otherSide = (side: Side): Side => side === 'left' ? 'right' : 'left'
const safePosition = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(value)
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

export function normalizeWorkspace(state: Workspace): Workspace {
  const tabs = state.tabs.length ? state.tabs : initialWorkspace().tabs
  const layout = state.layout === 'single' || !tabs.some((tab) => tab.side === 'left') || !tabs.some((tab) => tab.side === 'right')
    ? 'single' : state.layout
  const placed = layout === 'single' ? tabs.map((tab) => tab.side === 'left' ? tab : { ...tab, side: 'left' as const }) : tabs
  const pick = (side: Side) => placed.find((tab) => tab.side === side && tab.id === state.active[side])?.id
    ?? placed.find((tab) => tab.side === side)?.id
  return { ...state, tabs: placed, active: { left: pick('left'), right: pick('right') },
    layout, focus: layout === 'single' ? 'left' : state.focus, ratio: Math.max(25, Math.min(75, state.ratio)) }
}

export function restoreWorkspace(raw?: string | null): Workspace {
  try {
    const value: unknown = raw ? JSON.parse(raw) : null
    if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.tabs) || !isRecord(value.active)) return initialWorkspace()
    const seen = new Set<string>()
    const tabs: Tab[] = []
    for (const tab of value.tabs.slice(0, tabLimit)) {
      if (!isRecord(tab) || typeof tab.id !== 'string' || !safePosition(tab.id) || seen.has(tab.id)) continue
      seen.add(tab.id)
      tabs.push({ id: tab.id, side: tab.side === 'right' ? 'right' : 'left',
        at: typeof tab.at === 'string' && safePosition(tab.at) ? tab.at : undefined,
        unit: typeof tab.unit === 'string' && safePosition(tab.unit) ? tab.unit : undefined,
        ...(safePosition(tab.lectureId) ? { lectureId: tab.lectureId } : {}),
        scroll: typeof tab.scroll === 'number' && Number.isFinite(tab.scroll) && tab.scroll >= 0 ? tab.scroll : undefined })
    }
    return normalizeWorkspace({ version: 1, tabs, active: {
      left: typeof value.active.left === 'string' ? value.active.left : undefined,
      right: typeof value.active.right === 'string' ? value.active.right : undefined,
    }, focus: value.focus === 'right' ? 'right' : 'left',
    layout: value.layout === 'horizontal' || value.layout === 'vertical' ? value.layout : 'single',
    ratio: typeof value.ratio === 'number' && Number.isFinite(value.ratio) ? value.ratio : 50 })
  } catch { return initialWorkspace() }
}

export function workspaceReducer(state: Workspace, action: WorkspaceAction): Workspace {
  switch (action.type) {
    case 'focus': return state.focus === action.side ? state : { ...state, focus: action.side }
    case 'ratio': return normalizeWorkspace({ ...state, ratio: action.ratio })
    case 'select': return { ...state, focus: action.tab.side, active: { ...state.active, [action.tab.side]: action.tab.id } }
    case 'open': return state.tabs.length >= tabLimit || state.tabs.some((tab) => tab.id === action.tab.id)
      ? state : workspaceReducer({ ...state, tabs: [...state.tabs, action.tab] }, { type: 'select', tab: action.tab })
    case 'position': return { ...state, tabs: state.tabs.map((tab) => tab.id === action.id && tab.at === action.at
      && tab.unit === action.unit && tab.lectureId === action.lectureId ? { ...tab, scroll: action.scroll } : tab) }
    case 'update': return { ...state, tabs: state.tabs.map((tab) => tab.id === action.id ? { ...tab, ...action.location, scroll: action.location.scroll } : tab) }
    case 'close': return normalizeWorkspace({ ...state, tabs: state.tabs.filter((tab) => tab.id !== action.id) })
    case 'move': {
      const tab = state.tabs.find((item) => item.id === action.id)
      if (state.layout === 'single' || !tab) return state
      const moved = { ...tab, side: otherSide(tab.side) }
      const tabs = state.tabs.map((item) => item.id === tab.id ? moved : item)
      const next = normalizeWorkspace(workspaceReducer({ ...state, tabs }, { type: 'select', tab: moved }))
      return next.layout === 'single' ? { ...next, active: { left: moved.id } } : next
    }
    case 'layout': {
      if (action.layout === 'single') return normalizeWorkspace({
        ...state, layout: 'single', active: { left: state.active[state.focus] },
      })
      if (state.layout !== 'single') return { ...state, layout: action.layout }
      const active = state.tabs.find((tab) => tab.id === state.active.left)
      if (!active || !action.cloneId) return state
      const spare = state.tabs.filter((tab) => tab.id !== active.id).at(-1)
      if (!spare && state.tabs.length >= tabLimit) return state
      const second: Tab = { ...(spare ?? active), id: spare?.id ?? action.cloneId, side: 'right' }
      const tabs = [...state.tabs.filter((tab) => tab.id !== spare?.id), second]
      return normalizeWorkspace({ ...state, tabs, layout: action.layout, active: { ...state.active, right: second.id } })
    }
  }
}
