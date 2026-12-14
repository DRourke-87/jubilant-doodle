import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nch-'));
const { baseDomain, findByDomain, findByMerchant } = await import('../src/catalog.js');
const { extractTransactions, analyseTransactions, merchantKey } = await import('../src/discovery/bank.js');
const { listSuggestions, acceptSuggestion } = await import('../src/discovery/suggest.js');
const { seedTemplates, listTasks, updateTask, summary } = await import('../src/tasks.js');

test('domains are normalised and matched', () => {
  assert.equal(baseDomain('mail.barclays.co.uk'), 'barclays.co.uk');
  assert.equal(baseDomain('email.ba.com'), 'ba.com');
  assert.equal(findByDomain('notifications.monzo.com').name, 'Monzo');
  assert.equal(findByDomain('random-shop.example'), null);
});

test('merchants are matched on word boundaries', () => {
  assert.equal(findByMerchant('DIRECT DEBIT OCTOPUS ENERGY 12345').name, 'Octopus Energy');
  assert.equal(findByMerchant('CARD PAYMENT TO NETFLIX.COM ON 12 MAR').name, 'Netflix');
  assert.equal(findByMerchant('OVOLO HOTEL'), null); // must not match "OVO"
  assert.equal(merchantKey('CARD PAYMENT TO LOCAL YOGA STUDIO 1234 ON 02 JAN'), 'LOCAL YOGA STUDIO');
});

test('CSV statements become suggestions and tasks', async () => {
  const csv = `Date,Type,Description,Amount,Balance
01/01/2026,DD,OCTOPUS ENERGY,-80.00,1000
01/02/2026,DD,OCTOPUS ENERGY,-80.00,920
03/01/2026,DEB,TESCO STORES 2231,-12.00,908
05/01/2026,DD,LOCAL YOGA STUDIO,-30.00,878
05/02/2026,DD,LOCAL YOGA STUDIO,-30.00,848
06/01/2026,DD,"AVIVA LIFE, POLICY 123",-20.00,828
`;
  const txns = extractTransactions(csv);
  assert.equal(txns.length, 6);
  const r = await analyseTransactions(txns);
  const names = listSuggestions().map((s) => s.name);
  assert.ok(names.includes('Octopus Energy'));
  assert.ok(names.includes('Aviva'));
  assert.ok(names.includes('Local Yoga Studio'), 'unknown recurring direct debit kept');
  assert.ok(!names.includes('Tesco Clubcard'), 'one-off low-priority shop ignored');
  assert.equal(r.new, 3);
  const octo = listSuggestions().find((s) => s.name === 'Octopus Energy');
  const taskId = acceptSuggestion(octo.id, null);
  assert.ok(taskId);
  // re-running does not duplicate
  const r2 = await analyseTransactions(txns);
  assert.equal(r2.new, 0);
});

test('templates seed, order by priority, and status flow works', () => {
  seedTemplates('UK');
  const tasks = listTasks();
  assert.equal(tasks[0].priority, 'critical');
  const passport = tasks.find((t) => t.template_key === 'uk-passport');
  assert.ok(passport.blocked_by.length > 0, 'passport waits for certificate copies');
  const t = updateTask(passport.id, { status: 'waiting' }, null);
  assert.equal(t.status, 'waiting');
  assert.match(t.follow_up, /^\d{4}-\d{2}-\d{2}$/);
  const done = updateTask(passport.id, { status: 'done' }, null);
  assert.equal(done.follow_up, null);
  const sk = updateTask(tasks.find((x) => x.template_key === 'uk-v5c').id, { status: 'skipped', skip_reason: 'No car' }, null);
  assert.equal(sk.skip_reason, 'No car');
  const s = summary();
  assert.equal(s.counts.done, 1);
  assert.equal(s.counts.skipped, 1);
});
