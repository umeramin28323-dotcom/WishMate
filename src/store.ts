import {PrismaClient} from '@prisma/client'
import {resolve} from './dates.ts'
import {selectMessage} from './messages.ts'
import type {Store} from './scheduler.ts'

export const db=new PrismaClient()
export const store:Store={
  people:async()=> (await db.assignment.findMany({where:{active:true},include:{person:true,occasion:true}})).map(resolve),
  async prepare(w,d){
    const existing=await db.wish.findUnique({where:{id:w.id}})
    if(!existing || existing.issue){
      const a=await db.assignment.findUniqueOrThrow({where:{id:w.assignmentId}})
      const pick=a.personId ? await selectMessage(db,a.owner,a.id,w.localDate) : null
      const data=pick ? {body:pick.body,sourceText:pick.sourceText,templateId:pick.templateId,
        revision:pick.revision,issue:null} : {body:a.personId?'':w.body,issue:a.personId?'needs_message':null}
      // The first successful selection wins across concurrent ticks and both channels.
      await db.wish.createMany({data:[{...w,...data}],skipDuplicates:true})
      if(pick) await db.wish.updateMany({where:{id:w.id,issue:'needs_message'},
        data:{...data,selectedAt:new Date(),localDate:w.localDate}})
    }
    const wish=existing && !existing.issue ? existing : await db.wish.findUniqueOrThrow({where:{id:w.id}})
    if(wish.issue) return null
    await db.delivery.createMany({data:[d],skipDuplicates:true})
    return wish.body
  },
  async claim(id,now,overdue){
    return db.$transaction(async tx=>{
      const rows=await tx.delivery.updateManyAndReturn({
        where:{id,status:'queued',next:{lte:now},wish:{assignment:{active:true,
          OR:[{personId:null},{person:{paused:false},occasion:{active:true,confirmed:true}}]}}},
        data:overdue?{status:'approval'}:{status:'unknown',attempts:{increment:1}}
      })
      if(overdue || !rows.length) return 0
      const number=rows[0].attempts
      await tx.attempt.create({data:{deliveryId:id,number,started:now,status:'unknown'}})
      return number
    })
  },
  async finish(id,status,next,outcome){
    await db.$transaction(async tx=>{
      const delivery=await tx.delivery.update({where:{id},data:{status,next}})
      await tx.attempt.update({where:{deliveryId_number:{deliveryId:id,number:delivery.attempts}},
        data:{status:outcome}})
    })
  }
}
