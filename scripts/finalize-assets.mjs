import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
const buildId = randomUUID();
const files = await readdir('.next/static', { recursive: true });
const assets = files
  .filter((file) => /(^|[\\/])(chunks|media)[\\/].*\.(js|css|woff2)$/.test(file))
  .map((file) => '/_next/static/' + file.split(path.sep).join('/'));
const media=(await readdir('public/assets',{recursive:true})).filter(f=>/\.(webp|mp3|svg|woff2)$|^2\.png$/i.test(f)).map(f=>'/assets/'+f.split(path.sep).map(encodeURIComponent).join('/'));
assets.push(...media);
if (!assets.some(file => file.startsWith('/_next/static/') && file.includes('/chunks/'))) throw Error('Missing client chunks');
console.log('Offline assets', buildId, assets.length);
const template = await readFile('scripts/sw-template.js', 'utf8');
await writeFile(
  'public/sw.js',
  template
    .replace(/pilirun-shell-v\d+/, `pilirun-shell-${buildId}`)
    .replace(
      "self.addEventListener('install'",
      `CORE.push(...${JSON.stringify(assets)});\nself.addEventListener('install'`,
    ),
);
