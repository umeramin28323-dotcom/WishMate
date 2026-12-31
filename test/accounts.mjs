import assert from 'node:assert/strict'
import {fakeMail,testConnections} from './connections.mjs'
import express from 'express'
import {once} from 'node:events'
import {accounts} from '../src/accounts.ts'
import {db} from '../src/store.ts'

export async function testAccounts(){
  const app=express()
  app.use('/disabled',accounts(undefined))
  app.use('/v1',accounts('test-client',async(token,audience)=>{
    assert.equal(audience,'test-client')
    if (!['alice','bob'].includes(token)) throw Error('invalid')
    return token
  },fakeMail))
  const server=app.listen(0,'127.0.0.1')
  await once(server,'listening')
  try {
    const call=(path,method='GET',token='',body)=>fetch(
      'http://127.0.0.1:'+server.address().port+path,{
        method, headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify(body)
      })
    const login=idToken=>call('/v1/auth/google','POST','',{idToken})
    assert.equal((await call('/disabled/auth/google','POST')).status,503)
    assert.equal((await login('bad')).status,401)
    assert.equal((await call('/v1/me')).status,401)
    const alice=await (await login('alice')).json()
    const bob=await (await login('bob')).json()
    assert.notEqual(alice.account.id,bob.account.id)
    assert.equal(alice.account.zone,'Asia/Karachi')
    assert.equal(await db.starterMessage.count(),6)
    assert.equal(await db.assignment.count({where:{owner:alice.account.id}}),0)
    await (await import('./people.mjs')).testPeople(call,alice.accessToken,bob.accessToken)
    await testConnections(call,alice,bob)
    const update=body=>call('/v1/me','PATCH',alice.accessToken,body)
    for(const body of [{id:bob.account.id},{zone:'invalid'},{theme:'purple'},{language:'bad'}])
      assert.equal((await update(body)).status,400)
    assert.equal((await update({theme:'dark',language:'ur',zone:'UTC'})).status,200)
    const again=await (await login('alice')).json()
    assert.deepEqual(again.account,{id:alice.account.id,theme:'dark',language:'ur',zone:'UTC'})
    assert.deepEqual(await (await call('/v1/me','GET',bob.accessToken)).json(),bob.account)
    assert.equal((await call('/v1/auth/logout','POST',alice.accessToken)).status,204)
    assert.equal((await call('/v1/me','GET',alice.accessToken)).status,401)
    await db.session.updateMany({where:{owner:bob.account.id},data:{expires:new Date(0)}})
    assert.equal((await call('/v1/me','GET',bob.accessToken)).status,401)
    assert.equal((await call('/v1/me','GET',again.accessToken)).status,200)
    console.log('PASS owner isolation, preferences, seed, missing client, invalid login, logout and expiry')
  } finally {server.close()}
}
