import assert from 'node:assert/strict'
import {db,store} from '../src/store.ts'
import {tick} from '../src/scheduler.ts'

export async function testPeople(call,alice,bob){
  async function api(path,method='GET',body,status=200,token=alice){
    const res=await call('/v1/'+path,method,token,body)
    const text=await res.text()
    assert.equal(res.status,status,method+' '+path+' '+text)
    if(status<300 && text) return JSON.parse(text)
  }
  const events=await api('events')
  assert.equal(events.length,6)
  const eventId=kind=>events.find(e=>e.kind===kind).id
  const relationshipId=(await api('relationships'))[0].id
  await (await import('./messages.mjs')).testMessages(api,bob,relationshipId,eventId('birthday'))
  const base={name:'Zara',gender:'unknown',relationshipId,email:'zara@example.com'}
  for(const invalid of [{birthMonth:2},{birthMonth:2,birthDay:29,birthYear:2025},{phone:'123'},{birthYear:2001}])
    await api('people','POST',{...base,...invalid},400)
  await api('people','POST',base,404,bob)
  const imported={...base,email:'import@example.com'}
  const previewImport=await api('people/import','POST',{contacts:[imported,imported]})
  assert.equal(previewImport[1].duplicate,true)
  assert.equal((await api('people/import','POST',{contacts:[imported],preview:false},201)).count,1)
  await api('people/import','POST',{contacts:[imported],preview:false},409)
  const [saved]=await api('people?search=import')
  await api('people/'+saved.id,'DELETE',undefined,204)
  const a=await api('people','POST',base,201)
  await api('people','POST',base,409)
  const b=await api('people','POST',{...base,name:'Sam',email:null,phone:'+923000000001',birthMonth:2,birthDay:29},201)
  assert.equal((await api('people?search=zar')).length,1)
  await api('people/'+a.id,'PATCH',{paused:true},404,bob)
  await api('bulk-assign','POST',{eventId:eventId('birthday'),all:true},404,bob)
  const birthday={eventId:eventId('birthday'),relationshipId}
  const preview=await api('bulk-assign','POST',{...birthday,preview:true})
  assert.deepEqual(preview.find(x=>x.personId===a.id).missing,['birthday'])
  await api('bulk-assign','POST',birthday,422)
  assert.equal(await db.assignment.count({where:{personId:b.id}}),0)
  const selected={eventId:eventId('birthday'),people:[b.id]}
  await api('bulk-assign','POST',selected)
  await api('bulk-assign','POST',selected)
  const detail=await api('people/'+b.id)
  assert.equal(detail.assignments.length,1)
  assert.equal(detail.assignments[0].nextDueAt,'2027-02-27T19:00:00.000Z')
  await api('people/'+b.id,'PATCH',{leapMarch:true})
  assert.equal((await api('people/'+b.id)).assignments[0].nextDueAt,'2027-02-28T19:00:00.000Z')
  const eid=eventId('eid-fitr')
  await api('bulk-assign','POST',{eventId:eid,all:true})
  const scoped={...store,people:async()=> (await store.people()).filter(row=>row.eventId===eid)}
  const now=new Date(process.env.SIM_TIME)
  await api('events/'+eid,'PATCH',{date:'2027-01-01',community:'Test'})
  assert.equal(await tick(scoped,now),0)
  await api('people/'+b.id,'PATCH',{paused:true})
  await api('events/'+eid,'PATCH',{confirmed:true})
  assert.equal(await tick(scoped,now),1)
  await api('events/'+eid,'PATCH',{date:'2027-01-02',confirmed:true})
  assert.equal(await tick(scoped,new Date(+now+86400000)),0)
  await api('people/'+b.id,'PATCH',{paused:false})
  assert.equal(await tick(scoped,new Date(+now+86400000)),1)
  const custom=await api('events','POST',{name:'Graduation',date:'2027-06-01'},201)
  await api('bulk-assign','POST',{eventId:custom.id,people:[a.id]})
  await api('bulk-assign','POST',{eventId:eventId('anniversary'),people:[a.id],personalDate:'2020-05-05'})
  const result=await api('people/'+a.id)
  assert.equal(result.assignments.find(x=>x.event==='anniversary').nextDueAt,'2027-05-04T19:00:00.000Z')
  assert.equal(result.assignments.find(x=>x.event==='custom').nextDueAt,'2027-05-31T19:00:00.000Z')
  for(const p of [a,b]) await api('people/'+p.id,'DELETE',undefined,204)
  assert.equal(await db.assignment.count({where:{eventId:eid}}),0)
  console.log('PASS contacts, isolation, bulk preview, annual and shared scheduling, edits, pause and deletion')
}

