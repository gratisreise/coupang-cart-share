import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { parseHTML } from 'linkedom';
import { createApp } from '../server/app.js';

test('editor selects items, requires consent, persists recoverable retries, and revokes', async () => {
  const { server } = createApp();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const endpoint = `http://127.0.0.1:${server.address().port}`;
  const { document, window } = parseHTML(
    await readFile(new URL('../extension/index.html', import.meta.url), 'utf8'),
  );
  window.HTMLElement.prototype.scrollIntoView = function () {};
  const originalFetch = globalThis.fetch,
    records = {},
    requests = [];
  const item = (n) => ({
    name: `합성 상품 ${n}`,
    option: '2개 묶음',
    quantity: 3,
    url: `https://www.coupang.com/vp/products/123?vendorItemId=${n}`,
  });
  globalThis.document = document;
  globalThis.location = { hash: '#draft' };
  globalThis.chrome = {
    storage: {
      session: { get: async (key) => ({ [key]: { items: [item(111), item(222)], errors: [] } }) },
      local: {
        get: async (key) => (key === null ? { ...records } : { [key]: records[key] }),
        set: async (value) => Object.assign(records, value),
        remove: async (key) => {
          delete records[key];
        },
      },
    },
    runtime: { sendMessage: async () => ({ items: [item(111)], errors: [] }) },
  };
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return originalFetch(url.replace('http://localhost:3210', endpoint), options);
  };
  const waitFor = async (check) => {
    for (let i = 0; i < 100; i++) {
      if (check()) return;
      await new Promise((r) => setTimeout(r, 5));
    }
    assert.fail(
      'UI did not reach expected state: ' + document.querySelector('#status').textContent,
    );
  };
  try {
    await import('../extension/editor.js');
    const $ = (s) => document.querySelector(s);
    assert.equal($('#create').disabled, true);
    assert.equal($('#items').children.length, 2);
    const checks = $('#items').querySelectorAll('input');
    checks[1].checked = false;
    checks[1].dispatchEvent(new window.Event('change'));
    $('#consent').checked = true;
    $('#consent').dispatchEvent(new window.Event('change'));
    assert.equal($('#create').disabled, false);
    $('#create').click();
    await waitFor(() => !$('#result').hidden);
    const entries = Object.entries(records).filter(([k]) => k.startsWith('share-'));
    assert.equal(entries.length, 1);
    const posted = JSON.parse(requests[0].options.body);
    assert.equal(posted.items.length, 1);
    assert.equal(posted.items[0].quantity, 3);
    assert.ok(records['pending-draft']);
    assert.ok(entries[0][1].token);
    assert.equal($('#share-url').value, entries[0][1].url);
    await waitFor(() => !$('#create').disabled);
    $('#create').click();
    await waitFor(() => requests.length === 2 && !$('#create').disabled);
    assert.equal(
      requests[0].options.headers['Idempotency-Key'],
      requests[1].options.headers['Idempotency-Key'],
    );
    assert.equal(Object.keys(records).filter((k) => k.startsWith('share-')).length, 1);
    let revoke = $('#history button');
    revoke.click();
    assert.match(revoke.textContent, /다시 누르면/);
    revoke.click();
    await waitFor(() => records[entries[0][0]].revoked === true);
    const result = await originalFetch(`${endpoint}/api/shares/${entries[0][1].id}`, {
      headers: {
        'sec-ch-ua': '"Google Chrome";v="140"',
        'sec-ch-ua-mobile': '?0',
        'sec-ch-ua-platform': '"macOS"',
      },
    });
    assert.equal(result.status, 410);
    await waitFor(() => $('#history button').textContent === '회수됨');
    $('#create').click();
    await waitFor(() => !records['pending-draft'] && !$('#create').disabled);
    $('#create').click();
    await waitFor(
      () =>
        Object.keys(records).filter((k) => k.startsWith('share-')).length === 2 &&
        !$('#create').disabled,
    );
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.document;
    delete globalThis.location;
    delete globalThis.chrome;
    server.close();
    await once(server, 'close');
  }
});
