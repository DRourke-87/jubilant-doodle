import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { CATALOG_URL } from '../src/catalog-format.js';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('Android, iPhone and the shared code use the same update address, on the same site as the help pages', () => {
  assert.equal(read('android/app/src/main/java/app/namechange/hub/MainActivity.java').match(/CATALOG_URL = "([^"]+)"/)[1], CATALOG_URL);
  assert.equal(read('ios/NameChangeHub/WebViewController.swift').match(/catalogURL = URL\(string: "([^"]+)"/)[1], CATALOG_URL);
  assert.equal(read('public/app.js').match(/const SITE = '([^']+)'/)[1], `${new URL(CATALOG_URL).origin}/`);
});

test('nothing in the apps or website depends on the GitHub repository being public', () => {
  for (const f of ['public/app.js', 'src/catalog-format.js', 'docs/privacy/index.html', 'docs/support/index.html',
    'android/app/src/main/java/app/namechange/hub/MainActivity.java', 'ios/NameChangeHub/WebViewController.swift']) {
    assert.doesNotMatch(read(f), /github(usercontent)?\.(com|io)/i, f);
  }
});

test('the published folder holds only the website, its headers and the signed list', (t) => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  execFileSync('node', ['scripts/build-site.mjs', out], { cwd: new URL('..', import.meta.url) });
  const files = (d) => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(d, path.join(e.parentPath, e.name)));
  const listPath = new URL(CATALOG_URL).pathname.slice(1);
  const docs = files(path.resolve('docs')).filter((f) => f !== '.nojekyll');
  assert.deepEqual(files(out).sort(), [...docs, '_headers', listPath].sort());
  assert.equal(fs.readFileSync(path.join(out, listPath), 'utf8'), read('catalog/catalog.json'));
  for (const f of docs) assert.ok(!fs.readFileSync(path.join(out, f), 'latin1').includes(listPath), `${f} links to the list`);
});
