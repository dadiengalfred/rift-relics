// Admin dashboard API. The username and password live only in server environment
// variables (ADMIN_USERNAME, ADMIN_PASSWORD); the browser never sees them, and the
// stats are only sent to a browser holding a session cookie signed with them.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { createDefaultRpcTransport, createSolanaRpcFromTransport } from '@solana/kit';
import { loadStats } from './src/contract/stats.js';

const COOKIE = 'rr_admin';
const SESSION_MS = 12 * 60 * 60 * 1000;
const sha = (s) => createHash('sha256').update(s).digest();
const same = (a, b) => timingSafeEqual(sha(String(a)), sha(String(b)));

// Server-side JSON-RPC with retries. The Origin header lets a domain-locked key accept it.
export function serverRpc(url, origin) {
  const base = createDefaultRpcTransport({ url, ...(origin && { headers: { origin } }) });
  return createSolanaRpcFromTransport(async (request) => {
    for (let i = 0; ; i++) {
      try {
        return await base(request);
      } catch (e) {
        if (i >= 4 || ![429, 500, 502, 503, 504].includes(e?.context?.statusCode)) throw e;
        await new Promise((ok) => setTimeout(ok, 400 * 2 ** i));
      }
    }
  });
}

function readBody(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  if (typeof req.body === 'string') return Promise.resolve(JSON.parse(req.body || '{}'));
  return new Promise((ok, fail) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 4096) {
        req.destroy?.();
        fail(Error('too large'));
      }
    });
    req.on('end', () => {
      try {
        ok(JSON.parse(raw || '{}'));
      } catch (e) {
        fail(e);
      }
    });
    req.on('error', fail);
  });
}

export function admin({ env = process.env, clock = Date.now, load, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)) } = {}) {
  const configured = () => !!(env.ADMIN_USERNAME && env.ADMIN_PASSWORD && env.ADMIN_PASSWORD.length >= 12);
  // The signing key changes with the credentials, so changing the password logs everyone out.
  const secret = () => sha('rift-relics-admin\n' + env.ADMIN_USERNAME + '\n' + env.ADMIN_PASSWORD);
  const sign = (exp) => createHmac('sha256', secret()).update(String(exp)).digest('base64url');
  const failures = new Map();
  let cache = null;

  const reply = (res, status, body, headers = {}) => {
    res.statusCode = status;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('X-Robots-Tag', 'noindex');
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    res.end(JSON.stringify(body));
  };
  const cookie = (value, maxAge, req) => {
    const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '');
    return `${COOKIE}=${value}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${local ? '' : '; Secure'}`;
  };
  const session = (req) => {
    if (!configured()) return false;
    const raw = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
    const [exp, mac] = (raw?.slice(COOKIE.length + 1) || '').split('.');
    return !!exp && !!mac && Number(exp) > clock() && same(mac, sign(exp));
  };
  const ip = (req) => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();

  async function login(req, res) {
    if (req.method !== 'POST') return reply(res, 405, { error: 'Use POST.' });
    if (!configured())
      return reply(res, 503, { error: 'Admin login is not set up. Add ADMIN_USERNAME and ADMIN_PASSWORD (12+ characters) on the server.' });
    const who = ip(req);
    const now = clock();
    if (failures.size > 500) {
      for (const [k, list] of failures) {
        if (!list.some((t) => now - t < 15 * 60 * 1000)) failures.delete(k);
      }
    }
    const recent = (failures.get(who) || []).filter((t) => now - t < 15 * 60 * 1000);
    if (recent.length >= 5) return reply(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' });
    let body;
    try {
      body = await readBody(req);
    } catch {
      return reply(res, 400, { error: 'Bad request.' });
    }
    const userOk = same(body.username ?? '', env.ADMIN_USERNAME);
    const passOk = same(body.password ?? '', env.ADMIN_PASSWORD);
    if (!(userOk && passOk)) {
      failures.set(who, [...recent, now]);
      await wait(800);
      return reply(res, 401, { error: 'Wrong username or password.' });
    }
    failures.delete(who);
    const exp = now + SESSION_MS;
    reply(res, 200, { ok: true }, { 'Set-Cookie': cookie(exp + '.' + sign(exp), SESSION_MS / 1000, req) });
  }

  async function logout(req, res) {
    if (req.method !== 'POST') return reply(res, 405, { error: 'Use POST.' });
    reply(res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0, req) });
  }

  async function stats(req, res) {
    if (req.method !== 'GET') return reply(res, 405, { error: 'Use GET.' });
    if (!configured()) return reply(res, 503, { error: 'Admin login is not set up.' });
    if (!session(req)) return reply(res, 401, { error: 'Log in to view the dashboard.' });
    // Several open tabs share one read, which keeps RPC use low.
    if (!cache || clock() - cache.at > 15000) {
      const pending = (load ?? defaultLoad)(env);
      cache = { at: clock(), pending };
      pending.catch(() => {
        if (cache?.pending === pending) cache = null;
      });
    }
    try {
      reply(res, 200, await cache.pending);
    } catch (e) {
      reply(res, 502, { error: 'Could not read Solana devnet: ' + (e?.message || e) });
    }
  }

  return { login, logout, stats };
}

function defaultLoad(env) {
  const origin = env.ADMIN_RPC_ORIGIN || 'https://rift-relics.vercel.app';
  const rpc = serverRpc(env.VITE_DEVNET_RPC || 'https://api.devnet.solana.com', origin);
  const rollup = serverRpc('https://devnet-eu.magicblock.app');
  return loadStats(rpc, rollup);
}

// One shared instance so the dev server, preview server and each Vercel function behave alike.
let shared;
export const adminApi = () => (shared ??= admin());
