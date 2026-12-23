// Checks every link in the checklist and directory (src/catalog.js). Prints a Markdown report;
// exits with 1 if any link is clearly dead. Run: npm run check-links
import fs from 'node:fs';
import { BUNDLED_CATALOG } from '../src/catalog.js';

const links = new Map(); // url -> where it's used
const add = (url, where) => { if (url) links.set(url, [...(links.get(url) || []), where]); };
for (const [c, list] of Object.entries(BUNDLED_CATALOG.templates)) for (const t of list) add(t.url, `${c}: ${t.title}`);
for (const [name, [url]] of Object.entries(BUNDLED_CATALOG.links)) add(url, name);

const UA = 'Mozilla/5.0 (compatible; NameChangeHub-link-check/1.0)';
async function check(url) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const r = await fetch(url, { method, redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'user-agent': UA, accept: 'text/html,*/*' } });
      if (r.ok) return { state: 'ok', code: r.status, final: r.url };
      if (method === 'HEAD' && [403, 405, 501].includes(r.status)) continue; // some sites refuse HEAD
      if ([401, 403, 429, 503].includes(r.status)) return { state: 'blocked', code: r.status }; // bot protection: check by hand
      return { state: 'dead', code: r.status };
    } catch (e) {
      if (method === 'GET') return { state: 'error', code: e.cause?.code || e.name };
    }
  }
  return { state: 'error', code: '?' };
}

const results = [];
const queue = [...links.keys()];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let url; (url = queue.shift());) results.push({ url, where: links.get(url), ...(await check(url)) });
}));

const row = (r) => `| ${r.where.join('; ')} | ${r.url} | ${r.code} |`;
const section = (title, rows, note) => (rows.length ? [`### ${title} (${rows.length})`, note, '', '| Used for | Link | Result |', '| --- | --- | --- |', ...rows.map(row), ''] : []);
const dead = results.filter((r) => r.state === 'dead');
const flaky = results.filter((r) => r.state === 'error');
const blocked = results.filter((r) => r.state === 'blocked');
const moved = results.filter((r) => r.state === 'ok' && new URL(r.final).pathname.replace(/\/$/, '') !== new URL(r.url).pathname.replace(/\/$/, '') && new URL(r.final).hostname === new URL(r.url).hostname);
const report = [
  `## Link check: ${results.length} links, ${dead.length} dead, ${flaky.length} unreachable, ${blocked.length} blocked automated checks`, '',
  ...section('Dead: fix these', dead, 'The page returned an error. Find the new page, update src/catalog.js, then publish the list.'),
  ...section('Unreachable', flaky, 'Timed out or failed to connect. Often temporary; check by hand if it repeats.'),
  ...section('Redirected to a different page', moved.map((r) => ({ ...r, code: `→ ${r.final}` })), 'Still works, but the organisation moved the page. Worth checking the content still fits.'),
  ...section('Blocked automated checks', blocked, 'These sites refuse bots. Open them by hand now and then.'),
].join('\n');
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
process.exit(dead.length ? 1 : 0);
