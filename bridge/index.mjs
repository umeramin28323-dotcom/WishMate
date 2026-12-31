import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {createInterface} from 'node:readline/promises'
import wa from 'whatsapp-web.js'
import qr from 'qrcode-terminal'
import {dispatch} from './send.mjs'

const base='https://wishmate-p1as.onrender.com/bridge/'
const code=process.env.WISHMATE_PC_CODE
delete process.env.WISHMATE_PC_CODE
if(!/^[a-f0-9]{32}$/.test(code??''))throw Error('Start with Start.cmd and enter your private WishMate code.')
const input=createInterface({input:process.stdin,output:process.stdout})
const sender=(await input.question('Secondary sender with +country code: ')).trim()
const recipient=(await input.question('Allowed test recipient with +country code: ')).trim()
input.close()
if(![sender,recipient].every(n=>/^\+[1-9]\d{7,14}$/.test(n))||sender===recipient)throw Error('Invalid phone numbers.')
const client=new wa.Client({
  authTimeoutMs:90000,
  authStrategy:new wa.LocalAuth({dataPath:join(process.env.LOCALAPPDATA,'WishMate','secondary')}),
  webVersionCache:{type:'none'},
  puppeteer:{executablePath:join(process.env.ProgramFiles,'Google','Chrome','Application','chrome.exe'),headless:true},
})
let running=false
async function request(action,id){
  const response=await fetch(base+action,{method:'POST',redirect:'error',signal:AbortSignal.timeout(45000),
    headers:{authorization:'Bearer '+code,'content-type':'application/json'},
    body:JSON.stringify({sender,recipient,id})})
  if(!response.ok)throw Error('Bridge HTTP '+response.status)
  if(response.status!==204)return response.json()
}
async function stop(message){
  running=false
  console.log(message)
  await client.destroy().catch(()=>{})
  process.exit()
}
client.on('qr',value=>{
  console.log('Scan only on the secondary phone in WhatsApp > Linked devices. Never share this QR.')
  qr.generate(value,{small:true})
})
client.on('disconnected',()=>stop('WhatsApp disconnected.'))
client.on('auth_failure',()=>stop('WhatsApp login failed.'))
process.once('SIGINT',()=>stop('Bridge stopped.'))
client.on('ready',async()=>{
  if(running)return
  running=true
  if('+'+client.info.wid.user!==sender)return stop('Wrong sender. Log out under Linked devices.')
  console.log('Secondary WhatsApp ready. Checking WishMate...')
  let online=false
  while(running){
    try{
      const {job}=await request('poll')
      if(!online)console.log('Connected. Leave this window open and the PC awake.')
      online=true
      if(job){
        await dispatch(client,sender,recipient,job,id=>request('ack',id))
        console.log('WhatsApp accepted one wish.')
      }
    }catch(error){
      if(['Bridge HTTP 401','Bridge HTTP 403'].includes(error.message))return stop('Code or numbers do not match, or link revoked.')
      console.error('Check connection and History. An uncertain send is never retried automatically.')
      online=false
    }
    await delay(30000)
  }
})
client.initialize().catch(()=>stop('Cannot start WhatsApp Web. Check Chrome, network and other open bridges.'))
