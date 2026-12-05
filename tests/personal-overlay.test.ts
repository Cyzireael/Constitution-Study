import assert from 'node:assert/strict'
import test from 'node:test'
import type { ContentBlock, KnowledgeBase } from '../src/content/knowledge/model.ts'
import { createKnowledgeView } from '../src/content/knowledge/repository.ts'
import { applyPersonalEdits, emptyPersonalEdits, mergePersonalEdits, parsePersonalEdits, saveUnitBody, unitBody } from '../src/content/knowledge/personal-overlay.ts'
import { buildSearchIndex, searchKnowledge } from '../src/content/knowledge/search.ts'

const date = '2026-12-05T00:00:00Z'
const block = (id: string, markdown: string): ContentBlock => ({ id, payload:{kind:'text',markdown}, sources:[], attribution:'course', review:'needsVerification' })
function fixture(): KnowledgeBase {
  return { schemaVersion:1, baseVersion:'v1', sources:[], relations:[], subjects:[{id:'subject',title:'Subject',rootIds:['parent','other']}],
    nodes:[
      {id:'parent',subjectId:'subject',title:'Parent',review:'pending',entries:[{kind:'block',id:'a'},{kind:'node',id:'child'},{kind:'block',id:'b'}]},
      {id:'child',subjectId:'subject',title:'Child',review:'pending',entries:[{kind:'block',id:'c'}]},
      {id:'other',subjectId:'subject',title:'Other',review:'pending',entries:[{kind:'block',id:'r'}]},
    ],
    blocks:[block('a','first'),block('b','second'),block('c','child body'),
      {...block('r',''),payload:{kind:'reference',target:{kind:'block',id:'a'},display:'expandable'}}],
  }
}

test('an edit changes direct blocks only, preserves provenance and follows stable references', () => {
  const base=fixture(), before=structuredClone(base), expected=unitBody(base,'parent')!
  const extra: ContentBlock={ id:'personal', attribution:'user', review:'pending', sources:[],payload:{kind:'text',markdown:'searchable personal note'} }
  const modified={...expected.blocks[0],payload:{kind:'text' as const,markdown:'new effective text'}}
  const ordered=[expected.entries[2],expected.entries[1],expected.entries[0],{kind:'block' as const,id:extra.id}]
  const edits=saveUnitBody(base,emptyPersonalEdits(),'parent',expected,{entries:ordered,blocks:[expected.blocks[1],modified,extra]},date)
  const applied=applyPersonalEdits(base,parsePersonalEdits(JSON.stringify(edits)))
  assert.deepEqual(base,before)
  assert.equal(applied.conflicts.size,0)
  assert.deepEqual(unitBody(applied.data,'child'),unitBody(base,'child'))
  assert.deepEqual(unitBody(applied.data,'parent')?.entries,ordered)
  assert.equal(modified.review,'needsVerification')
  assert.deepEqual(createKnowledgeView(applied.data).resolveReference('r')?.value,modified)
  assert.equal(searchKnowledge(buildSearchIndex(applied.data),'searchable')[0].id,'personal')
})

test('save rejects stale drafts, removed children, broken links and cyclic references', () => {
  const base=fixture(), expected=unitBody(base,'parent')!, empty=emptyPersonalEdits()
  assert.throws(()=>saveUnitBody(base,empty,'parent',expected,{entries:[expected.entries[0]],blocks:[expected.blocks[0]]},date),/子节点/)
  assert.throws(()=>saveUnitBody(base,empty,'parent',expected,{entries:expected.entries.slice(1),blocks:[expected.blocks[1]]},date))
  const self: ContentBlock={id:'self',attribution:'user',review:'pending',sources:[],payload:{kind:'reference',target:{kind:'node',id:'parent'},display:'expandable'}}
  assert.throws(()=>saveUnitBody(base,empty,'parent',expected,{entries:[...expected.entries,{kind:'block',id:'self'}],blocks:[...expected.blocks,self]},date))
  const saved=saveUnitBody(base,empty,'parent',expected,{entries:expected.entries.slice(0,2),blocks:[expected.blocks[0]]},date)
  assert.throws(()=>saveUnitBody(base,saved,'parent',expected,expected,date),/其他窗口/)
  // Validation failure must leave the already-saved revision usable.
  assert.equal(applyPersonalEdits(base,saved).conflicts.size,0)
})

