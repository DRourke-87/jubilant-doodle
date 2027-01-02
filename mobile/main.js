// On-device "server": answers the same /api/* calls as src/server.js, but from an
// encrypted SQLite database kept on the phone. Nothing about her is sent over the network; the only
// network use is downloading the signed list of links and tips (see fetchCatalogText below).
import initSqlJs from 'sql.js/dist/sql-wasm.js';
import { db, getSetting, setSetting, tx, openDb, exportDb, closeDb, isOpen } from './db.js';
import * as vault from './vault.js';
import { PRIORITIES, PRIORITY_LABEL, CATEGORIES } from '../src/catalog.js';
import { STATUSES, seedTemplates, listTasks, getTask, createTask, updateTask, deleteTask, summary, directoryWithStatus, addFromDirectory } from '../src/tasks.js';
import { activateCatalog, checkForUpdate, checkDue, catalogInfo } from '../src/catalog-update.js';
import { listSuggestions, acceptSuggestion, dismissSuggestion, restoreSuggestion } from '../src/discovery/suggest.js';
import { extractTransactions, analyseTransactions } from '../src/discovery/bank.js';
import { profile, templateLetter, calendarIcs } from '../src/automation.js';
import { exportRows, isFree, isPaidCall, planFor, preview, previewSummary, stripLocked, LOCKED_MESSAGE } from './plan.js';

const SQL = initSqlJs({ locateFile: () => 'sql-wasm.wasm' });
const MIN_PW = 8;
const fail = (status, error) => { throw Object.assign(new Error(error), { status }); };
const pwError = (pw) => (typeof pw !== 'string' || pw.length < MIN_PW ? `Use at least ${MIN_PW} characters.` : null);
const user = () => (isOpen() ? db.prepare('SELECT id, name, email FROM users ORDER BY id LIMIT 1').get() || null : null);

function cleanProfile(p) {
  const out = {};
  for (const k of ['oldName', 'newName', 'marriageDate', 'address', 'email', 'phone']) if (k in p) out[k] = String(p[k] ?? '').slice(0, 500);
  return out;
}

let saving = Promise.resolve();
function persist() { saving = saving.then(() => vault.save(exportDb())); return saving; }

let failures = 0, lockedUntil = 0;
async function unlockWith(password) {
  if (Date.now() < lockedUntil) fail(429, `Too many attempts. Try again in ${Math.ceil((lockedUntil - Date.now()) / 1000)}s.`);
  let bytes;
  try { bytes = await vault.unlock(String(password || '')); } catch (e) {
    failures += 1;
    if (failures >= 5) lockedUntil = Date.now() + 30000 * (failures - 4);
    throw e;
  }
  failures = 0;
  openDb(await SQL, bytes);
  noteEarlyAccess();
  activateCatalog(getSetting('country', 'UK'));
  await persist();
  setTimeout(autoCatalogCheck, 2000);
}

// ---------- updated links and tips ----------
// The page itself can't reach the internet: the phone's native code downloads the one fixed address
// (CATALOG_URL) and hands back the text. Nothing is sent except the request for that file.
async function fetchCatalogText(url) {
  if (bridge()?.fetchCatalog) return nativeCall('fetchCatalog');
  const r = await fetch(url, { cache: 'no-store' }); // plain browser (testing)
  if (!r.ok) throw new Error(`Download failed (HTTP ${r.status})`);
  return r.text();
}
async function runCatalogCheck() {
  const r = await checkForUpdate(fetchCatalogText, getSetting('country', 'UK'));
  if (isOpen()) await persist();
  if (r.updated) window.dispatchEvent(new CustomEvent('hub-catalog-updated', { detail: r }));
  return r;
}
let checking = null;
function autoCatalogCheck() {
  if (!isOpen() || checking || !checkDue()) return;
  checking = runCatalogCheck().catch(() => {}).finally(() => { checking = null; });
}

function lockNow() { closeDb(); vault.lock(); }

