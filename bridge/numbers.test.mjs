import assert from 'node:assert/strict'
import {normalize,askNumber} from './numbers.mjs'
for (const input of ['03001234567','+92 300 1234567','00923001234567','923001234567']) assert.equal(normalize(input),'+923001234567')
for (const input of ['+92','+923002','', '03']) assert.equal(normalize(input),null)
const answers=['+92','03001234567','03011234567']
assert.equal(await askNumber({question:async()=>answers.shift()},'Recipient','+923001234567'),'+923011234567')
console.log('Number and retry checks passed')

import {dispatch} from './send.mjs'
const sender='+12025550101',recipient='+12025550102'
const job={phone:recipient,body:'Mock only'}
let sends=0
const client={info:{wid:{user:sender.slice(1)}},
  getNumberId:async()=>({_serialized:'123@lid'}),
  getContactLidAndPhone:async([pn])=>[{pn,lid:'123@lid'}],
  sendMessage:async()=>{sends++;return {id:{fromMe:true}}}}
await dispatch(client,sender,recipient,job,()=>{})
for(const mapping of [{pn:'wrong@c.us',lid:'123@lid'},{pn:recipient.slice(1)+'@c.us',lid:'456@lid'}]){
  client.getContactLidAndPhone=async()=>[mapping]
  await assert.rejects(dispatch(client,sender,recipient,job,()=>{}),/mismatch/)
}
assert.equal(sends,1)
console.log('Linked ID mapping checks passed')
