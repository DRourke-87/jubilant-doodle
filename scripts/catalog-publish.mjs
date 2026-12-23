// Signs the checklist in src/catalog.js and writes catalog/catalog.json, the file every installed app downloads.
//
//   CATALOG_SIGNING_KEY="$(cat catalog-signing-key.pem)" npm run catalog:publish
//   npm run catalog:publish -- --key /path/to/catalog-signing-key.pem
//   (add --if-changed to skip when nothing in the list changed)
//
// Then commit and push catalog/catalog.json and src/catalog-version.js. Apps pick it up within a day.
// The private key must never be committed: anyone with it could send every app a list of fake links.
import fs from 'node:fs';
import path from 'node:path';
import { createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { BUNDLED_CATALOG } from '../src/catalog.js';
import { CATALOG_VERSION } from '../src/catalog-version.js';
import { validateCatalog, verifyCatalog, CATALOG_PUBLIC_KEY } from '../src/catalog-format.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = process.argv.indexOf('--key');
const pem = arg > 0 ? fs.readFileSync(process.argv[arg + 1], 'utf8') : process.env.CATALOG_SIGNING_KEY;
if (!pem) { console.error('No signing key. Set CATALOG_SIGNING_KEY or pass --key <file>.'); process.exit(1); }
const key = createPrivateKey(pem);
const pub = createPublicKey(key).export({ format: 'jwk' });
if (pub.x !== CATALOG_PUBLIC_KEY.x || pub.y !== CATALOG_PUBLIC_KEY.y) {
  console.error('This key does not match the public key built into the apps (CATALOG_PUBLIC_KEY in src/catalog-format.js).');
  process.exit(1);
}

// --if-changed: do nothing when the published file already holds exactly this list.
const outFile = path.join(root, 'catalog/catalog.json');
if (process.argv.includes('--if-changed') && fs.existsSync(outFile)) {
  const current = JSON.parse(JSON.parse(fs.readFileSync(outFile, 'utf8')).payload);
  const same = (o) => JSON.stringify([o.templates, o.directory, o.links]);
  if (same(current) === same(validateCatalog({ version: 1, ...BUNDLED_CATALOG }))) { console.log('The published list is already up to date.'); process.exit(0); }
}

// Version = UTC date and time (YYYYMMDDHHmm), always higher than the last one.
const now = new Date();
const stamp = Number(now.toISOString().replace(/\D/g, '').slice(0, 12));
const version = Math.max(stamp, CATALOG_VERSION + 1);
const data = validateCatalog({ version, published: now.toISOString(), ...BUNDLED_CATALOG }); // refuses bad links, keys etc.
const payload = JSON.stringify(data);
const signature = sign('sha256', Buffer.from(payload), { key, dsaEncoding: 'ieee-p1363' }).toString('base64');
const file = JSON.stringify({ format: 1, payload, signature });
await verifyCatalog(file); // round-trip check with the same code the apps use

fs.writeFileSync(outFile, `${file}\n`);
fs.writeFileSync(path.join(root, 'src/catalog-version.js'), fs.readFileSync(path.join(root, 'src/catalog-version.js'), 'utf8')
  .replace(/CATALOG_VERSION = \d+/, `CATALOG_VERSION = ${version}`));
const n = (c) => data.templates[c].length;
console.log(`Published list version ${version}: ${n('UK')} UK items, ${n('US')} US items, ${data.directory.length} organisations, ${Object.keys(data.links).length} direct links.`);
console.log('Now commit and push catalog/catalog.json and src/catalog-version.js.');
