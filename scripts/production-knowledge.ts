import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createCourseCatalog } from '../src/content/knowledge/course-catalog.ts'
import { lectureSnapshot, batchLectureRelations, crossLectureRelations, registeredLectures } from '../src/content/knowledge/course-registry.ts'
import { createLearningPresentation, learningText } from '../src/content/knowledge/learning-presentation.ts'
import { isImportedBlockCaption } from '../src/content/knowledge/reading.ts'
import { canonicalBody } from '../src/content/knowledge/personal-overlay.ts'
import type { BlockPayload, Entry, KnowledgeBase, ListItem, Relation } from '../src/content/knowledge/model.ts'
import type { ReleaseCompatibility } from '../src/content/knowledge/release-compat.ts'

const input = [
  ...registeredLectures.map(({id}) => ({name:id+'.json',snapshot:lectureSnapshot(id)})),
  ...[crossLectureRelations,batchLectureRelations].map(({endpoint,snapshot}) => ({name:endpoint.split('/').at(-1)!,snapshot})),
]
const read = async (path: string) => JSON.parse(await readFile(path,'utf8')) as unknown
const sha = (value: string | Buffer) => createHash('sha256').update(value).digest('hex')
const output = 'pages-public/local-knowledge'
const manifestPath = 'production-knowledge.json'
const marker = '〔未公开〕'
const internalBlocks = new Set([
  '641d9a02-4045-4d8a-b579-f6fa67ae26a4', '1a74fbe1-3c2f-4f8e-a3a4-2dfb314a2bb1',
  '93650778-25e3-47f8-976b-a9358d394053', '4f65803a-91ec-4ab4-b743-3e0ffbcce009',
  '8b27cba5-3504-4e71-947e-78bc2f953370', '4f06dc39-5d3f-464d-b533-1d02417a89bd',
])
const publicText = (value: string) => value
  .replace(/；原课件写作"雅克·达维特"，建议统一译名/g,'')
  .replace(/原课件使用"雅克·达维特"，属于译名差异，建议正式稿统一为"雅克-路易·大卫"。/g,'')
  .replace(/建议从成文而柔性的例子中删除该项，或在课堂核对后说明采用的特殊分类标准。/g,'')
  .replace(/(?:本讲|课件)未进一步展开，保留为待补充(?:问题|结构)。/g,'')
const entry = ({kind,id}: Entry): Entry => ({kind,id})
const publicKeys = new Set('schemaVersion baseVersion subjects sources nodes blocks relations id title rootIds subjectId entries review graphVisible aliases payload attribution kind markdown level text headers rows ordered items children target display label from to type status rationale'.split(' '))
const forbiddenText = /(?:[A-Z]:[\\/](?:Users|LGMM|Constitution|nodejs|npm-global)|file:\/\/|\/Users\/|\/home\/|https?:\/\/(?:localhost|127\.0\.0\.1)|\.pptx?\b|原始页码覆盖|核验来源|来源标记|整理说明|本稿)/i

function payload(value: BlockPayload, hide: boolean): BlockPayload {
  if ('markdown' in value) return {kind:value.kind,markdown:hide ? marker : publicText(value.markdown)}
  switch (value.kind) {
    case 'heading': return {kind:value.kind,level:value.level,text:hide ? marker : value.text}
    case 'table': return {kind:value.kind,headers:hide ? [marker] : value.headers,rows:hide ? [] : value.rows}
    case 'list': {
      const items = (list: ListItem[]): ListItem[] => list.map(({markdown,children}) =>
        ({markdown:publicText(markdown),...children && {children:items(children)}}))
      return {kind:value.kind,ordered:value.ordered,items:hide ? [{markdown:marker}] : items(value.items)}
    }
    case 'reference':
      if (hide || value.targetState || value.originalTarget) throw new Error('公开数据包含需要人工处理的正式引用。')
      return {kind:value.kind,target:entry(value.target),display:value.display,label:value.label}
    case 'image': throw new Error('公开图片需要先纳入资源白名单。')
  }
}

