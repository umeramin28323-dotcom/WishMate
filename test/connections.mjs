import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {db,store} from '../src/store.ts'
import {tick} from '../src/scheduler.ts'
import {gmailSender} from '../src/gmail.ts'

const sent=[]
let revoked=false
export const fakeMail={
  exchange:async()=>({email:'sender@example.com',refresh:'test-grant'}),
  send:async(token,raw)=>{
    assert.equal(token,'test-grant')
    sent.push(Buffer.from(raw,'base64url').toString())
    return 200
  },
  revoke:async()=>{revoked=true}
}
export async function testConnections(call,alice,bob){
  const request=async(path,method='GET',body,status=200,key=alice.accessToken)=>{
    const r=await call('/v1/'+path,method,key,body)
    assert.equal(r.status,status,path)
    if(status<300 && status!==204)return r.json()
  }
  const relation=(await request('relationships'))[0].id
  const contact={name:'Example',sourceKey:'device:sample',email:'first@example.com',phone:'+923001234567'}
  const {id}=await request('contacts/sync','POST',{...contact,relationshipId:relation},201)
  await request('contacts/sync','POST',contact,404,bob.accessToken)
  await request('people/'+id,'PATCH',{tone:'friendly',favourite:true})
  await request('contacts/sync','POST',{...contact,email:'new@example.com'})
  const saved=await request('people/'+id)
  assert.equal(saved.tone,'friendly')
  assert.equal(saved.favourite,true)
  await request('contacts/sync','POST',{...contact,phone:'+923001234563'},409)
  await request('contacts/sync','POST',{...contact,relationshipId:relation,sourceKey:'device:other'},409)
  await request('contacts/link/'+id,'DELETE',undefined,204)
  assert.equal((await request('people/'+id)).sourceKey,null)
  const prev={...process.env}
  try{
    await request('gmail/connect','POST',{code:'test'},503)
    Object.assign(process.env,{GMAIL_ENABLED:'true',GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test',GMAIL_ENCRYPTION_KEY:randomBytes(32).toString('base64')})
    delete process.env.SIM_TIME
    const link=await request('gmail/connect','POST',{code:'test'})
    assert.equal(link.automatic,false)
    assert.equal(link.credential,undefined)
    assert.equal((await request('gmail','GET',undefined,200,bob.accessToken)).link,null)
    assert.notEqual((await db.gmail.findUnique({where:{owner:alice.account.id}})).credential,'test-grant')
    assert.equal((await request('gmail/test','POST',{to:'ignored@example.com'})).status,'accepted')
    assert.match(sent[0],/To: sender@example.com/)
    await request('gmail','PATCH',{automatic:true})
    const eventId=(await request('events')).find(e=>e.kind==='new-year').id
    const [assignment]=await request('bulk-assign','POST',{eventId,people:[id],channels:['email']})
    const jobs={...store,people:async()=>(await store.people()).filter(a=>a.id===assignment.id)}
    assert.equal(await tick(jobs,new Date('2030-01-01T00:00Z'),gmailSender(fakeMail)),1)
    assert.match(sent[1],/To: new@example.com/)
    assert.equal(await tick(jobs,new Date('2030-01-01T00:00Z'),gmailSender(fakeMail)),0)
    assert.equal(sent.length,2)
    await request('gmail','DELETE')
    assert.ok(revoked)
    await request('people/'+id,'DELETE',undefined,204)
    console.log('PASS sync, duplicate checks, private Gmail grants, self-test, scheduled fake send, deduplication and disconnect')
  }finally{
    for(const key of ['GMAIL_ENABLED','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GMAIL_ENCRYPTION_KEY','SIM_TIME']){
      if(prev[key]===undefined)delete process.env[key];else process.env[key]=prev[key]
    }
  }
}
