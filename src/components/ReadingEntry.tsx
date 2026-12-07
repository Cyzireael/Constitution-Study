import { useLanguage } from '../core/LanguageContext'
import { Fragment, createElement, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Pencil } from 'lucide-react'
import type { ContentBlock, Entry, ListItem } from '../content/knowledge/model'
import type { KnowledgeView } from '../content/knowledge/repository'
import { MarkdownContent, renderInline } from './MarkdownContent'
import { ReadingBodyEditor } from './ReadingBodyEditor'
import { ReadingChoice } from './ReadingChoice'
import { readReadingChoice } from '../content/knowledge/reading-choice'
import { bodyDrafts, draftKey } from '../content/knowledge/body-drafts'
import { isImportedBlockCaption, nodeAt } from '../content/knowledge/reading'
import type { CourseView } from '../content/knowledge/course-catalog'

type ReadingProps = {
  entry: Entry
  view: KnowledgeView
  referenceHref: (entry: Entry) => string
  unitHref: (id: string) => string
  depth: number
  preview?: boolean
  editView?: KnowledgeView
  anchorPrefix: string
  editable?: boolean
}

function ReadingList({ items, ordered }: { items: ListItem[]; ordered: boolean }) {
  const List = ordered ? 'ol' : 'ul'
  return <List>{items.map((item, index) => <li key={index}>{renderInline(item.markdown, 'list')}
    {item.children?.length ? <ReadingList items={item.children} ordered={ordered} /> : null}</li>)}</List>
}

function Body({ block, ...props }: Omit<ReadingProps, 'entry'> & { block: ContentBlock }) {
  const {t} = useLanguage()
  const payload = block.payload
  if ('markdown' in payload) {
    const personal = block.attribution === 'user' || (props.view as Partial<CourseView>).isPersonalBlock?.(block.id)
    const markdown = personal && payload.kind === 'quote' && !/^>/m.test(payload.markdown) ? payload.markdown.split('\n').map((line) => '> ' + line).join('\n') : payload.markdown
    return <MarkdownContent content={markdown} />
  }
  switch (payload.kind) {
    case 'heading': return createElement(`h${Math.min(6, props.depth + 3)}`, { className: 'reading-local-heading' }, block.attribution === 'user' || (props.view as Partial<CourseView>).isPersonalBlock?.(block.id)
      ? renderInline(payload.text, block.id) : payload.text)
    case 'list': return <ReadingList items={payload.items} ordered={payload.ordered} />
    case 'image': return <figure><img src={import.meta.env.BASE_URL + payload.assetPath} alt={payload.alt} />
      {payload.caption && <figcaption>{payload.caption}</figcaption>}</figure>
    case 'table': return <div className="reading-table-scroll" role="region" aria-label={t("资料表格")} tabIndex={0}><table>
      <thead><tr>{payload.headers.map((heading, i) => <th key={i} scope="col">{renderInline(heading, 'header')}</th>)}</tr></thead>
      <tbody>{payload.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{renderInline(cell, 'cell')}</td>)}</tr>)}</tbody>
    </table></div>
    case 'reference': {
      const target = props.view.resolveReference(block.id)
      if (!target) return <p role="status">{payload.label ? payload.label + ' · ' : ''}{t("引用目标当前不可阅读。")}</p>
      const label = payload.label ?? (target.kind === 'node' ? target.value.title : t("查看被引用内容"))
      const link = <Link className="reading-reference-link" to={props.referenceHref(payload.target)}>
        {payload.display === 'link' ? renderInline(label, 'reference') : t("跳转到原处")} <ArrowUpRight size={14} aria-hidden="true" />
      </Link>
      const review = payload.targetState === 'review' && <small className="reading-personal-mark">{t("合并后指向新单元")}</small>
      return payload.display === 'link' ? <>{link}{review}</> : <details className="reading-reference">
        <summary>{renderInline(label, 'summary')}{review}</summary>
        <div className="reading-reference-body">{link}
          <ReadingEntry {...props} entry={payload.target} depth={props.depth + 1} preview />
        </div>
      </details>
    }
  }
}

