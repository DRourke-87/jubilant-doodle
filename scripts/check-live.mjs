// Checks what's live on Cloudflare: the links list (as the apps fetch it: no redirects, signature checked,
// same version as catalog/catalog.json) and the pages the apps and stores link to. Exits with 1 on a problem.
//   npm run check-live              check once
//   npm run check-live -- --wait    keep trying for up to 6 minutes, for just after a push
import fs from 'node:fs';
import { CATALOG_URL, verifyCatalog } from '../src/catalog-format.js';

const expected = (await verifyCatalog(fs.readFileSync(new URL('../catalog/catalog.json', import.meta.url), 'utf8'))).version;
const get = (url) => fetch(url, { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(20000) });

async function problems() {
  const found = [];
  try {
    const r = await get(CATALOG_URL);
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    const { version } = await verifyCatalog(await r.text());
    if (version !== expected) throw new Error(`version ${version} is live, expected ${expected}`);
  } catch (e) { found.push(`Links list: ${e.cause?.code || e.message}`); }
  for (const p of ['/', '/privacy/', '/support/']) {
    try {
      const r = await get(new URL(p, CATALOG_URL));
      if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    } catch (e) { found.push(`Page ${p}: ${e.cause?.code || e.message}`); }
  }
  return found;
}

const until = Date.now() + (process.argv.includes('--wait') ? 6 * 60000 : 0);
let found = await problems();
while (found.length && Date.now() < until) {
  await new Promise((r) => setTimeout(r, 20000));
  found = await problems();
}
const report = found.length ? `## Website check: ${found.length} problem(s)\n\n${found.map((f) => `- ${f}`).join('\n')}` : `## Website check: all good\n\nLinks list version ${expected} is live.`;
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
process.exit(found.length ? 1 : 0);
