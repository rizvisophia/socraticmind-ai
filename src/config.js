export function loadConfig(env = process.env) {
  const integer = (key, fallback, min, max) => {
    const value = Number(env[key] || fallback);
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new Error(`${key} must be an integer between ${min} and ${max}.`);
    }
    return value;
  };
  const port = integer('PORT', 3000, 1, 65535);
  const production = env.NODE_ENV === 'production';
  const origin = env.APP_ORIGIN || `http://localhost:${port}`;
  const url = new URL(origin);
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) {
    throw new Error('APP_ORIGIN must be an exact http(s) origin, without a trailing slash.');
  }
  const accessCode = env.APP_ACCESS_CODE || '';
  if (production && (url.protocol !== 'https:' || accessCode.length < 24)) {
    throw new Error('Production requires HTTPS APP_ORIGIN and APP_ACCESS_CODE with at least 24 characters.');
  }
  const apiKey = (env.OPENAI_API_KEY || '').trim();
  const model = (env.OPENAI_MODEL || '').trim();
  return {
    port, production, origin, accessCode, apiKey, model,
    host: env.HOST || '127.0.0.1',
    configured: Boolean(apiKey && model),
    missing: [!apiKey && 'OPENAI_API_KEY', !model && 'OPENAI_MODEL'].filter(Boolean),
    maxOutputTokens: integer('OPENAI_MAX_OUTPUT_TOKENS', 1500, 128, 8192),
    timeoutMs: integer('OPENAI_TIMEOUT_MS', 45000, 1000, 120000),
  };
}
