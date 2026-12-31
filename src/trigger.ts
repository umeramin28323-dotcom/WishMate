import {createHmac,randomUUID} from 'node:crypto'

export async function trigger(env:{WISHMATE_URL?:string,TICK_SECRET?:string}){
  const url=new URL(env.WISHMATE_URL||'')
  if(url.protocol!=='https:' && !(url.protocol==='http:' && url.hostname==='127.0.0.1'))throw Error('HTTPS required')
  const secret=env.TICK_SECRET||''
  if(secret.length<32)throw Error('Invalid scheduler configuration')
  for(let attempt=0;attempt<2;attempt++){
    const stamp=String(Date.now())
    const nonce=randomUUID()
    const signature=createHmac('sha256',secret).update(stamp+'.'+nonce).digest('hex')
    const response=await fetch(new URL('/internal/tick',url),{
      method:'POST',redirect:'error',
      headers:{'X-Time':stamp,'X-Nonce':nonce,'X-Signature':signature},
      signal:AbortSignal.timeout(110000)
    })
    if(response.status===401 && !attempt && Date.now()-Number(stamp)>55000)continue
    if(!response.ok)throw Error('Scheduler HTTP '+response.status)
    const data=await response.json()
    if(!Number.isInteger(data.attempted))throw Error('Invalid scheduler response')
    return data.attempted
  }
  throw Error('Scheduler authentication failed')
}