function readingEntries(entries: Entry[], props: Omit<ReadingProps, 'entry'>) {
  const depth = props.depth + 1
  if (!props.editable) return entries.map((entry) => <ReadingEntry key={entry.id} {...props} entry={entry} depth={depth} />)
  const resolvedBlock = (entry?: Entry) => {
    const value = entry?.kind === 'block' && props.view.resolveEntry(entry)
    return value && value.kind === 'block' ? value.value.payload : undefined
  }
  const rendered: ReactNode[] = []
  for (let index = 0; index < entries.length; index++) {
    const [stem, options, feedback] = [entries[index], entries[index + 1], entries[index + 2]]
    const following = resolvedBlock(feedback)
    const question = readReadingChoice(resolvedBlock(stem), resolvedBlock(options), following)
    if (!question) {
      rendered.push(<ReadingEntry key={stem.id} {...props} entry={stem} depth={depth} />)
      continue
    }
    rendered.push(<Fragment key={stem.id}>
      <ReadingEntry {...props} entry={stem} depth={depth} />
      <ReadingChoice key={JSON.stringify(question)} {...question}
        renderOptions={(content) => <ReadingEntry {...props} entry={options} depth={depth} content={content} />}
        renderExplanation={() => <ReadingEntry {...props} entry={feedback} depth={depth} />} />
    </Fragment>)
    index += following?.kind === 'explanation' ? 2 : 1
  }
  return rendered
}

export function ReadingEntry({ entry, content, ...props }: ReadingProps & { content?: ReactNode }) {
  const {t} = useLanguage()
  const [editing,setEditing] = useState(() => !!props.editable && !props.preview && bodyDrafts.has(draftKey(props.anchorPrefix,entry.id)))
  const trigger = useRef<HTMLButtonElement>(null)
  const readScroll = useRef<number | undefined>(undefined)
  const resolved = props.view.resolveEntry(entry)
  if (!resolved) return null
  const anchor = props.preview ? undefined : `reading-${props.anchorPrefix}-${entry.id}`
  if (resolved.kind === 'node') {
    const node = resolved.value
    return <section className="reading-node" data-entry-id={props.preview ? undefined : node.id}>
      <div className="reading-node-heading" id={anchor} data-reading-anchor={props.preview ? undefined : entry.id} data-reading-position={props.preview ? undefined : node.id}>
        {createElement(`h${Math.min(6, props.depth + 2)}`, {}, node.title)}
        {!props.preview && <div className="reading-node-actions">
          <Link to={props.unitHref(node.id)} aria-label={t("独立阅读 {0}", node.title)} title={t("独立阅读")}><ArrowUpRight size={17} /></Link>
          {props.editable && <button ref={trigger} className="reading-edit-trigger" type="button" aria-expanded={editing}
            aria-label={t("编辑 {0} 的正文", node.title)} title={t("编辑此单元正文")} onClick={() => {
              readScroll.current = trigger.current?.closest('.reading-pane')?.scrollTop
              setEditing(true)
            }}><Pencil size={14} strokeWidth={1.7} aria-hidden="true" /></button>}
        </div>}
      </div>
      {editing && props.editable && !props.preview ? <ReadingBodyEditor node={(props.editView && nodeAt(props.editView,node.id)) ?? node}
        view={props.editView??props.view} readingView={props.view} tab={props.anchorPrefix}
        renderChild={(child) => <ReadingEntry key={child.id} entry={child} {...props} depth={props.depth+1} />}
        close={() => {
          setEditing(false)
          requestAnimationFrame(() => {
            trigger.current?.focus({preventScroll:true})
            const pane = trigger.current?.closest('.reading-pane')
            if (pane && readScroll.current !== undefined) pane.scrollTop = readScroll.current
          })
        }} /> : readingEntries(node.entries,props)}
    </section>
  }
  const block = resolved.value
  const caption = isImportedBlockCaption(block) && !(props.view as Partial<CourseView>).isPersonalBlock?.(block.id)
  if (caption && props.preview) return null
  return <div id={anchor} data-reading-anchor={props.preview ? undefined : entry.id} data-entry-id={props.preview ? undefined : block.id}
    data-block-kind={block.payload.kind} data-reading-position={props.preview ? undefined : props.view.getOwner(block.id)?.id}
    className={caption ? undefined : 'reading-block'}>
    {!caption && (content ?? <Body block={block} {...props} />)}
  </div>
}
