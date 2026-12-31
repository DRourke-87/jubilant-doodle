// What the free download includes and what the one-off purchase unlocks.
// Free: setup, the "Do first" checklist items, backup/restore, settings and exporting your own checklist.
// The purchase itself belongs to the app store account, so it lives in the native code (Store.java / Store.swift).
import { TEMPLATES } from '../src/catalog.js';

export const LOCKED_MESSAGE = 'This is part of the full version.';

/** "Do first" standard items are free. Judged by the standard list, not by the editable priority on the task. */
export function isFree(task) {
  if (!task.template_key) return false;
  const standard = Object.values(TEMPLATES).flat().find((t) => t.key === task.template_key);
  return (standard || task).priority === 'critical';
}

/** What a locked item shows: enough to see what's there, without the steps, links or anything typed into it. */
export function preview(t) {
  if (isFree(t)) return t;
  return {
    id: t.id, template_key: t.template_key, title: t.title, org: t.org, category: t.category, priority: t.priority,
    status: t.status, source: t.source, optional: t.optional, notes: '', blocked_by: [], after: [], locked: true,
  };
}

/** The overview for the free version: progress still covers everything, but only free items are offered. */
export function previewSummary(s, tasks) {
  const free = tasks.filter(isFree);
  const open = free.filter((t) => ['todo', 'in_progress'].includes(t.status));
  return {
    ...s,
    next: open.filter((t) => !t.blocked_by.length).slice(0, 5),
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
