(() => {
  if (document.getElementById('ai-guide')) return;
  const el = (tag, text, cls) => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
  const launcher = el('button', 'Ask about AI', 'ai-guide-launcher');
  launcher.type = 'button'; launcher.setAttribute('aria-haspopup', 'dialog'); launcher.setAttribute('aria-controls', 'ai-guide');
  const dialog = el('dialog', '', 'ai-guide'); dialog.id = 'ai-guide'; dialog.setAttribute('aria-labelledby', 'ai-guide-title');
  const header = el('header', '', 'ai-guide-header');
  const heading = el('h2', 'Where could AI save you time?'); heading.id = 'ai-guide-title';
  const close = el('button', 'Close', 'ai-guide-close'); close.type = 'button';
  header.append(el('p', 'SOVEREIGN · AI GUIDE', 'ai-guide-eyebrow'), heading, close);
  const privacy = el('p', 'AI can make mistakes. OpenRouter and a model provider process messages. Leave out contact details, patient information and confidential records.', 'ai-guide-disclosure');
  const status = el('p', 'Checking availability…', 'ai-guide-status'); status.setAttribute('role', 'status');
  const retry = el('button', 'Check again', 'ai-guide-retry'); retry.type = 'button'; retry.hidden = true;
  const log = el('div', '', 'ai-guide-log'); log.setAttribute('role', 'log'); log.setAttribute('aria-label', 'AI conversation'); log.setAttribute('aria-live', 'polite');
  const starters = el('div', '', 'ai-guide-starters');
  const prompts = ['Where should my business start with AI?', 'How can I cut down on paperwork?', 'How do I introduce AI to my team?'];
  const form = el('form', '', 'ai-guide-form');
  const label = el('label', 'Your business question'); label.htmlFor = 'ai-guide-question';
  const input = el('textarea'); input.id = 'ai-guide-question'; input.name = 'question'; input.rows = 2; input.maxLength = 1600; input.required = true;
  const send = el('button', 'Send question', 'ai-guide-send'); send.type = 'submit';
  const footer = el('div', '', 'ai-guide-footer');
  const contact = el('button','Ask Anthony','guide-contact');
  contact.type='button';
  footer.append(contact, el('p','Share a short, editable summary with Anthony if you choose.'));
  const lead = el('form','','guide-lead');
  lead.hidden = true;
  const back = el('button','Back to chat');
  back.type='button';
  const note = el('p');
  lead.append(note);
  function field(label, name, type, max) {
    const wrapper=el('label',label);
    const n=el(type==='textarea'?'textarea':'input');
    if(type!=='textarea') n.type=type;
    n.name=name; n.required=true; n.maxLength=max;
    wrapper.append(n); lead.append(wrapper); return n;
  }
  const first=field('First name','firstname','text',100);
  first.autocomplete='given-name';
  const email=field('Email','email','email',254);
  email.autocomplete='email';
  const question=field('What would you like help with?','message','textarea',1200);
  const trap=el('input'); trap.name='contact_website'; trap.autocomplete='off'; trap.hidden=true;
  const consentLabel=el('label','','guide-consent');
  const consent=el('input');consent.type='checkbox';consent.required=true;
  consentLabel.append(consent,el('span','I agree to save these details, including any summary above, with my contact record and be contacted about this request.'));
  const submitLead=el('button','Request a reply','ai-guide-send');
  submitLead.type='submit';
  const feedback=el('p');feedback.setAttribute('role','status');feedback.tabIndex=-1;
  lead.append(trap,consentLabel,submitLead,feedback,back);
  const chat=el('div','','guide-chat');
  form.append(label,input,send);
  chat.append(privacy,status,retry,log,starters,form,footer);
  dialog.append(header,chat,lead);document.body.append(launcher,dialog);
  const title=heading.textContent;
  const schedule=el('button','Book a discovery call','guide-contact ai-guide-send');
  schedule.type='button';footer.prepend(schedule);
  const times=el('label','Choose a time · 30 minutes');
  const select=el('select');select.name='slot';
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  const formatSlot=iso=>new Intl.DateTimeFormat(undefined,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(new Date(iso));
  times.append(select,el('small','Times shown in '+zone));lead.insertBefore(times,first.parentNode);
  const summary=field('Conversation summary · optional','summary','textarea',600);
  summary.required=false;summary.rows=3;
  const summaryWrap=summary.parentNode;
  lead.insertBefore(summaryWrap,consentLabel);
  const hint=el('small','');summaryWrap.append(hint);
  const refresh=el('button','Refresh times');refresh.type='button';times.after(refresh);
  let booking=false,attempt=0,finished=false,sending=false,edited=false;
  summary.oninput=()=>{edited=true;consent.checked=false};
  select.onchange=()=>{consent.checked=false;feedback.textContent=select.value?'Review your selection • '+formatSlot(select.value):''};
  async function loadTimes(){
    const current=++attempt;
    select.replaceChildren(new Option('Checking availability…',''));
    submitLead.disabled=refresh.disabled=true;consent.checked=false;
    try{
      const r=await fetch('/api/discovery',{cache:'no-store',signal:AbortSignal.timeout(12000)});
      const data=await r.json();
      if(current!==attempt)return;
      if(!r.ok||!Array.isArray(data.slots))throw Error();
      select.replaceChildren(new Option(data.slots.length?'Select a time':'No openings in the next 21 days',''));
      for(const t of data.slots)select.add(new Option(formatSlot(t),t));
      submitLead.disabled=!data.slots.length;
      feedback.textContent=data.slots.length?'':'Choose Ask Anthony to request another time.';
    }catch{
      if(current===attempt){select.replaceChildren(new Option('Times unavailable',''));feedback.textContent='Please refresh or go back and choose Ask Anthony.'}
    }finally{if(current===attempt)refresh.disabled=false}
  }
  refresh.onclick=loadTimes;
  let draftVersion='';
  async function draft(){
    const visitor=history.filter(m=>m.role==='user');
    summaryWrap.hidden=!visitor.length;
    const version=JSON.stringify(visitor);
    if(!visitor.length||edited||draftVersion===version)return;
    draftVersion=version;summary.value='';hint.textContent='Preparing a short summary…';
    try{
      const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json','X-Guide-Mode':'summary'},body:JSON.stringify({messages:visitor}),signal:AbortSignal.timeout(20000)});
      const data=await r.json();
      if(version!==draftVersion||finished||sending)return;
      if(!r.ok||!data.summary)throw Error();
      if(!edited&&!consent.checked)summary.value=data.summary.slice(0,600);
      hint.textContent='Edit or clear this before sending. Only the displayed details are saved.';
    }catch{if(version===draftVersion)hint.textContent='Add brief business context if you like. Your chat transcript stays out of the request.'}
  }
  function switchView(handoff,call=false){
    if(sending)return;
    booking=call;attempt++;consent.checked=false;
    if(!handoff&&!finished)feedback.textContent='';
    heading.textContent=handoff?(call?'Discovery call':'Ask Anthony'):title;
    chat.hidden=handoff;lead.hidden=!handoff;dialog.scrollTop=0;
    if(handoff){
      times.hidden=refresh.hidden=!call;select.required=call;
      submitLead.disabled=false;submitLead.textContent=call?'Confirm discovery call':'Request a reply';
      note.textContent=call?'Choose a time and review what Anthony will receive. Leave out patient and confidential information.':'Review the details for your email reply. Leave out patient and confidential information.';
      question.required=!call;question.parentNode.firstChild.textContent=call?'What should we discuss? · optional':'What would you like help with?';
      feedback.textContent='';draft();if(call)loadTimes();
    }
    (handoff?(call?select:first):finished?close:contact).focus({preventScroll:true});
  }
  schedule.onclick=()=>switchView(true,true);
  contact.onclick=()=>switchView(true);
  back.onclick=()=>switchView(false);
  lead.addEventListener('submit',async event=>{
    event.preventDefault();
    if(sending||finished||submitLead.disabled||!lead.reportValidity())return;
    if(booking&&(!select.value||!consent.checked))return;
    if(!first.value.trim()||(!booking&&!question.value.trim())){feedback.textContent='Please enter your name and question.';return;}
    const payload={firstname:first.value.trim(),email:email.value.trim(),message:question.value.trim()||'Discovery call requested',
      consent:consent.checked,contact_website:trap.value,interest:'Sovereign AI Guide',pageUrl:location.origin+location.pathname,
      ...(summary.value.trim()?{summary:summary.value.trim()}:{}),...(booking?{slot:select.value,workflow:'Confirm discovery call'}:{})};
    sending=true;
    for(const n of lead.elements)n.disabled=true;
    feedback.textContent=booking?'Confirming with the calendar…':'Sending your request…';
    try{
      const response=await fetch('/api/leads',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(45000)});
      const result=await response.json();
      if(booking&&response.status===409){await loadTimes();feedback.textContent='That time is no longer available. Please choose another.';return}
      if(booking&&[429,503].includes(response.status)){feedback.textContent='Booking is unavailable right now. Please go back and choose Ask Anthony.';return}
      if(!response.ok||result.ok!==true||booking&&(!result.booked||result.slot!==payload.slot))throw Error();
      finished=true;lead.reset();
      for(const n of lead.children)if(n!==feedback&&n!==back)n.hidden=true;
      contact.hidden=schedule.hidden=true;
      footer.replaceChildren(el('p',booking?'Discovery call confirmed for '+formatSlot(payload.slot):'Your email request was received.'));
      feedback.textContent=booking?'Your discovery call is confirmed for '+formatSlot(payload.slot)+'.'+(result.followup===false?' We could not confirm the follow-up note. Please email Anthony@sovereign-hq.com.':''):'Thanks. Our team received your request for an email reply. No meeting has been booked.';
      feedback.focus();
    }catch{
      feedback.textContent=booking?'We couldn’t verify this booking. Please check your inbox or contact Anthony@sovereign-hq.com before trying again.':'We couldn’t confirm delivery. Please email Anthony@sovereign-hq.com or call 848.391.1819.';
    }finally{
      sending=false;
      for(const n of lead.elements)n.disabled=false;
      if(booking&&select.options.length<2)submitLead.disabled=true;
    }
  });
  let available = false, busy = false, checking = false, history = [], controller;
  function controls() { schedule.disabled=contact.disabled=busy; input.disabled = send.disabled = !available || busy; for (const b of starters.children) b.disabled = !available || busy; retry.disabled = checking; }
  async function check() {
    if (checking) return;
    checking = true; status.textContent = 'Checking availability…'; controls();
    try {
      const r = await fetch('/api/chat', { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000), cache: 'no-store' });
      const data = r.ok ? await r.json() : null; available = data?.available === true;
    } catch { available = false; }
    checking = false; retry.hidden = available; starters.hidden=!available||history.length>0;form.hidden=!available;
    status.textContent = available ? 'Choose a question or describe a daily task.' : 'The AI guide is being connected. Choose Ask Anthony below to explore your next step.';
    controls();
  }
  function message(text, who) { const n = el('p', '', `ai-guide-message ai-guide-message--${who}`); n.append(el('strong', who === 'user' ? 'You' : 'AI guide'), el('span', text)); log.append(n); log.scrollTop = log.scrollHeight; return n; }
  const allowed = new Set(['https://sealey.ai/learn/where-to-start-with-ai-governance', 'https://sealey.ai/learn/change-management-for-ai', 'https://sealey.ai/learn/make-your-company-ai-legible', 'https://sealey.ai/learn/human-ai-partnership']);
  function context(question) {
    let messages = [...history, { role: 'user', content: question }];
    while (messages.length > 11 || messages.reduce((n, m) => n + m.content.length, 0) > 7000) messages.splice(0, 2);
    return messages;
  }
  async function submit(question) {
    question = question.trim(); if (!question || !available || busy) return;
    busy = true; starters.hidden=true; controls(); const messages = context(question); message(question, 'user'); input.value = ''; status.textContent = 'Thinking through a useful first step…';
    controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages }), signal: controller.signal });
      const data = await r.json();
      if (!r.ok || typeof data.reply !== 'string' || !data.reply.trim()) throw new Error(r.status === 429 ? 'This chat has reached its current request limit. Please choose Ask Anthony below.' : 'The AI guide could not answer right now. Please try again or choose Ask Anthony below.');
      const answer = data.reply.slice(0, 6000); const replyNode = message(answer, 'assistant');
      history = [...messages, { role: 'assistant', content: answer.slice(0, 3000) }];
      while (history.length > 10 || history.reduce((n, m) => n + m.content.length, 0) > 5400) history.splice(0, 2);
      const safe = Array.isArray(data.sources) ? data.sources.filter(s => allowed.has(s?.url)).slice(0, 4) : [];
      if (safe.length) { const links = el('div', '', 'ai-guide-reading'); links.append(el('span', 'Related reading')); for (const s of safe) { const a = el('a', String(s.title || 'Read more').slice(0, 120)); a.href = s.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; links.append(a); } log.append(links); }
      status.textContent = 'What would help you take the next step?';
      log.scrollTop = replyNode.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop;
    } catch (error) { status.textContent = error.name === 'AbortError' ? 'The answer took too long. Please try again or choose Ask Anthony below.' : error.message.startsWith('This chat') || error.message.startsWith('The AI guide') ? error.message : 'Chat is temporarily unavailable. Please try again or choose Ask Anthony below.'; retry.hidden = false; }
    finally { clearTimeout(timer); busy = false; controls(); if (dialog.open && !chat.hidden) input.focus({preventScroll:true}); }
  }
  for (const prompt of prompts) { const b = el('button', prompt); b.type = 'button'; b.addEventListener('click', () => submit(prompt)); starters.append(b); }
  form.addEventListener('submit', e => { e.preventDefault(); submit(input.value); });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => launcher.focus());
  retry.addEventListener('click', check);
  launcher.addEventListener('click', () => { dialog.showModal(); close.focus(); if (!available) check(); });
  controls();
  // The launcher yields to the real contact/footer area instead of covering mobile CTAs.
  const end = document.querySelector('body > footer');
  if (end && 'IntersectionObserver' in window) new IntersectionObserver(entries => { launcher.classList.toggle('ai-guide-launcher--away', entries[0].isIntersecting); }, { threshold: 0 }).observe(end);
})();