// ---------- the full version (one-off purchase) ----------
// Checklists from copies of the app that had no purchase have no 'plan' setting (see planFor).
function noteEarlyAccess() {
  if (!getSetting('plan')) setSetting('plan', planFor(db.prepare('SELECT MIN(created_at) AS at FROM users').get()?.at));
}
const purchase = {
  status() {
    const early = isOpen() && getSetting('plan') === 'early';
    if (!bridge()?.purchaseStatus) return { unlocked: true, early, store: false }; // plain browser (testing, previews)
    let s = {};
    try { s = JSON.parse(bridge().purchaseStatus()); } catch { /* treated as not bought */ }
    return { unlocked: !!s.owned || early, early, store: true, owned: !!s.owned, pending: !!s.pending, available: !!s.available, price: String(s.price || '') };
  },
  // Both resolve to 'owned', 'pending' (waiting for approval or payment) or 'none' (nothing to restore).
  buy: () => nativeCall('purchaseBuy'),
  restore: () => nativeCall('purchaseRestore'),
  // Free codes are the stores' own: this only opens Apple's or Google's redeem screen. The unlock then arrives as a purchase.
  redeem: () => nativeCall('purchaseRedeem'),
};
const full = () => purchase.status().unlocked;
const needFull = (task) => { if (!full() && !(task && isFree(task))) fail(402, LOCKED_MESSAGE); };

const routes = [
  ['GET', '/api/state', async () => ({ needsSetup: !(await vault.hasVault()), user: user(), local: true })],
  ['POST', '/api/setup', async (b) => {
    if (await vault.hasVault()) fail(403, 'Already set up.');
    if (!b.name) fail(400, 'Please enter your name.');
    const e = pwError(b.password); if (e) fail(400, e);
    const c = b.country === 'US' ? 'US' : 'UK';
    openDb(await SQL);
    tx(() => {
      db.prepare('INSERT INTO users (email, name, pw_hash) VALUES (?, ?, ?)').run('', String(b.name).trim(), 'device');
      setSetting('country', c);
      setSetting('plan', 'standard');
      setSetting('profile', { ...profile(), ...cleanProfile(b.profile || {}) });
    });
    seedTemplates(c);
    await vault.createVault(b.password, exportDb());
    return { ok: true };
  }],
  ['POST', '/api/login', async (b) => { await unlockWith(b.password); return { ok: true }; }],
  ['POST', '/api/logout', async () => { await saving; lockNow(); return { ok: true }; }],
  ['POST', '/api/password', async (b) => {
    await vault.checkPassword(String(b.current || '')).catch(() => fail(400, 'Current password is incorrect.'));
    const e = pwError(b.next); if (e) fail(400, e);
    await saving;
    await vault.rekey(b.next, exportDb());
    // The fingerprint key holds the old password, so switch it off; she can turn it on again with the new one.
    const bioWasOn = biometric.status().enabled;
    if (bioWasOn) biometric.disable();
    return { ok: true, biometricOff: bioWasOn };
  }],
  ['GET', '/api/users', async () => [user()]],
  ['GET', '/api/meta', async () => ({ priorities: PRIORITIES, priorityLabels: PRIORITY_LABEL, categories: CATEGORIES, statuses: STATUSES })],
  ['GET', '/api/settings', async () => ({
    local: true, profile: profile(), country: getSetting('country', 'UK'),
    reminders: getSetting('reminders', { digest: 'off', autoRescan: false }), followUpDays: getSetting('followUpDays', 14),
    aiAvailable: false, aiEnabled: false, smtp: false, plaid: false, emailScan: false, imapSaved: null,
    microsoft: { available: false, status: null }, lastEmailScan: null,
  })],
  ['PUT', '/api/settings', async (b) => {
    if (b.profile) setSetting('profile', { ...profile(), ...cleanProfile(b.profile) });
    if (b.followUpDays) setSetting('followUpDays', Math.max(1, Math.min(90, Number(b.followUpDays) || 14)));
    if (b.country && ['UK', 'US'].includes(b.country) && b.country !== getSetting('country', 'UK')) { setSetting('country', b.country); seedTemplates(b.country); }
    return { ok: true };
  }],
  ['GET', '/api/summary', async () => (full() ? summary() : previewSummary(summary(), listTasks()))],
  ['GET', '/api/tasks', async () => (full() ? listTasks() : listTasks().map(preview))],
  ['POST', '/api/tasks', async (b, u) => { try { return getTask(createTask(b, u.id)); } catch (e) { fail(400, e.message); } }],
  ['GET', '/api/directory', async () => directoryWithStatus()],
  ['GET', '/api/catalog', async () => catalogInfo()],
  ['PUT', '/api/catalog', async (b) => { setSetting('catalogUpdates', !!b.enabled); return catalogInfo(); }],
  ['POST', '/api/catalog/check', async () => ({ ...(await runCatalogCheck()), ...catalogInfo() })],
  ['POST', '/api/directory/add', async (b, u) => ({ added: addFromDirectory(b.names, u.id) })],
  ['POST', '/api/tasks/restore-defaults', async () => { seedTemplates(getSetting('country', 'UK')); return { ok: true }; }],
  ['GET', '/api/tasks/:id/letter', async (b, u, p, q) => {
    const t = getTask(Number(p.id)); if (!t) fail(404, 'Not found');
    return templateLetter(t, q.get('mode') === 'letter' ? 'letter' : 'email');
  }],
  ['GET', '/api/tasks/:id', async (b, u, p) => { const t = getTask(Number(p.id)) || fail(404, 'Not found'); needFull(t); return t; }],
  ['PATCH', '/api/tasks/:id', async (b, u, p) => { needFull(getTask(Number(p.id)) || fail(404, 'Not found')); return updateTask(Number(p.id), b, u.id); }],
  ['DELETE', '/api/tasks/:id', async (b, u, p) => { needFull(getTask(Number(p.id)) || fail(404, 'Not found')); return { ok: deleteTask(Number(p.id)) }; }],
  ['GET', '/api/suggestions', async (b, u, p, q) => listSuggestions(['pending', 'dismissed', 'accepted'].includes(q.get('status')) ? q.get('status') : 'pending')],
  ['POST', '/api/suggestions/accept-many', async (b, u) => ({ accepted: (Array.isArray(b.ids) ? b.ids : []).map((id) => acceptSuggestion(Number(id), u.id)).filter(Boolean).length })],
  ['POST', '/api/suggestions/:id/accept', async (b, u, p) => { const id = acceptSuggestion(Number(p.id), u.id, b); return id ? { taskId: id } : fail(400, 'Suggestion is not pending.'); }],
  ['POST', '/api/suggestions/:id/dismiss', async (b, u, p) => ({ ok: dismissSuggestion(Number(p.id)) })],
  ['POST', '/api/suggestions/:id/restore', async (b, u, p) => ({ ok: restoreSuggestion(Number(p.id)) })],
  ['POST', '/api/discover/csv', async (b) => {
    const files = Array.isArray(b.files) ? b.files : [];
    if (!files.length) fail(400, 'No file received.');
    let txns = [];
    for (const f of files) {
      try { txns = txns.concat(extractTransactions(String(f.text || ''))); } catch (e) { fail(400, `${f.name}: ${e.message}`); }
    }
    return analyseTransactions(txns, 'bank statement');
  }],
  ['GET', '/api/plaid/items', async () => []],
];
const OPEN = new Set(['/api/state', '/api/setup', '/api/login', '/api/logout']);

