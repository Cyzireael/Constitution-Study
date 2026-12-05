import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { relationEndpoints, schemaVersion } from '../src/content/knowledge/model.ts'
import type { BlockPayload, ContentBlock, Entry, ID, KnowledgeBase, KnowledgeNode, ListItem, SourceRef } from '../src/content/knowledge/model.ts'
import { validateKnowledgeBase } from '../src/content/knowledge/validate.ts'
import { identityKeys, mappedRelations, pendingRelations, roots } from './lecture-01-mapping.ts'
import type { MappedEntry, Span } from './lecture-01-mapping.ts'
import { formatLecture01Report } from './lecture-01-report.ts'

const draftName = 'LGMM2.0_宪法学第一讲_知识库试点.md'
const inputHash = '6f6e52a96606386ee708425ae90ac93613cd4d0ef413f701df35e1f73eda329a'
const baseVersion = 'constitution-lecture-01.1'
const repoRoot = fileURLToPath(new URL('../', import.meta.url))
export const inputPath = resolve(repoRoot, 'source-materials', draftName)
export const outputPath = resolve(repoRoot, 'source-materials', 'lecture-01-generated')
const idsPath = new URL('./lecture-01-ids.json', import.meta.url)

const spanBounds = (span: Span): readonly [number, number] => typeof span === 'number' ? [span, span] : span
const locator = (span: Span) => {
  const [first, last] = spanBounds(span)
  return first === last ? `第 ${first} 行` : `第 ${first}—${last} 行`
}

function parseTable(markdown: string): Extract<BlockPayload, { kind: 'table' }> {
  const rows = markdown.split('\n').map((line) => {
    if (!line.startsWith('|') || !line.endsWith('|') || line.includes('\\|')) throw new Error(`Unmapped table row: ${line}`)
    return line.slice(1, -1).split('|').map((cell) => cell.trim())
  })
  const [headers, divider, ...values] = rows
  if (!divider || !values.length || divider.length !== headers.length || !divider.every((cell) => /^---$/.test(cell))
    || !values.every((row) => row.length === headers.length)) throw new Error('Unmapped table format')
  return { kind: 'table', headers, rows: values }
}

function parseList(markdown: string): Extract<BlockPayload, { kind: 'list' }> {
  const lists: ListItem[][] = [[]]
  let ordered: boolean | undefined
  for (const line of markdown.split('\n')) {
    const match = /^( *)(- |\d+\. )(.+)$/.exec(line)
    if (!match || match[1].length % 2 || (ordered !== undefined && ordered !== (match[2] !== '- '))) {
      throw new Error(`Unmapped list item: ${line}`)
    }
    ordered = match[2] !== '- '
    const depth = match[1].length / 2
    if (depth >= lists.length) throw new Error(`Skipped list level: ${line}`)
    const item: ListItem = { markdown: match[3] }
    const siblings = lists[depth]
    siblings.push(item)
    item.children = []
    lists.splice(depth + 1, lists.length, item.children)
  }
  const removeEmptyChildren = (items: ListItem[]) => {
    for (const item of items) {
      if (item.children?.length) removeEmptyChildren(item.children)
      else delete item.children
    }
  }
  removeEmptyChildren(lists[0])
  return { kind: 'list', ordered: ordered === true, items: lists[0] }
}

