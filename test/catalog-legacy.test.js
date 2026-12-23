import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// A database made before edit tracking existed (no "edited" column), with one link she changed herself.
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nch-legacy-'));
const file = path.join(process.env.DATA_DIR, 'namechange.db');
const { SCHEMA } = await import('../src/schema.js');
const old = new DatabaseSync(file);
old.exec(SCHEMA.replace("  edited TEXT DEFAULT '',\n", ''));
old.prepare(`INSERT INTO tasks (template_key, title, category, priority, url, how) VALUES
  ('uk-passport', 'Update your passport', 'identity', 'critical', 'https://her.own/link', 'stale text'),
  ('uk-dvla', 'Update your driving licence', 'identity', 'high', '', 'stale text')`).run();
old.close();

const { syncCatalogToTasks } = await import('../src/tasks.js');
const { BUNDLED_CATALOG } = await import('../src/catalog.js');
const { db } = await import('../src/db.js');

test('older databases are upgraded without losing her own changes', () => {
  syncCatalogToTasks('UK');
  const rows = Object.fromEntries(db.prepare('SELECT * FROM tasks').all().map((r) => [r.template_key, r]));
  const tpl = Object.fromEntries(BUNDLED_CATALOG.templates.UK.map((t) => [t.key, t]));
  assert.equal(rows['uk-passport'].url, 'https://her.own/link');
  assert.match(rows['uk-passport'].edited, /url/);
  assert.equal(rows['uk-dvla'].url, tpl['uk-dvla'].url);
  assert.equal(rows['uk-passport'].how, tpl['uk-passport'].how, 'guidance text is refreshed');
});
