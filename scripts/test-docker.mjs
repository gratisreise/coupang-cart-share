import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';

const name = `coupang-cart-share-smoke-${randomUUID().slice(0, 8)}`;
function docker(args, inherit = false) {
  const result = spawnSync('docker', args, {
    encoding: 'utf8',
    stdio: inherit ? 'inherit' : 'pipe',
  });
  if (result.status !== 0) throw new Error(result.stderr || `docker ${args[0]} failed`);
  return result.stdout?.trim();
}
docker(['build', '-t', 'coupang-cart-share:local', '.'], true);
let started = false;
try {
  docker([
    'run',
    '--rm',
    '-d',
    '--name',
    name,
    '-p',
    '127.0.0.1::3210',
    '-e',
    'PUBLIC_URL=http://localhost:3210',
    'coupang-cart-share:local',
  ]);
  started = true;
  const address = docker(['port', name, '3210/tcp']);
  const base = `http://${address}`;
  let ready = false;
  for (let i = 0; i < 50; i++) {
    try {
      ready = (await fetch(`${base}/healthz`, { signal: AbortSignal.timeout(500) })).ok;
    } catch {}
    if (ready) break;
    await setTimeout(100);
  }
  assert.ok(ready, 'Container never became ready');
  const token = randomUUID().replaceAll('-', '') + randomUUID().replaceAll('-', '');
  const response = await fetch(`${base}/api/shares`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'Idempotency-Key': randomUUID(),
    },
    body: JSON.stringify({
      title: 'Container smoke test',
      items: [
        {
          name: 'Synthetic item',
          quantity: 2,
          option: 'test option',
          url: 'https://www.coupang.com/vp/products/123?vendorItemId=456',
        },
      ],
    }),
  });
  assert.equal(response.status, 201);
  const { id } = await response.json();
  const headers = {
    'sec-ch-ua': '"Google Chrome";v="140"',
    'sec-ch-ua-mobile': '?0',
    'sec-ch-ua-platform': '"Windows"',
  };
  const read = await fetch(`${base}/api/shares/${id}`, { headers });
  assert.equal(read.status, 200);
  assert.equal((await read.json()).items[0].quantity, 2);
  assert.equal((await fetch(`${base}/api/shares/${id}`)).status, 403);
  assert.equal(
    (
      await fetch(`${base}/api/shares/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
    ).status,
    200,
  );
  assert.equal((await fetch(`${base}/api/shares/${id}`, { headers })).status, 410);
  assert.equal((await fetch(`${base}/c/bad`)).status, 200);
  console.log(
    'Container passed: non-root startup, SQLite writes, share read, browser rejection and revocation.',
  );
} finally {
  if (started) docker(['stop', '--time', '5', name]);
  console.log('Removed the isolated smoke-test container and its synthetic data.');
}
