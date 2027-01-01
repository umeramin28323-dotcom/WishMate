import {alerts} from './alerts.ts'
import {personalSender,runPersonalTest} from './personal.ts'
import {restoreDevice,shutdownDevices} from './personal-device.ts'
import {bridge,withBridge} from './whatsapp.ts'
import {gmailSender} from './gmail.ts'
import express from 'express'
import { timingSafeEqual, createHmac } from 'node:crypto'
import { db, store } from './store.ts'
import { tick, fake } from './scheduler.ts'
import {accounts} from './accounts.ts'

const production=process.env.NODE_ENV==='production'
const secret=process.env.TICK_SECRET||''
if(secret.length<32)throw Error('TICK_SECRET must contain at least 32 characters')
if(production && process.env.SIM_TIME)throw Error('SIM_TIME must not be set in production')
if(production && !process.env.GOOGLE_CLIENT_ID?.trim())throw Error('GOOGLE_CLIENT_ID is required')
if(process.env.GMAIL_ENABLED==='true' && (!process.env.GOOGLE_CLIENT_SECRET || Buffer.from(process.env.GMAIL_ENCRYPTION_KEY||'','base64').length!==32 || process.env.SIM_TIME))throw Error('Invalid Gmail configuration')
const app=express()
app.disable('x-powered-by')
app.set('trust proxy',1)
app.get('/health/live',(_req,res)=>res.status(200).json({status:'ok'}))
app.get('/health/ready',async(_req,res)=>{
  try{await db.$queryRaw`SELECT 1`;res.status(200).json({status:'ready'})}
  catch{res.status(503).json({status:'unavailable'})}
})
app.use('/device-alerts',alerts)
app.use('/bridge',bridge)
app.use('/v1',accounts(process.env.GOOGLE_CLIENT_ID?.trim()))
app.post('/internal/tick',async(req,res)=>{
  const stamp=req.get('X-Time')||''
  const nonce=req.get('X-Nonce')||''
  const value=req.get('X-Signature')||''
  const signature=/^[a-f0-9]{64}$/i.test(value)?Buffer.from(value,'hex'):Buffer.alloc(0)
  const expected=createHmac('sha256',secret).update(stamp+'.'+nonce).digest()
  if(!/^\d{13}$/.test(stamp)||Math.abs(Date.now()-Number(stamp))>60_000||
     !/^[a-zA-Z0-9-]{16,64}$/.test(nonce)||signature.length!==expected.length||
     !timingSafeEqual(signature,expected))return void res.sendStatus(401)
  try{
    const now=new Date()
    await db.tick.deleteMany({where:{expires:{lt:now}}})
    const result=await db.tick.createMany({skipDuplicates:true,
      data:[{id:nonce,expires:new Date(+now+130_000)}]})
    if(!result.count)return void res.sendStatus(409)
    // A stopped PC must not strand unclaimed drafts or replay uncertain sends.
    const stale={channel:'whatsapp',next:{lt:new Date(+now-300000)}}
    await db.delivery.updateMany({where:{...stale,status:'bridge'},data:{status:'manual'}})
    await db.delivery.updateMany({where:{...stale,status:'sending'},data:{status:'unknown'}})
    const attempted=await tick(store,process.env.SIM_TIME?new Date(process.env.SIM_TIME):now,personalSender(withBridge(process.env.GMAIL_ENABLED==='true'?gmailSender():fake)))
    res.json({attempted:attempted+await runPersonalTest()})
  }catch(error){
    console.error('scheduler tick failed',error instanceof Error?error.name:'unknown')
    res.sendStatus(503)
  }
})
app.use((_req,res)=>res.sendStatus(404))
app.use((error:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{
  console.error('request failed',error instanceof Error?error.name:'unknown')
  res.sendStatus(500)
})
const port=Number(process.env.PORT??3000)
const host=process.env.HOST??(production?'0.0.0.0':'127.0.0.1')
const server=app.listen(port,host)
async function shutdown(){
  server.close(async()=>{await shutdownDevices();await db.$disconnect();process.exit(0)})
  setTimeout(()=>process.exit(1),10_000).unref()
}
process.on('SIGTERM',shutdown)
process.on('SIGINT',shutdown)

server.on('listening',()=>{
  void restoreDevice().catch(()=>console.error('WhatsApp reconnect failed. Check server settings.'))
  const addr=server.address()
  if(addr && typeof addr!=='string'){
    console.log('WishMate listening on '+host+':'+addr.port)
    process.send?.(addr.port)
  }
})
