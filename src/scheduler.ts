import {calendar} from './dates.ts'
import type { Assignment, Delivery, Wish } from '@prisma/client'

export type Store = {
  people(): Promise<Assignment[]>
  prepare(w: Pick<Wish,'id'|'assignmentId'|'body'|'localDate'>, d: Delivery): Promise<string|null>
  claim(id: string, now: Date, overdue: boolean): Promise<number>
  finish(id: string, status: string, next: Date, outcome:string): Promise<void>
}
export type Send = (channel: string, body: string, key: string) =>
  Promise<'accepted' | 'temporary' | 'manual' | 'bridge' | 'failed'>

export type Provider = (body:string,idempotencyKey:string)=>ReturnType<Send>
export function adapters(email:Provider,whatsapp:Provider):Send{
  return async(channel,body,key)=>{
    if(channel==='email') return email(body,key)
    if(channel==='whatsapp') return whatsapp(body,key)
    return 'failed'
  }
}
export const fake=adapters(async()=>'accepted',async()=>'manual')

function local(now: Date, zone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, year:'numeric', month:'2-digit', day:'2-digit',
    hourCycle:'h23', hour:'2-digit', minute:'2-digit'
  }).formatToParts(now)
  const value = (name:string) => parts.find(p => p.type === name)!.value
  return {date:[value('year'), value('month'), value('day')].join('-'),
    minute:Number(value('hour'))*60 + Number(value('minute'))}
}

export function occurrence(p:Assignment, today:string, minute:number) {
  const birthday = p.event === 'birthday'
  const year=Number(today.slice(0,4))
  let date=calendar(p,year)
  const recurring=birthday || p.annual
  if(recurring && date && date>today) date=calendar(p,year-1)
  if(!date) return
  const key=recurring ? date.slice(0,4) : p.occurrence
  if (date < p.startDate || date > today || (date === today && minute < p.minute)) return
  const id = JSON.stringify([p.owner,p.id,p.event,key])
  const body = birthday ? 'Happy birthday, '+p.name+'!' : p.event.startsWith('eid') ? 'Eid Mubarak, '+p.name+'!' : 'Best wishes, '+p.name+'!'
  return {id, assignmentId:p.id, body, localDate:date}
}

export async function tick(store:Store, now:Date, send:Send = fake) {
  let attempted = 0
  for (const p of await store.people()) {
    if (!p.active) continue
    const {date,minute} = local(now,p.zone)
    const wish = occurrence(p,date,minute)
    if (!wish) continue
    for (const channel of p.channels) {
      const id = JSON.stringify([wish.id,channel])
      const body = await store.prepare(wish,{id,wishId:wish.id,channel,
        status:'queued',attempts:0,next:now})
      if (body===null) break
      const count = await store.claim(id,now,wish.localDate < date)
      if (!count) continue
      attempted++
      let status:string
      try { status = await send(channel,body,id) }
      catch { status = 'unknown' }
      const outcome=status
      const retry = status === 'temporary' && count < 3
      if (status === 'temporary') status = retry ? 'queued' : 'failed'
      await store.finish(id,status,new Date(+now + (retry ? count*300000 : 0)),outcome)
    }
  }
  return attempted
}

