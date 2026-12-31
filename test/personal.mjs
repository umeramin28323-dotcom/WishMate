import assert from 'node:assert/strict'
import {randomBytes,randomUUID} from 'node:crypto'
import {EventEmitter,once} from 'node:events'
import express from 'express'
import {setTimeout as wait} from 'node:timers/promises'
import {db,store} from '../src/store.ts'
import {fake,tick} from '../src/scheduler.ts'
import {personalRoutes,personalSender,runPersonalTest} from '../src/personal.ts'
import {deviceState} from '../src/device-state.ts'
import {launch,shutdownDevices,connected} from '../src/personal-device.ts'
import {links} from '../src/whatsapp.ts'
const url=new URL(process.env.DATABASE_URL)
assert(['localhost','127.0.0.1'].includes(url.hostname)&&url.pathname.startsWith('/wa_test_'))
delete process.env.SIM_TIME
const owner=randomUUID(),key=randomBytes(32),phone='+12025550101',recipient='+12025550102'
const cfg=owner+':'+key.toString('hex')
delete process.env.WHATSAPP_CONFIG
let sock,sends=0,saved
function factory({auth}){
  const ev=new EventEmitter()
  return sock={ev,status:'connecting',user:auth.creds.me,
    async connect(){
      if(this.user){this.status='open';ev.emit('connection.update',{connection:'open'})}
      else ev.emit('connection.update',{qr:'mock'})
    },
    async requestPairingCode(n){assert.equal(n,phone.slice(1));return 'MOCKCODE'},
    async sendMessage(jid,msg){
      assert.equal(jid,recipient.slice(1)+'@s.whatsapp.net')
      assert.equal(msg.text,'Happy birthday, Sam!')
      sends++
      return {key:{id:'mock'}}
    },
    async logout(){this.status='closed'},
    async destroy(){this.status='destroyed'}}
}
const app=express()
app.use(express.json(),(q,r,next)=>{r.locals.session={owner:q.get('other')?'other':owner};next()},
  personalRoutes((d,p)=>launch(d,p,factory)),links)
