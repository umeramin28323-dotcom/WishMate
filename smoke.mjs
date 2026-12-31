import {createHmac,randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
const url='http://127.0.0.1:3000/internal/tick'
function signed(){
  const time=String(Date.now()), nonce=randomUUID()
  const signature=createHmac('sha256',process.env.TICK_SECRET).update(time+'.'+nonce).digest('hex')
  return ()=>fetch(url,{method:'POST',headers:{'X-Time':time,'X-Nonce':nonce,'X-Signature':signature}})
}
assert.equal((await fetch(url,{method:'POST'})).status,401)
const request=signed()
const results=await Promise.all([request(),signed()()])
let attempts=0
for(const result of results){
  assert.equal(result.status,200)
  attempts+=(await result.json()).attempted
}
assert.equal((await request()).status,409)
assert.equal(attempts,Number(process.argv[2] ?? 4))
console.log('Verified authentication, replay rejection and concurrent ticks')
