import * as N from "expo-notifications";
import * as Secure from "expo-secure-store";
import * as Tasks from "expo-task-manager";
import * as Background from "expo-background-task";
import {base,demo} from "./device";
import {alertText,planAlerts,type Feed,type Prefs} from "./alert-plan";

const storage="wishmate.alerts.v1", worker="wishmate-alert-check";
type Config=Prefs & {owner:string;token:string;seen:string[];last:number};
async function read():Promise<Config|null>{
  const raw=await Secure.getItemAsync(storage);
  return raw?JSON.parse(raw):null;
}
const save=(cfg:Config)=>Secure.setItemAsync(storage,JSON.stringify(cfg));
let work=Promise.resolve();
function serial<T>(fn:()=>Promise<T>){
  const result=work.then(fn);
  work=result.then(()=>{},()=>{});
  return result;
}
const permission=async()=> (await N.getPermissionsAsync()).granted;
async function channels(){
  for(const [id,name] of [['wishes','Upcoming wishes'],['delivery','Delivery issues'],['success','Delivery updates']]){
    await N.setNotificationChannelAsync(id,{name,
      importance:id==='delivery'?N.AndroidImportance.HIGH:N.AndroidImportance.DEFAULT,
      lockscreenVisibility:N.AndroidNotificationVisibility.PRIVATE});
  }
}
async function feed(token:string,method='GET') {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),30000);
  try {
    return await fetch(base+'/device-alerts',{method,headers:{Authorization:'Bearer '+token},signal:controller.signal,redirect:'error'});
  } finally {clearTimeout(timer)}
}
async function clear(cfg:Config,revoke=true){
  await Secure.deleteItemAsync(storage);
  if(await Tasks.isTaskRegisteredAsync(worker))await Background.unregisterTaskAsync(worker);
  await N.cancelAllScheduledNotificationsAsync();
  await N.dismissAllNotificationsAsync();
  if(revoke)void feed(cfg.token,'DELETE').catch(()=>{});
}
async function processFeed(cfg:Config){
  if(!await permission()){await clear(cfg);return 0}
  const response=await feed(cfg.token);
  if(response.status===401){await clear(cfg,false);throw Error('Enable notifications again to renew access.')}
  if(!response.ok)throw Error('Alert service unavailable. Try again later.');
  const data:Feed=await response.json();
  const wanted=planAlerts(data.schedules,cfg.leads,Date.now());
  const existing=await N.getAllScheduledNotificationsAsync();
  const keep=new Set<string>();
  for(const item of existing){
    const plan=wanted.get(item.identifier);
    if(plan && item.content.title===plan.title && item.content.body===plan.body)keep.add(item.identifier);
    else await N.cancelScheduledNotificationAsync(item.identifier);
  }
  for(const [identifier,plan] of wanted){
    if(keep.has(identifier)||plan.when<=Date.now())continue;
    await N.scheduleNotificationAsync({identifier,
      content:{title:plan.title,body:plan.body,data:{wishmate:'Events'}},
      trigger:{type:N.SchedulableTriggerInputTypes.DATE,date:new Date(plan.when),channelId:'wishes'}});
  }
  const seen=new Set(cfg.seen);
  const fresh=data.notices.filter(n=>!seen.has(n.id));
  for(const group of ['delivery','success']){
    if(group==='success' && !cfg.success)continue;
    const rows=fresh.filter(n=>(n.status==='accepted')===(group==='success'));
    const text=rows.length===1?alertText(rows[0]):rows.length>1?{
      title:rows.length+(group==='delivery'?' wishes need attention':' WhatsApp wishes accepted'),
      body:'Open WishMate History to review the details.'
    }:null;
    if(text)await N.scheduleNotificationAsync({
      identifier:'wm-notice-'+rows[0].id,content:{...text,data:{wishmate:'History'}},trigger:{channelId:group}});
  }
  cfg.seen=[...new Set([...data.notices.map(n=>n.id),...cfg.seen])].slice(0,400);
  cfg.last=Date.now();
  await save(cfg);
  return wanted.size;
}

export async function alertSettings(owner:string){
  if(demo)return null;
  const cfg=await read();
  if(!cfg || cfg.owner!==owner || !await permission())return null;
  return {leads:cfg.leads,success:cfg.success,last:cfg.last};
}
export function syncAlerts(owner?:string){
  return serial(async()=>{
    if(demo)return 0;
    const cfg=await read();
    if(!cfg)return 0;
    if(owner && cfg.owner!==owner){await clear(cfg);return 0}
    return processFeed(cfg);
  });
}
export function stopAlerts(){
  return serial(async()=>{
    if(demo)return;
    const cfg=await read();
    if(cfg)await clear(cfg);
  });
}
export function enableAlerts(owner:string,prefs:Prefs,enroll:()=>Promise<string>){
  return serial(async()=>{
    if(demo)throw Error('Use the Android app.');
    await channels();
    if(!await permission() && !(await N.requestPermissionsAsync()).granted){
      throw Error('Notifications are off. Allow them in Android settings to continue.');
    }
    let cfg=await read();
    if(cfg && cfg.owner!==owner){await clear(cfg);cfg=null}
    const next:Config={owner,...prefs,token:cfg?.token??await enroll(),seen:cfg?.seen??[],last:cfg?.last??0};
    await save(next);
    await Background.registerTaskAsync(worker,{minimumInterval:15});
    return processFeed(next);
  });
}
export async function testAlert(){
  if(demo || !(await read()) || !await permission())throw Error('Enable notifications first.');
  await N.scheduleNotificationAsync({content:{title:'WishMate notification test',
    body:'Notifications are enabled on this phone.',data:{wishmate:'History'}},trigger:{channelId:'delivery'}});
}
export function watchAlerts(open:(tab:string)=>void){
  if(demo)return;
  const respond=(response:N.NotificationResponse|null)=>{
    const tab=response?.notification.request.content.data?.wishmate;
    if(tab==='History'||tab==='Events'){
      N.clearLastNotificationResponse();
      open(tab);
    }
  };
  const sub=N.addNotificationResponseReceivedListener(respond);
  respond(N.getLastNotificationResponse());
  return ()=>sub.remove();
}
if(!demo){
  N.setNotificationHandler({handleNotification:async()=>({
    shouldPlaySound:true,shouldSetBadge:false,shouldShowBanner:true,shouldShowList:true})});
  Tasks.defineTask(worker,async()=>{
    try {await syncAlerts();return Background.BackgroundTaskResult.Success}
    catch {return Background.BackgroundTaskResult.Failed}
  });
}
