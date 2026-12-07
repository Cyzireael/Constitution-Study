import assert from 'node:assert/strict'
import test from 'node:test'
import type { ContentBlock, KnowledgeBase } from '../src/content/knowledge/model.ts'
import { favoriteRows, setFavoriteIds } from '../src/content/knowledge/favorites.ts'
import { registeredLectures } from '../src/content/knowledge/course-registry.ts'
import { createKnowledgeView } from '../src/content/knowledge/repository.ts'
import { commitStructure,mergeBooks,parseStructureBook,replayBook,saveBookBody } from '../src/content/knowledge/structure-book.ts'
import { applyStructure,initialStructure,projectStructureRelations,resolveStructureId,structureIndex,type LectureRoots } from '../src/content/knowledge/structure.ts'
import { emptyPersonalEdits,saveUnitBody,unitBody } from '../src/content/knowledge/personal-overlay.ts'

const date='2026-12-05T00:00:00Z'
const roots:LectureRoots = new Map([['one',{subjectId:'course',roots:['parent','independent']}],['two',{subjectId:'course',roots:['other']}]])
const block=(id:string,value:string):ContentBlock=>({id,attribution:'course',review:'needsVerification',sources:[{sourceId:'ppt',pages:[5]}],payload:{kind:'text',markdown:value}})
const ref=(id:string,target:string,kind:'node'|'block'='node'):ContentBlock=>({...block(id,''),payload:{kind:'reference',target:{kind,id:target},display:'expandable'}})
const n=(id:string,entries:KnowledgeBase['nodes'][number]['entries']=[])=>({id,title:id,subjectId:'course',review:'pending' as const,entries})
const node=(id:string)=>({kind:'node' as const,id})
const body=(id:string)=>({kind:'block' as const,id})
function fixture():KnowledgeBase {
  return {schemaVersion:1,baseVersion:'base',subjects:[{id:'course',title:'Course',rootIds:['parent','independent','other']}],
    sources:[{id:'ppt',title:'Source',kind:'ppt',pageCount:12}],
    nodes:[n('parent',[body('a'),node('child'),body('b')]),n('child',[body('c')]),n('independent',[body('external'),body('child-block')]),
      {...n('other',[body('d')]),sources:[{sourceId:'ppt',pages:[5]}]}],
    blocks:[block('a','A'),block('b','B'),block('c','C'),block('d','D'),ref('external','child'),ref('child-block','c','block')],
    relations:[{id:'edge',from:'child',to:'other',type:'related',status:'confirmed'},{id:'other-edge',from:'independent',to:'other',type:'related',status:'confirmed'}],
  }
}

test('stable add, rename, reorder and cross-lecture move preserve slot ordering and provenance',()=>{
  const base=fixture(), initial=initialStructure(roots)
  const first=applyStructure(base,initial,{kind:'add',id:'sibling',title:'Sibling',slot:{lecture:'one',parent:'parent',before:'b'}})
  const moved=applyStructure(first.data,first.state,{kind:'move',id:'child',slot:{lecture:'one',parent:'parent',before:'a'}})
  assert.deepEqual(unitBody(moved.data,'parent')?.entries,[node('child'),body('a'),node('sibling'),body('b')])
  const cross=applyStructure(moved.data,moved.state,{kind:'move',id:'child',slot:{lecture:'two',parent:'other',before:'d'}})
  assert.equal(structureIndex(cross.data,cross.state.roots).lectures.get('c'),'two')
  assert.deepEqual(unitBody(cross.data,'child')?.blocks,unitBody(base,'child')?.blocks)
  const renamed=applyStructure(cross.data,cross.state,{kind:'rename',id:'child',title:'Moved Child'})
  assert.equal(createKnowledgeView(renamed.data).resolveReference('external')?.value.id,'child')
  assert.deepEqual(unitBody(base,'parent')?.entries,[body('a'),node('child'),body('b')])
  assert.throws(()=>applyStructure(base,initial,{kind:'move',id:'parent',slot:{lecture:'one',parent:'child'}}),/自身或后代/)
  assert.throws(()=>applyStructure(base,initial,{kind:'move',id:'child',slot:{lecture:'two',before:'missing'}}),/锚点/)
})

