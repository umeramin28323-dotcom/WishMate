import {DateTime} from 'luxon'
import type {Assignment, Person, Occasion} from '@prisma/client'

export const clock=()=>DateTime.fromMillis(process.env.SIM_TIME ? Date.parse(process.env.SIM_TIME) : Date.now())
export const groups=['0-4','5-9','10-19','20-34','35-49','50+','unknown'] as const
export function annualDate(year:number,month:number,day:number,march=false) {
  if(!month || !day) return null
  const d=DateTime.utc(year,month,day)
  if(month===2 && day===29 && !d.isValid) return year+(march?'-03-01':'-02-28')
  return d.toISODate()
}
export function ageAt(p:Pick<Person,'birthDay'|'birthMonth'|'birthYear'|'ageGroup'|'leapMarch'>,date:string){
  if(!p.birthYear || !p.birthDay || !p.birthMonth) return {age:null,group:p.ageGroup??'unknown'}
  const year=Number(date.slice(0,4))
  const age=year-p.birthYear-Number(date<annualDate(year,p.birthMonth,p.birthDay,p.leapMarch)!)
  return {age,group:groups[[5,10,20,35,50,Infinity].findIndex(n=>age<n)]}
}

export function resolve(a:Assignment & {person:Person|null,occasion:Occasion|null}):Assignment {
  const {person:p,occasion:e,...row}=a
  if(!p || !e) return row
  const date=a.personalDate??e.date
  return {...row,active:a.active && e.active && !p.paused,name:p.name,zone:p.zone,
    birthMonth:p.birthMonth,birthDay:p.birthDay,leapMarch:p.leapMarch,
    sharedDate:date,confirmed:e.confirmed,occurrence:e.occurrence}
}

export function calendar(a:Assignment,year:number){
  if(a.event==='birthday') return annualDate(year,a.birthMonth!,a.birthDay!,a.leapMarch)
  if(!a.confirmed || !a.sharedDate || !a.occurrence) return null
  if(!a.annual) return a.sharedDate
  const [,month,day]=a.sharedDate.split('-').map(Number)
  const date=annualDate(year,month,day,a.leapMarch)
  return date && date>=a.sharedDate ? date:null
}
export function nextDue(a:Assignment,now=clock()){
  if(!a.active) return null
  const here=now.setZone(a.zone)
  const year=Math.max(here.year,Number(a.sharedDate?.slice(0,4)??0))
  for(const y of [year,year+1]){
    const date=calendar(a,y)
    if(!date || date<a.startDate) continue
    const due=DateTime.fromISO(date,{zone:a.zone}).set({hour:Math.floor(a.minute/60),minute:a.minute%60})
    if(due>=here) return due.toUTC().toISO()
  }
  return null
}
