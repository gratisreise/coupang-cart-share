import { mkdir, cp, readFile, writeFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { normalizeBase } from '../server/app.js';
import { icon } from './icons.mjs';
const base = normalizeBase(process.env.PUBLIC_URL || 'http://localhost:3210');
const out = resolve('dist/extension');
await mkdir(out, { recursive: true });
for (const name of await readdir('extension')) await cp(`extension/${name}`, `${out}/${name}`);
await cp('shared', `${out}/shared`, { recursive: true });
await cp('web/styles.css', `${out}/styles.css`);
const editor = await readFile(`${out}/editor.js`, 'utf8');
await writeFile(
  `${out}/editor.js`,
  editor.replace("'../shared/validation.js'", "'./shared/validation.js'"),
);
const manifest = JSON.parse(await readFile('extension/manifest.json', 'utf8'));
await mkdir(`${out}/icons`, { recursive: true });
manifest.icons = {};
manifest.action.default_icon = {};
for (const size of [16, 32, 48, 128]) {
  await writeFile(`${out}/icons/${size}.png`, icon(size));
  manifest.icons[size] = `icons/${size}.png`;
  if (size <= 32) manifest.action.default_icon[size] = `icons/${size}.png`;
}
manifest.host_permissions = [`${new URL(base).protocol}//${new URL(base).hostname}/*`];
await writeFile(`${out}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n');
await writeFile(`${out}/config.js`, `export const SERVICE_URL = ${JSON.stringify(base)};\n`);
// zip -FS synchronizes this generated archive without including databases or secrets.
const zip = spawnSync('zip', ['-q', '-r', '-FS', '../dama-bom-extension.zip', '.'], {
  cwd: out,
  stdio: 'inherit',
});
if (zip.status !== 0)
  throw new Error('zip packaging failed. Install the zip command and run npm run build again.');
console.log(
  `Extension: ${out}\nArchive: ${resolve('dist/dama-bom-extension.zip')}\nService: ${base}`,
);