function match(method, path) {
  for (const [m, pattern, fn] of routes) {
    if (m !== method) continue;
    const names = [];
    const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, n) => { names.push(n); return '([^/]+)'; })}$`);
    const hit = path.match(re);
    if (hit) return { fn, params: Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(hit[i + 1])])) };
  }
  return null;
}

async function handle(method, url, body) {
  const u = new URL(url, 'https://local.invalid');
  try {
    const r = match(method, u.pathname);
    if (!r) fail(404, 'Not found');
    const me = user();
    if (!OPEN.has(u.pathname) && !me) fail(401, 'Please sign in.');
    if (isPaidCall(method, u.pathname)) needFull();
    const data = await r.fn(body || {}, me, r.params, u.searchParams);
    if (method !== 'GET' && !OPEN.has(u.pathname) && isOpen()) await persist();
    return { status: 200, data };
  } catch (e) {
    if (!e.status) console.error(e);
    return { status: e.status || 500, data: { error: e.message || 'Something went wrong.' } };
  }
}

// The native side of the phone app: AndroidBridge (android/.../MainActivity.java) or
// HubBridge (ios/NameChangeHub/WebViewController.swift). Both offer the same methods.
const bridge = () => window.AndroidBridge || window.HubBridge;

// Files the app produces (exports, calendar, backups) are saved to Downloads (Android) or shared (iPhone).
function saveFile(name, mime, text) {
  if (bridge()?.saveFile) {
    const bytes = new TextEncoder().encode(text);
    let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const r = bridge().saveFile(name, mime, btoa(s));
    if (String(r).startsWith('error:')) throw new Error(String(r).slice(6));
    return r;
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: mime })), download: name });
  document.body.append(a); a.click(); a.remove();
  return 'Downloads';
}

async function strippedCopy() {
  const copy = new (await SQL).Database(exportDb());
  try { stripLocked(copy); return copy.export(); } finally { copy.close(); }
}

async function download(kind) {
  if (!user()) fail(401, 'Please sign in.');
  const stamp = new Date().toISOString().slice(0, 10);
  if (kind === 'csv') {
    const cols = ['title', 'org', 'category', 'priority', 'status', 'follow_up', 'submitted_at', 'completed_at', 'skip_reason', 'reference', 'notes', 'url'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    return saveFile(`name-change-tracker-${stamp}.csv`, 'text/csv', [cols.join(','), ...(full() ? listTasks() : exportRows(listTasks())).map((t) => cols.map((c) => esc(t[c])).join(','))].join('\n'));
  }
  if (kind === 'ics') needFull();
  if (kind === 'ics') return saveFile('name-change-follow-ups.ics', 'text/calendar', calendarIcs('Name Change Hub app'));
  if (kind === 'backup') { await saving; return saveFile(`name-change-backup-${stamp}.nchub`, 'application/octet-stream', await vault.backupText(full() ? null : await strippedCopy())); }
  fail(400, 'Unknown export');
}

async function restore(text, password) {
  const bytes = await vault.restoreFromBackup(text, password);
  closeDb();
  openDb(await SQL, bytes);
  noteEarlyAccess();
  activateCatalog(getSetting('country', 'UK')); // also puts back what a free version's backup leaves out
  await persist();
  biometric.disable(); // the backup may use a different password
}

async function erase() { lockNow(); biometric.disable(); await vault.clearVault(); }

// ---------- fingerprint / face unlock (android/.../Biometrics.java, ios/NameChangeHub/FaceID.swift) ----------
const pending = new Map();
let seq = 0;
window.__hubBio = (id, ok, value) => {
  const p = pending.get(id);
  if (!p) return;
  pending.delete(id);
  if (ok) p.resolve(value);
  else p.reject(Object.assign(new Error(value === 'cancelled' ? 'Cancelled.' : value), { cancelled: value === 'cancelled' }));
};
const nativeCall = (method, ...args) => new Promise((resolve, reject) => {
  const id = String(++seq);
  pending.set(id, { resolve, reject });
  bridge()[method](id, ...args);
});
const biometric = {
  status() {
    try { if (bridge()?.biometricStatus) return JSON.parse(bridge().biometricStatus()); } catch { /* fall through */ }
    return { available: false, enrolled: false, enabled: false };
  },
  async enable(password) {
    await vault.checkPassword(String(password || '')).catch(() => fail(400, 'Password is incorrect.'));
    await nativeCall('biometricEnable', String(password));
  },
  async unlock() {
    const password = await nativeCall('biometricUnlock');
    try { await unlockWith(password); } catch (e) {
      if (e.status === 401 && /incorrect/i.test(e.message)) {
        biometric.disable();
        fail(401, `Your password has changed, so ${biometric.status().label || 'fingerprint'} unlock was switched off. Use your password.`);
      }
      throw e;
    }
  },
  disable() { bridge()?.biometricDisable?.(); },
};

// Lock again if the app has been in the background for a while.
const AUTO_LOCK_MS = 15 * 60 * 1000;
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (hiddenAt && Date.now() - hiddenAt > AUTO_LOCK_MS && isOpen()) { lockNow(); window.dispatchEvent(new Event('hub-locked')); return; }
  autoCatalogCheck();
});

const saveText = (name, text) => saveFile(name, 'text/plain', text);

window.LocalHub = { ready: SQL.then(() => true), handle, download, saveText, restore, erase, biometric, purchase, minPassword: MIN_PW };
