import test from 'node:test'
import assert from 'node:assert/strict'
import {choose,validBody} from '../src/messages.ts'
import type {Template} from '@prisma/client'

const p:Parameters<typeof choose>[1]={
  sourceKey:null,id:'p',owner:'a',name:'Ali',nickname:null,relationshipId:'r',
  relationship:{id:'r',owner:'a',name:'Friend',address:'aap'},
  birthDay:1,birthMonth:1,birthYear:2007,ageGroup:null,gender:'male',phone:null,email:null,
  zone:'UTC',language:'en',address:'auto',tone:'friendly',favourite:false,paused:false,leapMarch:false
}
const t:Template={id:'1',owner:'a',eventId:'e',language:'en',active:true,personId:null,
  relationshipId:null,tone:'all',ageGroup:'all',gender:'all',address:'all',body:'Hi {{Nickname}}',revision:1}
const pick=(items:Partial<Template>[],person=p)=>choose(items.map(x=>({...t,...x})),person,'e','2027-01-01',null,[])
test('exact, age-neutral, gender-neutral, relationship, general and universal ranking',()=>{
  const r={relationshipId:'r'},g={gender:'male'},a={ageGroup:'20-34'}
  const list=[{...r,...g,...a},{...r,...g},{...r,...a},r,{...g,...a},{}]
  for(let i=0;i<6;i++) assert.equal(pick(list.slice(i).reverse())?.rank,i+1)
})
test('only eligible overrides win and romantic tone requires explicit selection',()=>{
  assert.equal(pick([{personId:'p'},{}])?.rank,0)
  assert.equal(pick([{tone:'romantic',personId:'p'},{}])?.rank,6)
  assert.equal(pick([{tone:'romantic'}],{...p,tone:'romantic'})?.rank,6)
  assert.equal(pick([{address:'aap'}])?.body,'Hi Ali')
  assert.equal(pick([{address:'tu'},{active:false},{eventId:'x'},{owner:'b'},{language:'ur'},{personId:'x'}]),null)
})
test('unknown gender and age, missing placeholders and manual age groups',()=>{
  const unknown={...p,gender:'unknown',birthYear:null}
  assert.equal(pick([{relationshipId:'r',gender:'male'},{relationshipId:'r',ageGroup:'20-34'},
    {body:'{{Age}}'},{body:'{{SenderName}}'}],unknown),null)
  assert.equal(pick([{relationshipId:'r',ageGroup:'20-34'}],{...unknown,ageGroup:'20-34'})?.rank,3)
  assert.equal(validBody('{{Name}}'),false)
  assert.equal(validBody('Hi {{Nickname}}'),true)
})
test('exhaustion resets the pool without immediate repeats',()=>{
  const list=['a','b','c'].map(body=>({...t,body}))
  const history:{body:string,sourceText:string}[]=[]
  for(let i=0;i<30;i++){
    const {body,sourceText}=choose(list,p,'e','2027-01-01',null,history)!
    assert.notEqual(body,history.at(-1)?.body)
    history.push({body,sourceText})
    if(i%3===2) assert.equal(new Set(history.slice(-3).map(h=>h.body)).size,3)
  }
})
