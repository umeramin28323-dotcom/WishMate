import {gmailSender} from './gmail.ts'
import express from 'express'
import { timingSafeEqual, createHmac } from 'node:crypto'
import { db, store } from './store.ts'
import { tick } from './scheduler.ts'

const secret = process.env.TICK_SECRET || ''
if (secret.length < 32) throw Error('Set TICK_SECRET with at least 32 characters')
import {accounts} from './accounts.ts'
const app = express()
app.use('/v1',accounts(process.env.GOOGLE_CLIENT_ID?.trim()))
app.post('/internal/tick', async (req,res) => {
  const stamp = req.get('X-Time') || ''
  const nonce = req.get('X-Nonce') || ''
  const signature = Buffer.from(req.get('X-Signature') || '', 'hex')
  const expected = createHmac('sha256',secret).update(stamp+'.'+nonce).digest()
  if (!/^\d{13}$/.test(stamp) || Math.abs(Date.now()-Number(stamp)) > 60000 ||
      !/^[a-zA-Z0-9-]{16,64}$/.test(nonce) || signature.length !== expected.length ||
      !timingSafeEqual(signature,expected)) return void res.sendStatus(401)
  await db.tick.deleteMany({where:{expires:{lt:new Date()}}})
  const result = await db.tick.createMany({skipDuplicates:true,
    data:[{id:nonce,expires:new Date(Date.now()+130000)}]})
  if (!result.count) return void res.sendStatus(409)
  const now = process.env.SIM_TIME ? new Date(process.env.SIM_TIME) : new Date()
  res.json({attempted:await tick(store,now,process.env.GMAIL_ENABLED==='true'?gmailSender():undefined)})
})
const server = app.listen(Number(process.env.PORT ?? 3000),'127.0.0.1', () => {
  const address = server.address()
  if (address && typeof address !== 'string') process.send?.(address.port)
})
