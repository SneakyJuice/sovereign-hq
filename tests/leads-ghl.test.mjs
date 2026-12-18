import test from 'node:test';import assert from 'node:assert/strict';import handler from '../api/leads.js';
const base={GHL_PRIVATE_TOKEN:'test',GHL_LOCATION_ID:'v64U5HeRkuSxEAN2w8uj',GHL_WORKFLOW_ID:'7c79dcf9-3e97-423c-b1e5-98be3857c82c',LEAD_ALLOWED_ORIGINS:'https://example.com',HUBSPOT_PORTAL_ID:'p',HUBSPOT_FORM_ID:'f',HUBSPOT_FORM_PUBLISHED:'true'};
async function run(replies,patch={},method='POST',body={firstname:'Test',email:'test@example.com',message:'<b>Question</b>',consent:true}){const old={...process.env},fetchOld=global.fetch;const calls=[];Object.assign(process.env,base,patch);global.fetch=async(url,opts)=>{calls.push({url,opts});const reply=replies.shift();if(reply instanceof Error)throw reply;return{ok:reply!==false,json:async()=>reply};};let result;const res={setHeader(){},status(status){this.code=status;return this;},json(body){result={status:this.code,body};}};try{await handler({method,headers:{'x-vercel-forwarded-for':'192.0.2.1',origin:'https://example.com','content-type':'application/json'},body},res);return{...result,calls};}finally{global.fetch=fetchOld;for(const k of Object.keys({...base,...patch}))if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}}
const success=()=>[{contact:{id:'c1',locationId:base.GHL_LOCATION_ID}},{note:{id:'n1'}},{succeeded:true}];
test('GHL executes sequentially, escapes note, and enrolls requested workflow',async()=>{const r=await run(success(),{GHL_LOCATION_ID:'',GHL_WORKFLOW_ID:''});assert.equal(r.status,200);assert.equal(r.calls.length,3);assert.match(r.calls[2].url,/7c79dcf9-3e97-423c-b1e5-98be3857c82c$/);assert.equal(r.calls[0].opts.headers.Version,'v3');assert.match(JSON.parse(r.calls[1].opts.body).body,/&lt;b&gt;/);});
test('partial failures stop chain and never fall back to HubSpot',async()=>{for(let i=0;i<3;i++){const replies=success();replies[i]=false;const r=await run(replies);assert.equal(r.status,502);assert.equal(r.calls.length,i+1);assert(!r.calls.some(c=>c.url.includes('hsforms')));assert(!JSON.stringify(r.body).includes('Bearer'));}});
test('wrong location and explicit workflow failure rejected',async()=>{assert.equal((await run([{contact:{id:'c',locationId:'wrong'}}])).status,502);const s=success();s[2]={succeeded:false};assert.equal((await run(s)).status,502);});
test('legacy success spelling accepted and timeout sanitized',async()=>{const s=success();s[2]={succeded:true};assert.equal((await run(s)).status,200);assert.equal((await run([new Error('private token')])).status,502);});
test('missing GHL token preserves published HubSpot intake',async()=>{const r=await run([{}],{GHL_PRIVATE_TOKEN:''});assert.equal(r.status,200);assert.match(r.calls[0].url,/api.hsforms.com/);});
test('invalid consent never calls provider; GHL readiness independent of HubSpot publication',async()=>{const r=await run([],{},'POST',{firstname:'T',email:'t@example.com',consent:false});assert.equal(r.status,400);assert.equal(r.calls.length,0);assert.equal((await run([],{HUBSPOT_FORM_PUBLISHED:'false'},'GET')).body.ready,true);});

test('AI Guide consented request goes directly to HighLevel with a separate source',async()=>{
 const lead={firstname:'Guide',email:'test@example.com',consent:true,interest:'Sovereign AI Guide',message:'Please help with invoices'};
 const result=await run(success(),{},'POST',lead);
 assert.equal(result.status,200);
 assert.equal(JSON.parse(result.calls[0].opts.body).source,lead.interest);
 assert.ok(JSON.parse(result.calls[1].opts.body).body.includes(lead.message));
 for (const [patch,environment] of [[{consent:false},{}],[{message:''},{}],[{messages:[]},{}],[{},{GHL_PRIVATE_TOKEN:''}]]){
  const blocked=await run([],environment,'POST',{...lead,...patch});
  assert.equal(blocked.calls.length,0);
  assert.ok(blocked.status>=400);
 }
});
const calendar={GHL_DISCOVERY_CALENDAR_ID:'testCalendar12345',CHATBOT_RATE_LIMIT_SALT:'abc',KV_REST_API_TOKEN:'mock',KV_REST_API_URL:'https://example.com/redis'};
const when=new Date(Date.now()+172800000).toISOString();
const booking={firstname:'Test',email:'qa@example.com',interest:'Sovereign AI Guide',consent:true,summary:'Needs <invoice> review',message:'Book call',slot:when,workflow:'Confirm discovery call'};
const appointment={id:'a',contactId:'c1',calendarId:calendar.GHL_DISCOVERY_CALENDAR_ID,locationId:base.GHL_LOCATION_ID,startTime:when,appointmentStatus:'confirmed'};
const bookedReplies=()=>[{result:1},{day:{slots:[when]}},success()[0],appointment,...success().slice(1)];
test('confirmed matching appointment, reviewed summary and one workflow',async()=>{
 const r=await run(bookedReplies(),calendar,'POST',booking);
 assert.equal(r.body.booked,true);
 assert.equal(r.calls.length,6);
 const appt=JSON.parse(r.calls[3].opts.body);
 assert.equal(appt.ignoreFreeSlotValidation,false);
 assert.equal(appt.contactId,'c1');
 assert.equal(Date.parse(appt.endTime)-Date.parse(when),1800000);
 assert.match(JSON.parse(r.calls[4].opts.body).body,/Needs &lt;invoice&gt; review/);
 assert.ok(!r.calls[3].opts.body.includes('invoice'));
});
test('no reservation without consent, capacity, explicit confirmation or matching availability',async()=>{
 for(const patch of [{consent:false},{workflow:''},{interest:'other'}]){
  const r=await run([],calendar,'POST',{...booking,...patch});assert.equal(r.calls.length,0);
 }
 const stale=await run([{result:1},{}],calendar,'POST',booking);
 assert.equal(stale.status,409);assert.equal(stale.calls.length,2);
 const limit=await run([{result:4}],calendar,'POST',booking);assert.equal(limit.status,429);
});
test('unverifiable booking never shows success, follow-up failure never suggests rebooking',async()=>{
 for(const a of [false,{...appointment,contactId:'other'},{...appointment,appointmentStatus:'new'}]){
  const replies=bookedReplies();replies[3]=a;
  const r=await run(replies,calendar,'POST',booking);
  assert.equal(r.body.code,'CHECK_BOOKING');assert.match(r.calls[4].opts.body,/unverified/);
 }
 const replies=bookedReplies();replies[4]=false;
 const r=await run(replies,calendar,'POST',booking);assert.equal(r.body.booked,true);assert.equal(r.body.followup,false);
});
