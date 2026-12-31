import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nch-plan-'));
const { seedTemplates, listTasks, summary, updateTask, createTask } = await import('../src/tasks.js');
const { isFree, isPaidCall, preview, previewSummary } = await import('../mobile/plan.js');
seedTemplates('UK');

test('only the standard "Do first" items are free, whatever priority the user sets', () => {
  const free = listTasks().filter(isFree);
  assert.equal(free.length, 8);
  assert.ok(free.every((t) => t.priority === 'critical'));
  const paid = listTasks().find((t) => t.priority === 'low');
  updateTask(paid.id, { priority: 'critical' }, null);
  updateTask(free[0].id, { priority: 'low' }, null);
  assert.equal(isFree(listTasks().find((t) => t.id === paid.id)), false);
  assert.equal(isFree(listTasks().find((t) => t.id === free[0].id)), true);
  const mine = createTask({ title: 'Mine', priority: 'critical' }, null);
  assert.equal(isFree(listTasks().find((t) => t.id === mine)), false);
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
  assert.equal(s.lockedCount, tasks.length - 8);
  assert.equal(s.total, tasks.length);
});

test('paid calls are recognised; everyday ones are not', () => {
  for (const [m, p] of [['POST', '/api/tasks'], ['GET', '/api/tasks/3/letter'], ['POST', '/api/discover/csv'], ['POST', '/api/suggestions/4/accept'], ['POST', '/api/directory/add']]) assert.ok(isPaidCall(m, p), p);
  for (const [m, p] of [['GET', '/api/tasks'], ['PATCH', '/api/tasks/3'], ['PUT', '/api/settings'], ['POST', '/api/logout']]) assert.ok(!isPaidCall(m, p), p);
});
