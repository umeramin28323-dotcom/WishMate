import {createCipheriv,createDecipheriv,createHmac,randomBytes} from 'node:crypto'
import {BufferJSON,initAuthCreds,proto,type AuthenticationState,type SignalKeyStore} from '@whiskeysockets/baileys'
import {db} from './store.ts'

export function configuration(){
  const [owner,secret,extra]=(process.env.WHATSAPP_CONFIG??'').trim().split(':')
  if(extra!==undefined || !/^[0-9a-f-]{36}$/.test(owner) || !/^[0-9a-f]{64}$/.test(secret??'') || process.env.SIM_TIME)return
  return {owner,key:Buffer.from(secret,'hex')}
}

// Keep both key identifiers and serialized Baileys records private in Postgres.
export async function deviceState(device:string,key:Buffer,create=false){
  const index=(type:string,id:string)=>createHmac('sha256',key).update(JSON.stringify([device,type,id])).digest('hex')
  function seal(name:string,value:unknown){
    const iv=randomBytes(12)
    const cipher=createCipheriv('aes-256-gcm',key,iv)
    cipher.setAAD(Buffer.from(device+':'+name))
    const data=Buffer.concat([cipher.update(JSON.stringify(value,BufferJSON.replacer),'utf8'),cipher.final()])
    return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64')
  }
  function read(name:string,value:string){
    const data=Buffer.from(value,'base64')
    const c=createDecipheriv('aes-256-gcm',key,data.subarray(0,12))
    c.setAAD(Buffer.from(device+':'+name))
    c.setAuthTag(data.subarray(12,28))
    return JSON.parse(Buffer.concat([c.update(data.subarray(28)),c.final()]).toString('utf8'),BufferJSON.reviver)
  }
  const name=index('credentials','main')
  const row=await db.deviceSecret.findUnique({where:{device_key:{device,key:name}}})
  if(!row && !create)throw Error('Device key unavailable')
  const creds:AuthenticationState['creds']=row?read(name,row.value):initAuthCreds()
  let pending=Promise.resolve()
  const save=()=>{
    const value=seal(name,creds)
    pending=pending.then(async()=>{
      await db.deviceSecret.upsert({where:{device_key:{device,key:name}},create:{device,key:name,value},update:{value}})
    })
    return pending
  }
  const keys:SignalKeyStore={
    async get(type,ids){
      const names=new Map(ids.map(id=>[index(type,id),id]))
      const rows=await db.deviceSecret.findMany({where:{device,key:{in:[...names.keys()]}}})
      return Object.fromEntries(rows.map(r=>{
        const value=read(r.key,r.value)
        return [names.get(r.key)!,type==='app-state-sync-key'?proto.Message.AppStateSyncKeyData.fromObject(value):value]
      }))
    },
    async set(batch){
      const remove:string[]=[]
      const add:{device:string,key:string,value:string}[]=[]
      for(const [type,items] of Object.entries(batch)){
        for(const [id,value] of Object.entries(items??{})){
          const key=index(type,id)
          remove.push(key)
          if(value!=null)add.push({device,key,value:seal(key,value)})
        }
      }
      if(!remove.length)return
      await db.$transaction([
        db.deviceSecret.deleteMany({where:{device,key:{in:remove}}}),
        db.deviceSecret.createMany({data:add})
      ])
    }
  }
  if(!row)await save()
  return {auth:{creds,keys},save,flush:()=>pending}
}
