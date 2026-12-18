import { createHandler } from '../chatbot/handler.js';

// Both environments fail closed if the shared store or provider is missing.
const env = process.env;
export default createHandler({ env: {
  ...env,
  CHATBOT_REDIS_REST_TOKEN: env.CHATBOT_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN,
  CHATBOT_REDIS_REST_URL: env.CHATBOT_REDIS_REST_URL || env.KV_REST_API_URL,
  CHATBOT_ALLOWED_ORIGINS: env.CHATBOT_ALLOWED_ORIGINS || env.LEAD_ALLOWED_ORIGINS,
  CHATBOT_TRUST_VERCEL_IP: env.VERCEL === '1' ? 'true' : 'false',
  CHATBOT_MAX_REQUEST_USD: env.CHATBOT_MAX_REQUEST_USD || '0.02'
} });
