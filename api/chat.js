import { createHandler } from '../chatbot/handler.js';

// A capped, expiring OpenRouter key is scoped to this protected preview only.
// Public deployments must use the shared Redis limiter and explicit settings.
const preview = process.env.VERCEL_ENV === 'preview' &&
  process.env.VERCEL_GIT_COMMIT_REF === 'preview/ghl-intake-1218';
const counters = new Map();
const previewStore = {
  async reserve(client, now) {
    const minute = Math.floor(now / 60000);
    for (const [id, item] of counters) if (item.minute !== minute) counters.delete(id);
    const count = counters.get(client)?.count || 0;
    if (count >= 5 || counters.size >= 100) return 1;
    counters.set(client, { minute, count: count + 1 });
    return 0;
  }
};
export default preview ? createHandler({
  env: { ...process.env, CHATBOT_ENABLED: 'true', CHATBOT_TRUST_VERCEL_IP: 'true',
    CHATBOT_ALLOWED_ORIGINS: process.env.LEAD_ALLOWED_ORIGINS,
    CHATBOT_RATE_LIMIT_SALT: process.env.OPENROUTER_API_KEY,
    CHATBOT_MAX_REQUEST_USD: '0.02' },
  store: previewStore
}) : createHandler();
