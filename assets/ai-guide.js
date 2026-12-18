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
  footer.append(contact, el('p','Request a personal reply. Only details you choose to send will be shared with our team.'));
  const lead = el('form','','guide-lead');
  lead.hidden = true;
  const back = el('button','Back to chat');
  back.type='button';
  const note = el('p','Ask for a personal reply by email. Your conversation stays out of this request. Please omit patient and confidential details.');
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
  consentLabel.append(consent,el('span','I agree that Sovereign HQ may store these details and contact me about this request.'));
  const submitLead=el('button','Request a reply','ai-guide-send');
  submitLead.type='submit';
  const feedback=el('p');feedback.setAttribute('role','status');feedback.tabIndex=-1;
  lead.append(trap,consentLabel,submitLead,feedback,back);
  const chat=el('div','','guide-chat');
  form.append(label,input,send);
  chat.append(privacy,status,retry,log,starters,form,footer);
  dialog.append(header,chat,lead);document.body.append(launcher,dialog);
  const title=heading.textContent;
  function switchView(handoff){
    heading.textContent=handoff?'Ask Anthony':title;
    chat.hidden=handoff;lead.hidden=!handoff;dialog.scrollTop=0;
    (handoff?(submitLead.disabled?feedback:first):contact).focus();
  }
  contact.addEventListener('click',()=>switchView(true));
  back.addEventListener('click',()=>switchView(false));
  lead.addEventListener('submit',async event=>{
    event.preventDefault();
    if(submitLead.disabled||!lead.reportValidity())return;
    if(!first.value.trim()||!question.value.trim()){feedback.textContent='Please enter your name and question.';return;}
    const payload={firstname:first.value.trim(),email:email.value.trim(),message:question.value.trim(),
      consent:consent.checked,contact_website:trap.value,interest:'Sovereign AI Guide',pageUrl:location.origin+location.pathname};
    submitLead.disabled=true;feedback.textContent='Sending your request…';
    try{
      const response=await fetch('/api/leads',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(30000)});
      const result=await response.json();
      if(!response.ok||result.ok!==true)throw Error();
      lead.reset();
      for(const n of lead.children)if(n!==feedback&&n!==back)n.hidden=true;
      feedback.textContent='Thanks. Our team received your request for an email reply. No meeting has been booked.';
      if(!lead.hidden)feedback.focus();
    }catch{
      feedback.textContent='We couldn’t confirm delivery. Please email Anthony@sovereign-hq.com or call 848.391.1819.';
      submitLead.disabled=false;
    }
  });
  let available = false, busy = false, checking = false, history = [], controller;
  function controls() { input.disabled = send.disabled = !available || busy; for (const b of starters.children) b.disabled = !available || busy; retry.disabled = checking; }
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
