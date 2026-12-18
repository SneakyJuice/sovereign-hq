# Sovereign AI Guide

Protected preview branch preview/ghl-intake-1218 uses a seven-day $1 total test key, five requests per IP per minute per instance and a provider price filter. Local counters reset on restart. The key cap is the shared preview cost control. Never reuse this mode for public access. Ask Anthony sends only form details with consent directly to /api/leads. Production needs separate approval, an owned capped key and shared Redis settings below.

```sh
node --test chatbot/handler.test.js
```

## Integration

POST same-origin `/api/chat`, Content-Type `application/json`, body:
`{"messages":[{"role":"user","content":"Where should I start with AI?"}]}`.
Success: `{reply:string,sources:[{title,url}],model:string}`. Failure:
`{error:{code,message}}`. Render reply with `textContent`, never HTML/Markdown rendering.
Sources are relevant curated reading selected from the latest user question, not model-generated citations or proof of each sentence. Never turn model text into trusted links.
GET returns `{available:true}` only when required server configuration validates, otherwise `{available:false}`. This is a configuration check, not proof of live Redis/provider health; POST performs those checks. It does not contact either provider or disclose secrets.

Input: 16 KiB JSON, 1–12 messages, 3,000 characters each, 8,000 total; only user/assistant roles, first/last user. Extra request/message fields rejected. History is caller-supplied and untrusted. No tools, plugins, external actions, model override, retries or model fallback. Provider tool-call responses are rejected. Prompt boundaries do not guarantee model compliance; human review remains necessary.

## Server-only environment

Example values below are placeholders, not credentials. Never expose them in frontend bundles or NEXT_PUBLIC/VITE variables.

```dotenv
CHATBOT_ENABLED=false
OPENROUTER_API_KEY=<server-secret>
OPENROUTER_MODEL=google/gemini-3.5-flash-lite
CHATBOT_ALLOWED_ORIGINS=https://your-exact-preview.vercel.app
CHATBOT_REDIS_REST_URL=https://your-database.upstash.io
CHATBOT_REDIS_REST_TOKEN=<server-secret>
CHATBOT_RATE_LIMIT_SALT=<random-secret-at-least-32-characters>
CHATBOT_TRUST_VERCEL_IP=true
CHATBOT_DAILY_REQUEST_LIMIT=100
CHATBOT_CLIENT_REQUESTS_PER_MINUTE=5
CHATBOT_MAX_TOKENS=400
CHATBOT_TIMEOUT_MS=15000
# Optional conservative request ceiling in USD:
# CHATBOT_MAX_REQUEST_USD=0.01
```

`VERCEL=1` must be supplied by the real Vercel deployment environment. Do not set this to simulate platform trust on a public non-Vercel server. Salt should contain at least 32 random bytes generated securely. Model allowlist is fixed in `handler.js`: Flash Lite (default), Flash, Claude Haiku 4.5 and DeepSeek V4 Pro, using the exact owner-approved IDs. No autonomous fallback. Current model price research is recorded in the workspace docs/chatbot/OPENROUTER-EVALUATION.md; provider prices vary and must be checked before paid evaluations.

Limits default to 100 global reservations per UTC day and 5 per client per fixed UTC minute. Maximum configurable values: 10,000/day, 60/minute, 800 output tokens, 25,000 ms timeout. Fixed windows permit boundary bursts. Reservations count attempts, including provider errors/timeouts, with no refunds or retries. UTC windows use server clock; platform clock synchronization is required. The Redis script checks and increments both counters atomically in one EVAL using a common cluster hash slot. All instances/deployments sharing that database share the global budget. Use an isolated database for preview testing; never reset production counters to bypass limits. No in-memory production fallback exists. Redis must support EVAL, GET, INCR and EXPIRE and maintain durable, non-evicted counters; flushes, eviction or lost data reset protection. Confirm persistence and no-eviction configuration before enabling.

Origins are exact configured HTTPS origins, comma-separated without paths/trailing slashes. No wildcard, Host-derived trust or CORS reflection. Missing Origin is rejected. Each deployment should list only its own exact origin. This is browser origin protection, not authentication: non-browser clients can forge Origin. Durable quotas remain essential.

## Trusted client IP deployment policy

Only `x-vercel-forwarded-for` is consumed, and only when `VERCEL=1` and the explicit trust flag is set. Require direct ingress through Vercel's trusted edge, which must overwrite this header. Never trust user-set headers on another host, an unverified proxy chain, `X-Forwarded-For`, or Host. Validate the overwritten-header behavior for the actual deployment topology before enabling; otherwise leave disabled. Missing, multi-valued or invalid IP fails closed. IPv6 is canonicalized and HMAC-SHA256 hashed with the secret salt; raw IPs/messages are not persisted or logged by this code. Shared NAT users share limits; changing IP or IPv6 addresses can evade per-IP limits, so the global cap is mandatory. Salt rotation resets client identity but not daily budget. Redis holds only hashed client counter keys and global counters with expiry.

## Cost and data boundaries

`max_tokens` limits provider output. Optional request ceiling divides the budget between conservative input byte/framing bounds and maximum output, setting provider `max_price.prompt` and `max_price.completion` in USD/million tokens. This is a routing guardrail, not a billing guarantee for tokenization, provider overhead or additional charges. It does not replace an OpenRouter key credit/spend budget; configure that independently before enablement. Restrictive prices/privacy/parameter support may yield no eligible provider, which returns a sanitized error without fallback.

Provider routing uses `data_collection:deny`, `allow_fallbacks:false`, `require_parameters:true`, per the [official OpenRouter provider documentation](https://openrouter.ai/docs/guides/routing/provider-selection). These controls are not a blanket zero-retention/HIPAA promise. Requests leave the browser and are processed by the server, OpenRouter and provider. Configure platform/APM logging to avoid capturing request bodies/authorization headers; the handler has no visitor or secret logging.

## Future deployment checklist (not executed or authorized)

After separate authorization, deploy the existing project with this function and imported `chatbot/*.js` modules using Vercel Node 20+; ensure function duration exceeds the provider timeout plus Redis timeout (default total 18 seconds). Do not change the static build/package to integrate this backend. Configure secrets server-side and exact deployment origin; verify trusted IP overwrite, Redis persistence/atomic behavior, provider account privacy and key credit budget. Enable only after these checks and separately approved staging smoke tests. No production/domain operation is authorized by this README.

Missing/invalid config or disabled: HTTP 503 UNAVAILABLE. Missing Redis credentials fail before a provider call; unavailable/malformed Redis: 503 LIMITER_UNAVAILABLE. Denied origin: 403. Invalid JSON/schema: 400; too large: 413; wrong media type: 415. Rate/global exhaustion: 429. Provider failure: 502; timeout: 504. Responses never relay provider/Redis error text or secrets.

## Knowledge provenance and outstanding verification

`knowledge.js` is a compact refresh of the curated public `../chatbot/knowledge-base.md`, `sources.json`, `agent-instructions.md`, and evaluation cases, reviewed 2026-09-11, plus the three published service tiers reviewed 2026-12-18. No private files were used. Obsolete Chatbase processing claims were removed. The four founder-article URLs are copied from the approved registry; no model citation URL is trusted. Website-specific claims have no fabricated citation. No external content was bulk-crawled.
