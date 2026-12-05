import type { ID } from './model.ts'
import type { KnowledgeView } from './repository.ts'
import { nodeAt, nodeTrail } from './reading.ts'

export const comparisonKey = 'lgmm.knowledge.comparisons.v1'
const format = 'lgmm-comparison-backup'
export const maxBackupBytes = 10 * 1024 * 1024

export interface ComparisonCell { nodeId: ID; analysis: string }
export interface ComparisonDimension { id: ID; title: string; cells: ComparisonCell[] }
export interface ComparisonPlan {
  id: ID
  title: string
  nodeIds: ID[]
  dimensions: ComparisonDimension[]
  notes: string
  conclusion: string
}
export interface Comparisons { version: 1; plans: ComparisonPlan[]; activeId: ID | null }

export const emptyComparisons = (): Comparisons => ({ version: 1, plans: [], activeId: null })
export const createPlan = (id: ID, title = '未命名对比'): ComparisonPlan =>
  ({ id, title, nodeIds: [], dimensions: [], notes: '', conclusion: '' })

export function comparisonObjects(view: KnowledgeView, ids: ID[]) {
  return ids.map((id) => ({ id, node: nodeAt(view, id) }))
}

export function addObject(plan: ComparisonPlan, id: ID, view: KnowledgeView): ComparisonPlan {
  if (!nodeAt(view, id) || plan.nodeIds.includes(id)) return plan
  return { ...plan, nodeIds: [...plan.nodeIds, id] }
}

export function removeObject(plan: ComparisonPlan, id: ID): ComparisonPlan {
  return { ...plan, nodeIds: plan.nodeIds.filter((node) => node !== id),
    dimensions: plan.dimensions.map((row) => ({ ...row, cells: row.cells.filter((cell) => cell.nodeId !== id) })) }
}

export function reorder<T>(items: readonly T[], from: number, delta: number): T[] {
  const copy = [...items]
  const to = from + delta
  if (from >= 0 && from < items.length && to >= 0 && to < items.length) [copy[from], copy[to]] = [copy[to], copy[from]]
  return copy
}

export function setAnalysis(plan: ComparisonPlan, rowId: ID, nodeId: ID, analysis: string): ComparisonPlan {
  if (!plan.nodeIds.includes(nodeId)) return plan
  const dimensions = plan.dimensions.map((row) => {
    if (row.id !== rowId) return row
    const cells = row.cells.filter((cell) => cell.nodeId !== nodeId)
    if (analysis) cells.push({ nodeId, analysis })
    return { ...row, cells }
  })
  return { ...plan, dimensions }
}

export function copyPlan(plan: ComparisonPlan, newId: ID, newRowId: () => ID): ComparisonPlan {
  return { ...plan, id: newId, title: `${plan.title.slice(0, 116)}（副本）`, nodeIds: [...plan.nodeIds],
    dimensions: plan.dimensions.map((row) => ({ ...row, id: newRowId(), cells: row.cells.map((cell) => ({ ...cell })) })) }
}

export function objectOptions(view: KnowledgeView, ids: ID[], query: string, subject: ID) {
  const term = query.trim().normalize('NFKC').toLowerCase()
  return ids.flatMap((id) => {
    const node = nodeAt(view, id)
    if (!node || (subject && node.subjectId !== subject)) return []
    const hierarchy = nodeTrail(view, id).slice(0, -1).map((parent) => nodeAt(view, parent)?.title ?? '').join(' / ')
    const text = [node.title, ...(node.aliases ?? []), hierarchy].join(' ').normalize('NFKC').toLowerCase()
    return !term || text.includes(term) ? [{ node, hierarchy }] : []
  })
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const id = (value: unknown): value is ID => typeof value === 'string' && value.length > 0 && value.trim() === value
const text = (value: unknown): value is string => typeof value === 'string'
const title = (value: unknown): value is string => text(value) && !!value.trim() && value.length <= 120
const unique = (items: unknown[]) => items.length === new Set(items).size

function invalid(): never { throw new Error('比较方案文件格式或引用记录有误。') }

// Node references may be temporarily unresolved. Retain IDs and analyses so they can resolve again.
export function parseComparisons(value: unknown): Comparisons {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.plans)) return invalid()
  const plans = value.plans.map((plan): ComparisonPlan => {
    if (!isRecord(plan) || !id(plan.id) || !title(plan.title) || !Array.isArray(plan.nodeIds) || !plan.nodeIds.every(id)
      || !unique(plan.nodeIds) || !Array.isArray(plan.dimensions) || !text(plan.notes) || !text(plan.conclusion)) return invalid()
    const nodeIds: ID[] = plan.nodeIds
    const dimensions = plan.dimensions.map((row): ComparisonDimension => {
      if (!isRecord(row) || !id(row.id) || !title(row.title) || !Array.isArray(row.cells)) return invalid()
      const cells = row.cells.map((cell): ComparisonCell => {
        if (!isRecord(cell) || !id(cell.nodeId) || !nodeIds.includes(cell.nodeId) || !text(cell.analysis)) return invalid()
        return { nodeId: cell.nodeId, analysis: cell.analysis }
      })
      if (!unique(cells.map((cell) => cell.nodeId))) return invalid()
      return { id: row.id, title: row.title, cells }
    })
    if (!unique(dimensions.map((row) => row.id))) return invalid()
    return { id: plan.id, title: plan.title, nodeIds, dimensions, notes: plan.notes, conclusion: plan.conclusion }
  })
  if (!unique(plans.map((plan) => plan.id))) return invalid()
  if (value.activeId !== null && (!id(value.activeId) || !plans.some((plan) => plan.id === value.activeId))) return invalid()
  return { version: 1, activeId: value.activeId, plans }
}

export function exportComparisons(state: Comparisons): string {
  return JSON.stringify({ format, version: 1, workspace: parseComparisons(state) }, null, 2)
}

export function importComparisons(raw: string): Comparisons {
  let value: unknown
  try { value = JSON.parse(raw) } catch { return invalid() }
  if (!isRecord(value) || value.format !== format || value.version !== 1) return invalid()
  return parseComparisons(value.workspace)
}
