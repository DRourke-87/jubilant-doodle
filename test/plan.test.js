import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nch-plan-'));
const { seedTemplates, listTasks, summary, updateTask, createTask } = await import('../src/tasks.js');
const { exportRows, FREE, isFree, isPaidCall, planFor, preview, previewSummary } = await import('../mobile/plan.js');
const { TEMPLATES } = await import('../src/catalog.js');
seedTemplates('UK');

test('only the four chosen items are free, whatever priority the user sets', () => {
  const free = listTasks().filter(isFree);
  assert.deepEqual(free.map((t) => t.title), ['Get extra certified copies of your marriage certificate',
    'Check upcoming travel bookings before changing your passport', 'Update your passport', 'Update your driving licence']);
  const paid = listTasks().find((t) => t.priority === 'low');
  updateTask(paid.id, { priority: 'critical' }, null);
  assert.equal(isFree(listTasks().find((t) => t.id === paid.id)), false);
  const standard = Object.values(TEMPLATES).flat().map((t) => t.key);
  assert.ok(FREE.every((k) => standard.includes(k)));
});

test('the free export has free items and own entries only', () => {
  assert.deepEqual(exportRows(listTasks()).map((t) => t.template_key), ['uk-cert', 'uk-travel', 'uk-passport', 'uk-dvla']);
  const used = listTasks().find((t) => t.template_key === 'uk-hmrc') || listTasks().find((t) => !isFree(t) && t.url);
  const row = exportRows([{ ...used, notes: 'rang them' }])[0];
  assert.equal(row.notes, 'rang them');
  assert.equal(row.url, '');
  assert.equal(exportRows([{ ...used, source: 'manual', template_key: null, url: 'https://mine.example' }])[0].url, 'https://mine.example');
});

test('only checklists made before the sale date keep everything', () => {
  assert.equal(planFor('2026-12-20 10:00:00'), 'early');
  assert.equal(planFor('2027-02-20 10:00:00'), 'standard');
  assert.equal(planFor(undefined), 'standard');
});

test('a locked item shows its title but not its steps, link or notes', () => {
  const t = listTasks().find((x) => !isFree(x) && x.url);
  const p = preview({ ...t, notes: 'private', reference: 'ref 1' });
  assert.equal(p.title, t.title);
  assert.equal(p.locked, true);
  for (const f of ['url', 'how', 'docs', 'cost', 'reference', 'search_url']) assert.equal(p[f], undefined);
  assert.equal(p.notes, '');
});

test('the free overview only offers free items and counts the rest', () => {
  const tasks = listTasks();
  const s = previewSummary(summary(), tasks);
  assert.ok(s.next.length && s.next.every(isFree));
  assert.equal(s.lockedCount, tasks.length - 4);
  assert.equal(s.total, tasks.length);
});

test('paid calls are recognised; everyday ones are not', () => {
  for (const [m, p] of [['POST', '/api/tasks'], ['GET', '/api/tasks/3/letter'], ['POST', '/api/discover/csv'], ['POST', '/api/suggestions/4/accept'], ['POST', '/api/directory/add']]) assert.ok(isPaidCall(m, p), p);
  for (const [m, p] of [['GET', '/api/tasks'], ['PATCH', '/api/tasks/3'], ['PUT', '/api/settings'], ['POST', '/api/logout']]) assert.ok(!isPaidCall(m, p), p);
});
