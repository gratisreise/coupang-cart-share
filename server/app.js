import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createStore } from './store.js';
import { InputError, validateShare } from '../shared/validation.js';
import { supportedHeaders } from '../shared/browser.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const routes = new Map([
  ['/', ['web/index.html', 'text/html']],
  ['/privacy', ['web/privacy.html', 'text/html']],
  ['/app.js', ['web/app.js', 'text/javascript']],
  ['/styles.css', ['web/styles.css', 'text/css']],
  ['/shared/browser.js', ['shared/browser.js', 'text/javascript']],
  ['/favicon.svg', ['web/favicon.svg', 'image/svg+xml']],
]);
export function normalizeBase(value) {
  const u = new URL(value);
  if (
    u.username ||
    u.password ||
    u.pathname !== '/' ||
    u.search ||
    u.hash ||
    !(
      u.protocol === 'https:' ||
      (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))
    )
  )
    throw new Error('PUBLIC_URL must be an HTTPS origin (HTTP is allowed only for localhost).');
  return u.origin;
}
export function createApp({
  databasePath = ':memory:',
  publicUrl = 'http://localhost:3210',
  trustProxy = false,
  now = Date.now,
} = {}) {
  const base = normalizeBase(publicUrl),
    store = createStore(databasePath, now),
    limits = new Map();
  store.cleanup();
  const housekeeping = setInterval(
    () => {
      store.cleanup();
      limits.clear();
    },
    60 * 60 * 1000,
  ).unref();
  function rate(req) {
    const ip = trustProxy
      ? String(req.headers['x-forwarded-for'] || req.socket.remoteAddress)
          .split(',')[0]
          .trim()
      : req.socket.remoteAddress;
    const current = limits.get(ip);
    if (current && current.until > now()) {
      current.n++;
      return current.n <= 20;
    }
    if (limits.size >= 10000) return false;
    limits.set(ip, { n: 1, until: now() + 60 * 60 * 1000 });
    return true;
  }
  function send(res, status, value) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(value));
  }
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https://*.coupangcdn.com; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
    );
    res.setHeader('Vary', 'Sec-CH-UA, Sec-CH-UA-Mobile, Sec-CH-UA-Platform');
    if (base.startsWith('https:')) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    try {
      const path = new URL(req.url, base).pathname;
      if (path === '/healthz' && req.method === 'GET') return send(res, 200, { ok: true });
      if (path.startsWith('/api/')) {
        const origin = req.headers.origin;
        // Extension host permission authorizes cross-origin requests; no blanket CORS.
        if (origin && origin !== base && !/^chrome-extension:\/\/[a-p]{32}$/.test(origin))
          return send(res, 403, { error: '허용되지 않은 요청입니다.' });
        if (origin && /^chrome-extension:\/\/[a-p]{32}$/.test(origin)) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Vary', 'Origin, Sec-CH-UA, Sec-CH-UA-Mobile, Sec-CH-UA-Platform');
          if (req.method === 'OPTIONS') {
            res.setHeader('Access-Control-Allow-Methods', 'POST, DELETE, GET');
            res.setHeader(
              'Access-Control-Allow-Headers',
              'Content-Type, Authorization, Idempotency-Key',
            );
            res.writeHead(204);
            res.end();
            return;
          }
        }
        if (req.method === 'POST' && path === '/api/shares') {
          if (!rate(req)) {
            res.setHeader('Retry-After', '3600');
            return send(res, 429, { error: '공유 요청이 많습니다. 잠시 후 다시 시도해주세요.' });
          }
          if (req.headers['content-type']?.split(';')[0] !== 'application/json')
            return send(res, 415, { error: 'JSON 요청이 필요합니다.' });
          const key = req.headers['idempotency-key'];
          const token = req.headers.authorization?.replace(/^Bearer /, '');
          if (
            !/^[a-zA-Z0-9_-]{32,80}$/.test(token || '') ||
            !/^[a-zA-Z0-9_-]{16,80}$/.test(key || '')
          )
            return send(res, 400, { error: '공유 요청 인증값이 올바르지 않습니다.' });
          let size = 0,
            chunks = [];
          for await (const chunk of req) {
            size += chunk.length;
            if (size > 131072) {
              send(res, 413, { error: '공유 데이터가 너무 큽니다.' });
              req.resume();
              return;
            }
            chunks.push(chunk);
          }
          let body;
          try {
            body = JSON.parse(Buffer.concat(chunks).toString());
          } catch {
            throw new InputError('요청을 읽을 수 없습니다.');
          }
          const result = store.create(validateShare(body), token, key);
          if (result.conflict)
            return send(res, 409, { error: '중복 요청의 내용이 다릅니다. 새로 공유해주세요.' });
          if (result.gone)
            return send(res, 410, { error: '만료되거나 회수된 요청입니다. 새로 공유해주세요.' });
          return send(res, result.reused ? 200 : 201, { ...result, url: `${base}/c/${result.id}` });
        }
        const match = path.match(/^\/api\/shares\/([A-Za-z0-9_-]{32})$/);
        if (match && req.method === 'GET') {
          if (!supportedHeaders(req.headers))
            return send(res, 403, {
              error: 'PC용 Google Chrome에서 열어주세요.',
              code: 'UNSUPPORTED_BROWSER',
            });
          const share = store.get(match[1]);
          if (!share) return send(res, 404, { error: '공유 링크를 찾을 수 없습니다.' });
          if (share.gone) return send(res, 410, { error: '만료되거나 회수된 공유 링크입니다.' });
          return send(res, 200, share);
        }
        if (match && req.method === 'DELETE') {
          const token = req.headers.authorization?.replace(/^Bearer /, '') || '';
          if (!/^[A-Za-z0-9_-]{32,80}$/.test(token) || !store.revoke(match[1], token))
            return send(res, 404, { error: '링크를 찾을 수 없거나 회수 권한이 없습니다.' });
          return send(res, 200, { ok: true });
        }
        return send(res, 404, { error: '요청을 찾을 수 없습니다.' });
      }
      if (!['GET', 'HEAD'].includes(req.method))
        return send(res, 405, { error: '지원하지 않는 요청입니다.' });
      const resource = /^\/c\/[^/]*$/.test(path) ? routes.get('/') : routes.get(path);
      if (!resource) return send(res, 404, { error: '페이지를 찾을 수 없습니다.' });
      const content = await readFile(root + resource[0]);
      res.writeHead(200, { 'Content-Type': resource[1] + '; charset=utf-8' });
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch (err) {
      if (!res.headersSent)
        send(res, err instanceof InputError ? 400 : 500, {
          error:
            err instanceof InputError
              ? err.message
              : '처리하지 못했습니다. 잠시 후 다시 시도해주세요.',
        });
      else res.end();
      if (!(err instanceof InputError)) console.error('Request failed:', err.name);
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  server.on('close', () => {
    clearInterval(housekeeping);
    store.close();
  });
  return { server, store };
}
