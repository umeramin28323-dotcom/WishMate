import express from 'express'
import {createHash,randomBytes} from 'node:crypto'
import {z} from 'zod'
import {db} from './store.ts'
import type {Send} from './scheduler.ts'

const digest=(code:string)=>createHash('sha256').update(code).digest('hex')
const number=z.string().regex(/^\+[1-9]\d{7,14}$/)
const fresh=()=>new Date(Date.now()-90000)
const owner=(r:express.Response):string=>r.locals.session.owner
export const links=express.Router()
links.get('/whatsapp',async(_,r)=>{
  const link=await db.whatsAppLink.findUnique({where:{owner:owner(r)}})
  r.json(link?{sender:link.sender,recipient:link.recipient,online:!!link.seen && link.seen>fresh()}:{})
})
links.post('/whatsapp',async(q,r)=>{
  const input=z.object({sender:number,recipient:number}).strict().safeParse(q.body)
  if(!input.success || input.data.sender===input.data.recipient)return void r.sendStatus(400)
  const code=randomBytes(16).toString('hex')
  const added=await db.$transaction(async tx=>{
    const id=owner(r)
    await tx.$queryRaw`SELECT "id" FROM "Account" WHERE "id" = ${id} FOR UPDATE`
    if(await tx.personalDevice.findUnique({where:{owner:id}}))return {count:0}
    return tx.whatsAppLink.createMany({data:[{owner:id,...input.data,digest:digest(code)}],skipDuplicates:true})
  })
  if(!added.count)return void r.sendStatus(409)
  r.json({code})
})
links.delete('/whatsapp',async(_,r)=>{
  await db.$transaction(async tx=>{
    await tx.whatsAppLink.deleteMany({where:{owner:owner(r)}})
    await tx.delivery.updateMany({where:{status:'bridge',wish:{assignment:{owner:owner(r)}}},data:{status:'manual'}})
  })
  r.sendStatus(204)
})

export function withBridge(other:Send):Send{
  return async(channel,body,id)=>{
    if(channel!=='whatsapp')return other(channel,body,id)
    const d=await db.delivery.findUnique({where:{id},include:{wish:{include:{assignment:{include:{person:true}}}}}})
    const a=d?.wish.assignment
    if(!a?.person?.phone || a.person.paused || a.person.owner!==a.owner)return 'manual'
    const link=await db.whatsAppLink.findUnique({where:{owner:a.owner}})
    return link?.seen && link.seen>fresh() && link.recipient===a.person.phone &&
      d && d.wish.selectedAt>=link.created ? 'bridge':'manual'
  }
}

export const bridge=express.Router()
bridge.use(express.json({limit:'4kb'}))
bridge.post('/:action',async(q,r)=>{
  r.set('Cache-Control','no-store')
  const code=q.get('Authorization')?.match(/^Bearer ([a-f0-9]{32})$/)?.[1]
  if(!code)return void r.sendStatus(401)
  const key=digest(code)
  const link=await db.whatsAppLink.findUnique({where:{digest:key}})
  if(!link || link.sender!==q.body?.sender || link.recipient!==q.body?.recipient)return void r.sendStatus(403)
  const {action}=q.params
  if(action==='ack'){
    const {id}=q.body
    if(typeof id!=='string')return void r.sendStatus(400)
    const ok=await db.$transaction(async tx=>{
      const changed=await tx.delivery.updateManyAndReturn({where:{id,channel:'whatsapp',status:'sending',
        wish:{assignment:{owner:link.owner}},next:{gte:link.created}},data:{status:'accepted'}})
      if(!changed.length)return false
      await tx.attempt.update({where:{deliveryId_number:{deliveryId:id,number:changed[0].attempts}},data:{status:'accepted'}})
      return true
    })
    return void r.sendStatus(ok?204:409)
  }
  if(action!=='poll')return void r.sendStatus(404)
  const job=await db.$transaction(async tx=>{
    const now=new Date()
    const alive=await tx.whatsAppLink.updateMany({where:{digest:key},data:{seen:now}})
    if(!alive.count)return null
    const cutoff=new Date(+now-5*60000)
    const pending=await tx.delivery.findFirst({where:{channel:'whatsapp',status:'bridge',next:{gte:link.created>cutoff?link.created:cutoff},
      wish:{selectedAt:{gte:link.created},assignment:{owner:link.owner,active:true,channels:{has:'whatsapp'},
        person:{owner:link.owner,paused:false,phone:link.recipient},occasion:{active:true,confirmed:true}}}},
      orderBy:{next:'asc'},include:{wish:true}})
    if(!pending)return null
    const claimed=await tx.delivery.updateMany({where:{id:pending.id,status:'bridge'},data:{status:'sending',next:now}})
    if(!claimed.count)return null
    await tx.attempt.update({where:{deliveryId_number:{deliveryId:pending.id,number:pending.attempts}},data:{status:'unknown'}})
    return {id:pending.id,phone:link.recipient,body:pending.wish.body}
  })
  r.json({job})
})
