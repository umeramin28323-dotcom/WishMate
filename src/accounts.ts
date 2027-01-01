import {enrollment} from './alerts.ts'
import {personalRoutes} from './personal.ts'
import {plans} from './plans.ts'
import {links} from './whatsapp.ts'
import {outbox} from './outbox.ts'
import {defaults,people,apiError} from './people.ts'
import {seedTemplates} from './library.ts'
import {messages} from './message-api.ts'
import {gmailRoutes,type MailProvider} from './gmail.ts'
import express from 'express'
import {createHash, randomBytes} from 'node:crypto'
import {OAuth2Client} from 'google-auth-library'
import {db} from './store.ts'

const google = new OAuth2Client()
export async function verifyGoogle(token:string,audience:string) {
  const ticket = await google.verifyIdToken({idToken:token,audience})
  return ticket.getPayload()?.sub
}

const digest = (value:string) => createHash('sha256').update(value).digest('hex')
const profile = {id:true,theme:true,language:true,zone:true}

export function accounts(clientId:string | undefined, verify = verifyGoogle, provider?:MailProvider) {
  const router = express.Router()
  router.use((_req,res,next)=>{res.set('Cache-Control','no-store'); next()})
  router.use(express.json({limit:'16kb'}))
  router.post('/auth/google',async(req,res)=>{
    if (!clientId) return void res.sendStatus(503)
    const token = req.body?.idToken
    if (typeof token !== 'string' || !token) return void res.sendStatus(400)
    const googleSub = await verify(token,clientId).catch(()=>undefined)
    if (!googleSub) return void res.sendStatus(401)
    const account = await db.account.upsert({
      where:{googleSub},create:{googleSub},update:{googleSub},select:profile
    })
    await defaults(account.id)
    await seedTemplates(db,account.id)
    const accessToken = randomBytes(32).toString('base64url')
    const expires = new Date(Date.now()+15*60_000)
    await db.session.deleteMany({where:{expires:{lte:new Date()}}})
    await db.session.create({data:{digest:digest(accessToken),owner:account.id,expires}})
    res.json({accessToken,expires,account})
  })
  router.use(async(req,res,next)=>{
    const token = /^Bearer ([\w-]{43})$/.exec(req.get('authorization') || '')?.[1]
    const session = token && await db.session.findUnique({where:{digest:digest(token)}})
    if (!session || session.expires <= new Date()) return void res.sendStatus(401)
    res.locals.session=session
    next()
  })
  router.post('/auth/logout',async(_req,res)=>{
    await db.session.deleteMany({where:{digest:res.locals.session.digest}})
    res.sendStatus(204)
  })
  router.get('/me',async(_req,res)=>{
    res.json(await db.account.findUniqueOrThrow({
      where:{id:res.locals.session.owner},select:profile
    }))
  })
  router.patch('/me',async(req,res)=>{
    const {language,theme,zone}=req.body ?? {}
    const keys=Object.keys(req.body ?? {})
    if (!keys.length || keys.some(k=>!['language','theme','zone'].includes(k)) ||
        (language!==undefined && !['roman-ur','ur','en'].includes(language)) ||
        (theme!==undefined && !['system','light','dark'].includes(theme)))
      return void res.sendStatus(400)
    if (zone!==undefined) {
      if (typeof zone!=='string' || !zone || zone.length>100) return void res.sendStatus(400)
      try { new Intl.DateTimeFormat('en',{timeZone:zone}) }
      catch { return void res.sendStatus(400) }
    }
    res.json(await db.account.update({where:{id:res.locals.session.owner},
      data:{language,theme,zone},select:profile}))
  })
  router.use(enrollment)
  router.use(personalRoutes())
  router.use(links)
  router.use(outbox)
  router.use(plans)
  router.use(gmailRoutes(provider))
  router.use(messages)
  router.use(people)
  router.use(apiError)
  router.use((error:{status?:number},_req:express.Request,res:express.Response,_next:express.NextFunction)=>{
    res.sendStatus(error.status===400 || error.status===413 ? error.status : 500)
  })
  return router
}
