import {seedTemplates} from './library.ts'
import express from 'express'
import {randomUUID,createHash} from 'node:crypto'
import {z} from 'zod'
import {DateTime,IANAZone} from 'luxon'
import {db} from './store.ts'
import {ageAt,clock,groups,nextDue,resolve} from './dates.ts'

const label=z.string().trim().min(1).max(100)
const address=z.enum(['auto','aap','tum','tu'])
const date=z.string().regex(/^\d{4}-\d\d-\d\d$/).refine(v=>DateTime.fromISO(v).isValid)
const minute=z.number().int().min(0).max(1439)
const relation=z.object({name:label,address:address.optional()}).strict()
const fields=z.object({
  name:label,nickname:label.nullish(),relationshipId:z.string().uuid(),
  gender:z.enum(['male','female','other','unknown']),
  phone:z.string().regex(/^\+[1-9]\d{7,14}$/).nullish(),
  email:z.string().trim().toLowerCase().email().max(254).nullish(),
  birthYear:z.number().int().min(1).max(9999).nullish(),
  birthMonth:z.number().int().min(1).max(12).nullish(),
  birthDay:z.number().int().min(1).max(31).nullish(),
  ageGroup:z.enum(groups).nullish(),zone:label.refine(v=>IANAZone.isValidZone(v)),
  language:z.enum(['en','ur','roman-ur']),address,
  tone:z.enum(['auto','friendly','funny','emotional','respectful','formal','islamic','romantic']),
  paused:z.boolean(),favourite:z.boolean(),leapMarch:z.boolean()
})
const person=fields.refine(p=>{
  if(!p.email && !p.phone) return false
  if(!p.birthMonth || !p.birthDay) return !p.birthMonth && !p.birthDay && !p.birthYear
  const dob=DateTime.utc(p.birthYear??2000,p.birthMonth,p.birthDay).toISODate()
  return !!dob && (!p.birthYear || dob<=clock().setZone(p.zone).toISODate()!)
},'Provide a contact and a valid birthday or omit all birthday fields')
const shared=['eid-fitr','eid-adha','ramadan']
const event=z.object({
  name:label,kind:z.enum(['birthday','anniversary','new-year','eid-fitr','eid-adha','ramadan','custom']),
  date:date.nullish(),community:label.nullish(),confirmed:z.boolean(),minute,annual:z.boolean(),active:z.boolean()
})
const bulk=z.object({
  eventId:z.string().uuid(),people:z.array(z.string().uuid()).min(1).max(500).optional(),
  relationshipId:z.string().uuid().optional(),all:z.literal(true).optional(),
  channels:z.array(z.enum(['email','whatsapp'])).min(1).max(2).optional(),
  minute:minute.optional(),personalDate:date.optional(),preview:z.boolean().default(false),
  active:z.boolean().default(true)
}).strict().refine(v=>[v.people,v.relationshipId,v.all].filter(Boolean).length===1)
const fail=(status:number,message:string):never=>{throw Object.assign(Error(message),{status})}
const ownerOf=(r:express.Response):string=>r.locals.session.owner
export const people=express.Router()

const names=['Friend','Cousin','Mother','Father','Sibling','Spouse','Colleague','Other']
export async function defaults(owner:string){
  // Stable keys keep renamed defaults from being recreated after login.

  await db.relationship.createMany({skipDuplicates:true,data:names.map(name=>({
    owner,name,id:stable(owner,name)
  }))})
  const events:[string,string,number][]=[
    ['Birthday','birthday',0],['Anniversary','anniversary',0],['New Year','new-year',0],
    ['Eid-ul-Fitr','eid-fitr',420],['Eid-ul-Adha','eid-adha',420],['Ramadan','ramadan',1200]
  ]
  await db.occasion.createMany({skipDuplicates:true,data:events.map(([name,kind,minute])=>({
    owner,id:stable(owner,kind),name,kind,minute,annual:!shared.includes(kind),
    active:true,confirmed:!shared.includes(kind),occurrence:randomUUID(),
    date:kind==='new-year'?'0001-01-01':null
  }))})
}

