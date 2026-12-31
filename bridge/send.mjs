export async function dispatch(client,sender,recipient,job,ack){
  if('+'+client.info.wid.user!==sender || recipient!==job.phone ||
    !/^\+[1-9]\d{7,14}$/.test(recipient) || !job.body?.trim())throw Error('Unexpected job')
  const target=await client.getNumberId(recipient.slice(1))
  const phone=recipient.slice(1)+'@c.us'
  if(target?._serialized!==phone){
    if(!target?._serialized?.endsWith('@lid'))throw Error('Invalid destination')
    const [mapping]=await client.getContactLidAndPhone([phone])
    if(mapping?.pn!==phone || mapping.lid!==target._serialized)throw Error('Destination mismatch')
  }
  const sent=await client.sendMessage(target._serialized,job.body,{sendSeen:false,linkPreview:false})
  if(!sent?.id?.fromMe || sent.ack===-1)throw Error('Unconfirmed send')
  await ack(job.id)
}
