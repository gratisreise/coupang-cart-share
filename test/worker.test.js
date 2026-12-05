import test from 'node:test';
import assert from 'node:assert/strict';
test('action only reads clicked tab and opens review, never sends cart to server', async () => {
  let clicked, message, installed;
  const saved = {},
    opened = [],
    executed = [];
  globalThis.chrome = {
    runtime: {
      id: 'test',
      onInstalled: { addListener: (f) => (installed = f) },
      onMessage: { addListener: (f) => (message = f) },
      getURL: (p) => 'chrome-extension://test/' + p,
    },
    action: { onClicked: { addListener: (f) => (clicked = f) } },
    scripting: {
      executeScript: async (data) => {
        executed.push(data);
        return [{ result: { items: [], errors: ['empty'] } }];
      },
    },
    storage: {
      session: {
        set: async (data) => Object.assign(saved, data),
        get: async (key) => ({ [key]: saved[key] }),
      },
      local: { setAccessLevel: async (data) => assert.equal(data.accessLevel, 'TRUSTED_CONTEXTS') },
    },
    tabs: { create: async (data) => opened.push(data) },
  };
  try {
    await import('../extension/worker.js');
    await installed();
    await clicked({ id: 123 });
    assert.equal(executed[0].target.tabId, 123);
    assert.equal(opened.length, 1);
    const id = opened[0].url.split('#')[1];
    assert.equal(saved[id].tabId, 123);
    assert.equal(
      message({ type: 'refresh', draftId: id }, { id: 'foreign' }, () => {}),
      false,
    );
    const refreshed = await new Promise((resolve) =>
      message({ type: 'refresh', draftId: id }, { id: 'test' }, resolve),
    );
    assert.deepEqual(refreshed.errors, ['empty']);
  } finally {
    delete globalThis.chrome;
  }
});
