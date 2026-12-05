import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateShare, productUrl, imageUrl, TTL_MS } from '../shared/validation.js';
import { supportedBrowser, supportedHeaders } from '../shared/browser.js';
import { createStore } from '../server/store.js';
const item = {
  name: '테스트 머그',
  option: '화이트, 2개 묶음',
  quantity: 3,
  url: 'https://www.coupang.com/vp/products/123?itemId=456&vendorItemId=789&sourceType=CART',
  priceText: '12,000원',
};
test('preserves variant and quantity while removing tracking and extra data', () => {
  const v = validateShare({ items: [{ ...item, cookie: 'not-allowed' }], cookie: 'secret' });
  assert.equal(v.items[0].quantity, 3);
  assert.equal(v.items[0].option, item.option);
  assert.equal(
    v.items[0].url,
    'https://www.coupang.com/vp/products/123?itemId=456&vendorItemId=789',
  );
  assert.equal(v.items[0].cookie, undefined);
  assert.equal(v.cookie, undefined);
});
for (const url of [
  'javascript:alert(1)',
  'https://coupang.com.evil.test/vp/products/123',
  'https://evil@www.coupang.com/vp/products/123',
  'http://www.coupang.com/vp/products/123',
  'https://www.coupang.com:99/vp/products/123',
  'https://www.coupang.com/vp/products/123?itemId=bad',
])
  test(`reject URL ${url}`, () => assert.throws(() => productUrl(url)));
for (const quantity of [0, -1, 1.5, 100, '2', null])
  test(`reject quantity ${quantity}`, () =>
    assert.throws(() => validateShare({ items: [{ ...item, quantity }] })));
test('reject missing seller variant, duplicate variants, too many items and empty', () => {
  for (const items of [
    [],
    [item, item],
    Array(51).fill(item),
    [{ ...item, url: 'https://www.coupang.com/vp/products/123' }],
  ])
    assert.throws(() => validateShare({ items }));
});
test('image allowlist rejects credentials and spoofed hosts', () => {
  assert.equal(
    imageUrl('https://thumbnail.coupangcdn.com/a.jpg'),
    'https://thumbnail.coupangcdn.com/a.jpg',
  );
  for (const u of [
    'http://thumbnail.coupangcdn.com/a',
    'https://evil.test/a',
    'https://coupangcdn.com.evil.test/a',
    'https://x@thumbnail.coupangcdn.com/a',
  ])
    assert.equal(imageUrl(u), '');
});
const chrome = {
  brands: [{ brand: 'Chromium' }, { brand: 'Google Chrome' }],
  platform: 'macOS',
  mobile: false,
  ua: 'Mozilla/5.0 Macintosh Chrome/140.0.0.0',
  touchPoints: 0,
};
test('desktop Google Chrome accepted, touch Windows also accepted', () => {
  assert.equal(supportedBrowser(chrome), true);
  assert.equal(
    supportedBrowser({ ...chrome, platform: 'Windows', ua: 'Windows Chrome/140', touchPoints: 10 }),
    true,
  );
});
for (const other of [
  { mobile: true },
  { platform: 'Android' },
  { ua: 'Android Chrome' },
  { ua: 'iPad Chrome' },
  { touchPoints: 5 },
  { brands: [{ brand: 'Microsoft Edge' }] },
  { ua: 'Chrome/140 Edg/140' },
  { ua: 'Chrome/140 Whale/4' },
  { ua: 'Chrome/140 KAKAOTALK' },
  { brands: [] },
  { platform: '' },
])
  test(`unsupported device ${JSON.stringify(other)}`, () =>
    assert.equal(supportedBrowser({ ...chrome, ...other }), false));
test('server fails closed without hints and accepts desktop headers', () => {
  assert.equal(supportedHeaders({}), false);
  assert.equal(
    supportedHeaders({
      'sec-ch-ua': '"Not A Brand";v="99", "Google Chrome";v="140"',
      'sec-ch-ua-mobile': '?0',
      'sec-ch-ua-platform': '"Windows"',
    }),
    true,
  );
});
test('share expiry, revocation and idempotency are independent of client', () => {
  let clock = 1000;
  const store = createStore(':memory:', () => clock),
    payload = validateShare({ items: [item] }),
    token = 't'.repeat(64);
  const a = store.create(payload, token, 'key1');
  assert.equal(store.get(a.id).items.length, 1);
  assert.equal(store.create(payload, token, 'key1').id, a.id);
  assert.equal(store.create(payload, 'other', 'key1').conflict, true);
  assert.equal(store.create({ ...payload, title: 'changed' }, token, 'key1').conflict, true);
  assert.equal(store.revoke(a.id, 'wrong'), false);
  assert.equal(store.revoke(a.id, token), true);
  assert.deepEqual(store.get(a.id), { gone: true });
  assert.equal(store.create(payload, token, 'key1').gone, true);
  const b = store.create(payload, token, 'key2');
  clock += TTL_MS;
  assert.deepEqual(store.get(b.id), { gone: true });
  store.cleanup();
  store.close();
});
test('SQLite survives server restart', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cart-share-test-'));
  try {
    const path = join(dir, 'test.sqlite');
    let s = createStore(path);
    const a = s.create(validateShare({ items: [item] }), 't', 'k');
    s.close();
    s = createStore(path);
    assert.equal(s.get(a.id).items[0].quantity, 3);
    s.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
