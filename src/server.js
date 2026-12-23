import express from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { db, getSetting, setSetting, tx } from './db.js';
import {
  hashPassword, verifyPassword, validatePassword, createSession, destroySession, loadUser, requireUser,
  pruneSessions, loginThrottle, loginFailed, loginSucceeded, encrypt, decrypt,
} from './auth.js';
import { PRIORITIES, PRIORITY_LABEL, CATEGORIES } from './catalog.js';
import { STATUSES, seedTemplates, listTasks, getTask, createTask, updateTask, deleteTask, summary, directoryWithStatus, addFromDirectory } from './tasks.js';
import { activateCatalog, checkForUpdate, checkDue, catalogInfo } from './catalog-update.js';
import { listSuggestions, acceptSuggestion, dismissSuggestion, restoreSuggestion } from './discovery/suggest.js';
export const EMAIL_SCAN = /^(on|1|true|yes)$/i.test(process.env.EMAIL_SCAN || '');
import { IMAP_PRESETS, scanMailbox } from './discovery/email.js';
import { microsoftAvailable, microsoftStatus, startAuth, finishAuth, disconnect as msDisconnect, scanMicrosoft, redirectUri } from './discovery/microsoft.js';
import { extractTransactions, analyseTransactions, plaidAvailable, plaidLinkToken, plaidExchange, plaidSync, plaidItems, plaidRemove } from './discovery/bank.js';
import { aiAvailable, aiEnabled, draftLetter } from './ai.js';
import { profile, templateLetter, calendarIcs, smtpConfigured, sendDigest, digestText, startScheduler } from './automation.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 3000);
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const SECURE_COOKIES = process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : BASE_URL.startsWith('https://');

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? true : process.env.TRUST_PROXY);

app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'", "script-src 'self' https://cdn.plaid.com", "frame-src https://cdn.plaid.com",
    "connect-src 'self' https://*.plaid.com", "img-src 'self' data:", "style-src 'self'", "object-src 'none'",
    "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'",
  ].join('; '));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (SECURE_COOKIES) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  next();
});

app.use(express.json({ limit: '15mb' }));
app.use(loadUser);

// CSRF defence: state-changing API calls must carry a custom header, which
// browsers will not send cross-site without a CORS preflight we never allow.
app.use('/api', (req, res, next) => {
  if (req.method !== 'GET' && req.get('x-requested-with') !== 'fetch') return res.status(403).json({ error: 'Bad request origin.' });
  res.setHeader('Cache-Control', 'no-store');
  next();
});

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const userCount = () => db.prepare('SELECT COUNT(*) AS n FROM users').get().n;

// ---------- auth ----------
app.get('/api/state', (req, res) => {
  res.json({ needsSetup: userCount() === 0, user: req.user || null });
});

app.post('/api/setup', (req, res) => {
  if (userCount() > 0) return res.status(403).json({ error: 'Already set up.' });
  const { name, email, password, country, profile: p } = req.body || {};
  if (!name || !email || !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: 'Name and a valid email are required.' });
  const pwErr = validatePassword(password);
  if (pwErr) return res.status(400).json({ error: pwErr });
  const c = country === 'US' ? 'US' : 'UK';
  const id = tx(() => {
    const r = db.prepare('INSERT INTO users (email, name, pw_hash) VALUES (?, ?, ?)').run(email.trim(), name.trim(), hashPassword(password));
    setSetting('country', c);
    setSetting('profile', { ...profile(), ...cleanProfile(p || {}) });
    return Number(r.lastInsertRowid);
  });
  seedTemplates(c);
  createSession(res, id, SECURE_COOKIES);
  res.json({ ok: true });
});

app.post('/api/login', (req, res) => {
  const { email, password } = req.body || {};
  const key = `${req.ip}|${String(email || '').toLowerCase()}`;
  const wait = loginThrottle(key);
  if (wait) return res.status(429).json({ error: `Too many attempts. Try again in ${wait}s.` });
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').trim());
  if (!user || !verifyPassword(String(password || ''), user.pw_hash)) {
    loginFailed(key);
    return res.status(401).json({ error: 'Email or password is incorrect.' });
  }
  loginSucceeded(key);
  createSession(res, user.id, SECURE_COOKIES);
  res.json({ ok: true });
});

app.post('/api/logout', (req, res) => { destroySession(req, res); res.json({ ok: true }); });

app.use('/api', (req, res, next) => (['/state', '/setup', '/login', '/logout'].includes(req.path) ? next() : requireUser(req, res, next)));

// ---------- users ----------
app.get('/api/users', (req, res) => res.json(db.prepare('SELECT id, name, email, created_at FROM users ORDER BY id').all()));

