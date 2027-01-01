export type Upcoming = {id:string;name:string;event:string;next:string}
export type Notice = {id:string;name:string;event:string;status:string;channel:string;at:number}
export type Feed = {schedules:Upcoming[];notices:Notice[]}
export type Prefs = {leads:string[];success:boolean}

export function planAlerts(items:Upcoming[],leads:string[],now:number) {
  const plans=new Map<string,{title:string;body:string;when:number}>()
  for(const item of items) {
    const due=Date.parse(item.next)
    for(const lead of leads){
      const when=due-Number(lead)*60000
      if(!Number.isFinite(when)||when<=now)continue
      const label=lead==='0'?'Due now':lead==='10'?'In 10 minutes':lead==='1440'?'Tomorrow':'In 7 days'
      const time=new Date(due).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})
      plans.set('wm-'+item.id+'-'+lead+'-'+due,{
        title:item.name+' · '+item.event,body:label+' · '+time+' (phone time)',when})
    }
  }
  return new Map([...plans].sort((a,b)=>a[1].when-b[1].when).slice(0,200))
}

export function alertText(n:Notice) {
  const channel=n.channel==='email'?'Email':'WhatsApp'
  const who=n.name+' · '+n.event
  switch(n.status){
    case 'failed':return {title:channel+' send failed',body:who+'. Open History to check and retry.'}
    case 'unknown':return {title:channel+' send unconfirmed',body:who+'. Check the conversation or sent folder before retrying.'}
    case 'manual':return {title:'WhatsApp needs your action',body:who+'. Open the queue to review and send.'}
    case 'needs_message':return {title:'Message needed',body:who+'. Add a matching message in History.'}
    case 'approval':return {title:'Wish overdue',body:who+'. This wish was held for review.'}
    case 'accepted':return {title:'WhatsApp accepted your wish',body:who+'. Delivery is not confirmed.'}
    default:return null
  }
}
