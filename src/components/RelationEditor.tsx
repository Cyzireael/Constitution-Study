import { useLanguage } from '../core/LanguageContext'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { relationTypes, type KnowledgeBase, type Relation, type RelationType } from '../content/knowledge/model'
import { relationLabels, undirected } from '../content/knowledge/graph'

export function RelationEditor({ data, lectureName, initial, from, onClose, onSave }: {
  data: KnowledgeBase; lectureName: (id: string) => string; initial?: Relation; from?: string; onClose: () => void; onSave: (relation: Relation) => void
}) {
  const {t} = useLanguage()
  const dialog = useRef<HTMLDialogElement>(null)
  const [type, setType] = useState<RelationType>(initial?.type ?? 'related')
  const [error, setError] = useState('')
  const names = new Map(data.subjects.map((subject) => [subject.id, subject.title]))
  useEffect(() => { dialog.current?.showModal() }, [])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const fromId = String(fields.get('from'))
    const to = String(fields.get('to'))
    const label = String(fields.get('label')).trim()
    const rationale = String(fields.get('rationale')).trim()
    try {
      if (fromId === to) throw new Error(t("请选择两个不同的知识节点。"))
      if (type === 'custom' && !label) throw new Error(t("请输入自定义关系名称。"))
      const unchanged = initial && initial.type === type && initial.from === fromId && initial.to === to
        && (initial.label ?? '') === label && (initial.rationale ?? '') === rationale
      onSave({ id: initial?.id ?? crypto.randomUUID(), from: fromId, to, type, label: label || undefined,
        rationale: rationale || undefined, status: unchanged ? initial.status : 'proposed', sources: initial?.sources })
      onClose()
    } catch (cause) { setError(cause instanceof Error ? cause.message : t("未能保存关系。")) }
  }

  const options = data.nodes.map((node) => <option value={node.id} key={node.id}>{names.get(node.subjectId)} · {lectureName(node.id)} · {node.title}</option>)
  return <dialog ref={dialog} className="graph-dialog" onCancel={(event) => { event.preventDefault(); onClose() }}>
    <form onSubmit={submit}>
      <h2>{initial ? t("编辑关系") : t("创建关系")}</h2>
      <label>{undirected(type) ? t("节点一") : t("起点")}<select name="from" required defaultValue={initial?.from ?? from ?? ''}>
        <option value="">{t("选择实际知识节点")}</option>{options}
      </select></label>
      <label>{undirected(type) ? t("节点二") : t("终点")}<select name="to" required defaultValue={initial?.to ?? ''}>
        <option value="">{t("选择实际知识节点")}</option>{options}
      </select></label>
      <label>{t("关系类型")}<select value={type} onChange={(event) => setType(event.target.value as RelationType)}>
        {relationTypes.map((key) => <option value={key} key={key}>{t(relationLabels[key])}</option>)}
      </select></label>
      <p>{undirected(type) ? t("对称关系：两端地位等同。") : t("有向关系：由起点指向终点。")}</p>
      <label>{t("关系名称")}<input name="label" defaultValue={initial?.label} maxLength={80} /></label>
      <label>{t("关系依据")}<textarea name="rationale" defaultValue={initial?.rationale} maxLength={1000} rows={3} /></label>
      <p>{t("新建或改动的关系进入待审核。")}</p>
      {error && <p role="alert">{t(error)}</p>}
      <div className="graph-actions"><button type="button" onClick={onClose}>{t("取消")}</button><button type="submit">{t("保存关系")}</button></div>
    </form>
  </dialog>
}
