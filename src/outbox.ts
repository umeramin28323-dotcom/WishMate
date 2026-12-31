import express from 'express'
import type {Prisma} from '@prisma/client'
import {z} from 'zod'
import {db} from './store.ts'

export const outbox=express.Router()

// A draft opened on another device or before a restart needs a decision first.
async function snapshot(tx:Prisma.TransactionClient,owner:string){
  const where:Prisma.DeliveryWhereInput={
    channel:'whatsapp',status:{in:['draft_open','manual']},
    wish:{issue:null,assignment:{owner,active:true,channels:{has:'whatsapp'},
      person:{owner,paused:false,phone:{not:null}},
      occasion:{owner,active:true,confirmed:true}}}
  }
  const count=await tx.delivery.count({where})
  const first=await tx.delivery.findFirst({where,
    orderBy:[{status:'asc'},{next:'asc'},{id:'asc'}],
    select:{id:true,status:true,wish:{select:{body:true,localDate:true,assignment:{
      select:{person:{select:{name:true,phone:true}},occasion:{select:{name:true}}}
    }}}}})
  if(!first)return {count:0,item:null}
  const {person,occasion}=first.wish.assignment
  return {count,item:{id:first.id,status:first.status,name:person!.name,phone:person!.phone!,
    occasion:occasion!.name,date:first.wish.localDate,body:first.wish.body}}
}

outbox.get('/whatsapp/queue',async(_,r)=>{
  const owner:string=r.locals.session.owner
  r.json(await db.$transaction(tx=>snapshot(tx,owner),{isolationLevel:'RepeatableRead'}))
})

const command=z.object({
  id:z.string().min(1).max(1500),phone:z.string().min(1).max(24),
  action:z.enum(['open','sent','skipped','return'])
}).strict()

outbox.post('/whatsapp/queue',async(q,r)=>{
  const parsed=command.safeParse(q.body)
  if(!parsed.success)return void r.sendStatus(400)
  const {action,id,phone}=parsed.data
  const owner:string=r.locals.session.owner
  const result=await db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT "id" FROM "Account" WHERE "id" = ${owner} FOR UPDATE`
    const {item}=await snapshot(tx,owner)
    if(!item || item.id!==id || item.phone!==phone)return null
    if((action==='open' || action==='skipped') !== (item.status==='manual'))return null
    const status={open:'draft_open',sent:'user_sent',skipped:'skipped',return:'manual'}[action]
    const updated=await tx.delivery.updateMany({where:{id,status:item.status,
      wish:{assignment:{owner,person:{owner,paused:false,phone}}}},data:{status}})
    if(!updated.count)return null
    return snapshot(tx,owner)
  })
  if(!result)return void r.sendStatus(409)
  r.json(result)
})
