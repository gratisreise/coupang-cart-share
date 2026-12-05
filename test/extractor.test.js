import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { extractCart } from '../extension/extractor.js';
const row = (id, qty = '2') =>
  `<div id="item_${id}"><div id="name"><a href="https://www.coupang.com/vp/products/123?vendorItemId=${id}"><span>합성 머그</span><span>옵션: 화이트, 3개 묶음</span></a></div><input type="checkbox"><input class="cart-quantity-input" value="${qty}"><span class="twc-text-[20px]/[27px]">12,000</span><a href="https://www.coupang.com/vp/products/123?vendorItemId=${id}"><img src="https://thumbnail.coupangcdn.com/a.jpg"></a></div>`;
function run(body, host = 'cart.coupang.com') {
  globalThis.document = parseHTML(`<html><body>${body}</body></html>`).document;
  globalThis.location = { hostname: host };
  try {
    return extractCart();
  } finally {
    delete globalThis.document;
    delete globalThis.location;
  }
}
test('extracts rows, not all product links, preserving bundle and quantity', () => {
  const r = run(
    `장바구니(2)${row(789)}${row(790, '3')}<aside><a href="https://www.coupang.com/vp/products/900?vendorItemId=901">광고</a></aside>`,
  );
  assert.deepEqual(r.errors, []);
  assert.equal(r.items.length, 2);
  assert.equal(r.items[0].option, '화이트, 3개 묶음');
  assert.equal(r.items[0].quantity, 2);
  assert.equal(r.items[0].priceText, '12,000원');
});
test('missing rows fail closed', () =>
  assert.ok(run(`장바구니(3)${row(789)}`).errors.some((e) => e.includes('3개 중 1개'))));
test('unknown structure fails closed', () => assert.ok(run(row(789)).errors.length));
test('empty cart is explicit', () =>
  assert.ok(run('장바구니(0)').errors.some((e) => e.includes('비어'))));
test('invalid quantity is never defaulted to one', () => {
  const r = run(`장바구니(1)${row(789, 'NaN')}`);
  assert.equal(r.items.length, 0);
  assert.ok(r.errors.length);
});
test('wrong origin does not extract', () =>
  assert.ok(run(`장바구니(1)${row(789)}`, 'evil.test').errors.length));
