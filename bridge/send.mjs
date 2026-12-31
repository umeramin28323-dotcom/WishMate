export async function dispatch(client,sender,recipient,job,ack){
  if('+'+client.info.wid.user!==sender || recipient!==job.phone ||
    !/^\+[1-9]\d{7,14}$/.test(recipient) || !job.body?.trim())throw Error('Unexpected job')
  const target=await client.getNumberId(recipient.slice(1))
  if(!target || target._serialized!==recipient.slice(1)+'@c.us')throw Error('Invalid destination')
  const sent=await client.sendMessage(target._serialized,job.body,{sendSeen:false,linkPreview:false})
  if(!sent?.id?.fromMe || sent.ack===-1)throw Error('Unconfirmed send')
  await ack(job.id)
}