function relation(edge: Relation): Relation {
  if (edge.status !== 'proposed') throw new Error('预期正式导入关系为待审核。')
  return {id:edge.id,from:edge.from,to:edge.to,type:edge.type,status:edge.status,
    label:edge.label || undefined, rationale:edge.rationale && learningText(edge.rationale) || undefined}
}

function catalogFrom(values: unknown[]) {
  if (!values.slice(10).every(Array.isArray)) throw new Error('关系文件格式无效。')
  return createCourseCatalog(new Map(registeredLectures.map(({id},i) => [id,values[i]])),values.slice(10).flat())
}

function encode(value: unknown) { return JSON.stringify(value) + '\n' }

type ReleaseManifest = ReleaseCompatibility & { version: 1; files: Record<string,string> }

export async function generatePublicKnowledge() {
  const bytes = await Promise.all(input.map(file => readFile(file.snapshot)))
  const values = bytes.map(data => JSON.parse(data.toString('utf8')) as unknown)
  const original = catalogFrom(values)
  const learning = createLearningPresentation(original.base,original.base,original.view)
  const visibleNodes = new Map(learning.base.nodes.map(node => [node.id,node]))
  const visibleBlocks = new Map(learning.base.blocks.filter(block => !internalBlocks.has(block.id) && !isImportedBlockCaption(block)).map(block => [block.id,block]))
  const hidden: string[] = []
  const legacyPayloads: Record<string,string> = {}

  function project(base: KnowledgeBase): KnowledgeBase {
    return {schemaVersion:base.schemaVersion,baseVersion:base.baseVersion,sources:[],
      subjects:base.subjects.map(({id,title,rootIds}) => ({id,title,rootIds})),
      nodes:base.nodes.map(node => {
        const show = visibleNodes.get(node.id)
        if (!show) hidden.push(node.id)
        return {id:node.id,subjectId:node.subjectId,title:show?.title ?? marker,entries:node.entries.map(entry),
          review:node.review,graphVisible:show ? node.graphVisible : false,
          aliases:show ? node.aliases?.map(learningText).filter(Boolean) : undefined}
      }),
      blocks:base.blocks.map(block => {
        const show = visibleBlocks.get(block.id)
        if (!show) hidden.push(block.id)
        const safe = payload(show?.payload ?? block.payload,!show)
        if (canonicalBody(safe) !== canonicalBody(block.payload)) legacyPayloads[block.id] = sha(canonicalBody(block.payload))
        return {id:block.id,payload:safe,attribution:block.attribution,sources:[],review:block.review}
      }),
      relations:base.relations.map(relation),
    }
  }
  const data = [...original.lectures.values()].map(({base}) => project(base))
  const projected = [...data, ...values.slice(10).map(edges => (edges as Relation[]).map(relation))]
  const catalog = catalogFrom(projected)
  const manifest: ReleaseManifest = {version:1,foundation:sha(JSON.stringify(original.base)),hidden,legacyPayloads,
    files:Object.fromEntries(projected.map((value,i) => [input[i].name,sha(encode(value))]))}
  // The compatibility index records only digests and IDs. The journal never requires the raw sources.
  for (const [index,value] of projected.entries()) {
    if (forbiddenText.test(encode(value))) throw new Error('公开文本仍存在非公开标记：'+input[index].name)
  }
  await mkdir(output,{recursive:true})
  await mkdir('temp/pages-release',{recursive:true})
  await Promise.all(projected.map((value,i) => writeFile(resolve(output,input[i].name),encode(value),'utf8')))
  await copyFile('public/favicon.svg','pages-public/favicon.svg')
  await writeFile(manifestPath,encode(manifest),'utf8')
  const report = {foundation:manifest.foundation,hidden:manifest.hidden.length,
    lectures:catalog.lectures.size,nodes:catalog.base.nodes.length,blocks:catalog.base.blocks.length,
    visibleNodes:visibleNodes.size,visibleBlocks:visibleBlocks.size,relations:catalog.base.relations.length,
    files:input.map(({name},i) => ({name,sha256:manifest.files[name],originalSha256:sha(bytes[i])}))}
  await writeFile('temp/pages-release/data-audit.json',JSON.stringify(report,null,2)+'\n','utf8')
  return report
}