test('merge keeps stable blocks, follows redirects, and holds self or duplicate relationships',()=>{
  const base=fixture()
  const merged=applyStructure(base,initialStructure(roots),{kind:'merge',id:'independent',sources:['child']})
  assert.equal(resolveStructureId(merged.state,'child'),'independent')
  assert.deepEqual(unitBody(merged.data,'independent')?.entries,[body('external'),body('child-block'),body('c')])
  assert.equal(merged.data.blocks.find(({id})=>id==='external')?.payload.kind,'reference')
  assert.equal(createKnowledgeView(merged.data).resolveReference('external'),undefined)
  assert.equal(createKnowledgeView(merged.data).resolveReference('child-block')?.value.id,'c')
  assert.equal(merged.data.relations.length,1)
  assert.equal(merged.data.relations[0].status,'proposed')
  assert.equal(merged.state.heldRelations.length,1)
  const chain=applyStructure(merged.data,merged.state,{kind:'merge',id:'other',sources:['independent']})
  assert.equal(resolveStructureId(chain.state,'child'),'other')
  assert.equal(chain.data.relations.length,0)
})

test('split transfers only selected entries, retains existing references and flags related graph edges',()=>{
  const base=fixture()
  const result=applyStructure(base,initialStructure(roots),{kind:'split',id:'parent',newId:'separate',title:'Separate',
    entries:['child','b'],slot:{lecture:'two',before:'other'}})
  assert.deepEqual(unitBody(result.data,'parent')?.entries,[body('a')])
  assert.deepEqual(unitBody(result.data,'separate')?.entries,[node('child'),body('b')])
  assert.deepEqual(result.state.roots.get('two')?.roots,['separate','other'])
  assert.equal(createKnowledgeView(result.data).resolveReference('external')?.value.id,'child')
  assert.equal(createKnowledgeView(result.data).resolveReference('child-block')?.value.id,'c')
  const split=applyStructure(result.data,result.state,{kind:'add',id:'extension',title:'Extra',slot:{lecture:'two',parent:'child'}})
  const review=applyStructure(split.data,split.state,{kind:'split',id:'child',newId:'third',title:'Third',
    entries:['c'],slot:{lecture:'two',before:'other'}})
  assert.equal(review.data.relations.find(({id})=>id==='edge')?.status,'proposed')
})

test('deletion promotes children in the original slot or gives explicit missing references',()=>{
  const base=fixture(), state=initialStructure(roots)
  const promoted=applyStructure(base,state,{kind:'delete',id:'parent',promote:true})
  assert.deepEqual(promoted.state.roots.get('one')?.roots,['child','independent'])
  assert.equal(resolveStructureId(promoted.state,'parent'),undefined)
  assert.equal(createKnowledgeView(promoted.data).resolveReference('external')?.value.id,'child')
  const removed=applyStructure(base,state,{kind:'delete',id:'parent',promote:false})
  assert.equal(resolveStructureId(removed.state,'child'),undefined)
  assert.equal(removed.data.blocks.find(({id})=>id==='external')?.payload.kind==='reference' &&
    removed.data.blocks.some((item)=>item.id==='external'&&item.payload.kind==='reference'&&item.payload.targetState==='missing'),true)
  const held=projectStructureRelations(base.relations,removed.state,new Set(removed.data.nodes.map(({id})=>id)))
  assert.equal(held.held[0]?.edge.id,'edge')
})

test('journal reads 2.5a exports, preserves phase body data across undo, and restores it on redo',()=>{
  const base=fixture(), initial=unitBody(base,'child')!
  const old=saveUnitBody(base,emptyPersonalEdits(),'child',initial,{...initial,blocks:[block('c','old personal text')]},date)
  let journal=parseStructureBook(JSON.stringify(old))
  journal=commitStructure(base,roots,journal,'sha',{kind:'move',id:'child',slot:{lecture:'two',parent:'other'}},0,date)
  const phase=replayBook(base,roots,journal,'sha')
  assert.equal((unitBody(phase.data,'child')?.blocks[0].payload as {markdown:string}).markdown,'old personal text')
  const expected=unitBody(phase.data,'child')!
  journal=saveBookBody(base,roots,journal,'sha','child',expected,{...expected,blocks:[block('c','new personal text')]},date,false)
  journal=commitStructure(base,roots,journal,'sha','undo',journal.revision,date)
  assert.equal((unitBody(replayBook(base,roots,journal,'sha').data,'child')?.blocks[0].payload as {markdown:string}).markdown,'old personal text')
  assert.throws(()=>commitStructure(base,roots,journal,'sha',{kind:'rename',id:'parent',title:'New'},journal.revision,date),/已保存正文/)
  journal=parseStructureBook(JSON.stringify(commitStructure(base,roots,journal,'sha','redo',journal.revision,date)))
  const restored=replayBook(base,roots,journal,'sha')
  assert.equal((unitBody(restored.data,'child')?.blocks[0].payload as {markdown:string}).markdown,'new personal text')
  assert.equal(structureIndex(restored.data,restored.state.roots).lectures.get('child'),'two')
  assert.match(replayBook(base,roots,journal,'changed').problem,/基础快照/)
  assert.equal(mergeBooks(parseStructureBook(null),journal).phases.length,1)
  assert.throws(()=>commitStructure(base,roots,journal,'sha','undo',0,date),/另一窗口/)
})

