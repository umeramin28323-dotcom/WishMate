import {randomInt} from 'node:crypto'
import type {Person,Relationship,Template,Wish,Prisma} from '@prisma/client'
import {ageAt} from './dates.ts'

type Contact=Person & {relationship:Relationship}
type History=Pick<Wish,'sourceText'|'body'>[]
const placeholder=/\{\{(FullName|Nickname|Age|Relationship|SenderName)\}\}/g
export const validBody=(body:string)=>!/[{}]/.test(body.replace(placeholder,''))

export function choose(templates:Template[],p:Contact,eventId:string,date:string,sender:string|null,history:History){
  const {age,group}=ageAt(p,date)
  const address=p.address==='auto'?p.relationship.address:p.address
  const values:Record<string,string|null>={
    FullName:p.name,Nickname:p.nickname||p.name,Age:age===null?null:String(age),
    Relationship:p.relationship.name,SenderName:sender
  }
  const choices=templates.flatMap(t=>{
    if(!t.active || t.owner!==p.owner || t.eventId!==eventId || t.language!==p.language ||
      (t.personId && t.personId!==p.id) || (t.relationshipId && t.relationshipId!==p.relationshipId) ||
      (t.tone!=='all' && t.tone!==p.tone) || (t.address!=='all' && t.address!==address) ||
      (t.gender!=='all' && (p.gender==='unknown' || t.gender!==p.gender)) ||
      (t.ageGroup!=='all' && (group==='unknown' || t.ageGroup!==group))) return []
    const gender=t.gender!=='all',ageSpecific=t.ageGroup!=='all'
    if(!t.personId && !t.relationshipId && gender!==ageSpecific) return []
    const rank=t.personId?0:t.relationshipId?(gender?1:3)+(ageSpecific?0:1):gender?5:6
    const body=t.body.replace(placeholder,(original,key)=>values[key]??original)
    if(!body.trim() || /[{}]/.test(body)) return []
    return [{templateId:t.id,revision:t.revision,body,sourceText:t.body,rank}]
  })
  if(!choices.length) return null
  const best=Math.min(...choices.map(c=>c.rank))
  const pool=[...new Map(choices.filter(c=>c.rank===best).map(c=>[c.body,c])).values()]
  const used=new Set<string>()
  for(const prev of history){
    const choice=pool.find(c=>c.sourceText===prev.sourceText || c.body===prev.body)
    if(choice) used.add(choice.sourceText)
    if(used.size===pool.length) used.clear()
  }
  const unused=pool.filter(c=>!used.has(c.sourceText))
  const last=history.at(-1)
  const fresh=unused.filter(c=>c.sourceText!==last?.sourceText && c.body!==last?.body)
  const candidates=fresh.length?fresh:unused
  return candidates[randomInt(candidates.length)]
}

export async function selectMessage(tx:Prisma.TransactionClient,owner:string,assignmentId:string,date:string,draft?:Template){
  const a=await tx.assignment.findUniqueOrThrow({where:{owner,id:assignmentId},
    include:{account:{select:{senderName:true}},person:{include:{relationship:true}}}})
  if(!a.person || !a.eventId) return null
  const templates=draft?[draft]:await tx.template.findMany({where:{owner,eventId:a.eventId,
    active:true,language:a.person.language}})
  const history=await tx.wish.findMany({where:{assignmentId,issue:null},
    orderBy:[{selectedAt:'asc'},{localDate:'asc'}],select:{body:true,sourceText:true}})
  return choose(templates,a.person,a.eventId,date,a.account.senderName,history)
}
