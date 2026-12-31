import express from 'express'
import {z} from 'zod'
import {DateTime} from 'luxon'
import {db} from './store.ts'
import {configuration} from './device-state.ts'
import {connected,deliverPersonal,forget,launch} from './personal-device.ts'
import type {Send} from './scheduler.ts'
import type {PersonalDevice} from '@prisma/client'

const approval=(id:string,phone:string)=>id+'|'+phone
const owner=(r:express.Response):string=>r.locals.session.owner
const enabled=(r:express.Response)=>configuration()?.owner===owner(r)
const unavailable={state:'disabled'}
const lastAttempt=new Map<string,number>()

async function status(r:express.Response){
  if(!enabled(r))return unavailable
  const d=await db.personalDevice.findUnique({where:{owner:owner(r)}})
  if(!d)return {state:'unlinked'}
  const approved=d.approved.map(v=>v.split('|')[0])
  const people=await db.person.findMany({where:{owner:d.owner,id:{in:approved},paused:false},select:{id:true,phone:true}})
  return {state:!d.linkedAt?'pairing':connected(d)?'connected':'offline',
    phone:d.phone,linked:!!d.linkedAt,automatic:!!d.enabledAt,testPhone:d.testPhone,testStatus:d.testStatus,
    approved:people.filter(p=>p.phone && d.approved.includes(approval(p.id,p.phone))).map(p=>p.id)}
}
export function personalRoutes(start=launch){
  const router=express.Router()
  router.get('/personal',async(_,r)=>{r.json(await status(r))})
  router.post('/personal/test',async(q,r)=>{
    if(!enabled(r))return void r.sendStatus(403)
    const input=z.object({phone:z.string().regex(/^\+[1-9]\d{7,14}$/)}).strict().safeParse(q.body)
    if(!input.success)return void r.sendStatus(400)
    const d=await db.personalDevice.findUnique({where:{owner:owner(r)}})
    if(!d?.linkedAt || !connected(d) || d.phone===input.data.phone)
      return void r.status(409).json({error:'Check the connection and receiving number.'})
    const result=await db.personalDevice.updateMany({where:{id:d.id,testStatus:null},
      data:{testPhone:input.data.phone,testAt:new Date(),testStatus:'queued'}})
    if(!result.count)return void r.status(409).json({error:'Test already requested. Refresh status.'})
    r.status(202).json(await status(r))
  })
  router.delete('/personal/test',async(_,r)=>{
    if(!enabled(r))return void r.sendStatus(403)
    await db.personalDevice.updateMany({where:{owner:owner(r),testStatus:'queued'},
      data:{testStatus:null,testPhone:null,testAt:null}})
    r.json(await status(r))
  })
  router.post('/personal',async(q,r)=>{
    if(!enabled(r))return void r.sendStatus(403)
    const parsed=z.object({phone:z.string().regex(/^\+[1-9]\d{7,14}$/)}).strict().safeParse(q.body)
    if(!parsed.success)return void r.status(400).json({error:'Check the secondary phone number.'})
    const id=owner(r)
    if(Date.now()-(lastAttempt.get(id)??0)<60000)return void r.status(429).json({error:'Wait one minute before requesting another code.'})
    const d=await db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT "id" FROM "Account" WHERE "id" = ${id} FOR UPDATE`
      if(await tx.whatsAppLink.findUnique({where:{owner:id}}) || await tx.personalDevice.findUnique({where:{owner:id}}))return null
      return tx.personalDevice.create({data:{owner:id,phone:parsed.data.phone}})
    })
    if(!d)return void r.status(409).json({error:'Disconnect the existing WhatsApp link before pairing.'})
    lastAttempt.set(id,Date.now())
    try{
      const code=await start(d,true)
      if(!code)throw Error('No pairing code')
      r.json({state:'pairing',phone:d.phone,code})
    }catch{
      await forget(d)
      r.status(503).json({error:'WhatsApp did not issue a code. Check the number and retry later.'})
    }
  })
  router.patch('/personal',async(q,r)=>{
    if(!enabled(r))return void r.sendStatus(403)
    const parsed=z.object({approved:z.array(z.string().uuid()).max(500)}).strict().safeParse(q.body)
    if(!parsed.success)return void r.sendStatus(400)
    const id=owner(r)
    const d=await db.personalDevice.findUnique({where:{owner:id}})
    if(!d?.linkedAt)return void r.status(409).json({error:'Link your WhatsApp number first.'})
    const ids=parsed.data.approved
    if(ids.length && !connected(d))return void r.status(409).json({error:'Wait for WhatsApp to reconnect before enabling.'})
    const people=await db.person.findMany({where:{id:{in:ids},owner:id,paused:false,
      assignments:{some:{owner:id,event:'birthday',active:true,channels:{has:'whatsapp'},occasion:{active:true,confirmed:true}}}}})
    if(people.length!==ids.length || people.some(p=>!p.phone || p.phone===d.phone))
      return void r.status(400).json({error:'Select active contacts with WhatsApp birthday assignments.'})
    await db.personalDevice.update({where:{id:d.id},data:{
      approved:people.map(p=>approval(p.id,p.phone!)),enabledAt:ids.length?new Date():null}})
    r.json(await status(r))
  })
  router.delete('/personal',async(_,r)=>{
    const d=await db.personalDevice.findUnique({where:{owner:owner(r)}})
    if(d)await forget(d)
    r.json(await status(r))
  })
  return router
}

export async function runPersonalTest(send=deliverPersonal){
  const config=configuration()
  if(!config)return 0
  const d=await db.personalDevice.findUnique({where:{owner:config.owner}})
  if(!d?.linkedAt || d.testStatus!=='queued' || !d.testPhone || !d.testAt)return 0
  const where={id:d.id,testStatus:'queued',testPhone:d.testPhone,testAt:d.testAt}
  if(Date.now()-d.testAt.getTime()>900000){
    await db.personalDevice.updateMany({where,data:{testStatus:null,testAt:null,testPhone:null}})
    return 0
  }
  if(!connected(d)){
    await launch(d).catch(()=>{})
    return 0
  }
  // Reserve before I/O. Never replay if the process exits after submitting.
  const claim=await db.personalDevice.updateMany({where,data:{testStatus:'unknown'}})
  if(!claim.count)return 0
  const result=await send(d,d.testPhone,'WishMate test - scheduled from the server.').catch(()=>'unknown')
  await db.personalDevice.updateMany({where:{id:d.id,testStatus:'unknown'},
    data:{testStatus:result==='temporary'?'queued':result}})
  return 1
}

// A thrown error after the send begins is ambiguous. The scheduler records
// unknown and does not resend. Only an offline socket is safe to retry.
export function personalSender(other:Send,send=deliverPersonal):Send{
  return async(channel,body,id)=>{
    const config=configuration()
    if(channel!=='whatsapp' || !config)return other(channel,body,id)
    const delivery=await db.delivery.findUnique({where:{id},
      include:{wish:{include:{assignment:{include:{person:true,occasion:true}}}}}})
    const a=delivery?.wish.assignment
    if(!a || a.owner!==config.owner)return other(channel,body,id)
    const d:PersonalDevice|null=await db.personalDevice.findUnique({where:{owner:a.owner}})
    if(!d)return other(channel,body,id)
    const p=a.person
    if(!d.linkedAt || !d.enabledAt || !delivery || delivery.status!=='unknown' ||
      delivery.channel!==channel || delivery.wish.body!==body || a.event!=='birthday' ||
      !a.active || !a.channels.includes(channel) || !a.occasion?.active || !a.occasion.confirmed ||
      a.occasion.owner!==a.owner || !p?.phone || p.owner!==a.owner || p.paused ||
      p.phone===d.phone || !d.approved.includes(approval(p.id,p.phone)))return 'manual'
    const due=DateTime.fromISO(delivery.wish.localDate,{zone:p.zone}).set({hour:Math.floor(a.minute/60),minute:a.minute%60})
    if(!due.isValid || +due<+d.enabledAt || +due>Date.now())return 'manual'
    return send(d,p.phone,body)
  }
}