const server=app.listen(0,'127.0.0.1')
await once(server,'listening')
async function call(method='GET',body,other=false,path='personal'){
  const res=await fetch('http://127.0.0.1:'+server.address().port+'/'+path,{method,
    headers:{'content-type':'application/json',...(other?{other:'1'}:{})},body:JSON.stringify(body)})
  return [res.status,await res.json().catch(()=>null)]
}
try{
  await db.account.create({data:{id:owner}})
  assert.equal((await call())[1].state,'disabled')
  process.env.WHATSAPP_CONFIG=cfg
  assert.equal((await call('POST',{phone},true))[0],403)
  assert.equal((await call('POST',{phone:'bad'}))[0],400)
  assert.equal((await call('POST',{phone}))[1].code,'MOCKCODE')
  assert.equal((await call('POST',{phone}))[0],429)
  assert.equal((await call('GET',undefined,true))[1].state,'disabled')
  assert.equal((await call('POST',{sender:phone,recipient},false,'whatsapp'))[0],409)
  assert.equal((await call('PATCH',{approved:[]}))[0],409)
  sock.user={id:phone.slice(1)+':1@s.whatsapp.net',name:'Test'}
  sock.ev.emit('creds.update',{me:sock.user})
  sock.status='open'
  sock.ev.emit('connection.update',{connection:'open'})
  for(let i=0;i<50;i++){
    saved=await db.personalDevice.findUnique({where:{owner}})
    if(saved.linkedAt)break
    await wait(40)
  }
  assert(saved.linkedAt)
  assert.equal((await call())[1].automatic,false)
  console.log('PASS owner isolation, pairing, cooldown, bridge exclusion and default off')
  await shutdownDevices()
  const vault=await deviceState(saved.id,key)
  const session=randomBytes(32)
  await vault.auth.keys.set({'pre-key':{one:{public:session,private:session}}})
  const restored=await deviceState(saved.id,key)
  assert.deepEqual((await restored.auth.keys.get('pre-key',['one'])).one.private,session)
  assert.equal(restored.auth.creds.me.id,sock.user.id)
  const rows=await db.deviceSecret.findMany({where:{device:saved.id}})
  assert(!JSON.stringify(rows).includes(phone.slice(1)))
  assert(!JSON.stringify(rows).includes(session.toString('base64')))
  await assert.rejects(deviceState(saved.id,randomBytes(32)))
  await restored.auth.keys.set({'pre-key':{one:null}})
  assert.deepEqual(await restored.auth.keys.get('pre-key',['one']),{})
  await launch(saved,false,factory)
  assert(connected(saved))
  console.log('PASS encrypted PostgreSQL credentials, key updates, deletion and reconnect')
  const test=(method='POST',other=false)=>call(method,{phone:recipient},other,'personal/test')
  assert.equal((await test('POST',true))[0],403)
  assert.equal((await test())[0],202)
  assert.equal((await test('DELETE'))[1].testStatus,null)
  assert.equal((await runPersonalTest()),0)
  assert.equal((await test())[0],202)
  assert.equal((await test())[0],409)
  let calls=0
  const submit=()=>runPersonalTest(async(_,to,body)=>{
    calls++
    assert.equal(to,recipient)
    assert.match(body,/WishMate test/)
    return 'accepted'
  })
  await Promise.all([submit(),submit(),submit()])
  assert.equal(calls,1)
  assert.equal((await call())[1].testStatus,'accepted')
  assert.equal((await call())[1].automatic,false)
  console.log('PASS one-time cron test, cancellation and concurrent claims')
  const relation=await db.relationship.create({data:{owner,name:'Friend'}})
  const now=new Date()
  const person=await db.person.create({data:{owner,name:'Sam',gender:'other',phone:recipient,relationshipId:relation.id,
    zone:'UTC',birthDay:now.getUTCDate(),birthMonth:now.getUTCMonth()+1,language:'en',address:'auto',tone:'friendly',favourite:false,paused:false,leapMarch:false}})
  const event=await db.occasion.create({data:{owner,name:'Birthday',kind:'birthday',occurrence:randomUUID(),minute:0,annual:true,confirmed:true,active:true}})
  const id=randomUUID()
  await db.assignment.create({data:{owner,id,personId:person.id,eventId:event.id,name:'Sam',event:'birthday',minute:0,startDate:'2020-01-01',channels:['whatsapp']}})
  await db.template.create({data:{owner,eventId:event.id,gender:'all',ageGroup:'all',language:'en',tone:'all',address:'all',active:true,body:'Happy birthday, {{FullName}}!'}})
  assert.equal((await call('PATCH',{approved:[randomUUID()]}))[0],400)
  const approved=[person.id]
  assert.equal((await call('PATCH',{approved}))[1].automatic,true)
  await db.personalDevice.update({where:{owner},data:{enabledAt:new Date(+now-86400000)}})
  const scoped={...store,people:async()=> (await store.people()).filter(a=>a.owner===owner)}
  const run=()=>tick(scoped,now,personalSender(fake))
  await Promise.all([run(),run(),run()])
  await run()
  assert.equal(sends,1)
  const delivery=await db.delivery.findFirstOrThrow({where:{wish:{assignmentId:id}},include:{log:true}})
  assert.equal(delivery.status,'accepted')
  assert.equal(delivery.log.length,1)
  await db.delivery.update({where:{id:delivery.id},data:{status:'unknown'}})
  const check=()=>personalSender(fake)('whatsapp','Happy birthday, Sam!',delivery.id)
  await db.person.update({where:{id:person.id},data:{phone:'+12025550103'}})
  assert.equal(await check(),'manual')
  await db.person.update({where:{id:person.id},data:{phone:recipient}})
  await call('PATCH',{approved:[]})
  assert.equal(await check(),'manual')
  assert.equal(sends,1)
  assert.equal((await call('DELETE'))[1].state,'unlinked')
  assert.equal(await db.deviceSecret.count({where:{device:saved.id}}),0)
  console.log('PASS opt-in, birthday tick, concurrent duplicate prevention, changed phone, pause, disconnect')
}finally{
  server.close()
  await shutdownDevices()
  for(const table of [db.assignment,db.template,db.person,db.occasion,db.relationship])await table.deleteMany({where:{owner}})
  await db.account.deleteMany({where:{id:owner}})
  await db.$disconnect()
}