function stable(owner:string,key:string){
  const h=createHash('sha256').update(owner+'/'+key).digest('hex')
  return [h.slice(0,8),h.slice(8,12),'5'+h.slice(13,16),'8'+h.slice(17,20),h.slice(20,32)].join('-')
}
people.get('/schedule',async(_,r)=>{
  const now=clock()
  const rows=await db.assignment.findMany({where:{owner:ownerOf(r),personId:{not:null}},
    include:{person:true,occasion:true}})
  const account=await db.account.findUniqueOrThrow({where:{id:ownerOf(r)},select:{zone:true}})
  r.json({now:now.setZone(account.zone).toISO(),items:rows.map(a=>{
    const row=resolve(a)
    const next=nextDue(row,now.setZone(row.zone).startOf('day'))
    const local=next?DateTime.fromISO(next).setZone(row.zone).toISODate():null
    return {id:a.id,personId:a.personId,eventId:a.eventId,active:a.active,channels:a.channels,
      minute:a.minute,personalDate:a.personalDate,next,local,
      age:local && a.person?ageAt(a.person,local):null}
  })})
})
people.get('/relationships',async(_,r)=>{r.json(await db.relationship.findMany({where:{owner:ownerOf(r)},orderBy:{name:'asc'}}))})
people.post('/relationships',async(q,r)=>{
  r.status(201).json(await db.relationship.create({data:{owner:ownerOf(r),...relation.parse(q.body)}}))
})
people.patch('/relationships/:id',async(q,r)=>{
  r.json(await db.relationship.update({where:{owner:ownerOf(r),id:q.params.id},data:relation.partial().parse(q.body)}))
})
people.delete('/relationships/:id',async(q,r)=>{
  const owner=ownerOf(r)
  if(names.some(name=>stable(owner,name)===q.params.id)) fail(409,'Built-in relationships can be renamed')
  await db.relationship.delete({where:{owner,id:q.params.id}})
  r.sendStatus(204)
})
people.get('/people',async(q,r)=>{
  const {search,relationshipId,paused,favourite}=z.object({
    search:label.optional(),relationshipId:z.string().uuid().optional(),
    paused:z.enum(['true','false']).optional(),favourite:z.enum(['true','false']).optional()
  }).parse(q.query)
  const match={contains:search,mode:'insensitive' as const}
  r.json(await db.person.findMany({where:{owner:ownerOf(r),relationshipId,
    paused:paused && paused==='true',favourite:favourite && favourite==='true',
    OR:search?[{name:match},{nickname:match},{phone:match},{email:match}]:undefined
  },orderBy:{name:'asc'}}))
})
people.get('/people/:id',async(q,r)=>{
  const p=await db.person.findUniqueOrThrow({where:{owner:ownerOf(r),id:q.params.id},
    include:{assignments:{include:{occasion:true}}}})
  r.json({...p,assignments:p.assignments.map(a=>{
    const row=resolve({...a,person:p})
    const next=nextDue(row)
    const local=next && DateTime.fromISO(next).setZone(p.zone).toISODate()
    return {...row,nextDueAt:next,ageAtEvent:local?ageAt(p,local):null}
  })})
})
async function save(owner:string,input:unknown,id?:string){
  const current=id?await db.person.findUniqueOrThrow({where:{owner,id}}):null
  const {zone,language}=await db.account.findUniqueOrThrow({where:{id:owner}})
  const change=fields.partial().strict().parse(input)
  const data=person.parse({zone,language,address:'auto',tone:'auto',paused:false,
    favourite:false,leapMarch:false,...current,...change})
  await db.relationship.findUniqueOrThrow({where:{owner,id:data.relationshipId}})
  if(!id) return db.person.create({data:{owner,...data}})
  const assignments=await db.assignment.findMany({where:{owner,personId:id}})
  for(const a of assignments){
    if((a.event==='birthday' && !data.birthDay) || (a.channels.includes('email') && !data.email) ||
      (a.channels.includes('whatsapp') && !data.phone)) fail(409,'Remove dependent assignments first')
  }
  return db.person.update({where:{owner,id},data})
}
people.post('/people/import',async(q,r)=>{
  const owner=ownerOf(r)
  const input=z.object({contacts:z.array(fields.partial().strict()).min(1).max(50),preview:z.boolean().default(true)}).strict().parse(q.body)
  const {zone,language}=await db.account.findUniqueOrThrow({where:{id:owner}})
  const relationships=new Set((await db.relationship.findMany({where:{owner}})).map(x=>x.id))
  const existing=await db.person.findMany({where:{owner},select:{email:true,phone:true}})
  const seen=new Set(existing.flatMap(p=>[p.email,p.phone]).filter(Boolean))
  const rows=input.contacts.map((item,index)=>{
    const data=person.parse({zone,language,address:'auto',tone:'auto',paused:false,favourite:false,leapMarch:false,...item})
    if(!relationships.has(data.relationshipId)) fail(404,'Relationship not found')
    const keys=[data.email,data.phone].filter((v):v is string=>!!v)
    const duplicate=keys.some(key=>seen.has(key))
    keys.forEach(key=>seen.add(key))
    return {index,duplicate,data:{...data,owner}}
  })
  if(input.preview || rows.some(x=>x.duplicate)){
    r.status(input.preview?200:409).json(rows.map(({index,duplicate})=>({index,duplicate})))
    return
  }
  r.status(201).json(await db.person.createMany({data:rows.map(x=>x.data)}))
})
people.post('/people',async(q,r)=>{r.status(201).json(await save(ownerOf(r),q.body))})
people.patch('/people/:id',async(q,r)=>{r.json(await save(ownerOf(r),q.body,q.params.id))})
people.delete('/people/:id',async(q,r)=>{
  await db.person.delete({where:{owner:ownerOf(r),id:q.params.id}})
  r.sendStatus(204)
})
people.get('/events',async(_,r)=>{r.json(await db.occasion.findMany({where:{owner:ownerOf(r)},orderBy:{name:'asc'}}))})
people.post('/events',async(q,r)=>{
  const input=event.partial().strict().parse(q.body)
  const kind=input.kind??'custom'
  const lunar=shared.includes(kind)
  if(!lunar && kind!=='custom') fail(400,'Use an existing personal event')
  const data=event.parse({kind,minute:lunar?(kind==='ramadan'?1200:420):0,
    active:true,annual:false,confirmed:!lunar,...input})
  if((!data.date && (data.confirmed || !lunar)) || (lunar && data.annual)) fail(400,'Invalid date or recurrence')
  const saved=await db.occasion.create({data:{...data,owner:ownerOf(r),occurrence:randomUUID()}})
  await seedTemplates(db,ownerOf(r))
  r.status(201).json(saved)
})
people.patch('/events/:id',async(q,r)=>{
  const where={id:q.params.id,owner:ownerOf(r)}
  const old=await db.occasion.findUniqueOrThrow({where})
  const input=event.omit({kind:true}).partial().extend({newOccurrence:z.boolean().optional()}).strict().parse(q.body)
  const lunar=shared.includes(old.kind)
  if(!lunar && old.kind!=='custom' && (input.date!==undefined || input.confirmed!==undefined || input.newOccurrence))
    fail(400,'Personal and fixed dates are not shared dates')
  if(input.annual!==undefined && input.annual!==old.annual) fail(400,'Create a separate event for a different recurrence')
  const data=event.parse({...old,...input})
  if(lunar && (data.date!==old.date || data.community!==old.community || input.newOccurrence))
    data.confirmed=input.confirmed??false
  if((lunar && data.confirmed && !data.date) || (old.kind==='custom' && !data.date) ||
     (input.newOccurrence && (old.annual || !input.date || input.date===old.date))) fail(400,'Invalid occurrence date')
  r.json(await db.occasion.update({where,data:{...data,occurrence:input.newOccurrence?randomUUID():old.occurrence}}))
})
people.post('/bulk-assign',async(q,r)=>{
  const owner=ownerOf(r)
  const b=bulk.parse(q.body)
  const e=await db.occasion.findUniqueOrThrow({where:{owner,id:b.eventId}})
  if(b.personalDate && e.kind!=='anniversary') fail(400,'Only anniversaries take a personal date')
  const list=await db.person.findMany({where:{owner,relationshipId:b.relationshipId,id:b.people?{in:b.people}:undefined},
    include:{assignments:{where:{eventId:e.id}}}})
  if(!list.length || (b.people && list.length!==new Set(b.people).size)) fail(404,'People not found')
  const rows=list.map(p=>{
    const old=p.assignments[0]
    const channels=[...new Set(b.channels??old?.channels??[...(p.email?['email']:[]),...(p.phone?['whatsapp']:[])])]
    const personalDate=b.personalDate??old?.personalDate??null
    const missing=[]
    if(e.kind==='birthday' && !p.birthDay) missing.push('birthday')
    if(e.kind==='anniversary' && !personalDate) missing.push('personalDate')
    if(channels.includes('email') && !p.email) missing.push('email')
    if(channels.includes('whatsapp') && !p.phone) missing.push('phone')
    const data={owner,personId:p.id,eventId:e.id,event:e.kind,name:p.name,zone:p.zone,
      minute:b.minute??old?.minute??e.minute,annual:e.annual,active:b.active,channels,personalDate}
    return {data,duplicate:!!old,missing}
  })
  const summary=rows.map(({data,duplicate,missing})=>({personId:data.personId,duplicate,missing}))
  if(b.preview || rows.some(row=>row.missing.length)){
    r.status(b.preview?200:422).json(summary)
    return
  }
  const result=await db.$transaction(rows.map(({data})=>db.assignment.upsert({
    where:{personId_eventId:{personId:data.personId,eventId:e.id}},
    create:{...data,id:randomUUID(),startDate:clock().setZone(data.zone).toISODate()!},
    update:data,select:{id:true,personId:true}
  })))
  r.json(result)
})
people.delete('/assignments/:id',async(q,r)=>{
  await db.assignment.delete({where:{owner:ownerOf(r),id:q.params.id}})
  r.sendStatus(204)
})
export function apiError(err:Error & {code?:string,status?:number},_q:express.Request,r:express.Response,next:express.NextFunction){
  if(err instanceof z.ZodError) return void r.status(400).json(err.issues.map(i=>({field:i.path,message:i.message})))
  if(err.code==='P2025') return void r.sendStatus(404)
  if(err.code==='P2002' || err.code==='P2003') return void r.status(409).json({error:'Duplicate or referenced record'})
  if(err.status && [400,404,409,413].includes(err.status)) return void r.sendStatus(err.status)
  next(err)
}

