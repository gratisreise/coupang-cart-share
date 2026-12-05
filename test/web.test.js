import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseHTML } from 'linkedom';
const html = await readFile(new URL('../web/index.html', import.meta.url), 'utf8');
test('receiver page states protect contents, escape text and preserve product links', async (t) => {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator'),
    originalFetch = globalThis.fetch;
  const scenarios = [
    {
      name: 'mobile is blocked before fetching',
      mobile: true,
      want: 'PC용 Google Chrome',
      requests: 0,
    },
    { name: 'unknown browser is blocked', brands: [], want: 'PC용 Google Chrome', requests: 0 },
    {
      name: 'truncated link has a useful error',
      path: '/c/bad',
      want: '공유 링크를 확인',
      requests: 0,
    },
    {
      name: 'expired link',
      status: 410,
      data: { error: '만료된 목록' },
      want: '더 이상 열 수 없어요',
      requests: 1,
    },
    { name: 'network error', fail: true, want: '서버에 연결하지 못했어요', requests: 1 },
    {
      name: 'contents are text and links retain exact option',
      status: 200,
      data: {
        title: '<script>bad()</script>',
        items: [
          {
            name: '<img src=x onerror=bad()>',
            option: '화이트',
            quantity: 2,
            url: 'https://www.coupang.com/vp/products/123?vendorItemId=456',
            priceText: '1,000원',
          },
        ],
        createdAt: 1000,
        expiresAt: 2000,
      },
      want: '<script>bad()</script>',
      requests: 1,
    },
  ];
  try {
    for (const [i, s] of scenarios.entries())
      await t.test(s.name, async () => {
        const { document } = parseHTML(html);
        globalThis.document = document;
        globalThis.location = {
          pathname: s.path || '/c/' + 'a'.repeat(32),
          href: 'http://localhost:3210/c/' + 'a'.repeat(32),
        };
        Object.defineProperty(globalThis, 'navigator', {
          configurable: true,
          value: {
            userAgent: 'Chrome/140',
            maxTouchPoints: 0,
            userAgentData: {
              brands: s.brands || [{ brand: 'Google Chrome' }],
              mobile: s.mobile || false,
              platform: 'macOS',
            },
          },
        });
        let requests = 0;
        globalThis.fetch = async () => {
          requests++;
          if (s.fail) throw new Error('offline');
          return { ok: s.status === 200, status: s.status, json: async () => s.data };
        };
        await import(`../web/app.js?case=${i}`);
        for (
          let attempt = 0;
          attempt < 50 && document.querySelector('#app').getAttribute('aria-busy') !== 'false';
          attempt++
        )
          await new Promise((r) => setTimeout(r, 2));
        assert.match(
          document.querySelector('#app').textContent,
          new RegExp(s.want.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
        );
        assert.equal(requests, s.requests);
        if (s.status === 200) {
          assert.equal(document.querySelector('#app script'), null);
          assert.equal(document.querySelector('#app img'), null);
          const link = document.querySelector('#app a');
          assert.equal(link.getAttribute('href'), s.data.items[0].url);
          assert.equal(link.rel, 'noopener noreferrer');
        }
      });
  } finally {
    delete globalThis.document;
    delete globalThis.location;
    globalThis.fetch = originalFetch;
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
  }
});
