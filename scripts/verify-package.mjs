import { readFile, access, readdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import assert from 'node:assert/strict';
const root = resolve('dist/extension');
const m = JSON.parse(await readFile(`${root}/manifest.json`, 'utf8'));
assert.equal(m.manifest_version, 3);
assert.equal(m.host_permissions.length, 1);
assert.deepEqual(m.permissions, ['activeTab', 'scripting', 'storage']);
for (const file of [
  m.background.service_worker,
  m.options_page,
  ...Object.values(m.icons),
  ...Object.values(m.action.default_icon),
])
  await access(resolve(root, file));
async function check(dir) {
  for (const file of await readdir(dir, { withFileTypes: true })) {
    const path = resolve(dir, file.name);
    if (file.isDirectory()) await check(path);
    else if (file.name.endsWith('.js')) {
      const code = await readFile(path, 'utf8');
      for (const match of code.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
        const target = resolve(dirname(path), match[1]);
        assert.ok(target.startsWith(root + '/'), 'Import escapes the package');
        await access(target);
      }
    }
  }
}
await check(root);
const page = await readFile(`${root}/index.html`, 'utf8');
for (const match of page.matchAll(/(?:src|href)="([^"#]+)"/g))
  await access(resolve(root, match[1]));
console.log('Manifest, icons, HTML assets and module imports verified.');
