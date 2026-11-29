import { readFile } from 'node:fs/promises';
import { timingSafeEqual, createHash } from 'node:crypto';
import { AppError } from './errors.js';
import { Sessions, RateLimiter } from './sessions.js';
import { context, turn, object } from './validate.js';
import { buildInstructions } from './tutor.js';

const STATIC = new Map([
  ['/', ['index.html','text/html']], ['/app.js',['app.js','text/javascript']],
  ['/styles.css',['styles.css','text/css']], ['/favicon.svg',['favicon.svg','image/svg+xml']],
]);
const MAX_BODY_BYTES = 800_000;
const MAX_CONTEXT_BYTES = 2_000_000;
function equal(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x,y);
}
async function jsonBody(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw new AppError(415, 'invalid_content_type', 'Use application/json.');
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new AppError(413, 'request_too_large', 'Request is too large.');
    chunks.push(chunk);
  }
  try { return object(JSON.parse(Buffer.concat(chunks).toString())); }
  catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(400, 'invalid_json', 'Request body must be valid JSON.');
  }
}
function cookieId(req) {
  return (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith('sm_session='))?.slice(11);
}
export function createApp({ config, provider, publicDir = new URL('../public/', import.meta.url),
  sessions = new Sessions(), limiter = new RateLimiter(), globalLimiter = new RateLimiter({ maximum: 200 }) }) {
  const send = (res,status,value) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(value));
  };
  function getSession(req,res,create = false) {
    let s = sessions.get(cookieId(req));
    if (!s && create) s = sessions.create(!config.accessCode);
    if (!s) throw new AppError(401, 'session_expired', 'Your session expired. Refresh the page to begin again.');
    sessions.touch(s);
    res.setHeader('Set-Cookie', `sm_session=${s.id}; Path=/; HttpOnly; SameSite=Strict; Max-Age=1800${config.production ? '; Secure' : ''}`);
    return s;
  }
  const handler = async (req,res) => {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try {
      const pathname = new URL(req.url, config.origin).pathname;
      if (req.method === 'GET' && STATIC.has(pathname)) {
        const [file,type] = STATIC.get(pathname);
        const data = await readFile(new URL(file,publicDir));
        res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' }); return res.end(data);
      }
      if (req.method === 'GET' && pathname === '/healthz') return send(res,200,{ status:'ok' });
      if (!pathname.startsWith('/api/')) throw new AppError(404,'not_found','Not found.');
      // Count attempts before authentication and JSON parsing. No proxy headers are trusted.
      limiter.take(req.socket.remoteAddress || 'unknown'); globalLimiter.take('process');
      if (req.method === 'GET' && pathname === '/api/session') {
        const s = getSession(req,res,true);
        return send(res,200,{ configured:config.configured, missing:config.missing, csrf:s.csrf,
          authorized:s.authorized, course:s.context.course, level:s.context.level,
          transcript:s.authorized?s.transcript:[], turns:s.authorized?s.turns:0 });
      }
      if (!['/api/login','/api/chat','/api/conversation'].includes(pathname)) throw new AppError(404,'not_found','Not found.');
      if (req.method !== 'POST') throw new AppError(405,'method_not_allowed','Use POST.');
      if (req.headers.origin !== config.origin) throw new AppError(403,'origin_rejected','This website origin is not allowed.');
      const s = getSession(req,res);
      if (!equal(s.csrf,req.headers['x-csrf-token'])) throw new AppError(403,'csrf_rejected','Refresh the page and try again.');
      const body = await jsonBody(req);
      if (pathname === '/api/login') {
        if (config.accessCode && !equal(config.accessCode,body.code)) throw new AppError(401,'invalid_access_code','Incorrect access code.');
        s.authorized = true; return send(res,200,{ authorized:true });
      }
      if (!s.authorized) throw new AppError(401,'login_required','Enter the reviewer access code first.');
      if (s.pending) throw new AppError(409,'request_pending','Wait for the current reply to finish.');
      if (pathname === '/api/conversation') {
        sessions.reset(s,context(body)); return send(res,200,{ transcript:[], turns:0, ...s.context });
      }
      if (!config.configured) throw new AppError(503,'configuration_required','Set OPENAI_API_KEY and OPENAI_MODEL on the server, then restart.');
      const value = turn(body);
      if (typeof body.requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.requestId)) throw new AppError(400,'invalid_input','A UUID requestId is required.');
      const digest = createHash('sha256').update(JSON.stringify(value)).digest('hex');
      const cached = s.requests.get(body.requestId);
      if (cached) {
        if (cached.digest !== digest) throw new AppError(409,'request_conflict','This request ID belongs to a different message.');
        return send(res,200,cached.result);
      }
      if (s.turns >= 30) throw new AppError(409,'turn_limit','Start a new conversation to continue after 30 replies.');
      const content = [{ type:'input_text', text:value.message }];
      if (value.image) content.push({ type:'input_image', image_url:value.image, detail:'auto' });
      const input = [...s.input, { role:'user', content }];
      if (Buffer.byteLength(JSON.stringify(input)) > MAX_CONTEXT_BYTES) throw new AppError(413,'context_limit','This conversation is full. Start a new chat.');
      s.pending = true;
      try {
        const result = await provider({ instructions:buildInstructions(s.context), input });
        const next = [...input,...result.output];
        if (Buffer.byteLength(JSON.stringify(next)) > MAX_CONTEXT_BYTES) throw new AppError(413,'context_limit','This conversation is full. Start a new chat.');
        // Commit only after a successful provider reply, so failed turns can be retried.
        s.input = next; s.turns++;
        s.transcript.push({ role:'user', text:value.message, image:value.image },{ role:'assistant', text:result.reply });
        sessions.touch(s);
        const response = { reply:result.reply, turns:s.turns };
        s.requests.set(body.requestId,{digest,result:response});
        return send(res,200,response);
      } finally { s.pending = false; }
    } catch (error) {
      if (res.writableEnded || res.destroyed) return;
      if (error.status === 429) res.setHeader('Retry-After','60');
      send(res,error.status || 500,{ error:{ code:error.code || 'internal_error', message:error.status?error.message:'An unexpected server error occurred. Please retry.' } });
    }
  };
  return { handler, sweep:() => sessions.sweep() };
}
