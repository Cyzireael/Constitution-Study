import { Fragment, createElement, type ReactNode } from 'react'

export function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const pattern = /(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*]+\*)/g
  const result: ReactNode[] = []
  let offset = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(text))) {
    if (match.index > offset) result.push(text.slice(offset, match.index))
    const token = match[0]
    const combined = token.startsWith('***')
    const content = combined ? token.slice(3,-3) : token.startsWith('**') || token.startsWith('__') ? token.slice(2, -2) : token.slice(1, -1)
    const node = combined ? createElement('strong', { key: `${keyPrefix}-${match.index}` }, createElement('em', {}, content))
      : token.startsWith('**') || token.startsWith('__')
      ? createElement('strong', { key: `${keyPrefix}-${match.index}` }, content)
      : token.startsWith('`')
        ? createElement('code', { key: `${keyPrefix}-${match.index}` }, content)
        : createElement('em', { key: `${keyPrefix}-${match.index}` }, content)
    result.push(node)
    offset = match.index + token.length
  }

  if (offset < text.length) result.push(text.slice(offset))
  return result
}

type MarkdownBlock = { kind: 'paragraph' | 'heading' | 'quote'; text: string; depth?: number }
  | { kind: 'list'; list: MarkdownList }

interface MarkdownList {
  ordered: boolean
  items: { text: string; nested: MarkdownList[] }[]
}

const listMarker = /^(\s*)(?:([-*+])|(\d+)\.)\s+(.+)$/

function parseList(lines: string[], start: number, first: RegExpMatchArray): { list: MarkdownList; next: number } {
  const indent = first[1].length
  const list: MarkdownList = { ordered: Boolean(first[3]), items: [] }
  let next = start
  while (next < lines.length) {
    const marker = listMarker.exec(lines[next])
    if (!marker || marker[1].length !== indent || Boolean(marker[3]) !== list.ordered) break
    const item: MarkdownList['items'][number] = { text: marker[4], nested: [] }
    list.items.push(item)
    next++
    let nested = next < lines.length ? listMarker.exec(lines[next]) : null
    while (nested && nested[1].length > indent) {
      const child = parseList(lines, next, nested)
      item.nested.push(child.list)
      next = child.next
      nested = next < lines.length ? listMarker.exec(lines[next]) : null
    }
  }
  return { list, next }
}

function renderList(list: MarkdownList, key: string): ReactNode {
  const List = list.ordered ? 'ol' : 'ul'
  return <List key={key}>{list.items.map((item, index) => {
    const itemKey = `${key}-${index}`
    return <li key={itemKey}>{renderInline(item.text, itemKey)}{item.nested.map((nested, i) => renderList(nested, `${itemKey}-list-${i}`))}</li>
  })}</List>
}

function parseBlocks(markdown: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = []
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  let paragraph: string[] = []

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', text: paragraph.join(' ') })
    paragraph = []
  }
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const heading = line.match(/^(#{1,3})\s+(.+)$/)
    const listItem = listMarker.exec(line)
    const quote = line.match(/^>\s?(.*)$/)
    if (heading) {
      flushParagraph()
      blocks.push({ kind: 'heading', depth: heading[1].length, text: heading[2] })
    } else if (listItem) {
      flushParagraph()
      const { list, next } = parseList(lines, index, listItem)
      blocks.push({ kind: 'list', list })
      index = next - 1
    } else if (quote) {
      flushParagraph()
      blocks.push({ kind: 'quote', text: quote[1] })
    } else if (!line.trim()) {
      flushParagraph()
    } else {
      paragraph.push(line)
    }
  }
  flushParagraph()
  return blocks
}

export function MarkdownContent({ content }: { content: string }) {
  return (
    <div className="markdown-content">
      {parseBlocks(content).map((block, index) => {
        const key = `block-${index}`
        if (block.kind === 'list') return renderList(block.list, key)
        const children = renderInline(block.text, key)
        if (block.kind === 'heading') return createElement(`h${block.depth}`, { key }, children)
        if (block.kind === 'quote') return <blockquote key={key}>{children}</blockquote>
        return <p key={key}>{children.map((child, childIndex) => <Fragment key={`${key}-${childIndex}`}>{child}</Fragment>)}</p>
      })}
    </div>
  )
}
