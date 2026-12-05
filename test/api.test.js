import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp, normalizeBase } from '../server/app.js';
const headers = {
  'sec-ch-ua': '"Google Chrome";v="140"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"macOS"',
  'user-agent': 'Chrome/140',
};
const payload = {
  title: '합성 테스트 목록',
  items: [
    {
      name: '머그',
      option: '화이트',
      quantity: 2,
      url: 'https://www.coupang.com/vp/products/123?vendorItemId=789',
    },
  ],
};
test('HTTP creation, independent viewing, browser gate, revocation, cache and errors', async () => {
  const { server } = createApp();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const create = () =>
      fetch(base + '/api/shares', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + 'a'.repeat(64),
          'Idempotency-Key': 'b'.repeat(32),
        },
        body: JSON.stringify(payload),
      });
    const first = await create();
    assert.equal(first.status, 201);
    const a = await first.json();
    assert.match(a.url, /^http:\/\/localhost:3210\/c\/[A-Za-z0-9_-]{32}$/);
    assert.equal((await create()).status, 200);
    const read = await fetch(base + `/api/shares/${a.id}`, { headers });
    assert.equal(read.status, 200);
    assert.equal(read.headers.get('cache-control'), 'no-store');
    const value = await read.json();
    assert.equal(value.items[0].quantity, 2);
    assert.equal(value.token, undefined);
    assert.equal(value.owner_hash, undefined);
    assert.equal((await fetch(base + `/api/shares/${a.id}`)).status, 403);
    assert.equal(
      (
        await fetch(base + `/api/shares/${a.id}`, {
          headers: { ...headers, 'sec-ch-ua-platform': '"Android"' },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(base + `/api/shares/${a.id}`, {
          method: 'DELETE',
          headers: { Authorization: 'Bearer ' + 'x'.repeat(64) },
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await fetch(base + `/api/shares/${a.id}`, {
          method: 'DELETE',
          headers: { Authorization: 'Bearer ' + 'a'.repeat(64) },
        })
      ).status,
      200,
    );
    assert.equal((await fetch(base + `/api/shares/${a.id}`, { headers })).status, 410);
    assert.equal((await create()).status, 410);
    assert.equal((await fetch(base + '/api/shares/' + 'z'.repeat(32), { headers })).status, 404);
    const page = await fetch(base + '/c/' + a.id);
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes('aria-busy'));
    assert.ok(page.headers.get('content-security-policy').includes("frame-ancestors 'none'"));
    for (const path of ['/.env', '/server/store.js', '/data/shares.sqlite'])
      assert.equal((await fetch(base + path)).status, 404);
    assert.equal(
      (
        await fetch(base + '/api/shares', {
          method: 'POST',
          headers: { origin: 'https://evil.test' },
        })
      ).status,
      403,
    );
    const preflight = await fetch(base + '/api/shares', {
      method: 'OPTIONS',
      headers: { origin: 'chrome-extension://' + 'a'.repeat(32) },
    });
    assert.equal(preflight.status, 204);
    assert.equal(
      preflight.headers.get('access-control-allow-origin'),
      'chrome-extension://' + 'a'.repeat(32),
    );
    assert.equal((await fetch(base + '/api/shares', { method: 'POST' })).status, 415);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
test('oversized request cannot be stored', async () => {
  const { server } = createApp();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/shares`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + 'a'.repeat(64),
        'Idempotency-Key': 'd'.repeat(32),
      },
      body: JSON.stringify({ title: 'x'.repeat(140000), items: payload.items }),
    });
    assert.equal(response.status, 413);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
test('request limit and malformed JSON', async () => {
  const { server } = createApp();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (let i = 0; i < 20; i++) {
      const r = await fetch(base + '/api/shares', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + 'a'.repeat(64),
          'Idempotency-Key': 'c'.repeat(32),
        },
        body: 'bad json',
      });
      assert.equal(r.status, 400);
    }
    assert.equal((await fetch(base + '/api/shares', { method: 'POST' })).status, 429);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
test('PUBLIC_URL rejects unsafe schemes and paths', () => {
  assert.equal(normalizeBase('https://example.com/'), 'https://example.com');
  for (const u of [
    'http://example.com',
    'https://a:b@example.com',
    'https://example.com/path',
    'https://example.com/?x=1',
  ])
    assert.throws(() => normalizeBase(u));
});