app.post('/api/users', (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !/^\S+@\S+\.\S+$/.test(email || '')) return res.status(400).json({ error: 'Name and a valid email are required.' });
  const pwErr = validatePassword(password);
  if (pwErr) return res.status(400).json({ error: pwErr });
  try {
    db.prepare('INSERT INTO users (email, name, pw_hash) VALUES (?, ?, ?)').run(email.trim(), name.trim(), hashPassword(password));
  } catch { return res.status(400).json({ error: 'That email already has an account.' }); }
  res.json({ ok: true });
});

app.delete('/api/users/:id', (req, res) => {
  if (Number(req.params.id) === req.user.id) return res.status(400).json({ error: 'You cannot remove yourself.' });
  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.post('/api/password', (req, res) => {
  const { current, next: pw } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!verifyPassword(String(current || ''), user.pw_hash)) return res.status(400).json({ error: 'Current password is incorrect.' });
  const pwErr = validatePassword(pw);
  if (pwErr) return res.status(400).json({ error: pwErr });
  db.prepare('UPDATE users SET pw_hash = ? WHERE id = ?').run(hashPassword(pw), req.user.id);
  res.json({ ok: true });
});

// ---------- settings ----------
function cleanProfile(p) {
  const out = {};
  for (const k of ['oldName', 'newName', 'marriageDate', 'address', 'email', 'phone']) if (k in p) out[k] = String(p[k] ?? '').slice(0, 500);
  return out;
}

app.get('/api/meta', (req, res) => res.json({ priorities: PRIORITIES, priorityLabels: PRIORITY_LABEL, categories: CATEGORIES, statuses: STATUSES }));

app.get('/api/settings', (req, res) => {
  const imap = getSetting('imap', null);
  res.json({
    profile: profile(),
    country: getSetting('country', 'UK'),
    reminders: getSetting('reminders', { digest: 'weekly', autoRescan: true }),
    followUpDays: getSetting('followUpDays', 14),
    aiAvailable: aiAvailable(), aiEnabled: aiEnabled(),
    smtp: smtpConfigured(), plaid: plaidAvailable(), plaidEnv: process.env.PLAID_ENV || 'sandbox',
    imapSaved: imap ? { host: imap.host, user: imap.user } : null,
    emailScan: EMAIL_SCAN,
    microsoft: { available: microsoftAvailable(), status: microsoftStatus(), redirectUri: redirectUri(BASE_URL) },
    lastEmailScan: getSetting('lastEmailScan', null),
    baseUrl: BASE_URL,
  });
});

app.put('/api/settings', (req, res) => {
  const b = req.body || {};
  if (b.profile) setSetting('profile', { ...profile(), ...cleanProfile(b.profile) });
  if (b.reminders) setSetting('reminders', { digest: ['off', 'daily', 'weekly'].includes(b.reminders.digest) ? b.reminders.digest : 'weekly', autoRescan: !!b.reminders.autoRescan });
  if (b.followUpDays) setSetting('followUpDays', Math.max(1, Math.min(90, Number(b.followUpDays) || 14)));
  if ('aiEnabled' in b) setSetting('aiEnabled', !!b.aiEnabled);
  if (b.country && ['UK', 'US'].includes(b.country) && b.country !== getSetting('country', 'UK')) {
    setSetting('country', b.country);
    seedTemplates(b.country); // adds that country's checklist alongside anything already tracked
  }
  res.json({ ok: true });
});

// ---------- tasks ----------
app.get('/api/summary', (req, res) => res.json(summary()));
app.get('/api/tasks', (req, res) => res.json(listTasks()));
app.post('/api/tasks', (req, res) => {
  try { res.json(getTask(createTask(req.body || {}, req.user.id))); } catch (e) { res.status(400).json({ error: e.message }); }
});
app.get('/api/directory', (req, res) => res.json(directoryWithStatus()));
app.get('/api/catalog', (req, res) => res.json(catalogInfo()));
app.put('/api/catalog', (req, res) => { setSetting('catalogUpdates', !!req.body?.enabled); res.json(catalogInfo()); });
app.post('/api/catalog/check', async (req, res) => res.json({ ...(await checkForUpdate(fetchCatalogText, getSetting('country', 'UK'))), ...catalogInfo() }));
app.post('/api/directory/add', (req, res) => res.json({ added: addFromDirectory(req.body?.names, req.user.id) }));
app.post('/api/tasks/restore-defaults', (req, res) => { seedTemplates(getSetting('country', 'UK')); res.json({ ok: true }); });
app.get('/api/tasks/:id', (req, res) => {
  const t = getTask(Number(req.params.id));
  return t ? res.json(t) : res.status(404).json({ error: 'Not found' });
});
app.patch('/api/tasks/:id', (req, res) => {
  const t = updateTask(Number(req.params.id), req.body || {}, req.user.id);
  return t ? res.json(t) : res.status(404).json({ error: 'Not found' });
});
app.delete('/api/tasks/:id', (req, res) => res.json({ ok: deleteTask(Number(req.params.id)) }));

app.get('/api/tasks/:id/letter', wrap(async (req, res) => {
  const t = getTask(Number(req.params.id));
  if (!t) return res.status(404).json({ error: 'Not found' });
  const mode = req.query.mode === 'letter' ? 'letter' : 'email';
  if (req.query.ai === '1' && aiEnabled()) {
    const text = await draftLetter(t, profile(), mode);
    const m = mode === 'email' ? text.match(/^Subject:\s*(.+)\n+/i) : null;
    return res.json({ subject: m ? m[1].trim() : '', body: m ? text.slice(m[0].length).trim() : text.trim(), ai: true });
  }
  res.json(templateLetter(t, mode));
}));

// ---------- discovery ----------
app.get('/api/suggestions', (req, res) => res.json(listSuggestions(['pending', 'dismissed', 'accepted'].includes(req.query.status) ? req.query.status : 'pending')));
app.post('/api/suggestions/:id/accept', (req, res) => {
  const id = acceptSuggestion(Number(req.params.id), req.user.id, req.body || {});
  return id ? res.json({ taskId: id }) : res.status(400).json({ error: 'Suggestion is not pending.' });
});
app.post('/api/suggestions/:id/dismiss', (req, res) => res.json({ ok: dismissSuggestion(Number(req.params.id)) }));
app.post('/api/suggestions/:id/restore', (req, res) => res.json({ ok: restoreSuggestion(Number(req.params.id)) }));
app.post('/api/suggestions/accept-many', (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
  res.json({ accepted: ids.map((id) => acceptSuggestion(Number(id), req.user.id)).filter(Boolean).length });
});

// Long-running jobs (mailbox scans) report progress via polling.
const jobs = new Map();
function startJob(fn) {
  const id = crypto.randomUUID();
  const job = { id, status: 'running', progress: {}, result: null, error: null, started: Date.now() };
  jobs.set(id, job);
  fn((p) => { job.progress = p; })
    .then((r) => { job.status = 'done'; job.result = r; })
    .catch((e) => { job.status = 'error'; job.error = friendlyImapError(e); })
    .finally(() => setTimeout(() => jobs.delete(id), 30 * 60e3));
  return id;
}
function friendlyImapError(e) {
  const msg = String(e?.responseText || e?.message || e);
  if (/auth|credentials|login|password/i.test(msg)) return `Sign-in failed: ${msg}. Most providers need an app password, not your normal password.`;
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT/i.test(msg)) return `Could not reach the mail server (${msg}). Check the server name.`;
  return msg;
}

