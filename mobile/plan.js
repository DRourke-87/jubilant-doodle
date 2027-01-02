// What the free download includes and what the one-off purchase unlocks.
// Free: setup, the items in FREE, settings, backup/restore and exporting your own entries.
// The purchase itself belongs to the app store account, so it lives in the native code (Store.java / Store.swift).
export const LOCKED_MESSAGE = 'This is part of the full version.';

/** The only free checklist items: order certificates, check travel (UK list only), passport and driving licence. */
export const FREE = ['uk-cert', 'uk-travel', 'uk-passport', 'uk-dvla', 'us-cert', 'us-passport', 'us-dmv'];
export const isFree = (task) => FREE.includes(task.template_key);

/** Checklists made before the app was sold (early testers) keep everything. Later ones from an old copy of the app don't. */
const ON_SALE = '2027-01-03';
export const planFor = (createdAt) => (createdAt && createdAt < ON_SALE ? 'early' : 'standard');

/** What a locked item shows: enough to see what's there, without the steps, links or anything typed into it. */
export function preview(t) {
  if (isFree(t)) return t;
  return {
    id: t.id, template_key: t.template_key, title: t.title, org: t.org, category: t.category, priority: t.priority,
    status: t.status, source: t.source, optional: t.optional, notes: '', blocked_by: [], after: [], locked: true,
  };
}

/**
 * The spreadsheet export in the free version: free items, plus anything the person entered themselves
 * (for example before a refund). Never the titles, links or steps of locked standard items they haven't used.
 */
export function exportRows(tasks) {
  return tasks.flatMap((t) => {
    if (isFree(t)) return [t];
    const own = t.source === 'manual' || t.status !== 'todo' || t.notes || t.reference || t.contact || t.follow_up;
    if (!own) return [];
    const typedLink = t.source === 'manual' || String(t.edited || '').split(',').includes('url');
    return [{ ...t, url: typedLink ? t.url : '' }];
  });
}

/** A free version's backup leaves out the built-in text of locked items. Restoring puts it back from the app's own list. */
export function stripLocked(db) {
  const keys = FREE.map((k) => `'${k}'`).join(',');
  for (const f of ['url', 'how', 'docs', 'cost']) {
    db.exec(`UPDATE tasks SET ${f} = '' WHERE template_key IS NOT NULL AND template_key NOT IN (${keys}) AND instr(edited, '${f}') = 0`);
  }
  db.exec("DELETE FROM settings WHERE key IN ('catalogUpdate', 'catalogLastCheck')");
  db.exec('VACUUM'); // so the removed text isn't left behind in the file
}

/** The overview for the free version: progress still covers everything, but only free items are offered. */
export function previewSummary(s, tasks) {
  const free = tasks.filter(isFree);
  const open = free.filter((t) => ['todo', 'in_progress'].includes(t.status));
  return {
    ...s,
    // A locked earlier step doesn't hold a free item back.
    next: open.filter((t) => !t.blocked_by.some((b) => free.some((f) => f.id === b.id))).slice(0, 5),
    overdue: s.overdue.filter(isFree),
    flagged: s.flagged.filter(isFree),
    pendingSuggestions: 0,
    lockedCount: tasks.length - free.length,
    freeLeft: free.filter((t) => !['done', 'skipped'].includes(t.status)).length,
  };
}

/** Calls that only work in the full version (checked here as well as in the screens). */
const PAID = [
  ['POST', /^\/api\/tasks$/], ['POST', /^\/api\/directory\/add$/], ['GET', /^\/api\/tasks\/\d+\/letter$/],
  ['POST', /^\/api\/discover\/csv$/], ['POST', /^\/api\/suggestions\/(accept-many|\d+\/accept)$/],
];
export const isPaidCall = (method, path) => PAID.some(([m, re]) => m === method && re.test(path));
