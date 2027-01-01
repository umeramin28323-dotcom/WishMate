import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import express from 'express'
import {alerts,enrollment} from '../src/alerts.ts'
import {alertText,planAlerts} from '../mobile/src/alert-plan.ts'
import {bridge,links,withBridge} from '../src/whatsapp.ts'
import {db,store} from '../src/store.ts'
import {fake,tick} from '../src/scheduler.ts'
import {plans} from '../src/plans.ts'
import {dispatch} from '../bridge/send.mjs'
import {outbox} from '../src/outbox.ts'
const url=new URL(process.env.DATABASE_URL)
assert(['localhost','127.0.0.1'].includes(url.hostname) && url.pathname.startsWith('/wa_test_'))
const owner=randomUUID(),id=randomUUID()
const app=express()
app.use('/bridge',bridge)
app.use('/device-alerts',alerts)
app.use('/alerts',(_,r,next)=>{r.locals.session={owner};next()})
app.use(enrollment)
app.use(express.json(),(q,r,next)=>{r.locals.session={owner:q.get('x-other')?'other':owner};next()},links,outbox,plans)
const server=app.listen(0,'127.0.0.1')
await new Promise(resolve=>server.once('listening',resolve))
const sender='+12025550101',recipient='+12025550102'
let code=''
async function post(path,body={},method='POST'){
  return fetch('http://127.0.0.1:'+server.address().port+path,{method,headers:{
    'Content-Type':'application/json',Authorization:'Bearer '+code},body:JSON.stringify({sender,recipient,...body})})
}
try{
  await db.account.create({data:{id:owner}})
  assert.equal((await post('/bridge/poll')).status,401)
  const pair=await post('/whatsapp')
  assert.equal(pair.status,200)
  code=(await pair.json()).code
  assert.equal((await post('/whatsapp')).status,409)
  assert.equal((await post('/bridge/poll',{sender:recipient})).status,403)
  assert.equal((await post('/bridge/poll',{recipient:sender})).status,403)
  const rel=await db.relationship.create({data:{owner,name:'Test'}})
  const person=await db.person.create({data:{owner,name:'Test',relationshipId:rel.id,phone:recipient,gender:'other',zone:'UTC',language:'en',address:'auto',tone:'friendly',favourite:false,paused:false,leapMarch:false}})
  const occasion=await db.occasion.create({data:{owner,name:'Test',kind:'custom',occurrence:id,minute:0,annual:false,confirmed:true,active:true}})
  await db.assignment.create({data:{owner,id,personId:person.id,eventId:occasion.id,name:'Test',event:'custom',minute:0,startDate:'2026-01-01',channels:['whatsapp']}})
  await db.wish.create({data:{id,assignmentId:id,localDate:'2026-12-31',body:'Mock only'}})
  await db.delivery.create({data:{id,wishId:id,channel:'whatsapp',status:'unknown',attempts:1,next:new Date()}})
  await db.attempt.create({data:{deliveryId:id,number:1,started:new Date(),status:'unknown'}})
  const route=()=>withBridge(fake)('whatsapp','Mock only',id)
  assert.equal(await route(),'manual')
  const {token}=await (await post('/alerts')).json()
  const feed=(method='GET')=>fetch('http://127.0.0.1:'+server.address().port+'/device-alerts',
    {method,headers:{Authorization:'Bearer '+token}})
  await db.delivery.update({where:{id},data:{status:'manual'}})
  const draft=await (await feed()).json()
  assert.equal(draft.notices[0].status,'manual')
  assert.match(alertText(draft.notices[0]).body,/queue/)
  assert(!JSON.stringify(draft).includes(recipient) && !JSON.stringify(draft).includes('Mock only'))
  await db.delivery.update({where:{id},data:{status:'failed',next:new Date()}})
  assert.match(alertText((await (await feed()).json()).notices[0]).title,/failed/)
  await db.delivery.update({where:{id},data:{status:'unknown'}})
  assert.deepEqual((await (await feed()).json()).notices,[])
  assert.equal((await feed('DELETE')).status,204)
  assert.equal((await feed()).status,401)
  const reminder={id,name:'Test',event:'New Year',next:new Date(900000).toISOString()}
  assert.deepEqual([...planAlerts([reminder,reminder],['10','0'],0).values()].map(p=>p.when),[300000,900000])
  console.log('PASS manual, failed, in-flight, privacy, revocation and reminder deduplication')
  assert.equal((await post('/bridge/poll')).status,200)
  assert.equal(await route(),'bridge')
  await db.delivery.update({where:{id},data:{status:'bridge'}})
  const poll=async()=> (await (await post('/bridge/poll')).json()).job
  const jobs=(await Promise.all([poll(),poll(),poll()])).filter(Boolean)
  assert.equal(jobs.length,1)
  let count=0
  const client={info:{wid:{user:sender.slice(1)}},getNumberId:async n=>({_serialized:n+'@c.us'}),
    sendMessage:async(to,text)=>{assert.equal(to,recipient.slice(1)+'@c.us');assert.equal(text,'Mock only');count++;return {id:{fromMe:true}}}}
  await assert.rejects(dispatch(client,sender,sender,jobs[0],()=>{}))
  assert.equal(await poll(),null)
  await dispatch(client,sender,recipient,jobs[0],async id=>assert.equal((await post('/bridge/ack',{id})).status,204))
  assert.equal(count,1)
  assert.equal((await post('/bridge/ack',{id})).status,409)
  assert.equal((await db.delivery.findUnique({where:{id}})).status,'accepted')
  assert.equal((await post('/whatsapp',{},'DELETE')).status,204)
  assert.equal((await post('/bridge/poll')).status,403)
  console.log('PASS pairing, number checks, offline fallback, concurrent claim, single mock send, ack, revoke')
  const queueUrl='http://127.0.0.1:'+server.address().port+'/whatsapp/queue'
  const read=async(headers={})=>(await fetch(queueUrl,{headers})).json()
  const act=async(item,action,headers={})=>fetch(queueUrl,{method:'POST',
    headers:{'Content-Type':'application/json',...headers},
    body:JSON.stringify({id:item.id,phone:item.phone,action})})
  const entries=Array.from({length:50},(_,i)=>({id:id+'-'+i,assignmentId:id,localDate:'2026-12-31',body:'Draft '+i}))
  await db.wish.createMany({data:entries})
  await db.delivery.createMany({data:entries.map((w,i)=>({id:w.id,wishId:w.id,
    channel:'whatsapp',status:'manual',attempts:1,next:new Date(1000+i)}))})
  const {count:total,item}=await read()
  assert.equal(total,50)
  assert.equal(item.body,'Draft 0')
  assert.equal((await read({'x-other':'1'})).count,0)
  assert.equal((await act(item,'open',{'x-other':'1'})).status,409)
  assert.equal((await act({...item,phone:sender},'open')).status,409)
  assert.equal((await act(item,'sent')).status,409)
  const opens=await Promise.all([act(item,'open'),act(item,'open')])
  assert.deepEqual(opens.map(r=>r.status).sort(),[200,409])
  assert.equal((await read()).item.status,'draft_open')
  assert.equal((await act(item,'return')).status,200)
  assert.equal((await act(item,'open')).status,200)
  assert.equal((await act(item,'sent')).status,200)
  assert.equal((await act(item,'sent')).status,409)
  for(let i=1;i<50;i++){
    const queue=await read()
    assert.equal(queue.count,50-i)
    assert.equal(queue.item.id,entries[i].id)
    assert.equal((await act(queue.item,'skipped')).status,200)
  }
  assert.deepEqual(await read(),{count:0,item:null})
  console.log('PASS 50 drafts, order, isolation, concurrent open, resume, return, confirm, skip')
  process.env.SIM_TIME='2027-01-01T00:00:00.000Z'
  const planUrl=queueUrl.replace('/queue','/plans')
  const list=async()=> (await fetch(planUrl)).json()
  const plan=(body,headers={})=>fetch(planUrl,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)})
  await db.person.update({where:{id:person.id},data:{zone:'Asia/Karachi'}})
  await db.occasion.update({where:{id:occasion.id},data:{date:'2027-01-16'}})
  assert.deepEqual(await list(),[])
  await db.occasion.update({where:{id:occasion.id},data:{date:'2027-01-02'}})
  const [upcoming]=await list()
  assert.equal(upcoming.next,'2027-01-01T19:00:00.000Z')
  const open={action:'open',assignmentId:id,next:upcoming.next,phone:recipient}
  assert.equal((await plan(open,{'x-other':'1'})).status,409)
  assert.equal((await plan({...open,phone:sender})).status,409)
  assert.equal((await plan(open)).status,422)
  await db.template.create({data:{owner,eventId:occasion.id,gender:'all',ageGroup:'all',language:'en',tone:'all',address:'all',active:true,body:'Hello {{FullName}}'}})
  const responses=await Promise.all([plan(open),plan(open)])
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409])
  assert.deepEqual(await responses.find(r=>r.ok).json(),{phone:recipient,body:'Hello Test'})
  assert.equal((await list())[0].status,'wa_review')
  const release={id:upcoming.id,action:'release'}
  assert.equal((await plan(release)).status,200)
  assert.equal((await plan(open)).status,200)
  assert.equal((await plan({id:upcoming.id,action:'confirm'})).status,200)
  assert.equal((await list())[0].status,'wa_planned')
  process.env.SIM_TIME='2027-01-01T19:00:30.000Z'
  const scoped={...store,people:async()=> (await store.people()).filter(a=>a.owner===owner)}
  let attempts=0
  await tick(scoped,new Date(process.env.SIM_TIME),async()=>{attempts++;return 'accepted'})
  assert.equal(attempts,0)
  assert.equal((await plan(release)).status,200)
  assert.equal((await read()).item.id,upcoming.id)
  console.log('PASS 14-day window, Karachi time, owner checks, reservation race, release and cron deduplication')
} finally {
  server.close()
  await db.template.deleteMany({where:{owner}})
  for(const table of [db.assignment,db.person,db.occasion,db.relationship])await table.deleteMany({where:{owner}})
  await db.account.deleteMany({where:{id:owner}})
  await db.$disconnect()
}
