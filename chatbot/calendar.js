import { createHmac } from 'node:crypto';

const endpoint='https://services.leadconnectorhq.com/calendars';
function config(env){
  const id=env.GHL_DISCOVERY_CALENDAR_ID;
  if(!/^[a-zA-Z0-9]{10,40}$/.test(id||'') || !env.GHL_PRIVATE_TOKEN) throw Error('calendar unavailable');
  return {id,headers:{Authorization:'Bearer '+env.GHL_PRIVATE_TOKEN,Version:'v3','Content-Type':'application/json'}};
}
export async function slots(env,now=Date.now()){
  const {id,headers}=config(env);
  const end=now+21*86400000;
  const query=new URLSearchParams({startDate:String(now),endDate:String(end),timezone:'America/New_York'});
  const r=await fetch(endpoint+'/'+id+'/free-slots?'+query,{headers,signal:AbortSignal.timeout(7000),redirect:'error'});
  if(!r.ok) throw Error('calendar unavailable');
  const data=await r.json();
  const times=Object.values(data).flatMap(d=>Array.isArray(d?.slots)?d.slots:[])
    .map(t=>Date.parse(t)).filter(t=>t>now && t<end);
  return [...new Set(times)].sort((a,b)=>a-b).map(t=>new Date(t).toISOString());
}
export async function guard(env,ip,action){
  if(!ip||!env.CHATBOT_RATE_LIMIT_SALT||!env.KV_REST_API_TOKEN||!env.KV_REST_API_URL)throw Error('limiter');
  const key=createHmac('sha256',env.CHATBOT_RATE_LIMIT_SALT).update(ip).digest('hex');
  const ttl=action==='book'?3600:60;
  const r=await fetch(env.KV_REST_API_URL,{method:'POST',redirect:'error',signal:AbortSignal.timeout(3000),
    headers:{Authorization:'Bearer '+env.KV_REST_API_TOKEN,'Content-Type':'application/json'},
    body:JSON.stringify(['EVAL',"local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",'1','shq:discovery:'+action+':'+key,String(ttl)])});
  if(!r.ok)throw Error('limiter');
  const {result}=await r.json();
  if(!Number.isInteger(result)||result<1)throw Error('limiter');
  return result<=(action==='book'?3:12);
}
export async function book(env,locationId,contactId,startTime){
  const {id:calendarId,headers}=config(env);
  const r=await fetch(endpoint+'/events/appointments',{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(8500),
    body:JSON.stringify({calendarId,locationId,contactId,startTime,endTime:new Date(Date.parse(startTime)+1800000).toISOString(),
      title:'Sovereign HQ discovery call',appointmentStatus:'confirmed',ignoreDateRange:false,ignoreFreeSlotValidation:false,
      overrideLocationConfig:false,toNotify:true})});
  if(!r.ok)throw Error('appointment');
  const a=await r.json();
  if(!a.id||a.calendarId!==calendarId||a.locationId!==locationId||a.contactId!==contactId||
    Date.parse(a.startTime)!==Date.parse(startTime)||a.appointmentStatus!=='confirmed')throw Error('unverified');
  return true;
}