// Email scanning is switched off unless EMAIL_SCAN=on (Hotmail needs a Microsoft app registration).
app.use(['/api/discover/imap-presets', '/api/discover/email', '/api/discover/microsoft', '/api/oauth/microsoft'], (req, res, next) => (EMAIL_SCAN ? next() : res.status(404).json({ error: 'Email scanning is switched off.' })));
app.get('/api/discover/imap-presets', (req, res) => res.json(IMAP_PRESETS));

app.post('/api/discover/email', (req, res) => {
  const b = req.body || {};
  const saved = getSetting('imap', null);
  const preset = IMAP_PRESETS[b.preset] || IMAP_PRESETS.custom;
  let cfg;
  if (b.useSaved && saved) cfg = { ...saved, pass: decrypt(saved.pass) };
  else {
    cfg = { host: b.host || preset.host, port: Number(b.port || preset.port || 993), user: String(b.user || '').trim(), pass: String(b.pass || '') };
    if (!cfg.host || !cfg.user || !cfg.pass) return res.status(400).json({ error: 'Mail server, email and app password are required.' });
  }
  const months = Math.max(1, Math.min(120, Number(b.months) || 24));
  const userId = req.user.id;
  const jobId = startJob(async (progress) => {
    const result = await scanMailbox({ ...cfg, months }, userId, progress);
    setSetting('lastEmailScan', { at: new Date().toISOString(), ...result });
    if (b.remember) setSetting('imap', { host: cfg.host, port: cfg.port, user: cfg.user, pass: encrypt(cfg.pass) });
    return result;
  });
  res.json({ jobId });
});

