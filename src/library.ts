import type {PrismaClient} from '@prisma/client'
import {createHash} from 'node:crypto'

const library:Record<string,string[][]>={
  birthday:[
    ['Happy birthday, {{Nickname}}!','Salgirah mubarak, {{Nickname}}!','{{Nickname}}، سالگرہ مبارک!'],
    ['Wishing you a wonderful year ahead, {{FullName}}. Happy birthday!','{{FullName}}, salgirah mubarak! Har din khushiyon se bhara ho.','{{FullName}}، سالگرہ مبارک! آنے والا سال خوشیوں سے بھرپور ہو۔']
  ],
  anniversary:[
    ['Happy anniversary, {{FullName}}!','{{FullName}}, shaadi ki salgirah mubarak!','{{FullName}}، شادی کی سالگرہ مبارک!'],
    ['Wishing you both many happy years together.','Dono ka saath hamesha khushiyon se bhara rahe.','دونوں کا ساتھ ہمیشہ خوشیوں سے بھرا رہے۔']
  ],
  'new-year':[
    ['Happy New Year, {{Nickname}}!','{{Nickname}}, naya saal mubarak!','{{Nickname}}، نیا سال مبارک!'],
    ['May the new year bring peace and joy.','Naya saal sukoon aur khushiyan laaye.','نیا سال سکون اور خوشیاں لائے۔']
  ],
  eid:[
    ['Eid Mubarak, {{Nickname}}!','{{Nickname}}, Eid mubarak!','{{Nickname}}، عید مبارک!'],
    ['Wishing the whole family a joyful Eid!','Pooray ghar ko dil se Eid mubarak!','تمام گھر والوں کو دل سے عید مبارک!']
  ],
  ramadan:[
    ['Ramadan Mubarak, {{FullName}}!','{{FullName}}, Ramzan mubarak!','{{FullName}}، رمضان مبارک!'],
    ['May this Ramadan bring peace and blessings.','Yeh Ramzan sukoon aur barkat laaye.','یہ رمضان سکون اور برکت لائے۔']
  ]
}

export async function seedTemplates(db:PrismaClient,owner:string){
  const events=await db.occasion.findMany({where:{owner}})
  const data=events.flatMap(e=>(library[e.kind.startsWith('eid-')?'eid':e.kind]??[]).flatMap((row,i)=>
    row.map((body,j)=>({
      id:createHash('sha256').update(e.id+'/'+i+'/'+j).digest('hex'),owner,eventId:e.id,
      language:['en','roman-ur','ur'][j],body,gender:'all',ageGroup:'all',address:'all',tone:'all',active:true
    }))))
  await db.template.createMany({data,skipDuplicates:true})
}
