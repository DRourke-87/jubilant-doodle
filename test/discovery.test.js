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

test('directory entries carry direct links and are added with tips', async () => {
  const { DIRECTORY, findByName, searchLink } = await import('../src/catalog.js');
  const { directoryWithStatus, addFromDirectory, listTasks: lt } = await import('../src/tasks.js');
  assert.ok(DIRECTORY.filter((d) => d.url).length >= 30);
  assert.match(findByName('Nationwide').url, /^https:\/\/www\.nationwide\.co\.uk\//);
  assert.match(searchLink('Monzo'), /duckduckgo\.com\/\?q=Monzo%20change%20name/);
  const added = addFromDirectory(['Monzo', 'Vodafone', 'Nope'], null);
  assert.equal(added, 2);
  assert.equal(addFromDirectory(['Monzo'], null), 0, 'no duplicates');
  const monzo = lt().find((t) => t.org === 'Monzo');
  assert.match(monzo.url, /monzo\.com\/help/);
  assert.match(monzo.how, /In-app chat/);
  assert.ok(directoryWithStatus().find((o) => o.name === 'Vodafone').added);
});

test('email tally + analysis works for any mail source', async () => {
  const { createTally, analyseSenders } = await import('../src/discovery/email.js');
  const tally = createTally('emma@hotmail.co.uk');
  tally.add('alerts@email.nationwide.co.uk', 'Your statement is ready', '2026-11-01T10:00:00Z');
  tally.add('friend@gmail.com', 'Hi', '2026-11-02T10:00:00Z');
  tally.add('billing@riversidepilates.co.uk', 'Your membership renewal', '2026-10-01T10:00:00Z');
  tally.add('billing@riversidepilates.co.uk', 'Payment receipt', '2026-11-01T10:00:00Z');
  tally.add('billing@riversidepilates.co.uk', 'Your account', '2026-12-01T10:00:00Z');
  const r = await analyseSenders(tally, null);
  assert.equal(r.scanned, 5);
  assert.equal(r.senders, 2, 'personal gmail ignored');
  const { listSuggestions: ls } = await import('../src/discovery/suggest.js');
  const names = ls().map((s) => s.name);
  assert.ok(names.includes('Nationwide'));
});

test('Monzo and NatWest CSV exports are understood', async () => {
  const monzo = `Transaction ID,Date,Time,Type,Name,Emoji,Category,Amount,Currency,Local amount,Local currency,Notes and #tags,Address,Receipt,Description,Category split,Money Out,Money In
tx_0001,01/03/2026,09:00:00,Direct Debit,Vodafone,📱,Bills,-25.00,GBP,-25.00,GBP,,,,VODAFONE LTD,,-25.00,
tx_0002,02/03/2026,10:00:00,Pot transfer,Savings,💰,Savings,-100.00,GBP,-100.00,GBP,,,,,,-100.00,
tx_0003,03/03/2026,11:00:00,Card payment,Netflix,🎬,Entertainment,-10.99,GBP,-10.99,GBP,,,,NETFLIX.COM,,-10.99,
`;
  const m = extractTransactions(monzo);
  assert.equal(m.length, 2, 'pot transfers skipped');
  assert.ok(!m[0].description.includes('tx_0001'), 'transaction ID not used as description');
  assert.match(m[0].description, /Vodafone/);
  assert.equal(m[0].type, 'Direct Debit');

  const natwest = `Date,Type,Description,Value,Balance,Account Name,Account Number
01/03/2026,D/D,"'BRITISH GAS",-60.00,940.00,"'JOINT ACCOUNT","'123456-12345678"
02/03/2026,S/O,"'HOMELY GYM CLUB",-35.00,905.00,"'JOINT ACCOUNT","'123456-12345678"
`;
  const n = extractTransactions(natwest);
  assert.equal(n.length, 2);
  assert.equal(n[0].description, 'BRITISH GAS');
  assert.equal(n[1].type, 'S/O');
  await analyseTransactions(n);
  assert.ok(listSuggestions().some((s) => s.name === 'Homely Gym Club'), 'S/O counts as a mandate even in one month');
});
