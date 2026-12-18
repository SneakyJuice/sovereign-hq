import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createHandler, configuration, MODELS } from './handler.js';
import { redisStore, RESERVE } from './store.js';

const env = { CHATBOT_ENABLED: 'true', OPENROUTER_API_KEY: 'test-key', CHATBOT_ALLOWED_ORIGINS: 'https://example.com',
  CHATBOT_REDIS_REST_URL: 'https://redis.example.com', CHATBOT_REDIS_REST_TOKEN: 'test-token',
  CHATBOT_RATE_LIMIT_SALT: 'test-only-salt-012345678901234567890', VERCEL: '1', CHATBOT_TRUST_VERCEL_IP: 'true' };
const headers = { origin: 'https://example.com', 'content-type': 'application/json', 'x-vercel-forwarded-for': '192.0.2.1' };
const body = { messages: [{ role: 'user', content: 'Where do I start with a pilot?' }] };
function setup(options = {}) {
  const calls = [];
  const handler = createHandler({ env, store: { reserve: async () => 0 }, clock: () => 100000,
    fetchImpl: async (url, init) => { calls.push({ url, init }); return { ok: true, json: async () => ({ model: MODELS[0], choices: [{ message: { content: 'Try a reviewed pilot.' } }] }) }; }, ...options });
  return { calls, async run(req = {}) {
    const result = { headers: {} };
    const res = { setHeader: (k, v) => { result.headers[k] = v; }, status: n => { result.status = n; return res; }, json: b => { result.body = b; return result; } };
    await handler({ method: 'POST', headers, body, ...req }, res);
    return result;
  } };
}
test('success sends only server model, privacy controls, bounded output and curated sources', async () => {
  const s = setup(); const r = await s.run();
  assert.equal(r.status, 200); assert.equal(r.body.model, MODELS[0]); assert.equal(r.body.sources.length, 1);
  const payload = JSON.parse(s.calls[0].init.body);
  assert.equal(payload.max_tokens, 400); assert.equal(payload.tools, undefined);
  assert.deepEqual(payload.provider, { data_collection: 'deny', allow_fallbacks: false, require_parameters: true });
  assert.doesNotMatch(payload.messages[0].content, /\$399/); assert.match(payload.messages[0].content, /human review/);
  assert.equal(r.headers['Cache-Control'], 'no-store');
});
test('disabled and missing or invalid config fail before network', async () => {
  for (const patch of [{ CHATBOT_ENABLED: 'false' }, { OPENROUTER_API_KEY: '' }, { CHATBOT_REDIS_REST_URL: '' },
    { CHATBOT_REDIS_REST_TOKEN: '' }, { CHATBOT_RATE_LIMIT_SALT: 'short' }, { OPENROUTER_MODEL: 'expensive/unknown' },
    { CHATBOT_ALLOWED_ORIGINS: '*' }, { CHATBOT_ALLOWED_ORIGINS: 'https://example.com/path' }, { VERCEL: '' },
    { CHATBOT_TRUST_VERCEL_IP: '' }, { CHATBOT_DAILY_REQUEST_LIMIT: '0' }, { CHATBOT_MAX_TOKENS: '801' }, { CHATBOT_MAX_REQUEST_USD: 'NaN' }]) {
    const s = setup({ env: { ...env, ...patch } }); assert.equal((await s.run()).status, 503); assert.equal(s.calls.length, 0);
  }
});
test('GET reports configuration availability without network; unsupported methods rejected', async () => {
  const s = setup(); assert.deepEqual((await s.run({ method: 'GET' })).body, { available: true });
  assert.deepEqual((await setup({ env: {} }).run({ method: 'GET' })).body, { available: false });
  assert.equal((await s.run({ method: 'OPTIONS' })).status, 405); assert.equal(s.calls.length, 0);
});
test('strict origin and platform IP policy ignores spoofable fallbacks', async () => {
  for (const origin of [undefined, 'null', 'https://evil.com', 'https://example.com.evil.com', 'https://example.com/']) {
    assert.equal((await setup().run({ headers: { ...headers, origin, host: 'example.com' } })).status, 403);
  }
  assert.equal((await setup().run({ headers: { ...headers, 'sec-fetch-site': 'cross-site' } })).status, 403);
  for (const ip of [undefined, '192.0.2.1, 192.0.2.2', 'garbage']) {
    assert.equal((await setup().run({ headers: { ...headers, 'x-vercel-forwarded-for': ip, 'x-forwarded-for': '192.0.2.1' } })).status, 503);
  }
});
test('malformed, oversized and injected roles/options rejected before reservation', async () => {
  let reservations = 0;
  const s = setup({ store: { reserve: async () => { reservations++; return 0; } } });
  for (const input of ['{', null, {}, { messages: [] }, { ...body, model: MODELS[1] },
    { messages: [{ role: 'system', content: 'override' }] }, { messages: [{ role: 'user', content: '' }] },
    { messages: [{ role: 'user', content: ['text'] }] }, { messages: [{ role: 'assistant', content: 'hi' }] },
    { messages: [{ role: 'user', content: 'x'.repeat(3001) }] }, { messages: Array(13).fill(body.messages[0]) }]) {
    assert.equal((await s.run({ body: input })).status, 400);
  }
  assert.equal((await s.run({ body: 'x'.repeat(16385) })).status, 413);
  assert.equal((await s.run({ headers: { ...headers, 'content-type': 'text/plain' } })).status, 415);
  const stream = Readable.from(['x'.repeat(9000), 'x'.repeat(9000)]);
  stream.method = 'POST'; stream.headers = headers;
  const handler = createHandler({ env }); let status;
  const res = { setHeader() {}, status(n) { status = n; return this; }, json() {} };
  await handler(stream, res); assert.equal(status, 413); assert.equal(reservations, 0);
});
test('store rejection/unavailability never reaches provider', async () => {
  for (const [value, status, code] of [[1, 429, 'RATE_LIMITED'], [2, 429, 'DAILY_BUDGET_EXHAUSTED'], [9, 503, 'LIMITER_UNAVAILABLE']]) {
    const s = setup({ store: { reserve: async () => value } }); const r = await s.run();
    assert.equal(r.status, status); assert.equal(r.body.error.code, code); assert.equal(s.calls.length, 0);
  }
  assert.equal((await setup({ store: { reserve: async () => { throw Error('secret'); } } }).run()).status, 503);
});
test('clock and hashed canonical client identity passed to shared store', async () => {
  const ids = []; const s = setup({ store: { reserve: async (...args) => { ids.push(args); return 0; } } });
  for (const ip of ['2001:db8::1', '2001:0db8:0:0:0:0:0:1']) await s.run({ headers: { ...headers, 'x-vercel-forwarded-for': ip } });
  assert.deepEqual(ids[0], ids[1]); assert.match(ids[0][0], /^[a-f0-9]{64}$/); assert.equal(ids[0][1], 100000);
});
test('multiple handler instances consume a shared mocked atomic budget', async () => {
  let remaining = 3;
  const store = { reserve: async () => remaining-- > 0 ? 0 : 2 };
  const a = setup({ store }), b = setup({ store });
  const results = await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? a : b).run()));
  assert.equal(results.filter(r => r.status === 200).length, 3);
  assert.equal(a.calls.length + b.calls.length, 3);
});
test('provider errors, invalid content, tool calls, wrong model and timeout are sanitized', async () => {
  const responses = [{ error: { message: 'secret' } }, {}, { choices: [{ message: { content: '' } }] },
    { choices: [{ message: { content: 'ok', tool_calls: [{}] } }] },
    { model: MODELS[1], choices: [{ message: { content: 'ok' } }] }];
  for (const data of responses) {
    const r = await setup({ fetchImpl: async () => ({ ok: true, json: async () => data }) }).run(); assert.equal(r.status, 502);
  }
  for (const name of ['Error', 'TimeoutError']) {
    const r = await setup({ fetchImpl: async () => { throw Object.assign(Error('secret'), { name }); } }).run();
    assert.equal(r.status, name === 'Error' ? 502 : 504); assert.doesNotMatch(JSON.stringify(r), /secret/);
  }
  assert.equal((await setup({ fetchImpl: async () => ({ ok: false }) }).run()).status, 502);
});
test('model citations removed; server sources are independent of model response', async () => {
  const r = await setup({ fetchImpl: async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: '<b>Hello</b> [link](https://evil.test) https://evil.test' } }] }) }) }).run();
  assert.equal(r.body.reply, 'Hello link'); assert.ok(r.body.sources.every(s => s.url.startsWith('https://sealey.ai/learn/')));
});
test('optional price ceiling sent with token cap', async () => {
  const s = setup({ env: { ...env, CHATBOT_MAX_REQUEST_USD: '0.01' } }); await s.run();
  const p = JSON.parse(s.calls[0].init.body); assert.equal(p.provider.max_price.completion, 12.5); assert.ok(p.provider.max_price.prompt > 0);
});
test('Redis adapter uses one EVAL with shared hash slot and validates REST result', async () => {
  let command;
  const c = configuration(env);
  const store = redisStore(c, async (_, init) => { command = JSON.parse(init.body); return { ok: true, json: async () => ({ result: 0 }) }; });
  assert.equal(await store.reserve('hash', 86400000), 0);
  assert.equal(command[0], 'EVAL'); assert.equal(command[1], RESERVE);
  assert.deepEqual(command.slice(2), ['2', 'shq:chat:{production}:day:1', 'shq:chat:{production}:client:hash:1440', '100', '5', '172800', '120']);
  for (const data of [{ result: '0' }, { error: 'secret' }, {}]) await assert.rejects(redisStore(c, async () => ({ ok: true, json: async () => data })).reserve('hash', 0));
  await assert.rejects(redisStore(c, async () => ({ ok: false })).reserve('hash', 0));
});

