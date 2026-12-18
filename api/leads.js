import {guard,slots,book} from '../chatbot/calendar.js';
const LIMIT=16384;
const bounds={slot:32,summary:600,firstname:100,lastname:100,email:254,phone:60,company:200,message:4000,challenge:4000,website:1000,interest:150,workflow:200,contact_website:200,pageUrl:1000,pageUri:1000,referrer:1000,utm_source:150,utm_medium:150,utm_campaign:200,utm_content:200,utm_term:200};
function safeUrl(value){try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u:null;}catch{return null;}}
export default async function handler(req,res){
 const send=(status,body)=>{res.setHeader('Cache-Control','no-store');return res.status(status).json(body);};
 const env=process.env,portal=env.HUBSPOT_PORTAL_ID,form=env.HUBSPOT_FORM_ID;
 const allowed=(env.LEAD_ALLOWED_ORIGINS||'').split(',').map(v=>v.trim()).filter(v=>safeUrl(v)?.origin===v);
 const locationId=env.GHL_LOCATION_ID||'v64U5HeRkuSxEAN2w8uj';
 const workflowId=env.GHL_WORKFLOW_ID||'7c79dcf9-3e97-423c-b1e5-98be3857c82c';
 const ghl=Boolean(env.GHL_PRIVATE_TOKEN?.trim());
 const configured=Boolean((ghl||(portal&&form))&&allowed.length),published=ghl||env.HUBSPOT_FORM_PUBLISHED==='true';
 if(req.method==='GET')return send(200,{configured,ready:configured&&published,status:!configured?'unconfigured':!published?'awaiting_form_publication':'ready'});
 if(req.method!=='POST'){res.setHeader('Allow','GET, POST');return send(405,{ok:false,error:'Method not allowed'});}
 if(!configured||!published)return send(503,{ok:false,error:'Enquiries not ready'});
 if(typeof req.headers['content-type']!=='string'||!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']))return send(415,{ok:false,error:'JSON required'});
 if(typeof req.headers.origin!=='string'||!allowed.includes(req.headers.origin))return send(403,{ok:false,error:'Origin not allowed'});
 const declared=req.headers['content-length'];if(declared&&(!/^\d+$/.test(declared)||Number(declared)>LIMIT))return send(413,{ok:false,error:'Enquiry too large'});
 let data=req.body;try{const raw=typeof data==='string'?data:JSON.stringify(data);if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>LIMIT)return send(413,{ok:false,error:'Enquiry too large'});if(typeof data==='string')data=JSON.parse(data);}catch{return send(400,{ok:false,error:'Invalid JSON'});}
 if(!data||typeof data!=='object'||Array.isArray(data))return send(400,{ok:false,error:'Invalid enquiry'});
 for(const [key,value] of Object.entries(data)){if(key==='consent'){if(typeof value!=='boolean')return send(400,{ok:false,error:'Invalid consent'});continue;}if(!Object.hasOwn(bounds,key)||typeof value!=='string'||value.length>bounds[key]||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value))return send(400,{ok:false,error:'Invalid field'});}
 if(data.contact_website?.trim())return send(400,{ok:false,error:'Invalid enquiry'});
 if(!data.firstname?.trim()||!data.email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)||data.consent!==true)return send(400,{ok:false,error:'Name, email and consent required'});
 for(const key of ['website','referrer','pageUrl','pageUri'])if(data[key]?.trim()&&!safeUrl(data[key]))return send(400,{ok:false,error:'Use an http or https website address'});
 const page=safeUrl(data.pageUrl||data.pageUri||req.headers.origin);if(!page||!allowed.includes(page.origin))return send(400,{ok:false,error:'Invalid page context'});
 const fields=['email','firstname','lastname','phone'].filter(k=>data[k]?.trim()).map(name=>({name,value:data[name].trim(),objectTypeId:'0-1'}));
 const labels={company:'Business',interest:'Interest',workflow:'Workflow',website:'Website or inspiration',referrer:'Referrer',utm_source:'UTM source',utm_medium:'UTM medium',utm_campaign:'UTM campaign',utm_content:'UTM content',utm_term:'UTM term'};
 const message=[...Object.entries(labels).filter(([key])=>data[key]?.trim()).map(([key,label])=>`${label}: ${data[key].trim()}`),`Enquiry page: ${page.href}`,data.challenge&&`Opportunity: ${data.challenge}`,data.message&&`Message: ${data.message}`].filter(Boolean).join('\n');fields.push({name:'message',value:message,objectTypeId:'0-1'});
 const guide=data.interest==='Sovereign AI Guide';
 if(guide&&(!ghl||!data.message?.trim()))return send(ghl?400:503,{ok:false,error:'Guide enquiry unavailable'});
 if(('slot' in data || 'summary' in data) && !guide)return send(400,{ok:false});
 if('slot' in data){
  if(!data.slot||data.workflow!=='Confirm discovery call')return send(400,{ok:false});
  try{
   if(!await guard(env,req.headers['x-vercel-forwarded-for'],'book'))return send(429,{ok:false});
   if(!(await slots(env)).includes(data.slot))return send(409,{ok:false,code:'SLOT_UNAVAILABLE'});
  }catch{return send(503,{ok:false,code:'CALENDAR_UNAVAILABLE'})}
 }
 if(ghl){
  let stage='contact',booked=false;
  const call=async(path,body)=>{const response=await fetch('https://services.leadconnectorhq.com'+path,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+env.GHL_PRIVATE_TOKEN,Version:'v3','Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error('delivery');return response.json();};
  try{
   const contact=await call('/contacts/upsert',{locationId,firstName:data.firstname.trim(),email:data.email.trim(),...(data.lastname?.trim()?{lastName:data.lastname.trim()}:{}),...(data.phone?.trim()?{phone:data.phone.trim()}:{}),source:guide?'Sovereign AI Guide':'Sovereign HQ website'});
   const id=contact?.contact?.id;
   if(typeof id!=='string'||!id||contact.contact.locationId!==locationId)throw Error('contact');

   if(data.slot){
    stage='booking';
    try{booked=await book(env,locationId,id,data.slot)}catch{ /* retain contact context for manual reconciliation */ }
   }
   stage='note';
   const context=[message,data.summary?.trim()&&'Conversation summary reviewed by visitor: '+data.summary.trim(),
    data.slot&&(booked?'Confirmed discovery call: ':'Booking unverified, check calendar before following up: ')+data.slot].filter(Boolean).join('\n');
   const escape=v=>v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
   const note=await call('/contacts/'+encodeURIComponent(id)+'/notes',{body:escape(context+'\nConsent: visitor agreed to use details to respond to this enquiry.\nReceived: '+new Date().toISOString())});
   if(!note?.note?.id)throw Error('note');
   stage='workflow';
   const enrolled=await call('/contacts/'+encodeURIComponent(id)+'/workflow/'+encodeURIComponent(workflowId),{});
   if(enrolled?.succeeded!==true&&enrolled?.succeded!==true)throw Error('workflow');
   if(data.slot&&!booked)return send(502,{ok:false,code:'CHECK_BOOKING'});
   return send(200,data.slot?{ok:true,booked:true,slot:data.slot}:{ok:true});
  }catch{if(booked)return send(200,{ok:true,booked:true,slot:data.slot,followup:false});return send(502,{ok:false,error:stage==='contact'?'Enquiry delivery could not be confirmed. Please contact us directly.':'Your contact may be saved, but follow-up could not be confirmed. Please contact us directly.',code:'GHL_DELIVERY_UNCONFIRMED',stage});}
 }
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
 try{const response=await fetch(`https://api.hsforms.com/submissions/v3/integration/submit/${encodeURIComponent(portal)}/${encodeURIComponent(form)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fields,context:{pageUri:page.href,pageName:'Sovereign HQ enquiry'},legalConsentOptions:{consent:{consentToProcess:true,text:'I agree that Sovereign HQ may use these details to respond to my enquiry.'}}}),signal:controller.signal});if(!response.ok)return send(502,{ok:false,error:'Enquiry delivery failed'});return send(200,{ok:true});}catch{return send(502,{ok:false,error:'Enquiry delivery failed'});}finally{clearTimeout(timer);}
}