people.get('/contacts/device',(_,r)=>{r.json({device:randomUUID()})})
const phoneRecord=z.object({
  sourceKey:z.string().min(3).max(240),name:label,
  phone:fields.shape.phone,email:fields.shape.email,
  birthDay:fields.shape.birthDay,birthMonth:fields.shape.birthMonth,birthYear:fields.shape.birthYear,
  relationshipId:z.string().uuid().optional(),allowReplacement:z.boolean().default(false)
}).strict()
people.post('/contacts/sync',async(q,r)=>{
  const owner=ownerOf(r)
  const {sourceKey,relationshipId,allowReplacement,...input}=phoneRecord.parse(q.body)
  const existing=await db.person.findUnique({where:{owner_sourceKey:{owner,sourceKey}}})
  const {zone,language}=await db.account.findUniqueOrThrow({where:{id:owner}})
  if(existing){
    const match=(input.phone && existing.phone===input.phone)||(input.email && existing.email===input.email)
    if(!match && !allowReplacement) return void r.status(409).json({error:'Contact details changed. Review before replacing.'})
    const updates={name:input.name,phone:input.phone||existing.phone,email:input.email||existing.email,
      ...(!existing.birthDay&&input.birthDay?{birthDay:input.birthDay,birthMonth:input.birthMonth,birthYear:input.birthYear}:{})}
    person.parse({...existing,...updates})
    await db.person.update({where:{id:existing.id,owner,sourceKey},data:updates})
    return void r.json({id:existing.id,action:'updated'})
  }
  if(!relationshipId)return void r.sendStatus(404)
  await db.relationship.findUniqueOrThrow({where:{id:relationshipId,owner}})
  const data=person.parse({zone,language,address:'auto',tone:'auto',paused:false,favourite:false,
    leapMarch:false,gender:'unknown',relationshipId,...input})
  const created=await db.person.create({data:{owner,sourceKey,...data}})
  r.status(201).json({id:created.id,action:'created'})
})
people.delete('/contacts/link/:id',async(q,r)=>{
  await db.person.update({where:{owner:ownerOf(r),id:q.params.id},data:{sourceKey:null}})
  r.sendStatus(204)
})
