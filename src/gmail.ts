import express from 'express'
import {OAuth2Client} from 'google-auth-library'
import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto'
import {z} from 'zod'
import {db} from './store.ts'
import type {Send} from './scheduler.ts'

const scope='https://www.googleapis.com/auth/gmail.send'
const profile={email:true,automatic:true,reconnect:true,connectedAt:true}
const owner=(r:express.Response):string=>r.locals.session.owner
function key(){return Buffer.from(process.env.GMAIL_ENCRYPTION_KEY||'','base64')}
function available(){
  return !!(process.env.GMAIL_ENABLED==='true' && !process.env.SIM_TIME &&
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && key().length===32)
}
export function seal(value:string,id:string){
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key(),iv)
  cipher.setAAD(Buffer.from(id))
  const data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()])
  return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64')
}
export function unseal(value:string,id:string){
  const raw=Buffer.from(value,'base64')
  const cipher=createDecipheriv('aes-256-gcm',key(),raw.subarray(0,12))
  cipher.setAuthTag(raw.subarray(12,28))
  cipher.setAAD(Buffer.from(id))
  return Buffer.concat([cipher.update(raw.subarray(28)),cipher.final()]).toString('utf8')
}
function client(){
  return new OAuth2Client(process.env.GOOGLE_CLIENT_ID,process.env.GOOGLE_CLIENT_SECRET,'')
}
export function encodeMail(from:string,to:string,body:string){
  const address=z.string().email()
  const text=Buffer.from(body,'utf8').toString('base64').match(/.{1,76}/g)?.join('\r\n')||''
  return Buffer.from(['From: '+address.parse(from),'To: '+address.parse(to),
    'Subject: A wish for you','MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64','',text].join('\r\n')).toString('base64url')
}
export type MailProvider={
  exchange:(code:string)=>Promise<{email:string,refresh:string}>
  send:(token:string,raw:string)=>Promise<number>
  revoke:(token:string)=>Promise<unknown>
}
const google:MailProvider={
  async exchange(code){
    const oauth=client()
    const {tokens}=await oauth.getToken({code,redirect_uri:''})
    if(!tokens.id_token || !tokens.refresh_token || !tokens.scope?.split(' ').includes(scope))throw Error('Missing grant')
    const ticket=await oauth.verifyIdToken({idToken:tokens.id_token,audience:process.env.GOOGLE_CLIENT_ID})
    const claims=ticket.getPayload()
    if(!claims?.email_verified)throw Error('Unverified sender')
    return {email:z.string().email().parse(claims.email),refresh:tokens.refresh_token}
  },
  async send(refresh_token,raw){
    const oauth=client()
    oauth.setCredentials({refresh_token})
    let token
    try{token=(await oauth.getAccessToken()).token}
    catch(e){return (e as any)?.response?.data?.error==='invalid_grant'?401:429}
    if(!token)return 401
    // Never automatically replay a POST after an ambiguous transport error.
    const response=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{
      method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({raw}),signal:AbortSignal.timeout(15000),redirect:'error'
    })
    return response.status
  },
  revoke:token=>client().revokeToken(token)
}
async function deliver(id:string,to:string|undefined,body:string,provider:MailProvider){
  const link=await db.gmail.findUnique({where:{owner:id}})
  if(!link || link.reconnect || (to && !link.automatic))return 'failed'
  const code=await provider.send(unseal(link.credential,id),encodeMail(link.email,to||link.email,body))
  if(code===401 || code===403)await db.gmail.updateMany({where:{owner:id,credential:link.credential},data:{reconnect:true,automatic:false}})
  if(code===429)return 'temporary'
  if(code>=500 || code===408)throw Error('Unknown send outcome')
  return code>=200 && code<300?'accepted':'failed'
}
export function gmailSender(provider=google):Send{
  return async(channel,body,id)=>{
    if(channel==='whatsapp')return 'manual'
    if(!available())return 'failed'
    const d=await db.delivery.findUniqueOrThrow({where:{id},include:{wish:{include:{assignment:{include:{person:true}}}}}})
    const a=d.wish.assignment
    if(d.channel!=='email'||!a.active||!a.person?.email||a.person.paused||a.person.owner!==a.owner)return 'failed'
    return deliver(a.owner,a.person.email,body,provider)
  }
}
export function gmailRoutes(provider=google){
  const router=express.Router()
  router.get('/gmail',async(_,r)=>{
    r.json({enabled:available(),link:await db.gmail.findUnique({where:{owner:owner(r)},select:profile})})
  })
  router.post('/gmail/connect',async(q,r)=>{
    if(!available())return void r.sendStatus(503)
    const code=z.string().min(1).max(4096).parse(q.body?.code)
    const id=owner(r)
    if(await db.gmail.findUnique({where:{owner:id}}))return void r.sendStatus(409)
    const grant=await provider.exchange(code).catch(()=>null)
    if(!grant)return void r.sendStatus(400)
    r.json(await db.gmail.create({data:{owner:id,email:grant.email,credential:seal(grant.refresh,id)},select:profile}))
  })
  router.patch('/gmail',async(q,r)=>{
    const automatic=z.boolean().parse(q.body?.automatic)
    if(automatic&&!available())return void r.sendStatus(503)
    r.json(await db.gmail.update({where:{owner:owner(r),reconnect:false},data:{automatic},select:profile}))
  })
  router.post('/gmail/test',async(_,r)=>{
    if(!available())return void r.sendStatus(503)
    const status=await deliver(owner(r),undefined,'Your WishMate Gmail connection is working.',provider).catch(()=>'unknown')
    r.json({status})
  })
  router.delete('/gmail',async(_,r)=>{
    const id=owner(r)
    const old=await db.gmail.delete({where:{owner:id}})
    let revoked=false
    try{await provider.revoke(unseal(old.credential,id));revoked=true}catch{}
    r.json({revoked})
  })
  return router
}