test('undo restores deleted nodes, live references, and confirmed graph status from the same transaction',()=>{
  const base=fixture(), original=parseStructureBook(null)
  const deleted=commitStructure(base,roots,original,'sha',{kind:'delete',id:'child',promote:false},0,date)
  assert.equal(replayBook(base,roots,deleted,'sha').data.relations.some(({id})=>id==='edge'),false)
  const undone=commitStructure(base,roots,deleted,'sha','undo',deleted.revision,date)
  const restored=replayBook(base,roots,undone,'sha')
  assert.equal(createKnowledgeView(restored.data).resolveReference('external')?.value.id,'child')
  assert.equal(restored.data.relations.find(({id})=>id==='edge')?.status,'confirmed')
})

test('favorites follow stable IDs across a rename, lecture move and merge, and retain unavailable records', () => {
  const base = fixture()
  let current = applyStructure(base,initialStructure(roots),{kind:'move',id:'child',slot:{lecture:'two'}})
  current = applyStructure(current.data,current.state,{kind:'rename',id:'child',title:'Moved'})
  function view() {
    const state = current.state
    const read = createKnowledgeView(current.data)
    const index = structureIndex(current.data,state.roots)
    const resolve = (id:string) => resolveStructureId(state,id)
    return {...read,
      resolveEntry(entry: KnowledgeBase['nodes'][number]['entries'][number]) {
        const id = entry.kind==='node' ? resolve(entry.id) : entry.id
        return id ? read.resolveEntry({...entry,id}) : undefined
      },
      resolveNodeId:resolve,
      lectureFor: (id:string) => registeredLectures[index.lectures.get(id)==='two'?1:0],
    }
  }
  const ids = ['child','missing']
  const [moved, missing] = favoriteRows(ids,view())
  assert.equal(moved.node?.title,'Moved')
  assert.equal(moved.lecture?.id,'lecture-02')
  assert.equal(missing.node,undefined)
  current = applyStructure(current.data,current.state,{kind:'merge',id:'other',sources:['child']})
  assert.deepEqual(favoriteRows([...ids,'other'],view()).map(row=>row.node?.id),['other',undefined])
  assert.deepEqual(setFavoriteIds(ids,'other',false,view().resolveNodeId),['missing'])
  assert.equal(setFavoriteIds(ids,'other',true,view().resolveNodeId),ids)
  current = applyStructure(current.data,current.state,{kind:'delete',id:'other',promote:false})
  assert.deepEqual(favoriteRows(ids,view()).map(row=>row.id),ids)
  assert.equal(favoriteRows(ids,view())[0].node,undefined)
})

test('favorites round-trip in the existing backup format and merge independently of structure history', () => {
  const empty = parseStructureBook(null)
  const journal = commitStructure(fixture(),roots,empty,'signature',{kind:'rename',id:'child',title:'Edited'},0,date)
  const local = {...journal,favorites:['child']}
  const remote = parseStructureBook(JSON.stringify({...journal,favorites:['other','other','missing']}))
  const merged = mergeBooks(local,remote)
  assert.deepEqual(merged.favorites,['child','other','missing'])
  assert.equal(merged.revision,local.revision)
  assert.deepEqual(merged.phases,journal.phases)
  assert.deepEqual(parseStructureBook(JSON.stringify(merged)),merged)
  assert.equal(mergeBooks(merged,empty),merged)
  assert.throws(()=>parseStructureBook(JSON.stringify({...merged,favorites:[{}]})),/格式无效/)
})
