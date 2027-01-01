import express from 'express'
import {randomBytes,createHash} from 'node:crypto'
import {DateTime} from 'luxon'
import {db} from './store.ts'
import {nextDue,resolve} from './dates.ts'

const day=86400000
const hash=(value:string)=>createHash('sha256').update(value).digest('hex')
const digest=(value:string)=>'phone-alerts:'+hash(value)
const expiry=()=>new Date(Date.now()+90*day)

// These credentials cannot authorize normal API calls. Store just a digest,
// and grant access only to notification metadata, never phone numbers or messages.
export const enrollment=express.Router()
enrollment.post('/alerts',async(_,r)=>{
  const token=Date.now()+'.'+randomBytes(32).toString('base64url')
  await db.session.create({data:{owner:r.locals.session.owner,digest:digest(token),expires:expiry()}})
  r.status(201).json({token})
})
export const alerts=express.Router()
alerts.use(async(q,r,next)=>{
  r.set('Cache-Control','no-store')
  const token=/^Bearer (\d{13}\.[\w-]{43})$/.exec(q.get('authorization')||'')?.[1]
  if(!token)return void r.sendStatus(401)
  const record=await db.session.findUnique({where:{digest:digest(token)}})
  if(!record || +record.expires<=Date.now())return void r.sendStatus(401)
  if(+record.expires<Date.now()+60*day){
    await db.session.updateMany({where:{digest:record.digest},data:{expires:expiry()}})
  }
  r.locals.device=record
  r.locals.since=new Date(Math.max(Number(token.slice(0,13)),Date.now()-7*day))
  next()
})
alerts.delete('/',async(_,r)=>{
  await db.session.deleteMany({where:{digest:r.locals.device.digest}})
  r.sendStatus(204)
})
export async function alertFeed(owner:string,since:Date,now=new Date()){
  const [assignments,deliveries,missing]=await Promise.all([
    db.assignment.findMany({where:{owner,active:true,person:{owner,paused:false},
      occasion:{owner,confirmed:true,active:true}},include:{person:true,occasion:true}}),
    db.delivery.findMany({where:{wish:{assignment:{owner}},next:{lte:now},
      OR:[{next:{gte:since}},{status:'manual',next:{gte:new Date(+now-day)},wish:{assignment:{
        owner,active:true,person:{owner,paused:false},occasion:{owner,active:true,confirmed:true}}}}],
      status:{in:['failed','manual','unknown','approval','accepted']}},
      select:{id:true,attempts:true,next:true,status:true,channel:true,wish:{select:{
        assignment:{select:{name:true,person:{select:{name:true}},occasion:{select:{name:true}}}}}}},
      orderBy:[{next:'desc'},{id:'asc'}],take:250}),
    db.wish.findMany({where:{assignment:{owner,active:true},issue:'needs_message',selectedAt:{gte:since}},
      select:{id:true,selectedAt:true,assignment:{select:{name:true,person:{select:{name:true}},occasion:{select:{name:true}}}}},
      orderBy:{selectedAt:'desc'},take:100})
  ])
  const schedules=assignments.flatMap(a=>{
    const next=nextDue(resolve(a),DateTime.fromJSDate(now))
    return next?[{id:hash(a.id).slice(0,20),name:a.person!.name,event:a.occasion!.name,next}]:[]
  }).sort((a,b)=>a.next.localeCompare(b.next))
  const notices=deliveries.flatMap(d=>{
    // Unknown is also used while a provider call is in flight.
    if(d.status==='unknown' && +now-+d.next<120000)return []
    if(d.status==='accepted' && d.channel!=='whatsapp')return []
    const a=d.wish.assignment
    return [{id:hash(JSON.stringify([d.id,d.attempts,d.status])).slice(0,24),
      at:+d.next,status:d.status,channel:d.channel,name:a.person?.name??a.name,event:a.occasion?.name??'Wish'}]
  })
  for(const w of missing)notices.push({id:hash(w.id+' needs_message').slice(0,24),at:+w.selectedAt,
    status:'needs_message',channel:'',name:w.assignment.person?.name??w.assignment.name,event:w.assignment.occasion?.name??'Wish'})
  return {schedules,notices}
}
alerts.get('/',async(_,r)=>{r.json(await alertFeed(r.locals.device.owner,r.locals.since))})
