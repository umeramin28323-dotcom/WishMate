import assert from 'node:assert/strict'
import {randomUUID, createHmac} from 'node:crypto'
import {fork,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {tick} from '../src/scheduler.ts'

const url = new URL(process.env.DATABASE_URL)
assert.equal(url.host,'127.0.0.1:55432')
assert.equal(url.pathname,'/wishmate')
const schema = 'test_'+randomUUID().replaceAll('-','')
url.searchParams.set('schema',schema)
process.env.DATABASE_URL=url.href
process.env.SIM_TIME='2027-01-01T02:00:00Z'
process.env.GMAIL_ENABLED='false'
process.env.PORT='0'
const {db,store}=await import('../src/store.ts')
let api, endpoint
async function start(){
  api=fork('src/server.ts',[],{execArgv:['--experimental-strip-types']})
  const [port]=await once(api,'message',{signal:AbortSignal.timeout(15000)})
  endpoint='http://127.0.0.1:'+port+'/internal/tick'
}
async function stop(){
  if (!api || api.exitCode!==null || api.signalCode) return
  const exit=once(api,'exit')
  api.kill()
  await exit
}
function post(nonce=randomUUID(),time=String(Date.now())){
  const signature=createHmac('sha256',process.env.TICK_SECRET).update(time+'.'+nonce).digest('hex')
  return fetch(endpoint,{method:'POST',headers:{'X-Time':time,'X-Nonce':nonce,'X-Signature':signature},signal:AbortSignal.timeout(15000)})
}
async function run(){
  const res=await post()
  assert.equal(res.status,200)
  return (await res.json()).attempted
}
try {
  execFileSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{stdio:'inherit'})
  execFileSync(process.execPath,['--experimental-strip-types','src/seed.ts'],{stdio:'inherit'})
  await start()
  assert.equal((await fetch(endpoint,{method:'POST'})).status,401)
  assert.equal((await post(randomUUID(),String(Date.now()-120000))).status,401)
  await (await import('./accounts.mjs')).testAccounts()
  const counts=await Promise.all(Array.from({length:20},run))
  assert.equal(counts.reduce((a,b)=>a+b),4)
  assert.equal(await db.wish.count(),2)
  const rows=await db.delivery.findMany()
  assert.deepEqual(rows.map(d=>d.status).sort(),['accepted','accepted','manual','manual'])
  assert.ok(rows.every(d=>d.attempts===1))
  const origin=new URL(endpoint).origin
  for(const route of ['/health/live','/health/ready'])assert.equal((await fetch(origin+route)).status,200)
  const worker=(await import('../scheduler/worker.js')).default
  await worker.scheduled({}, {WISHMATE_URL:origin,TICK_SECRET:process.env.TICK_SECRET})
  assert.equal(await db.delivery.count(),4)
  console.log('PASS health and scheduled worker')
  const nonce=randomUUID()
  assert.deepEqual((await Promise.all([post(nonce),post(nonce)])).map(r=>r.status).sort(),[200,409])
  assert.equal(await run(),0)
  console.log('PASS auth, replay, 20 concurrent ticks, four unique deliveries and idempotency')
  await stop()
  const now=new Date(process.env.SIM_TIME)
  const base=await db.assignment.findUniqueOrThrow({where:{id:'demo-b'}})
  await db.assignment.create({data:{...base,id:'interrupted'}})
  await assert.rejects(tick({...store,async finish(){throw Error('interrupted')}},now),/interrupted/)
  await start()
  assert.equal((await post(nonce)).status,409)
  assert.equal(await run(),1)
  assert.equal(await run(),0)
  assert.equal(await db.delivery.count({where:{status:'unknown',attempts:1}}),1)
  console.log('PASS API restart, durable nonce, uncertain send suppressed, remaining channel recovered')
  await db.assignment.create({data:{...base,id:'failure'}})
  const fail=async channel=>{if(channel==='whatsapp') throw Error('timeout');return 'temporary'}
  for (const minutes of [0,4,5,14,15,30]){
    assert.equal(await tick(store,new Date(+now+minutes*60000),fail),minutes===0?2:[5,15].includes(minutes)?1:0)
  }
  assert.equal(await db.delivery.count({where:{status:'failed',attempts:3}}),1)
  assert.equal(await db.delivery.count({where:{status:'unknown',attempts:1}}),2)
  console.log('PASS timeout isolation, retry delays and retry limit')
} finally {
  await stop()
  await db.$executeRawUnsafe('DROP SCHEMA IF EXISTS "'+schema+'" CASCADE')
  await db.$disconnect()
}
