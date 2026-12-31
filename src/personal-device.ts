import makeWASocket,{DisconnectReason,jidDecode,type WASocket} from '@whiskeysockets/baileys'
import {pino} from 'pino'
import {db} from './store.ts'
import {configuration,deviceState} from './device-state.ts'
import type {PersonalDevice} from '@prisma/client'

type DeviceSocket=Pick<WASocket,'ev'|'user'|'status'|'connect'|'destroy'|'logout'|'requestPairingCode'|'sendMessage'>
type Factory=(options:Parameters<typeof makeWASocket>[0])=>DeviceSocket
const active=new Map<string,{socket:DeviceSocket,flush:()=>Promise<void>}>()
const starting=new Map<string,Promise<string|undefined>>()
const timeout=async<T>(job:Promise<T>,ms:number)=>{
  let timer:ReturnType<typeof setTimeout>|undefined
  try{
    return await Promise.race([job,new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(Error('WhatsApp timeout')),ms)
    })])
  }finally{clearTimeout(timer)}
}
export function connected(d:PersonalDevice){
  const socket=active.get(d.id)?.socket
  if(socket?.status==='open' && socket.user && jidDecode(socket.user.id)?.user===d.phone.slice(1))return socket
}

async function close(id:string,logout:boolean){
  const entry=active.get(id)
  active.delete(id)
  if(!entry)return
  if(logout && entry.socket.status==='open')await timeout(entry.socket.logout(),4000).catch(()=>{})
  await entry.socket.destroy().catch(()=>{})
  await entry.flush().catch(()=>{})
}
export async function forget(d:PersonalDevice){
  await db.personalDevice.deleteMany({where:{id:d.id,owner:d.owner}})
  await close(d.id,true)
}
export async function shutdownDevices(){
  await Promise.all([...active.keys()].map(id=>close(id,false)))
}

async function start(d:PersonalDevice,pair:boolean,factory:Factory){
  const config=configuration()
  if(!config || config.owner!==d.owner)throw Error('WhatsApp disabled')
  const vault=await deviceState(d.id,config.key,pair)
  const socket=factory({
    auth:vault.auth,autoConnect:false,logger:pino({level:'silent'}),
    syncFullHistory:false,shouldSyncHistoryMessage:()=>false,
    markOnlineOnConnect:false,emitOwnEvents:false,connectTimeoutMs:20000,defaultQueryTimeoutMs:20000
  })
  active.set(d.id,{socket,flush:vault.flush})
  let resolveCode:(value:string)=>void=()=>{}
  let rejectCode:(err:Error)=>void=()=>{}
  const code=new Promise<string>((resolve,reject)=>{resolveCode=resolve;rejectCode=reject})
  let requested=false
  const current=()=>active.get(d.id)?.socket===socket
  const failed=()=>{
    if(!current())return
    if(pair)rejectCode(Error('WhatsApp unavailable'))
    void close(d.id,false)
  }
  socket.ev.on('creds.update',update=>{
    if(!current())return
    Object.assign(vault.auth.creds,update)
    void vault.save().catch(failed)
  })
  socket.ev.on('connection.update',update=>{
    if(!current())return
    if(pair && update.qr && !requested){
      requested=true
      void socket.requestPairingCode(d.phone.slice(1)).then(resolveCode,failed)
    }
    if(update.connection==='open'){
      if(!socket.user || jidDecode(socket.user.id)?.user!==d.phone.slice(1)){
        void forget(d).catch(failed)
        return
      }
      void vault.save().then(()=>db.personalDevice.updateMany({
        where:{id:d.id,linkedAt:null},data:{linkedAt:new Date()}
      })).catch(failed)
    }
    if(update.connection==='close'){
      const reason=(update.lastDisconnect?.error as {output?:{statusCode?:number}})?.output?.statusCode
      if(reason===DisconnectReason.loggedOut || reason===DisconnectReason.forbidden){
        if(pair)rejectCode(Error('WhatsApp signed out'))
        void forget(d).catch(failed)
      }
    }
  })
  // The connect promise completes only after the phone has approved pairing.
  void socket.connect().catch(()=>{ if(socket.status==='closed' || socket.status==='destroyed')failed() })
  if(!pair)return
  const expiry=setTimeout(()=>{
    void db.personalDevice.findUnique({where:{id:d.id}}).then(row=>{
      if(row && !row.linkedAt)return forget(row)
    }).catch(()=>{})
  },180000)
  expiry.unref()
  return timeout(code,25000)
}

export function launch(d:PersonalDevice,pair=false,factory:Factory=makeWASocket){
  const pending=starting.get(d.id)
  if(pending)return pending
  const current=active.get(d.id)
  if(current && !['closed','destroyed'].includes(current.socket.status))return Promise.resolve(undefined)
  const work=(async()=>{
    if(current)await close(d.id,false)
    return start(d,pair,factory)
  })().finally(()=>starting.delete(d.id))
  starting.set(d.id,work)
  return work
}
export async function restoreDevice(){
  const config=configuration()
  if(!config)return
  const d=await db.personalDevice.findUnique({where:{owner:config.owner}})
  if(!d)return
  if(!d.linkedAt){
    if(+d.createdAt<Date.now()-180000)await forget(d)
    return
  }
  await launch(d)
}

export async function deliverPersonal(d:PersonalDevice,phone:string,body:string){
  const socket=connected(d)
  if(!socket){
    await launch(d).catch(()=>{})
    return 'temporary' as const
  }
  const msg=await timeout(socket.sendMessage(phone.slice(1)+'@s.whatsapp.net',{text:body,linkPreview:null}),30000)
  if(!msg?.key?.id)throw Error('No WhatsApp acknowledgement')
  return 'accepted' as const
}
