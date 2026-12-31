import test from 'node:test'
import assert from 'node:assert/strict'
import type {Assignment,Delivery} from '@prisma/client'
import {tick,type Store} from '../src/scheduler.ts'

const now = new Date('2027-01-01T02:00:00Z')
function fixture(changes:Partial<Assignment>={}) {
  const person:Assignment = {personId:null,eventId:null,annual:false,leapMarch:false,personalDate:null,id:'1',owner:'test',name:'Sam',zone:'Asia/Karachi',active:true,
    event:'birthday',birthMonth:1,birthDay:1,minute:0,startDate:'2026-12-31',
    occurrence:null,sharedDate:null,confirmed:false,channels:['email','whatsapp'],...changes}
  const rows = new Map<string,Delivery>()
  const bodies = new Map<string,string>()
  const store:Store = {
    async people(){return [person]},
    async prepare(w,d){
      if (!rows.has(d.id)) rows.set(d.id,d)
      if (!bodies.has(w.id)) bodies.set(w.id,w.body)
      return bodies.get(w.id)!
    },
    async claim(id,time,late){
      const row = rows.get(id)!
      if (row.status !== 'queued' || row.next > time) return 0
      row.status = late ? 'approval' : 'unknown'
      return late ? 0 : ++row.attempts
    },
    async finish(id,status,next){Object.assign(rows.get(id)!,{status,next})}
  }
  return {store,person,status:()=>Array.from(rows.values(),r=>r.status)}
}

test('birthday without year, concurrent catch-up ticks',async()=>{
  const {store,status}=fixture()
  assert.equal(await tick(store,new Date('2026-12-31T18:59:00Z')),0)
  const counts=await Promise.all([tick(store,now),tick(store,now)])
  assert.equal(counts[0]+counts[1],2)
  assert.deepEqual(status(),['accepted','manual'])
})
test('Eid needs confirmation but no DOB, corrected date keeps ID',async()=>{
  const {store,person}=fixture({event:'eid',birthMonth:null,birthDay:null,
    occurrence:'eid1',sharedDate:'2027-01-01',minute:420})
  assert.equal(await tick(store,now),0)
  person.confirmed=true
  assert.equal(await tick(store,new Date(+now-60000)),0)
  assert.equal(await tick(store,now),2)
  person.sharedDate='2027-01-02'
  assert.equal(await tick(store,new Date(+now+86400000)),0)
})
test('paused, invalid and missing birthdays',async()=>{
  for(const change of [{active:false},{birthMonth:2,birthDay:30},{birthDay:null}])
    assert.equal(await tick(fixture(change).store,now),0)
})
test('leap day in ordinary year',async()=>{
  assert.equal(await tick(fixture({birthMonth:2,birthDay:29}).store,new Date('2027-02-28')),2)
})
test('previous local day needs approval',async()=>{
  const {store,status}=fixture()
  assert.equal(await tick(store,new Date(+now+86400000)),0)
  assert.deepEqual(status(),['approval','approval'])
})
test('crash after acceptance leaves unknown, other channel recovers',async()=>{
  const {store,status}=fixture()
  await assert.rejects(tick({...store,async finish(){throw Error('crash')}},now))
  assert.equal(await tick(store,now),1)
  assert.deepEqual(status(),['unknown','manual'])
})
test('timeout is isolated from email',async()=>{
  const {store,status}=fixture({channels:['whatsapp','email']})
  await tick(store,now,async c=>{if(c==='whatsapp') throw Error();return 'accepted'})
  assert.deepEqual(status(),['unknown','accepted'])
})
test('retry at 5 and 15 minutes with original body',async()=>{
  const {store,status,person}=fixture({channels:['email']})
  for(const m of [0,4,5,14,15,30]){
    assert.equal(await tick(store,new Date(+now+m*60000),async(_,body)=>{
      assert.match(body,/Sam/)
      return 'temporary'
    }),[0,5,15].includes(m)?1:0)
    person.name='Changed'
  }
  assert.deepEqual(status(),['failed'])
})
import {ageAt} from '../src/dates.ts'
test('age groups use completed years at the local event',()=>{
  for(const [age,group] of [[0,'0-4'],[4,'0-4'],[5,'5-9'],[9,'5-9'],[10,'10-19'],[19,'10-19'],
    [20,'20-34'],[34,'20-34'],[35,'35-49'],[49,'35-49'],[50,'50+']] as const){
    const p={birthYear:2027-age,birthMonth:6,birthDay:15,leapMarch:false,ageGroup:null}
    assert.deepEqual(ageAt(p,'2027-06-15'),{age,group})
    if(age>0) assert.equal(ageAt(p,'2027-06-14').age,age-1)
    assert.deepEqual(ageAt({...p,birthYear:null,ageGroup:group},'2027-06-15'),{age:null,group})
  }
})
test('annual new year and single custom dates respect local time',async()=>{
  for(const annual of [true,false]){
    const {store}=fixture({event:'custom',annual,sharedDate:'2027-01-01',confirmed:true,occurrence:'one',zone:'America/New_York'})
    assert.equal(await tick(store,now),0)
    assert.equal(await tick(store,new Date('2027-01-01T05:00Z')),2)
    assert.equal(await tick(store,new Date('2028-01-01T05:00Z')),annual?2:0)
  }
})
