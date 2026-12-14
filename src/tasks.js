import { db, logEvent, tx, getSetting } from './db.js';
import { TEMPLATES, PRIORITIES, CATEGORY_HOWTO, CATEGORIES, DIRECTORY, searchLink } from './catalog.js';

export const STATUSES = ['todo', 'in_progress', 'waiting', 'done', 'skipped'];
const PRIO_RANK = Object.fromEntries(PRIORITIES.map((p, i) => [p, i]));
const FOLLOW_UP_DAYS = 14;

export function addDays(days, from = new Date()) {
  const d = new Date(from);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function seedTemplates(country) {
  const list = TEMPLATES[country] || TEMPLATES.UK;
  const insert = db.prepare(`INSERT OR IGNORE INTO tasks
    (template_key, title, org, category, priority, url, how, docs, cost, after, optional, source, sort)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'template', ?)`);
  tx(() => list.forEach((t, i) => insert.run(
    t.key, t.title, t.org || '', t.category, t.priority, t.url || '', t.how || '', t.docs || '', t.cost || '',
    JSON.stringify(t.after || []), t.optional ? 1 : 0, i,
  )));
}

// Keep built-in guidance (instructions, links, costs) up to date in an existing
// database without touching progress, notes, priority or anything the user edited.
export function refreshTemplateText(country) {
  const list = TEMPLATES[country] || TEMPLATES.UK;
  const upd = db.prepare(`UPDATE tasks SET how = ?, docs = ?, cost = ?, url = CASE WHEN url = '' OR url LIKE 'https://www.gov.uk/%' OR url LIKE 'https://www.tvlicensing%' OR url LIKE 'https://www.nsandi%' OR url LIKE 'https://travel.state.gov/%' THEN ? ELSE url END
    WHERE template_key = ?`);
  tx(() => list.forEach((t) => upd.run(t.how || '', t.docs || '', t.cost || '', t.url || '', t.key)));
}

function rowToTask(r) {
  const t = { ...r, after: JSON.parse(r.after || '[]'), optional: !!r.optional };
  const org = (t.org && !/^(local|your)\b/i.test(t.org) ? t.org : '') || t.title.replace(/^(update|tell) (your )?/i, '');
  t.search_url = searchLink(org);
  return t;
}

// Common organisations people need to tell, with direct links, for the "Add from common list" picker.
export function directoryWithStatus() {
  const tasks = db.prepare('SELECT org, title FROM tasks').all();
  const have = new Set(tasks.flatMap((t) => [t.org.toLowerCase(), t.title.toLowerCase().replace(/^update /, '')]));
  return DIRECTORY.map((o) => ({ name: o.name, category: o.category, priority: o.priority, url: o.url, tip: o.tip, added: have.has(o.name.toLowerCase()) }));
}

export function addFromDirectory(names, userId) {
  const wanted = new Set((names || []).map(String));
  let added = 0;
  tx(() => {
    for (const o of directoryWithStatus()) {
      if (!wanted.has(o.name) || o.added) continue;
      createTask({
        title: `Update ${o.name}`, org: o.name, category: o.category, priority: o.priority,
        url: o.url || '', domain: DIRECTORY.find((d) => d.name === o.name)?.domains[0] || '',
        how: o.tip || CATEGORY_HOWTO[o.category] || '',
      }, userId, 'common list', 'Picked from the common list');
      added += 1;
    }
  });
  return added;
}

export function listTasks() {
  const rows = db.prepare('SELECT * FROM tasks').all().map(rowToTask);
  const byKey = Object.fromEntries(rows.filter((r) => r.template_key).map((r) => [r.template_key, r]));
  for (const t of rows) {
    t.blocked_by = t.after
      .map((k) => byKey[k])
      .filter((d) => d && !['done', 'skipped'].includes(d.status))
      .map((d) => ({ id: d.id, title: d.title }));
  }
  rows.sort((a, b) => (PRIO_RANK[a.priority] - PRIO_RANK[b.priority]) || (a.sort - b.sort) || (a.id - b.id));
  return rows;
}

export function getTask(id) {
  const r = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!r) return null;
  const t = rowToTask(r);
  t.events = db.prepare(`SELECT e.*, u.name AS user_name FROM task_events e LEFT JOIN users u ON u.id = e.user_id
    WHERE task_id = ? ORDER BY e.id DESC`).all(id);
  return t;
}