export async function verifyPublicKnowledge() {
  const manifest = await read(manifestPath) as ReleaseManifest
  const filenames = await readdir(output)
  const names = new Set(input.map(file => file.name))
  const assets = (await readdir('pages-public')).sort()
  if (manifest?.version !== 1 || !/^[a-f0-9]{64}$/.test(manifest.foundation)
    || filenames.length !== input.length || filenames.some(name => !names.has(name))
    || Object.keys(manifest.files).length !== input.length || assets.join('|') !== 'favicon.svg|local-knowledge') {
    throw new Error('公开数据或静态资源清单不完整。')
  }
  const data = await Promise.all(input.map(async ({name}) => {
    const bytes = await readFile(resolve(output,name))
    if (sha(bytes) !== manifest.files[name] || forbiddenText.test(bytes.toString('utf8'))) throw new Error('公开文件未通过校验：'+name)
    return JSON.parse(bytes.toString('utf8')) as unknown
  }))
  const catalog = catalogFrom(data)
  // Verify the release schema and approved text at every build, even without the local sources.
  for (const value of data) {
    function check(value: unknown) {
      if (Array.isArray(value)) {value.forEach(check); return}
      if (!value || typeof value !== 'object') return
      for (const [key,child] of Object.entries(value)) {
        if (!publicKeys.has(key) || (key === 'sources' && (!Array.isArray(child) || child.length))) throw new Error('存在非公开字段：'+key)
        check(child)
      }
    }
    check(value)
  }
  if (catalog.base.relations.some(edge => edge.status !== 'proposed')) throw new Error('关系审核状态不正确。')
  const hidden = new Set(manifest.hidden)
  if (catalog.base.relations.some(edge => hidden.has(edge.from) || hidden.has(edge.to))) throw new Error('公开关系指向保留占位。')
  const ids = new Set([...catalog.base.nodes,...catalog.base.blocks].map(item => item.id))
  if (manifest.hidden.some(id => !ids.has(id)) || new Set(manifest.hidden).size !== manifest.hidden.length
    || Object.entries(manifest.legacyPayloads).some(([id,digest]) => !ids.has(id) || !/^[a-f0-9]{64}$/.test(digest))) {
    throw new Error('公开兼容索引无效。')
  }
  return {catalog,manifest}
}

export async function auditPagesArtifact(dir = 'dist') {
  const {manifest} = await verifyPublicKnowledge()
  const root = (await readdir(dir)).sort()
  if (root.join('|') !== 'assets|favicon.svg|index.html|local-knowledge') throw new Error('生产目录有未批准的文件。')
  const assets = await readdir(resolve(dir,'assets'))
  if (!assets.length || assets.some(name => !/^[\w-]+\.(?:css|js)$/.test(name))) throw new Error('生产 assets 有未批准的文件。')
  const data = await readdir(resolve(dir,'local-knowledge'))
  if (data.length !== input.length || data.some(name => !Object.hasOwn(manifest.files,name))) throw new Error('生产数据目录不完整。')
  for (const name of data) if (sha(await readFile(resolve(dir,'local-knowledge',name))) !== manifest.files[name]) {
    throw new Error('生产数据文件校验失败：'+name)
  }
  for (const name of assets.filter(name => name.endsWith('.js'))) {
    const js = await readFile(resolve(dir,'assets',name),'utf8')
    if (/course-materials\/|source-materials\/|\.pptx\b|__lgmm_local_ready|constitution-study\.knowledge-content\.v1/.test(js)) {
      throw new Error('公开脚本包含旧课件、旧迁移入口或本地启动标记：'+name)
    }
  }
  return {files:[...root.filter(name => name!=='assets' && name!=='local-knowledge'),...assets.map(name=>'assets/'+name),...data.map(name=>'local-knowledge/'+name)]}
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv.includes('--artifact')) {
    console.log(JSON.stringify(await auditPagesArtifact(),null,2))
  } else if (process.argv.includes('--check')) {
    const {catalog} = await verifyPublicKnowledge()
    console.log(`已校验 ${catalog.lectures.size} 讲、${catalog.base.relations.length} 条待审核关系。`)
  } else {
    const report = await generatePublicKnowledge()
    await verifyPublicKnowledge()
    console.log(JSON.stringify(report,null,2))
  }
}