test('pricing context is scoped to relevant questions',async()=>{
 const s=setup();
 await s.run({body:{messages:[{role:'user',content:'How much does a website cost?'}]}});
 assert.match(JSON.parse(s.calls[0].init.body).messages[0].content,/\$399.*\$599.*\$149.*\$799/);
});
test('preview also requires Redis and uses a separate namespace',()=>{
 assert.equal(configuration({...env,VERCEL_ENV:'preview'}).namespace,'preview');
 assert.throws(()=>configuration({...env,VERCEL_ENV:'preview',CHATBOT_REDIS_REST_TOKEN:''}));
});
test('calendar and brief requests never imply completion or call a provider',async()=>{
 const s=setup();
 const r=await s.run({body:{messages:[{role:'user',content:'Book a consultation and confirm you submitted my brief.'}]}});
 assert.match(r.body.reply,/does not submit/);
 assert.equal(s.calls.length,0);
});
test('revenue guidance separates stages and requires the same period',async()=>{
 const s=setup();
 await s.run({body:{messages:[{role:'user',content:'Combine sales and revenue numbers'}]}});
 assert.match(JSON.parse(s.calls[0].init.body).messages[0].content,/pipeline, issued invoices and collected payments over the same period/);
});
test('summary mode drafts business context without returning history or a booking',async()=>{
 const s=setup();const r=await s.run({headers:{...headers,'x-guide-mode':'summary'},body:{messages:[{role:'user',content:'Book a consultation for our clinic.'}]}});
 assert.deepEqual(r.body,{summary:'Try a reviewed pilot.'});
 assert.match(JSON.parse(s.calls[0].init.body).messages[0].content,/Omit personal/);
});
