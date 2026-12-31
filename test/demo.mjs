import express from 'express'
import {execFileSync} from 'node:child_process'
import {DateTime} from 'luxon'
import {randomUUID} from 'node:crypto'

const url=new URL(process.env.DATABASE_URL)
if(url.host!=='127.0.0.1:55432'||url.pathname!=='/wishmate') throw Error('Local Compose database required')
url.searchParams.set('schema','mobile_sandbox')
process.env.DATABASE_URL=url.href
delete process.env.SIM_TIME
execFileSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{stdio:'inherit'})
const {db,store}=await import('../src/store.ts')
const {accounts}=await import('../src/accounts.ts')
const {defaults}=await import('../src/people.ts')
const {seedTemplates}=await import('../src/library.ts')
const {tick}=await import('../src/scheduler.ts')
delete process.env.SIM_TIME
process.env.GMAIL_ENABLED='false'
const owner='mobile-demo'
await db.account.upsert({where:{id:owner},create:{id:owner,googleSub:owner},update:{}})
await defaults(owner)
await seedTemplates(db,owner)
const rel=await db.relationship.findFirstOrThrow({where:{owner},orderBy:{name:'asc'}})
const birthday=await db.occasion.findFirstOrThrow({where:{owner,kind:'birthday'}})
const today=DateTime.now().setZone('Asia/Karachi')
if(!await db.person.count()){
  await db.$transaction(async tx=>{
    for(const [i,name] of ['Ayesha Khan','Hamza Ali','Mina Noor','Bilal Ahmed'].entries()){
      const date=today.plus({days:[0,1,6,12][i]})
      await tx.person.create({data:{owner,name,relationshipId:rel.id,gender:'unknown',
        email:'demo'+i+'@example.invalid',birthMonth:date.month,birthDay:date.day,
        zone:'Asia/Karachi',language:['roman-ur','en','ur','en'][i],address:'auto',tone:'auto',
        favourite:i===0,paused:false,leapMarch:false,assignments:{create:{
          owner,name,id:randomUUID(),eventId:birthday.id,event:'birthday',annual:true,
          startDate:today.toISODate(),minute:0,channels:['email']
        }}}})
    }
  })
}
await tick(store,new Date())
const app=express()
app.use((req,res,next)=>{
  if(!['localhost','127.0.0.1'].includes(req.hostname) ||
    (req.headers.origin && req.headers.origin!=='http://'+req.headers.host)) return res.sendStatus(403)
  next()
})
app.use('/v1',accounts('test-only',async token=>token==='local-demo'?owner:undefined))
app.post('/demo/tick',async(req,res)=>{
  if(req.get('X-Demo')!=='1') return res.sendStatus(403)
  res.json({attempted:await tick(store,new Date())})
})
app.use(express.static('mobile/dist'))
app.listen(3100,'127.0.0.1',()=>console.log('Demo ready at http://127.0.0.1:3100'))
