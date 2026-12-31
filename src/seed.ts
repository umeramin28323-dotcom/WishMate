import { db } from './store.ts'
try {
  await db.account.createMany({data:[{id:'demo'}],skipDuplicates:true})
  await db.starterMessage.createMany({skipDuplicates:true,data:[
    {event:'birthday',language:'en',body:'Happy birthday, {{FullName}}!'},
    {event:'birthday',language:'roman-ur',body:'{{FullName}}, salgirah mubarak!'},
    {event:'birthday',language:'ur',body:'{{FullName}}، سالگرہ مبارک!'},
    {event:'eid',language:'en',body:'Wishing you a joyful Eid, {{FullName}}!'},
    {event:'eid',language:'roman-ur',body:'{{FullName}}, Eid mubarak!'},
    {event:'eid',language:'ur',body:'{{FullName}}، عید مبارک!'}
  ]})
  await db.assignment.createMany({skipDuplicates:true,data:[
    {id:'demo-b',owner:'demo',name:'Basit',event:'birthday',minute:0,
      startDate:'2026-12-30',birthDay:1,birthMonth:1,channels:['email','whatsapp']},
    {id:'demo-e',owner:'demo',name:'Sara',event:'eid',minute:420,
      startDate:'2026-12-30',sharedDate:'2027-01-01',occurrence:'fictional-eid',
      confirmed:true,channels:['email','whatsapp']}
  ]})
} finally { await db.$disconnect() }