// Hotmail / Outlook.com via "Sign in with Microsoft" (IMAP passwords are blocked by Microsoft).
app.get('/api/oauth/microsoft/start', (req, res) => {
  if (!microsoftAvailable()) return res.redirect('/#discover/ms-unavailable');
  res.redirect(startAuth(req.user.id, BASE_URL));
});
app.get('/api/oauth/microsoft/callback', wrap(async (req, res) => {
  if (req.query.error) return res.redirect(`/#discover/ms-error/${encodeURIComponent(String(req.query.error_description || req.query.error).slice(0, 200))}`);
  try {
    await finishAuth(String(req.query.state || ''), String(req.query.code || ''), BASE_URL);
    res.redirect('/#discover/ms-connected');
  } catch (e) {
    res.redirect(`/#discover/ms-error/${encodeURIComponent(e.message.slice(0, 200))}`);
  }
}));
app.post('/api/discover/microsoft', (req, res) => {
  if (!microsoftStatus()) return res.status(400).json({ error: 'Connect a Microsoft account first.' });
  const months = Math.max(1, Math.min(120, Number(req.body?.months) || 24));
  const userId = req.user.id;
  const jobId = startJob(async (progress) => {
    const result = await scanMicrosoft({ months }, userId, BASE_URL, progress);
    setSetting('lastEmailScan', { at: new Date().toISOString(), ...result });
    return result;
  });
  res.json({ jobId });
});
app.post('/api/discover/microsoft/disconnect', (req, res) => { msDisconnect(); res.json({ ok: true }); });

app.post('/api/discover/email/forget', (req, res) => { setSetting('imap', null); res.json({ ok: true }); });

app.get('/api/jobs/:id', (req, res) => {
  const j = jobs.get(req.params.id);
  return j ? res.json(j) : res.status(404).json({ error: 'Job not found (it may have expired).' });
});

app.post('/api/discover/csv', wrap(async (req, res) => {
  const files = Array.isArray(req.body?.files) ? req.body.files : [];
  if (!files.length) return res.status(400).json({ error: 'No file received.' });
  let txns = [];
  for (const f of files) {
    try { txns = txns.concat(extractTransactions(String(f.text || ''))); } catch (e) { return res.status(400).json({ error: `${f.name}: ${e.message}` }); }
  }
  res.json(await analyseTransactions(txns, 'bank statement'));
}));

// ---------- Plaid ----------
app.post('/api/plaid/link-token', wrap(async (req, res) => {
  if (!plaidAvailable()) return res.status(400).json({ error: 'Open Banking is not configured (PLAID_CLIENT_ID / PLAID_SECRET).' });
  res.json({ linkToken: await plaidLinkToken(req.user.id) });
}));
app.post('/api/plaid/exchange', wrap(async (req, res) => {
  await plaidExchange(String(req.body?.publicToken || ''));
  res.json(await plaidSync());
}));
app.post('/api/plaid/sync', wrap(async (req, res) => res.json(await plaidSync())));
app.get('/api/plaid/items', (req, res) => res.json(plaidAvailable() ? plaidItems() : []));
app.delete('/api/plaid/items/:id', wrap(async (req, res) => { await plaidRemove(req.params.id); res.json({ ok: true }); }));

// ---------- exports & reminders ----------
app.get('/api/calendar.ics', (req, res) => {
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="name-change-follow-ups.ics"');
  res.send(calendarIcs(BASE_URL));
});

app.get('/api/export.csv', (req, res) => {
  const cols = ['title', 'org', 'category', 'priority', 'status', 'follow_up', 'submitted_at', 'completed_at', 'skip_reason', 'reference', 'notes', 'url'];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [cols.join(','), ...listTasks().map((t) => cols.map((c) => esc(t[c])).join(','))].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="name-change-tracker.csv"');
  res.send(csv);
});

app.get('/api/digest/preview', (req, res) => res.json(digestText(BASE_URL)));
app.post('/api/digest/send', wrap(async (req, res) => { await sendDigest(BASE_URL); res.json({ ok: true }); }));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: err.message || 'Something went wrong.' });
});

// ---------- static SPA ----------
app.use(express.static(path.join(ROOT, 'public'), { index: 'index.html', maxAge: '1h' }));
app.get('*', (req, res) => res.sendFile(path.join(ROOT, 'public/index.html')));

// Links and tips: use the newest list we have, then check the central list once a day.
const fetchCatalogText = async (url) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'cache-control': 'no-cache' } });
  if (!r.ok) throw new Error(`Download failed (HTTP ${r.status})`);
  return r.text();
};
if (userCount() > 0) activateCatalog(getSetting('country', 'UK'));
const autoCatalogCheck = () => { if (userCount() > 0 && checkDue()) checkForUpdate(fetchCatalogText, getSetting('country', 'UK')).catch(() => {}); };
setTimeout(autoCatalogCheck, 10e3).unref();
setInterval(autoCatalogCheck, 3600e3).unref();
setInterval(pruneSessions, 6 * 3600e3).unref();
startScheduler(BASE_URL);
app.listen(PORT, process.env.HOST || '0.0.0.0', () => console.log(`Name Change Hub running on ${BASE_URL} (port ${PORT})`));