export function importLecture01(input: Uint8Array, storedIds: Record<string, string>) {
  const sha256 = createHash('sha256').update(input).digest('hex')
  if (sha256 !== inputHash) throw new Error('试点稿校验值已变化，请先复核内容、行号及 ID 映射。')
  const lines = new TextDecoder('utf-8', { fatal: true }).decode(input).split(/\r?\n/)
  const text = (span: Span) => {
    const [first, last] = spanBounds(span)
    if (first < 1 || last < first || last > lines.length) throw new Error(`Invalid draft span: ${first}–${last}`)
    return lines.slice(first - 1, last).join('\n')
  }
  const claimed = new Map<number, string>()
  const claim = (span: Span, owner: string) => {
    const [first, last] = spanBounds(span)
    text(span)
    for (let line = first; line <= last; line++) {
      if (!lines[line - 1].trim()) continue
      if (claimed.has(line)) throw new Error(`第 ${line} 行映射重复（${claimed.get(line)} / ${owner}）。`)
      claimed.set(line, owner)
    }
  }
  const id = (key: string) => {
    if (!Object.hasOwn(storedIds, key) || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(storedIds[key])) {
      throw new Error(`缺少持久 UUID 映射：${key}`)
    }
    return storedIds[key]
  }
  const draftRef = (span: Span): SourceRef => ({ sourceId: id('draft-source'), locator: locator(span) })
  const slideRef = (pages: number[], note?: string): SourceRef => ({ sourceId: id('slides-source'), pages, ...(note && { note }) })
  const heading = (line: number) => {
    const match = /^(#+) (.+)$/.exec(text(line))
    if (!match) throw new Error(`第 ${line} 行缺少预期标题。`)
    return { text: match[2], level: match[1].length }
  }
  const original = /`([^`]+)`（共 (\d+) 页）/.exec(text(3))
  if (!original) throw new Error('试点稿缺少原始课件标记。')
  const pageCount = Number(original[2])
  const nodes: KnowledgeNode[] = []
  const blocks: ContentBlock[] = []
  const entries = new Map<string, Entry>()
  const evidence: { id: ID; key: string; span: Span; labelLine?: number }[] = []
  const labels = new Set<number>()
  const referenceLabels: Record<string, string> = {
    preamble: '中国宪法序言最后一段',
    'article-five': '中国宪法第 5 条（课件所引部分）',
    'aristotle-identity': '亚里士多德关于国家与宪法同一性的观点',
    'original-definition': '原始意义的宪法定义',
    'constitutionalism-definition': '立宪主义意义的宪法定义',
    'branch-definition': '部门法意义的宪法定义',
    'fundamental-definition': '根本法意义的宪法定义',
  }

  function register(item: MappedEntry) {
    if (entries.has(item.key)) throw new Error(`导入键重复：${item.key}`)
    entries.set(item.key, { id: id(item.key), kind: item.kind === 'node' ? 'node' : 'block' })
    if (item.kind === 'node') for (const child of item.entries) register(child)
  }
  for (const root of roots) register(root)
  const expectedKeys = new Set([...identityKeys, ...entries.keys(), ...mappedRelations.map(({ key }) => key)])
  if (Object.keys(storedIds).some((key) => !expectedKeys.has(key)) || Object.keys(storedIds).length !== expectedKeys.size) {
    throw new Error('持久 ID 表与试点映射集合不一致。')
  }
  function entry(key: string): Entry {
    const result = entries.get(key)
    if (!result) throw new Error(`映射目标不存在：${key}`)
    return result
  }
  function compile(item: MappedEntry): Entry {
    const current = entry(item.key)
    const span = item.kind === 'node' || item.kind === 'reference' ? item.line : item.span
    const sources = [draftRef(span)]
    if (item.kind !== 'reference' || item.labelFromLine) claim(span, item.key)
    if (item.kind !== 'node' && item.kind !== 'reference' && item.labelLine) {
      labels.add(item.labelLine)
      sources.push(draftRef(item.labelLine))
    }
    if (item.pages?.length) {
      const note = 'labelLine' in item && item.labelLine ? text(item.labelLine) : undefined
      sources.push(slideRef(item.pages, note))
    }
    evidence.push({ id: current.id, key: item.key, span, ...('labelLine' in item && item.labelLine && { labelLine: item.labelLine }) })

    if (item.kind === 'node') {
      const node: KnowledgeNode = {
        id: current.id, subjectId: id('subject'), title: heading(item.line).text,
        entries: [], review: 'pending', sources,
      }
      nodes.push(node)
      node.entries = item.entries.map(compile)
      return current
    }

    let payload: BlockPayload
    switch (item.kind) {
      case 'reference': {
        const label = item.labelFromLine ? text(item.line) : referenceLabels[item.target]
        payload = { kind: 'reference', target: entry(item.target), display: item.display, ...(label && { label }) }
        break
      }
      case 'heading': payload = { kind: 'heading', ...heading(spanBounds(span)[0]) }; break
      case 'table': payload = parseTable(text(span)); break
      case 'list': payload = parseList(text(span)); break
      case 'image': throw new Error(`图片需要显式资源映射：${item.key}`)
      default: payload = { kind: item.kind, markdown: text(span) }
    }
    const verificationNote = 'verification' in item ? item.verification : undefined
    blocks.push({
      id: current.id, payload, attribution: item.kind === 'reference' ? 'editorial' : item.attribution,
      sources, review: verificationNote ? 'needsVerification' : 'pending', ...(verificationNote && { verificationNote }),
    })
    return current
  }

  const rootIds = roots.map((root) => compile(root).id)
  for (const line of labels) claim(line, 'source-label')
  const suggestions = new Set([...mappedRelations.flatMap((relation) => relation.lines), ...pendingRelations.map(({ line }) => line)])
  for (const line of suggestions) {
    if (!text(line).startsWith('**关联建议**')) throw new Error(`第 ${line} 行缺少预期关联建议。`)
    claim(line, 'relation-suggestion')
  }
  const relations = mappedRelations.map((relation) => {
    const start = entry(relation.from)
    const end = entry(relation.to)
    const [from, to] = relationEndpoints(relation.type, start.id, end.id)
    return {
      id: id(relation.key), from, to, type: relation.type, status: 'proposed' as const,
      sources: relation.lines.map(draftRef),
    }
  })
  const pending = pendingRelations.map(({ origin, targetKey, ...item }) => ({
    ...item, origin: entry(origin), ...(targetKey && { candidate: entry(targetKey) }),
  }))

  const appendixSections = [[526, 565], [567, 575], [577, 582]] as const
  for (const span of appendixSections) claim(span, 'audit-appendix')
  claim(524, 'audit-appendix-heading')
  claim(1, 'draft-heading')
  claim([3, 5], 'draft-preface')
  for (const line of [135, 522]) claim(line, 'separator')
  const unmappedLines = lines.flatMap((line, index) => line.trim() && !claimed.has(index + 1) ? [index + 1] : [])
  if (unmappedLines.length) throw new Error(`试点稿有未映射行：${unmappedLines.join('、')}`)

  const coverage = parseTable(text([530, 565])).rows.map(([range, handling]) => {
    const match = /^(\d+)(?:—(\d+))?$/.exec(range)
    if (!match) throw new Error(`Invalid appendix page range: ${range}`)
    const first = Number(match[1])
    const last = Number(match[2] ?? match[1])
    const pages = Array.from({ length: last - first + 1 }, (_, index) => first + index)
    return { pages, handling }
  })
  const allPages = coverage.flatMap(({ pages }) => pages)
  if (allPages.length !== pageCount || allPages.some((page, index) => page !== index + 1)) {
    throw new Error('附录 A 页码覆盖存在缺失、重复或乱序。')
  }

  const database: KnowledgeBase = {
    schemaVersion, baseVersion,
    subjects: [{ id: id('subject'), title: '宪法学', rootIds }],
    sources: [
      { id: id('slides-source'), title: original[1], kind: 'ppt', pageCount },
      { id: id('draft-source'), title: draftName, kind: 'other' },
    ],
    nodes, blocks, relations,
  }
  const result = validateKnowledgeBase(database)
  if (!result.ok) throw new Error(JSON.stringify(result.issues, null, 2))

  const audit = {
    schemaVersion, baseVersion, input: { name: draftName, title: heading(1).text, sha256, preface: text([3, 5]) },
    sourceLabels: [...labels].sort((a, b) => a - b).map((line) => ({ line, text: text(line) })),
    appendix: { heading: heading(524).text, sections: appendixSections.map((span) => text(span)), coverage },
    coverage: { nonblankLines: claimed.size, unmappedLines },
    evidence,
    relationSuggestions: [...suggestions].sort((a, b) => a - b).map((line) => ({
      line, text: text(line), relations: mappedRelations.filter(({ lines }) => lines.includes(line)).map(({ key }) => id(key)),
    })),
    pendingRelations: pending,
  }
  return { database, audit }
}

export async function readLecture01Ids(): Promise<Record<string, string>> {
  return JSON.parse(await readFile(idsPath, 'utf8')) as Record<string, string>
}

async function main() {
  const { database, audit } = importLecture01(await readFile(inputPath), await readLecture01Ids())
  await mkdir(outputPath, { recursive: true })
  const files = {
    'knowledge.json': `${JSON.stringify(database, null, 2)}\n`,
    'audit.json': `${JSON.stringify(audit, null, 2)}\n`,
    'report.md': formatLecture01Report(database, audit),
  }
  for (const [name, data] of Object.entries(files)) {
    const target = resolve(outputPath, name)
    const temporary = `${target}.${randomUUID()}.tmp`
    try {
      await writeFile(temporary, data, { encoding: 'utf8', flag: 'wx' })
      await rename(temporary, target)
    } finally {
      await rm(temporary, { force: true })
    }
  }
  console.log(`${database.nodes.length} 节点、${database.blocks.length} 块、${database.relations.length} 待确认关系、${audit.pendingRelations.length} 项关联待办。`)
  console.log(outputPath)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
