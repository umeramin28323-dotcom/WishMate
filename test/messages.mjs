import assert from 'node:assert/strict'
import {db,store} from '../src/store.ts'
import {tick} from '../src/scheduler.ts'

export async function testMessages(api,bob,relationshipId,eventId){
  const templates=await api('templates')
  assert.equal(templates.length,36)
  const p=await api('people','POST',{name:'Ali',gender:'male',relationshipId,email:'ali@example.com',
    phone:'+923000000015',birthDay:1,birthMonth:1,birthYear:2007,language:'en'},201)
  const [{id:assignmentId}]=await api('bulk-assign','POST',{eventId,people:[p.id]})
  const input={assignmentId,date:'2027-01-01'}
  const base={eventId,language:'en',body:'{{Nickname}} turns {{Age}}! From {{SenderName}}'}
  await api('preview','POST',input,404,bob)
  await api('preview','POST',{...input,draft:base},422)
  await api('sender','PUT',{senderName:'Sam'})
  const preview=await api('preview','POST',{...input,draft:base})
  assert.equal(preview.body,'Ali turns 20! From Sam')
  await api('templates','POST',{...base,body:'{{Invalid}}'},400)
  await api('templates','POST',{...base,personId:p.id},201)
  assert.equal((await api('preview','POST',input)).rank,0)
  assert.equal((await api('history')).length,0)
  const scoped={...store,people:async()=> (await store.people()).filter(a=>a.id===assignmentId)}
  const now=new Date(process.env.SIM_TIME)
  const sent=[]
  const send=async(channel,body)=>{
    sent.push(body)
    return channel==='email'?'temporary':'manual'
  }
  const counts=await Promise.all([tick(scoped,now,send),tick(scoped,now,send)])
  assert.equal(counts[0]+counts[1],2)
  const [wish]=await api('history')
  await api('templates/'+wish.templateId,'PATCH',{body:'Changed'},404,bob)
  await api('templates/'+wish.templateId,'PATCH',{body:'Changed'})
  assert.equal(await tick(scoped,new Date(+now+300000),send),1)
  assert.deepEqual(sent,Array(3).fill(preview.body))
  const [updated]=await api('history')
  assert.equal(updated.revision,1)
  const retry={deliveryId:updated.deliveries.find(d=>d.channel==='email').id}
  await api('retry','POST',retry,409)
  assert.equal(await tick(scoped,new Date(+now+900000),send),1)
  await api('retry','POST',retry,409,bob)
  await api('retry','POST',retry,202)
  await api('retry','POST',retry,409)
  assert.equal(await tick(scoped,new Date(+now+960000)),1)
  const retried=(await api('history'))[0].deliveries.find(d=>d.channel==='email')
  assert.equal(retried.status,'accepted')
  assert.deepEqual(retried.log.map(e=>e.status),['temporary','temporary','temporary','accepted'])
  assert.equal(updated.deliveries.find(d=>d.channel==='email').log.length,2)
  assert.equal((await api('history','GET',undefined,200,bob)).length,0)
  await api('people/'+p.id,'DELETE',undefined,204)
  const custom=await api('events','POST',{name:'Retirement',date:'2027-01-01'},201)
  const other=await api('people','POST',{name:'Lee',gender:'unknown',relationshipId,email:'lee@example.com',language:'en'},201)
  const [job]=await api('bulk-assign','POST',{eventId:custom.id,people:[other.id]})
  const jobs={...store,people:async()=> (await store.people()).filter(a=>a.id===job.id)}
  assert.equal(await tick(jobs,now),0)
  assert.equal((await api('history?issue=needs_message')).length,1)
  await api('templates','POST',{eventId:custom.id,language:'en',body:'Congratulations {{FullName}}!'},201)
  assert.equal(await tick(jobs,now),1)
  assert.equal((await api('history'))[0].body,'Congratulations Lee!')
  await api('people/'+other.id,'DELETE',undefined,204)
  console.log('PASS templates, preview, owner isolation, retry snapshot, concurrent channels and blocked wish recovery')
}
