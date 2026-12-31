import express from 'express'
import {DateTime} from 'luxon'
import type {Prisma} from '@prisma/client'
import {z} from 'zod'
import {clock,nextDue,resolve} from './dates.ts'
import {selectMessage} from './messages.ts'
import {occurrence} from './scheduler.ts'
import {db} from './store.ts'

export const plans=express.Router()
const reserved=['wa_review','wa_planned']
const owned=(owner:string)=>({channel:'whatsapp',status:{in:reserved},wish:{assignment:{owner}}})

async function available(tx:Prisma.TransactionClient,owner:string,now:ReturnType<typeof clock>,id?:string){
  const rows=await tx.assignment.findMany({where:{owner,id,active:true,channels:{has:'whatsapp'},
    person:{owner,paused:false,phone:{not:null}},occasion:{owner,active:true,confirmed:true}},
    include:{person:true,occasion:true}})
  const candidates=rows.flatMap(row=>{
    const a=resolve(row)
    const next=nextDue(a,now)
    if(!next)return []
    const due=DateTime.fromISO(next).setZone(a.zone)
    if(due<=now || due>now.plus({hours:336}))return []
    const wish=occurrence(a,due.toISODate()!,a.minute)
    if(!wish)return []
    return [{id:JSON.stringify([wish.id,'whatsapp']),assignmentId:a.id,next,
      phone:row.person!.phone!,name:row.person!.name,event:row.occasion!.name,status:'available',wish}]
  })
  const taken=await tx.delivery.findMany({where:{id:{in:candidates.map(c=>c.id)}},select:{id:true}})
  const blocked=new Set(taken.map(d=>d.id))
  return candidates.filter(c=>!blocked.has(c.id))
}

plans.get('/whatsapp/plans',async(_,r)=>{
  const owner:string=r.locals.session.owner
  const now=clock()
  const result=await db.$transaction(async tx=>{
    const pending=await tx.delivery.findMany({where:{...owned(owner),
      OR:[{status:'wa_review'},{next:{gte:now.toJSDate()}}]},
      include:{wish:{include:{assignment:{include:{person:true,occasion:true}}}}}})
    const saved=pending.map(d=>{
      const a=d.wish.assignment
      return {id:d.id,assignmentId:a.id,status:d.status,next:d.next.toISOString(),
        name:a.person?.name??a.name,phone:a.person?.phone??'',event:a.occasion?.name??a.event,body:d.wish.body}
    })
    const upcoming=(await available(tx,owner,now)).map(({wish,...item})=>item)
    return [...saved,...upcoming].sort((a,b)=>a.next.localeCompare(b.next))
  },{isolationLevel:'RepeatableRead'})
  r.json(result)
})

const request=z.discriminatedUnion('action',[
  z.object({action:z.literal('open'),assignmentId:z.string().min(1),next:z.string().datetime(),phone:z.string().min(1)}).strict(),
  z.object({action:z.literal('confirm'),id:z.string().min(1)}).strict(),
  z.object({action:z.literal('release'),id:z.string().min(1)}).strict()
])

plans.post('/whatsapp/plans',async(q,r)=>{
  const owner:string=r.locals.session.owner
  const parsed=request.safeParse(q.body)
  if(!parsed.success)return void r.sendStatus(400)
  const cmd=parsed.data
  const result=await db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT "id" FROM "Account" WHERE "id" = ${owner} FOR UPDATE`
    const now=clock()
    if(cmd.action!=='open'){
      const d=await tx.delivery.findFirst({where:{...owned(owner),id:cmd.id}})
      if(!d)return null
      if(cmd.action==='confirm'){
        if(d.status!=='wa_review')return null
        await tx.delivery.update({where:{id:d.id},data:{status:'wa_planned'}})
      }else if(d.next<=now.toJSDate()){
        await tx.delivery.update({where:{id:d.id},data:{status:'manual'}})
      }else{
        await tx.delivery.delete({where:{id:d.id}})
        await tx.wish.deleteMany({where:{id:d.wishId,deliveries:{none:{}}}})
      }
      return {ok:true}
    }
    const [item]=await available(tx,owner,now,cmd.assignmentId)
    if(!item || item.next!==cmd.next || item.phone!==cmd.phone)return null
    const {wish}=item
    let saved=await tx.wish.findUnique({where:{id:wish.id}})
    if(!saved || saved.issue){
      const pick=await selectMessage(tx,owner,item.assignmentId,wish.localDate)
      if(!pick)return {issue:'needs_message'}
      const data={...wish,body:pick.body,sourceText:pick.sourceText,templateId:pick.templateId,
        revision:pick.revision,issue:null}
      await tx.wish.createMany({data:[data],skipDuplicates:true})
      await tx.wish.updateMany({where:{id:wish.id,issue:'needs_message'},data})
      saved=await tx.wish.findUniqueOrThrow({where:{id:wish.id}})
    }
    const created=await tx.delivery.createMany({data:[{id:item.id,wishId:wish.id,
      channel:'whatsapp',status:'wa_review',attempts:0,next:new Date(item.next)}],skipDuplicates:true})
    if(!created.count)return null
    return {phone:item.phone,body:saved.body}
  })
  if(!result)return void r.sendStatus(409)
  r.status('issue' in result?422:200).json(result)
})
