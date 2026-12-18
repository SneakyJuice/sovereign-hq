// One atomic reservation across every instance sharing this Redis database.
export const RESERVE = `
local daily = tonumber(redis.call('GET', KEYS[1]) or '0')
local client = tonumber(redis.call('GET', KEYS[2]) or '0')
if daily >= tonumber(ARGV[1]) then return 2 end
if client >= tonumber(ARGV[2]) then return 1 end
redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], ARGV[3])
redis.call('INCR', KEYS[2])
redis.call('EXPIRE', KEYS[2], ARGV[4])
return 0`;

export function redisStore(config, fetchImpl) {
  return {
    async reserve(client, now) {
      const day = Math.floor(now / 86400000);
      const minute = Math.floor(now / 60000);
      const response = await fetchImpl(config.redisUrl, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3000),
        headers: { Authorization: `Bearer ${config.redisToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(['EVAL', RESERVE, '2', `shq:chat:{${config.namespace}}:day:${day}`, `shq:chat:{${config.namespace}}:client:${client}:${minute}`,
          String(config.daily), String(config.rate), '172800', '120']),
      });
      if (!response.ok) throw new Error('store');
      const data = await response.json();
      if (data.error || ![0, 1, 2].includes(data.result)) throw new Error('store');
      return data.result;
    },
  };
}
