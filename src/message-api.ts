import express from 'express'
import {z} from 'zod'
import {DateTime} from 'luxon'
import {db} from './store.ts'
import {groups,clock} from './dates.ts'
import {selectMessage,validBody} from './messages.ts'

const schema=z.object({
  eventId:z.string().uuid(),language:z.enum(['en','ur','roman-ur']),
  relationshipId:z.string().uuid().nullable().default(null),
  personId:z.string().uuid().nullable().default(null),
  gender:z.enum(['all','male','female','other']).default('all'),
  ageGroup:z.enum([...groups.slice(0,-1),'all']).default('all'),
  tone:z.enum(['all','friendly','formal','funny','emotional','respectful','islamic','romantic']).default('all'),
  address:z.enum(['all','aap','tum','tu']).default('all'),
  active:z.boolean().default(true),
  body:z.string().trim().min(1).max(3000).refine(validBody,'Invalid placeholder')
}).strict()
const owner=(r:express.Response):string=>r.locals.session.owner

async function validate(id:string,input:unknown){
  const t=schema.parse(input)
  await db.occasion.findUniqueOrThrow({where:{id:t.eventId,owner:id}})
  if(t.relationshipId) await db.relationship.findUniqueOrThrow({where:{id:t.relationshipId,owner:id}})
  if(t.personId) await db.person.findUniqueOrThrow({where:{id:t.personId,owner:id}})
  if(!t.personId && !t.relationshipId && (t.gender==='all')!==(t.ageGroup==='all'))
    throw Object.assign(Error('General templates require both gender and age group or neither'),{status:400})
  return t
}

export const messages=express.Router()
messages.get('/templates',async(q,r)=>{
  const {eventId}=z.object({eventId:z.string().uuid().optional()}).parse(q.query)
  r.json(await db.template.findMany({where:{owner:owner(r),eventId},orderBy:{id:'asc'}}))
})
messages.post('/templates',async(q,r)=>{
  const data=await validate(owner(r),q.body)
  r.status(201).json(await db.template.create({data:{...data,owner:owner(r)}}))
})
messages.patch('/templates/:id',async(q,r)=>{
  const where={owner:owner(r),id:q.params.id}
  const {id,owner:account,revision,...old}=await db.template.findUniqueOrThrow({where})
  const fields=z.record(z.string(),z.unknown()).parse(q.body)
  const data=await validate(account,{...old,...fields})
  r.json(await db.template.update({where:{...where,revision},data:{...data,revision:{increment:1}}}))
})
messages.post('/preview',async(q,r)=>{
  const {assignmentId,date,draft}=z.object({assignmentId:z.string().uuid(),
    date:z.string().regex(/^\d{4}-\d\d-\d\d$/).refine(v=>DateTime.fromISO(v).isValid),
    draft:schema.optional()}).strict().parse(q.body)
  const candidate=draft?{...await validate(owner(r),draft),id:'draft',revision:1,owner:owner(r)}:undefined
  const result=await selectMessage(db,owner(r),assignmentId,date,candidate)
  if(!result) return void r.status(422).json({issue:'needs_message'})
  r.json(result)
})
messages.get('/history',async(q,r)=>{
  const {personId,eventId,issue,offset}=z.object({personId:z.string().uuid().optional(),
    eventId:z.string().uuid().optional(),issue:z.literal('needs_message').optional(),
    offset:z.coerce.number().int().min(0).max(1000000).default(0)}).parse(q.query)
  r.json(await db.wish.findMany({where:{assignment:{owner:owner(r),personId,eventId},issue},
    include:{assignment:{select:{personId:true,eventId:true}},deliveries:{include:{log:{orderBy:{number:'asc'}}}}},
    orderBy:[{selectedAt:'desc'},{id:'asc'}],skip:offset,take:50}))
})
messages.put('/sender',async(q,r)=>{
  const data=z.object({senderName:z.string().trim().min(1).max(100).regex(/^[^{}]+$/).nullable()}).strict().parse(q.body)
  r.json(await db.account.update({where:{id:owner(r)},data,select:{senderName:true}}))
})
messages.get('/sender',async(_,r)=>{
  r.json(await db.account.findUniqueOrThrow({where:{id:owner(r)},select:{senderName:true}}))
})

messages.post('/retry',async(q,r)=>{
  const {deliveryId}=z.object({deliveryId:z.string().min(1).max(1000)}).strict().parse(q.body)
  const result=await db.delivery.updateMany({
    where:{id:deliveryId,status:'failed',wish:{assignment:{owner:owner(r),active:true}}},
    data:{status:'queued',next:clock().toJSDate()}
  })
  if(!result.count) return void r.sendStatus(409)
  r.status(202).json({status:'queued'})
})
