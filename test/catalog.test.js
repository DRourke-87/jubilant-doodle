import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateKeyPairSync, sign } from 'node:crypto';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nch-cat-'));
const catalog = await import('../src/catalog.js');
const { verifyCatalog, validateCatalog } = await import('../src/catalog-format.js');
const { checkForUpdate, activateCatalog, catalogInfo } = await import('../src/catalog-update.js');
const { seedTemplates, listTasks, updateTask } = await import('../src/tasks.js');
const { listSuggestions, acceptSuggestion } = await import('../src/discovery/suggest.js');
const { db, getSetting, setSetting } = await import('../src/db.js');

// A throwaway key pair stands in for the real one.
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwk = (({ kty, crv, x, y }) => ({ kty, crv, x, y }))(publicKey.export({ format: 'jwk' }));
const signed = (data) => {
  const payload = JSON.stringify(data);
  return JSON.stringify({ format: 1, payload, signature: sign('sha256', Buffer.from(payload), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64') });
};
const clone = (o) => JSON.parse(JSON.stringify(o));
const base = (version) => ({ version, published: '2027-01-01T00:00:00Z', ...clone(catalog.BUNDLED_CATALOG) });

test('the published catalog/catalog.json verifies with the key built into the apps', async () => {
  const data = await verifyCatalog(fs.readFileSync(new URL('../catalog/catalog.json', import.meta.url), 'utf8'));
  assert.ok(data.version > 202600000000);
  assert.ok(data.templates.UK.length > 20);
});

test('a tampered or wrongly signed list is refused', async () => {
  const good = signed(base(5));
  assert.equal((await verifyCatalog(good, jwk)).version, 5);
  const env = JSON.parse(good);
  env.payload = env.payload.replace('https://www.barclays.co.uk', 'https://evil.example');
  await assert.rejects(verifyCatalog(JSON.stringify(env), jwk), /signature/);
  await assert.rejects(verifyCatalog(good), /signature/); // signed with a key the apps don't trust
  await assert.rejects(verifyCatalog('not json', jwk), /not valid/);
});

test('validation refuses non-https links and unknown categories even when signed', () => {
  const bad = base(6); bad.templates.UK[0].url = 'javascript:alert(1)';
  assert.throws(() => validateCatalog(bad), /https/);
  const bad2 = base(6); bad2.links.Barclays = ['http://barclays.co.uk', ''];
  assert.throws(() => validateCatalog(bad2), /https/);
  const bad3 = base(6); bad3.templates.UK[0].category = 'nope';
  assert.throws(() => validateCatalog(bad3), /category/);
});

test('an update changes links and tips but never her status, notes or her own edits', async () => {
  seedTemplates('UK');
  activateCatalog('UK');
  const tasks = listTasks();
  const cert = tasks.find((t) => t.template_key === 'uk-cert');
  const passport = tasks.find((t) => t.template_key === 'uk-passport');
  updateTask(cert.id, { status: 'done', notes: 'ordered 3' }, 1);
  updateTask(passport.id, { url: 'https://my.own.link/' }, 1);

  const next = base(900000000000);
  const tc = next.templates.UK.find((t) => t.key === 'uk-cert');
  tc.url = 'https://www.gov.uk/new-certificate-page'; tc.how = 'New guidance.';
  next.templates.UK.find((t) => t.key === 'uk-passport').url = 'https://www.gov.uk/new-passport-page';
  next.templates.UK.push({ key: 'uk-brand-new', title: 'Tell a brand new organisation', category: 'other', priority: 'low', url: 'https://example.org/' });
  next.links.Monzo = ['https://monzo.com/new-help', 'New Monzo tip'];

  // Signed with a key the apps don't trust: the download is refused and nothing changes.
  const r = await checkForUpdate(async () => signed(next), 'UK');
  assert.match(r.error, /signature/);
  assert.equal(getSetting('catalogLastCheck').ok, false);

  // Apply the same list as if it had verified (the signature path is covered above).
  setSetting('catalogUpdate', validateCatalog(next));
  activateCatalog('UK');

  const after = Object.fromEntries(listTasks().map((t) => [t.template_key, t]));
  assert.equal(after['uk-cert'].url, 'https://www.gov.uk/new-certificate-page');
  assert.equal(after['uk-cert'].how, 'New guidance.');
  assert.equal(after['uk-cert'].status, 'done');
  assert.equal(after['uk-cert'].notes, 'ordered 3');
  assert.equal(after['uk-passport'].url, 'https://my.own.link/', 'her own link is kept');
  assert.equal(after['uk-brand-new'], undefined, 'new items are suggested, not added');
  assert.equal(catalogInfo().version, 900000000000);
  assert.equal(catalog.findByName('Monzo').tip, 'New Monzo tip');

  const s = listSuggestions('pending').find((x) => x.dedupe_key === 'template:uk-brand-new');
  assert.ok(s, 'new standard item offered in Discover');
  const id = acceptSuggestion(s.id, 1);
  const added = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  assert.equal(added.template_key, 'uk-brand-new');

  // Deleting it later doesn't bring the suggestion back.
  db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  activateCatalog('UK');
  assert.equal(listSuggestions('pending').filter((x) => x.dedupe_key === 'template:uk-brand-new').length, 0);
});

test('an older list never replaces a newer one', async () => {
  setSetting('catalogUpdate', validateCatalog(base(5)));
  activateCatalog('UK');
  assert.equal(catalogInfo().version, 900000000000);
});