test('foundation conflicts retain the stored body and restore explicitly against the new original', () => {
  const base=fixture(), expected=unitBody(base,'parent')!
  const old=saveUnitBody(base,emptyPersonalEdits(),'parent',expected,{entries:expected.entries.slice(0,2),blocks:[expected.blocks[0]]},date)
  const updated={...base,baseVersion:'v2',blocks:base.blocks.map((item)=>item.id==='b'?block('b','new slide text'):item)}
  const kept=applyPersonalEdits(updated,old)
  assert.ok(kept.conflicts.has('parent'))
  assert.deepEqual(kept.data,updated)
  assert.equal(old.units[0].body.blocks.length,1)
  const current=unitBody(updated,'parent')!
  const reset=saveUnitBody(updated,old,'parent',current,current,date,true)
  assert.equal(applyPersonalEdits(updated,reset).conflicts.size,0)
  assert.deepEqual(reset.units[0].history[0].body,old.units[0].body)
})

test('JSON import merges disjoint units and rejects competing versions without discarding either', () => {
  const base=fixture(), expected=unitBody(base,'parent')!, empty=emptyPersonalEdits()
  const left = saveUnitBody(base,empty,'parent',expected,{entries:expected.entries.slice(0,2),blocks:[expected.blocks[0]]},date)
  const child=unitBody(base,'child')!
  const right = saveUnitBody(base,empty,'child',child,{...child,blocks:[block('c','other body')]},date)
  const merged=mergePersonalEdits(left,parsePersonalEdits(JSON.stringify(right)))
  assert.equal(merged.units.length,2)
  assert.equal(applyPersonalEdits(base,merged).conflicts.size,0)
  const competing=saveUnitBody(base,empty,'parent',expected,{...expected,blocks:[block('a','another'),expected.blocks[1]]},date)
  assert.throws(()=>mergePersonalEdits(merged,competing),/冲突/)
  assert.throws(()=>parsePersonalEdits(JSON.stringify({...left,units:[{...left.units[0],body:{...expected,blocks:[{...block('a',''),payload:{kind:'invalid'}},expected.blocks[1]]}}]})))
})

test('a previously edited unit can link to a personal block saved later in another unit', () => {
  const base=fixture(), parent=unitBody(base,'parent')!, child=unitBody(base,'child')!
  let edits=saveUnitBody(base,emptyPersonalEdits(),'parent',parent,{...parent,blocks:[block('a','modified'),parent.blocks[1]]},date)
  const personal: ContentBlock={id:'later',attribution:'user',review:'pending',sources:[],payload:{kind:'text',markdown:'target'}}
  edits=saveUnitBody(base,edits,'child',child,{entries:[...child.entries,{kind:'block',id:'later'}],blocks:[...child.blocks,personal]},date)
  const updatedParent=unitBody(applyPersonalEdits(base,edits).data,'parent')!
  const ref: ContentBlock={id:'user-ref',attribution:'user',review:'pending',sources:[],payload:{kind:'reference',target:{kind:'block',id:'later'},display:'expandable'}}
  const other=unitBody(base,'other')!
  const otherEdits=saveUnitBody(base,emptyPersonalEdits(),'other',other,{...other,blocks:[{...other.blocks[0],payload:{kind:'reference',target:{kind:'node',id:'parent'},display:'link'}}]},date)
  assert.equal(otherEdits.units.length,1)
  // The unrelated top-level unit can be saved before the later reference target is created.
  const earlyRef: ContentBlock={...ref,payload:{kind:'reference',target:{kind:'block',id:'later'},display:'link'}}
  const otherFirst=mergePersonalEdits(otherEdits,edits)
  const effectiveOther=unitBody(applyPersonalEdits(base,otherFirst).data,'other')!
  const complete=saveUnitBody(base,otherFirst,'other',effectiveOther,{entries:[...effectiveOther.entries,{kind:'block',id:earlyRef.id}],blocks:[...effectiveOther.blocks,earlyRef]},date)
  const outcome=applyPersonalEdits(base,complete)
  assert.equal(outcome.conflicts.size,0)
  assert.equal(createKnowledgeView(outcome.data).resolveReference(earlyRef.id)?.value.id,personal.id)
  assert.equal(updatedParent.blocks[0].id,'a')
})
