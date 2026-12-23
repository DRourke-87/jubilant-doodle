import { db, tx, getSetting } from '../db.js';
import { CATEGORIES, PRIORITIES, CATEGORY_HOWTO, findByName } from '../catalog.js';
import { createTask, addTemplateTask } from '../tasks.js';

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Is there already a task for this organisation?
function existingTaskFor(name, domain) {
  const n = norm(name);
  const tasks = db.prepare('SELECT id, title, org, domain FROM tasks').all();
  return tasks.find((t) => (domain && t.domain === domain) || (n && (norm(t.org) === n || norm(t.title).includes(`update ${n}`)))) || null;
}

/**
 * Record a discovered account. Returns 'new' | 'updated' | 'exists'.
 * Dismissed suggestions are never resurrected.
 */
export function addSuggestion({ name, category, priority, source, evidence, domain = '', confidence = 0.5 }) {
  const key = norm(name);
  if (!key) return null;
  const cat = CATEGORIES[category] ? category : 'other';
  const prio = PRIORITIES.includes(priority) ? priority : 'medium';
  const task = existingTaskFor(name, domain);
  const existing = db.prepare('SELECT * FROM suggestions WHERE dedupe_key = ?').get(key);
  if (existing) {
    const merged = mergeEvidence(existing.evidence, evidence);
    db.prepare(`UPDATE suggestions SET evidence = ?, confidence = MAX(confidence, ?), domain = COALESCE(NULLIF(domain, ''), ?),
      source = CASE WHEN instr(source, ?) > 0 THEN source ELSE source || ', ' || ? END, updated_at = datetime('now') WHERE id = ?`)
      .run(merged, confidence, domain, source, source, existing.id);
    return 'updated';
  }
  db.prepare(`INSERT INTO suggestions (dedupe_key, name, category, priority, source, evidence, domain, confidence, status, task_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(key, name, cat, prio, source, String(evidence || '').slice(0, 1000), domain, confidence,
    task ? 'accepted' : 'pending', task ? task.id : null);
  return task ? 'exists' : 'new';
}

function mergeEvidence(a, b) {
  const parts = new Set([...String(a || '').split(' · '), ...String(b || '').split(' · ')].filter(Boolean));
  return [...parts].join(' · ').slice(0, 1000);
}

export function listSuggestions(status = 'pending') {
  return db.prepare(`SELECT * FROM suggestions WHERE status = ? ORDER BY
    CASE priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, confidence DESC, name`).all(status);
}

export function acceptSuggestion(id, userId, overrides = {}) {
  const s = db.prepare('SELECT * FROM suggestions WHERE id = ?').get(id);
  if (!s || s.status !== 'pending') return null;
  return tx(() => {
    if (s.dedupe_key.startsWith('template:')) { // a standard item that arrived in a list update
      const taskId = addTemplateTask(s.dedupe_key.slice(9), getSetting('country', 'UK'), userId);
      if (!taskId) return null;
      db.prepare("UPDATE suggestions SET status = 'accepted', task_id = ?, updated_at = datetime('now') WHERE id = ?").run(taskId, id);
      return taskId;
    }
    const known = findByName(s.name);
    const category = overrides.category || s.category;
    const taskId = createTask({
      title: `Update ${overrides.name || s.name}`,
      org: overrides.name || s.name,
      category,
      priority: overrides.priority || s.priority,
      domain: s.domain,
      url: known?.url || (s.domain ? `https://${s.domain}` : ''),
      how: known?.tip || CATEGORY_HOWTO[category] || '',
    }, userId, s.source, s.evidence);
    db.prepare("UPDATE suggestions SET status = 'accepted', task_id = ?, updated_at = datetime('now') WHERE id = ?").run(taskId, id);
    return taskId;
  });
}

export function dismissSuggestion(id) {
  return db.prepare("UPDATE suggestions SET status = 'dismissed', updated_at = datetime('now') WHERE id = ? AND status = 'pending'").run(id).changes > 0;
}

export function restoreSuggestion(id) {
  return db.prepare("UPDATE suggestions SET status = 'pending', updated_at = datetime('now') WHERE id = ? AND status = 'dismissed'").run(id).changes > 0;
}
