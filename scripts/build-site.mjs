// Builds the folder Cloudflare publishes (dist-site): the website in docs/ plus the signed links list, nothing else.
// The list goes at the path in CATALOG_URL. No page links to it, and search engines are told to leave it out.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOG_URL, verifyCatalog } from '../src/catalog-format.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] || path.join(root, 'dist-site'));
const list = fs.readFileSync(path.join(root, 'catalog/catalog.json'), 'utf8');
const { version } = await verifyCatalog(list); // never publish a list the apps would refuse

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, 'docs'), out, { recursive: true, filter: (f) => path.basename(f) !== '.nojekyll' });
const listPath = new URL(CATALOG_URL).pathname;
fs.mkdirSync(path.dirname(path.join(out, listPath)), { recursive: true });
fs.writeFileSync(path.join(out, listPath), list);
fs.writeFileSync(path.join(out, '_headers'), `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer

${listPath}
  X-Robots-Tag: noindex, nofollow
`);
console.log(`Website built, with links list version ${version}.`);
