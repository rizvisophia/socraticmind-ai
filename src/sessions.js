import { randomBytes } from 'node:crypto';
import { AppError } from './errors.js';
export class Sessions {
  constructor({ now = Date.now, ttlMs = 30 * 60_000, maximum = 50 } = {}) {
    this.now = now; this.ttlMs = ttlMs; this.maximum = maximum; this.items = new Map();
  }
  sweep() {
    for (const [id, session] of this.items) {
      if (session.expires <= this.now() && !session.pending) this.items.delete(id);
    }
  }
  get(id) {
    this.sweep();
    return this.items.get(id);
  }
  create(authorized = false) {
    this.sweep();
    if (this.items.size >= this.maximum) throw new AppError(503, 'session_capacity', 'The app is at session capacity. Try again later.');
    const s = {
      id: randomBytes(24).toString('hex'), csrf: randomBytes(24).toString('hex'),
      authorized, expires: this.now() + this.ttlMs, pending: false,
      context: { course: '', level: 'Auto' }, input: [], transcript: [], turns: 0, requests: new Map(),
    };
    this.items.set(s.id, s); return s;
  }
  touch(session) { session.expires = this.now() + this.ttlMs; }
  reset(s, context) { s.context = context; s.input = []; s.transcript = []; s.turns = 0; s.requests.clear(); }
}
export class RateLimiter {
  constructor({ now = Date.now, maximum = 40, windowMs = 60_000, maximumKeys = 1000 } = {}) {
    this.now = now; this.maximum = maximum; this.windowMs = windowMs;
    this.maximumKeys = maximumKeys; this.items = new Map();
  }
  take(key) {
    const now = this.now();
    for (const [k,v] of this.items) if (v.until <= now) this.items.delete(k);
    let bucket = this.items.get(key);
    if (!bucket) {
      if (this.items.size >= this.maximumKeys) throw new AppError(429, 'rate_limit', 'Request capacity reached. Try later.');
      bucket = { until: now + this.windowMs, count: 0 }; this.items.set(key,bucket);
    }
    if (++bucket.count > this.maximum) throw new AppError(429, 'rate_limit', 'Too many requests. Wait a minute and try again.');
  }
}
