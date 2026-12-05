import type { Entry, ID } from '../src/content/knowledge/model.ts'
import type { importLecture01 } from './import-lecture-01.ts'

type ImportResult = ReturnType<typeof importLecture01>

function count<T>(items: readonly T[], group: (item: T) => string) {
  const totals = new Map<string, number>()
  for (const item of items) {
    const key = group(item)
    totals.set(key, (totals.get(key) ?? 0) + 1)
  }
  return [...totals].sort(([left], [right]) => left.localeCompare(right, 'en')).map(([key, total]) => `${key} ${total}`).join('、')
}

export function formatLecture01Report(database: ImportResult['database'], audit: ImportResult['audit']) {
  const nodes = new Map(database.nodes.map((node) => [node.id, node]))
  const blocks = new Map(database.blocks.map((block) => [block.id, block]))
  const evidence = new Map(audit.evidence.map((item) => [item.id, item]))
  const nodeTitle = (id: ID) => nodes.get(id)?.title ?? id
  const name = ({ kind, id }: Entry) => kind === 'node' ? nodeTitle(id) : `内容块 \`${evidence.get(id)?.key ?? id}\``
  const location = (id: ID) => {
    const span = evidence.get(id)?.span
    if (span === undefined) return ''
    return `整理稿第 ${typeof span === 'number' ? span : span.join('—')} 行`
  }
  const tree: string[] = []
  function renderNode(id: ID, level: number) {
    const node = nodes.get(id)
    if (!node) throw new Error(`Missing node in report: ${id}`)
    const blocksHere = node.entries.filter(({ kind }) => kind === 'block').length
    tree.push(`${'  '.repeat(level)}- ${node.title}（直接内容块 ${blocksHere}）`)
    for (const item of node.entries) if (item.kind === 'node') renderNode(item.id, level + 1)
  }
  for (const subject of database.subjects) for (const id of subject.rootIds) renderNode(id, 0)

  const references = database.blocks.flatMap((block) => {
    const { payload } = block
    return payload.kind === 'reference' ? [`- ${location(block.id)} · \`${evidence.get(block.id)?.key}\` → ${name(payload.target)} · ${payload.display}`] : []
  })
  const symmetric = new Set(['related', 'comparison', 'dispute'])
  const relationRows = database.relations.map((relation) =>
    `- ${nodeTitle(relation.from)} ${symmetric.has(relation.type) ? '↔' : '→'} ${nodeTitle(relation.to)} · ${relation.type} · ${relation.sources?.map(({ locator }) => locator).join('、')}`)
  const pending = audit.pendingRelations.map((item) =>
    `- 第 ${item.line} 行 · ${name(item.origin)} → ${item.target} · ${item.reason}${item.note ? ` · ${item.note}` : ''}`)
  const sources = database.sources.map((source) =>
    `- ${source.title} · ${source.kind}${source.pageCount ? ` · ${source.pageCount} 页` : ''} · \`${source.id}\``)
  const pageCoverage = audit.appendix.coverage.map(({ pages, handling }) =>
    `- 第 ${pages.length === 1 ? pages[0] : `${pages[0]}—${pages.at(-1)}`} 页 · ${handling}`)
  const entrySources = audit.evidence.map(({ id, key }) => {
    const value = nodes.get(id) ?? blocks.get(id)
    const pages = value?.sources?.flatMap((ref) => ref.pages ?? []) ?? []
    const label = nodes.has(id) ? nodeTitle(id) : `\`${key}\``
    return `- ${label} · ${location(id)}${pages.length ? ` · PPT 第 ${pages.join('、')} 页` : ''}`
  })

  return [
    '# 宪法学第一讲试点导入报告', '',
    `基础数据版本 \`${database.baseVersion}\`。以 \`${audit.input.name}\` 为唯一内容输入。`, '',
    `${database.nodes.length} 个知识节点，${database.blocks.length} 个内容块，${references.length} 条实时引用。源稿 ${audit.coverage.nonblankLines} 个非空行均已映射，附录 A 覆盖 1–61 页。课件内容待人工核对。`, '',
    '## 内容块计数', '',
    count(database.blocks, ({ payload }) => payload.kind), '',
    `审核状态分布为 ${count(database.blocks, ({ review }) => review)}。`, '',
    '## 完整知识树', '', ...tree, '',
    '## 来源资料', '', ...sources, '',
    '## 各节点与内容块的来源定位', '', ...entrySources, '',
    '## 实时引用映射', '', ...references, '',
    '## 待确认知识关系', '',
    `${database.relations.length} 条关系均为 proposed。${count(database.relations, ({ type }) => type)}。`, '', ...relationRows, '',
    '## 关联待办', '', ...pending, '',
    '## 原稿附录 A 页码覆盖', '', ...pageCoverage, '',
    '附录 B、C 与原始关联建议全文保存在 `audit.json`。', '',
  ].join('\n')
}