export function createTask(input, userId, source = 'manual', sourceDetail = '') {
  const category = CATEGORIES[input.category] ? input.category : 'other';
  const priority = PRIORITIES.includes(input.priority) ? input.priority : 'medium';
  const title = String(input.title || '').trim().slice(0, 200);
  if (!title) throw new Error('A title is required.');
  const res = db.prepare(`INSERT INTO tasks (title, org, category, priority, url, how, contact, domain, notes, source, source_detail, sort)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1000)`).run(
    title, String(input.org || '').slice(0, 200), category, priority, String(input.url || '').slice(0, 500),
    String(input.how || CATEGORY_HOWTO[category] || '').slice(0, 4000), String(input.contact || '').slice(0, 300),
    String(input.domain || '').slice(0, 200), String(input.notes || '').slice(0, 4000), source, String(sourceDetail).slice(0, 1000),
  );
  const id = Number(res.lastInsertRowid);
  logEvent(id, userId, 'created', source === 'manual' ? 'Added manually' : `Added from ${source}: ${sourceDetail}`);
  return id;
}

const EDITABLE = ['title', 'org', 'category', 'priority', 'url', 'how', 'docs', 'notes', 'contact', 'reference', 'follow_up', 'domain'];

export function updateTask(id, patch, userId) {
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!task) return null;
  const sets = {};
  for (const k of EDITABLE) if (k in patch) sets[k] = patch[k] == null ? null : String(patch[k]).slice(0, 4000);
  if (sets.priority && !PRIORITIES.includes(sets.priority)) delete sets.priority;
  if (sets.category && !CATEGORIES[sets.category]) delete sets.category;
  if (sets.follow_up && !/^\d{4}-\d{2}-\d{2}$/.test(sets.follow_up)) sets.follow_up = null;

  if (patch.status && STATUSES.includes(patch.status) && patch.status !== task.status) {
    const s = patch.status;
    sets.status = s;
    sets.flag = '';
    const now = new Date().toISOString();
    if (s === 'waiting') {
      sets.submitted_at = now;
      if (!('follow_up' in patch) || !patch.follow_up) sets.follow_up = addDays(getSetting('followUpDays', FOLLOW_UP_DAYS));
    }
    if (s === 'done') { sets.completed_at = now; sets.follow_up = null; }
    if (s === 'skipped') { sets.skip_reason = String(patch.skip_reason || 'Not needed').slice(0, 300); sets.follow_up = null; }
    if (s === 'todo' || s === 'in_progress') { sets.completed_at = null; sets.skip_reason = ''; }
    const label = { todo: 'Reopened', in_progress: 'Started', waiting: 'Submitted, waiting for confirmation', done: 'Completed', skipped: `Skipped: ${sets.skip_reason || ''}` }[s];
    logEvent(id, userId, 'status', label);
  }
  if ('notes' in patch && patch.notes !== task.notes) logEvent(id, userId, 'note', 'Notes updated');
  if (patch.comment) logEvent(id, userId, 'comment', String(patch.comment).slice(0, 2000));

  const keys = Object.keys(sets);
  if (keys.length) {
    db.prepare(`UPDATE tasks SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`)
      .run(...keys.map((k) => sets[k]), id);
  }
  return getTask(id);
}

export function deleteTask(id) {
  db.prepare('UPDATE suggestions SET task_id = NULL, status = \'dismissed\' WHERE task_id = ?').run(id);
  return db.prepare('DELETE FROM tasks WHERE id = ?').run(id).changes > 0;
}

export function summary() {
  const tasks = listTasks();
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  tasks.forEach((t) => { counts[t.status] += 1; });
  const active = tasks.length - counts.skipped;
  const today = new Date().toISOString().slice(0, 10);
  const next = tasks.filter((t) => ['todo', 'in_progress'].includes(t.status) && !t.blocked_by.length).slice(0, 5);
  const overdue = tasks.filter((t) => t.status === 'waiting' && t.follow_up && t.follow_up <= today);
  const flagged = tasks.filter((t) => t.flag && !['done', 'skipped'].includes(t.status));
  const criticalLeft = tasks.filter((t) => t.priority === 'critical' && !['done', 'skipped'].includes(t.status)).length;
  const pendingSuggestions = db.prepare("SELECT COUNT(*) AS n FROM suggestions WHERE status = 'pending'").get().n;
  return {
    total: tasks.length, counts, percent: active ? Math.round((counts.done / active) * 100) : 0,
    next, overdue, flagged, criticalLeft, pendingSuggestions,
  };
}
