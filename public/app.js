/* Name Change Hub — single-page client. No inline handlers (strict CSP): all
   interaction goes through delegated listeners using data-action attributes. */
'use strict';

const S = { meta: null, settings: null, tasks: [], summary: null, user: null, filter: { status: 'active', category: '', q: '' }, showDismissed: false };
const $ = (sel, el = document) => el.querySelector(sel);
const app = () => $('#app');

// ---------- helpers ----------
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');

// In the Android app, LocalHub (mobile/main.js) answers these calls on the phone itself.
const LOCAL = !!window.LocalHub;

// The phone app is free to try; a one-off purchase unlocks the rest (rules in mobile/plan.js).
const plan = () => (LOCAL ? window.LocalHub.purchase.status() : { unlocked: true, store: false });
const locked = () => !plan().unlocked;
const SITE = 'https://drourke-87.github.io/jubilant-doodle/';
const DISCLAIMER = 'Name Change Hub is an independent app. It is not affiliated with, endorsed by or acting for any government body.';
const isGov = (host) => /(^|\.)(gov\.uk|gov|gov\.scot|gov\.wales|nhs\.uk|parliament\.uk|nidirect\.gov\.uk)$/i.test(host);

async function api(method, url, body) {
  if (LOCAL) {
    await window.LocalHub.ready;
    const r = await window.LocalHub.handle(method, url, body === undefined ? undefined : JSON.parse(JSON.stringify(body)));
    if (r.status === 401 && !['/api/login', '/api/password'].includes(url)) { S.user = null; boot(); throw new Error('Please sign in.'); }
    if (r.status === 402) showUnlock();
    if (r.status >= 400) throw new Error(r.data?.error || `Request failed (${r.status})`);
    return r.data;
  }
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  if (res.status === 401 && !['/api/login', '/api/password'].includes(url)) { S.user = null; boot(); throw new Error('Please sign in.'); }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
}

let toastTimer;
function toast(msg, err = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `toast${err ? ' err' : ''}`;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, err ? 6000 : 3000);
}

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso.replace(' ', 'T') + (iso.includes('Z') || iso.includes('+') || iso.length === 10 ? '' : 'Z'));
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
const today = () => new Date().toISOString().slice(0, 10);
const STATUS_LABEL = { todo: 'To do', in_progress: 'In progress', waiting: 'Submitted, waiting', done: 'Done', skipped: 'Skipped' };
const CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const DASH = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8h8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
const LOCK = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="7" width="9" height="6.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M5.5 7V5a2.5 2.5 0 015 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
const CLOCK = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 5v3.2l2 1.3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

function formData(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    o[el.name] = el.type === 'checkbox' ? el.checked : el.value;
  }
  return o;
}

// ---------- boot & routing ----------
async function boot() {
  const st = await api('GET', '/api/state');
  S.user = st.user;
  $('#topbar').hidden = !S.user;
  if (st.needsSetup) return renderSetup();
  if (!S.user) return renderLogin();
  [S.meta, S.settings] = await Promise.all([api('GET', '/api/meta'), api('GET', '/api/settings')]);
  wasUnlocked = plan().unlocked;
  const p = S.settings.profile;
  $('#brand-title').textContent = p.newName ? `${p.newName.split(' ')[0]}'s name change` : 'Name Change Hub';
  route();
}

async function refresh() {
  [S.tasks, S.summary] = await Promise.all([api('GET', '/api/tasks'), api('GET', '/api/summary')]);
  const b = $('#discover-badge');
  b.hidden = !S.summary.pendingSuggestions;
  b.textContent = S.summary.pendingSuggestions;
}

async function route() {
  if (!S.user) return;
  const hash = location.hash.replace(/^#/, '') || 'overview';
  const [view, arg] = hash.split('/');
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('active', a.dataset.tab === (view === 'task' ? 'checklist' : view)));
  try {
    await refresh();
    if (view === 'checklist' || view === 'task') renderChecklist();
    else if (view === 'discover') await renderDiscover();
    else if (view === 'settings') await renderSettings();
    else renderOverview();
    if (view === 'task' && arg) openTask(Number(arg));
    else closeDrawer(false);
  } catch (e) { toast(e.message, true); }
}
window.addEventListener('hashchange', route);
document.addEventListener('DOMContentLoaded', () => boot().catch((e) => { app().innerHTML = `<div class="card error">${esc(e.message)}</div>`; }));

// ---------- auth views ----------
function renderSetup() {
  app().innerHTML = `
  <div class="auth card">
    <div class="brand"><span class="rings"></span>Name Change Hub</div>
    <h1>Welcome — let's get set up</h1>
    ${LOCAL ? `<p class="muted">Everything stays on this phone, encrypted with the password you choose. Nothing is uploaded anywhere.</p>
    <div class="note small">If you forget the password the data can't be recovered. Make a backup now and then (Settings → Data).</div>`
    : '<p class="muted">Create the first login. You can add your spouse as a second user afterwards in Settings.</p>'}
    <div id="err"></div>
    <form id="setup-form" class="stack" autocomplete="on">
      <div class="inline-fields">
        <div><label for="s-name">Your first name</label><input id="s-name" name="name" required autocomplete="given-name"></div>
        <div><label for="s-country">Where are you?</label><select id="s-country" name="country"><option value="UK">United Kingdom</option><option value="US">United States</option></select></div>
      </div>
      ${LOCAL ? '' : '<div><label for="s-email">Email (your login)</label><input id="s-email" name="email" type="email" required autocomplete="email"></div>'}
      <div><label for="s-pw">Password</label><input id="s-pw" name="password" type="password" minlength="${LOCAL ? window.LocalHub.minPassword : 10}" required autocomplete="new-password"><div class="hint">At least ${LOCAL ? window.LocalHub.minPassword : 10} characters.</div></div>
      <h3>The name change</h3>
      <div class="inline-fields">
        <div><label for="s-old">Previous full name</label><input id="s-old" name="oldName" placeholder="e.g. Emma Jane Smith"></div>
        <div><label for="s-new">New full name</label><input id="s-new" name="newName" placeholder="e.g. Emma Jane Jones"></div>
      </div>
      <div><label for="s-date">Date of marriage</label><input id="s-date" name="marriageDate" type="date"></div>
      <button class="primary" type="submit">Create my checklist</button>
    </form>
    ${LOCAL ? `<p class="small muted">${DISCLAIMER} <a href="${SITE}privacy/" target="_blank" rel="noopener noreferrer">Privacy policy</a></p>` : ''}
    ${LOCAL ? `<details class="restore-first"><summary>Moving from another phone or reinstalling? Restore a backup</summary>
      <form id="first-restore-form" class="stack">
        <p class="small muted">Choose the backup file you saved (it's usually in Downloads, Files, iCloud Drive or Google Drive) and enter the password you used when you made it.</p>
        <input type="file" name="file" required aria-label="Backup file">
        <input type="password" name="password" placeholder="Password used for the backup" required aria-label="Backup password" autocomplete="current-password">
        <button type="submit">Restore backup</button>
      </form>
    </details>` : ''}
  </div>`;
  $('#first-restore-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, btn = f.querySelector('button'); btn.disabled = true;
    try {
      if (!f.file.files[0]) throw new Error('Choose the backup file first.');
      await window.LocalHub.restore(await f.file.files[0].text(), f.password.value);
      const pw = f.password.value;
      toast('Backup restored');
      if (bio().enrolled && confirm(`Unlock with ${bioName()} next time? (Your password still works too.)`)) {
        await window.LocalHub.biometric.enable(pw).catch((err) => { if (!err.cancelled) toast(err.message, true); });
      }
      location.hash = '#overview'; boot();
    } catch (err) { $('#err').innerHTML = `<div class="error">${esc(err.message)}</div>`; btn.disabled = false; }
  });
  $('#setup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = formData(e.target);
    try {
      await api('POST', '/api/setup', { name: f.name, email: f.email, password: f.password, country: f.country, profile: { oldName: f.oldName, newName: f.newName, marriageDate: f.marriageDate } });
      if (bio().enrolled && confirm(`Unlock with ${bioName()} next time? (Your password still works too.)`)) {
        await window.LocalHub.biometric.enable(f.password).then(() => toast(`${bioTitle()} unlock is on`)).catch((err) => { if (!err.cancelled) toast(err.message, true); });
      }
      location.hash = '#overview';
      boot();
    } catch (err) { $('#err').innerHTML = `<div class="error">${esc(err.message)}</div>`; }
  });
}

// Fingerprint / face unlock (phone app only). The prompt opens by itself unless she just dismissed it.
const bio = () => (LOCAL && window.LocalHub.biometric ? window.LocalHub.biometric.status() : { available: false, enrolled: false, enabled: false });
// The iPhone app says which it has ("Face ID" / "Touch ID"); Android doesn't, so it gets the generic wording.
const bioName = () => bio().label || 'your fingerprint or face';
const bioTitle = () => bio().label || 'Fingerprint / face';
async function bioUnlock() {
  try { await window.LocalHub.biometric.unlock(); S.bioDeclined = false; boot(); } catch (err) {
    S.bioDeclined = true;
    if (!err.cancelled) $('#err').innerHTML = `<div class="error">${esc(err.message)}</div>`;
    if (!bio().enabled) $('[data-action=bio-unlock]')?.remove();
  }
}

function renderLogin() {
  const bioOn = bio().enabled;
  app().innerHTML = `
  <div class="auth card">
    <div class="brand"><span class="rings"></span>Name Change Hub</div>
    <h1>${LOCAL ? 'Unlock' : 'Sign in'}</h1>
    <div id="err"></div>
    <form id="login-form" class="stack">
      ${LOCAL ? '' : '<div><label for="l-email">Email</label><input id="l-email" name="email" type="email" required autocomplete="username"></div>'}
      <div><label for="l-pw">Password</label><input id="l-pw" name="password" type="password" required autocomplete="current-password"></div>
      <button class="primary" type="submit">${LOCAL ? 'Unlock' : 'Sign in'}</button>
    </form>
    ${bioOn ? `<button class="bio-btn" type="button" data-action="bio-unlock">Unlock with ${esc(bio().label || 'fingerprint / face')}</button>` : ''}
    ${LOCAL ? '<p class="small muted">Forgot it? The data can only be opened with the password. You can restore a backup or start again from the app settings.</p><button class="small ghost danger" data-action="erase">Start again (deletes everything)</button>' : ''}
  </div>`;
  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
    try { await api('POST', '/api/login', formData(e.target)); boot(); } catch (err) { $('#err').innerHTML = `<div class="error">${esc(err.message)}</div>`; btn.disabled = false; }
  });
  if (bioOn && !S.bioDeclined) bioUnlock();
}

// ---------- shared task rendering ----------
function chips(t) {
  const out = [];
  if (t.priority === 'critical' && !['done', 'skipped'].includes(t.status)) out.push('<span class="chip critical">Critical</span>');
  out.push(`<span class="chip">${esc(S.meta.categories[t.category] || t.category)}</span>`);
  if (t.org && !t.title.includes(t.org)) out.push(`<span class="chip">${esc(t.org)}</span>`);
  if (t.status === 'waiting') {
    const late = t.follow_up && t.follow_up <= today();
    out.push(`<span class="chip waiting">${CLOCK} ${late ? 'Chase now' : `Follow up ${fmtDate(t.follow_up)}`}</span>`);
  }
  if (t.status === 'in_progress') out.push('<span class="chip in_progress">In progress</span>');
  if (t.status === 'skipped') out.push(`<span class="chip skipped">Skipped${t.skip_reason ? `: ${esc(t.skip_reason)}` : ''}</span>`);
  if (t.status === 'done' && t.completed_at) out.push(`<span class="chip done">Done ${fmtDate(t.completed_at)}</span>`);
  if (t.flag) out.push(`<span class="chip flag" title="${esc(t.flag)}">✉ Possible confirmation</span>`);
  if (t.blocked_by?.length && !['done', 'skipped'].includes(t.status)) out.push(`<span class="chip blocked">After: ${esc(t.blocked_by.map((b) => b.title).join(', ').slice(0, 60))}</span>`);
  if (t.optional && t.status === 'todo') out.push('<span class="chip">If applies</span>');
  if (t.source !== 'template' && t.source !== 'manual') out.push(`<span class="chip">Found via ${esc(t.source)}</span>`);
  return out.join('');
}

function quickActions(t) {
  const b = (action, label, cls = '') => `<button class="small ${cls}" data-action="${action}" data-id="${t.id}">${label}</button>`;
  switch (t.status) {
    case 'todo': return b('set-in_progress', 'Start') + b('set-waiting', 'Submitted') + b('set-done', 'Done') + b('skip', 'Skip', 'ghost');
    case 'in_progress': return b('set-waiting', 'Submitted') + b('set-done', 'Done', 'primary') + b('skip', 'Skip', 'ghost');
    case 'waiting': return b('set-done', 'Confirmed ✓', 'primary') + b('snooze', 'Chased, +7 days');
    default: return b('set-todo', 'Reopen', 'ghost');
  }
}

function taskItem(t) {
  if (t.locked) return `<li class="item locked" data-action="unlock">
    <button class="status-dot" data-action="unlock" aria-label="${esc(t.title)}: in the full version. Unlock">${LOCK}</button>
    <div><div class="title">${esc(t.title)}</div><div class="meta"><span class="chip">${esc(S.meta.categories[t.category] || t.category)}</span></div></div>
  </li>`;
  const icon = t.status === 'done' ? CHECK : t.status === 'skipped' ? DASH : t.status === 'waiting' ? CLOCK : '';
  return `<li class="item status-${t.status}" data-action="open" data-id="${t.id}">
    <button class="status-dot ${t.status}" data-action="${t.status === 'done' ? 'set-todo' : 'set-done'}" data-id="${t.id}" title="${STATUS_LABEL[t.status]} — click to ${t.status === 'done' ? 'reopen' : 'mark done'}" aria-label="${esc(t.title)}: ${STATUS_LABEL[t.status]}">${icon}</button>
    <div><div class="title">${esc(t.title)}</div><div class="meta">${chips(t)}</div></div>
    <div class="actions">${quickActions(t)}</div>
  </li>`;
}

// ---------- overview ----------
function renderOverview() {
  const s = S.summary;
  const r = 50, c = 2 * Math.PI * r;
  const name = S.settings.profile.newName;
  app().innerHTML = `
  <section class="card hero">
    <svg class="ring" viewBox="0 0 120 120" role="img" aria-label="${s.percent}% complete">
      <circle class="bg" cx="60" cy="60" r="${r}"/><circle class="fg" cx="60" cy="60" r="${r}" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - s.percent / 100)}"/>
      <text x="60" y="60">${s.percent}%</text>
    </svg>
    <div>
      <h1>${name ? `${esc(name)}` : 'Your name change'}</h1>
      <p class="muted">${s.counts.done} of ${s.total - s.counts.skipped} done${s.counts.skipped ? ` · ${s.counts.skipped} skipped` : ''}${s.criticalLeft ? ` · <strong>${s.criticalLeft} critical left</strong>` : ' · all critical items handled 🎉'}</p>
      <div class="chips">${['todo', 'in_progress', 'waiting', 'done'].map((k) => `<span class="chip ${k}">${STATUS_LABEL[k]}: ${s.counts[k]}</span>`).join('')}</div>
    </div>
  </section>

  ${s.pendingSuggestions ? `<a class="card row spread note" href="#discover"><span><strong>${s.pendingSuggestions} account${s.pendingSuggestions > 1 ? 's' : ''} found</strong> from your email/bank, waiting for you to review.</span><span class="btn small primary">Review</span></a>` : ''}

  ${s.flagged.length ? `<section class="card"><h2>✉ Looks like confirmations arrived</h2><p class="muted small">Emails from these organisations look like a name-change confirmation. Check and mark done.</p>
    <ul class="list">${s.flagged.map(taskItem).join('')}</ul></section>` : ''}

  ${s.overdue.length ? `<section class="card"><h2>Time to chase</h2><p class="muted small">You submitted these a while ago and haven't marked them confirmed.</p>
    <ul class="list">${s.overdue.map(taskItem).join('')}</ul></section>` : ''}

  ${s.lockedCount ? `<section class="card row spread note"><span><strong>${s.freeLeft ? `${s.lockedCount} more items` : `The free items are finished. ${s.lockedCount} to go`}</strong> in the full version, with links, letters and bank statement search.</span><button class="small primary" data-action="unlock">See what's included</button></section>` : ''}

  <section class="card">
    <div class="row spread"><h2>Do next</h2><a href="#checklist" class="small">Full checklist →</a></div>
    <p class="muted small">Highest-priority items that aren't waiting on anything else.</p>
    ${s.next.length ? `<ul class="list">${s.next.map(taskItem).join('')}</ul>` : s.lockedCount ? '<div class="empty">Nothing free left to start. Check anything waiting for confirmation.</div>' : '<div class="empty">Nothing left to start — great work! Check anything waiting for confirmation.</div>'}
  </section>

  ${s.total - s.counts.skipped - s.counts.done < 4 && !s.pendingSuggestions ? '' : `
  <section class="grid grid-2">
    <div class="card"><h3>Find every account</h3><p class="muted small">${S.settings.emailScan ? 'Scan Hotmail/Gmail or a bank statement' : 'Upload a bank statement'} to discover accounts automatically, or tick them off the common list (with direct links).</p><div class="row"><a class="btn small" href="#discover">Open Discover</a><button class="small" data-action="add-common">Common list</button></div></div>
    <div class="card"><h3>Never forget to chase</h3><p class="muted small">When you mark something as submitted, a follow-up date is set. Add them to your calendar.</p><a class="btn small" href="/api/calendar.ics">Download calendar (.ics)</a></div>
  </section>`}`;
}

// ---------- checklist ----------
function renderChecklist() {
  const f = S.filter;
  const q = f.q.trim().toLowerCase();
  const visible = S.tasks.filter((t) => {
    if (f.status === 'active' && ['done', 'skipped'].includes(t.status)) return false;
    if (!['active', 'all'].includes(f.status) && t.status !== f.status) return false;
    if (f.category && t.category !== f.category) return false;
    if (q && !`${t.title} ${t.org} ${t.notes}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const tiers = S.meta.priorities.map((p) => ({ p, items: visible.filter((t) => t.priority === p) })).filter((g) => g.items.length);
  app().innerHTML = `
  <div class="row spread"><h1>Checklist</h1><div class="row"><button data-action="add-common">+ Add from common list</button><button class="primary" data-action="add-task">+ Add item</button></div></div>
  <div class="card row filters" role="search">
    <select id="f-status" aria-label="Status filter">
      ${[['active', 'Still to finish'], ['all', 'Everything'], ['todo', 'To do'], ['in_progress', 'In progress'], ['waiting', 'Waiting for confirmation'], ['done', 'Done'], ['skipped', 'Skipped']]
        .map(([v, l]) => `<option value="${v}" ${f.status === v ? 'selected' : ''}>${l}</option>`).join('')}
    </select>
    <select id="f-cat" aria-label="Category filter"><option value="">All categories</option>
      ${Object.entries(S.meta.categories).map(([k, l]) => `<option value="${k}" ${f.category === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}
    </select>
    <input id="f-q" type="search" placeholder="Search…" value="${esc(f.q)}" aria-label="Search">
  </div>
  ${tiers.length ? tiers.map((g) => `
    <section class="tier">
      <div class="tier-head"><h2>${esc(S.meta.priorityLabels[g.p])}</h2><span class="muted small">${g.items.length} item${g.items.length > 1 ? 's' : ''}</span></div>
      <ul class="list">${g.items.map(taskItem).join('')}</ul>
    </section>`).join('') : '<div class="card empty">Nothing matches. Try “Everything” or add an item.</div>'}`;
  $('#f-status').addEventListener('change', (e) => { S.filter.status = e.target.value; renderChecklist(); });
  $('#f-cat').addEventListener('change', (e) => { S.filter.category = e.target.value; renderChecklist(); });
  const qi = $('#f-q');
  qi.addEventListener('input', (e) => { S.filter.q = e.target.value; renderChecklist(); const n = $('#f-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
}

// ---------- task drawer ----------
function drawerPanel() { return $('#drawer .drawer-panel'); }
function closeDrawer(updateHash = true) {
  $('#drawer').hidden = true;
  if (updateHash && location.hash.startsWith('#task/')) history.replaceState(null, '', '#checklist');
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#drawer').hidden) closeDrawer(); });

async function openTask(id) {
  if (S.tasks.find((x) => x.id === id)?.locked) return showUnlock();
  let t;
  try { t = await api('GET', `/api/tasks/${id}`); } catch (e) { return toast(e.message, true); }
  const url = safeUrl(t.url);
  drawerPanel().innerHTML = `
    <div class="row spread"><span class="chip ${t.priority}">${esc(S.meta.priorityLabels[t.priority])}</span><button class="ghost" data-action="close-drawer" aria-label="Close">✕</button></div>
    <h1 id="drawer-title">${esc(t.title)}</h1>
    ${t.org ? `<p class="muted">${esc(t.org)}</p>` : ''}
    ${t.flag ? `<div class="note info">✉ ${esc(t.flag)}</div>` : ''}
    <div class="card">
      <label>Status</label>
      <div class="seg" role="group" aria-label="Status">
        ${S.meta.statuses.map((s) => `<button class="small s-${s} ${t.status === s ? 'on' : ''}" data-action="${s === 'skipped' ? 'skip' : `set-${s}`}" data-id="${t.id}" aria-pressed="${t.status === s}">${STATUS_LABEL[s]}</button>`).join('')}
      </div>
      ${t.blocked_by?.length && !['done', 'skipped'].includes(t.status) ? `<p class="small muted">Best done after: ${t.blocked_by.map((b) => `<a href="#task/${b.id}">${esc(b.title)}</a>`).join(', ')}</p>` : ''}
    </div>
    ${t.how || url || t.docs || t.cost ? `<div class="card">
      <h3>How to do it</h3>
      ${t.how ? `<p>${esc(t.how)}</p>` : ''}
      ${t.docs ? `<p class="small"><strong>You'll need:</strong> ${esc(t.docs)}</p>` : ''}
      ${t.cost ? `<p class="small"><strong>Cost:</strong> ${esc(t.cost)}</p>` : ''}
      <div class="row">
        ${url ? `<a class="btn small primary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open ${esc(new URL(url).hostname.replace(/^www\./, ''))} ↗</a>` : ''}
        <a class="btn small" href="${esc(t.search_url)}" target="_blank" rel="noopener noreferrer">${url ? 'Search for other ways' : 'Find their name-change page'} ↗</a>
      </div>
      ${url && isGov(new URL(url).hostname) ? `<p class="small muted">Source: ${esc(new URL(url).hostname.replace(/^www\./, ''))}, the official site. Name Change Hub isn't a government service.</p>` : ''}
      ${t.source !== 'manual' ? `<p class="small"><a href="${esc(reportLink(t))}" target="_blank" rel="noopener noreferrer">Link or tip out of date? Report it</a></p>` : ''}
    </div>` : `<div class="card"><h3>How to do it</h3><a class="btn small" href="${esc(t.search_url)}" target="_blank" rel="noopener noreferrer">Find their name-change page ↗</a></div>`}
    <form class="card" id="task-form">
      <h3>Details</h3>
      <div class="inline-fields">
        <div class="field"><label for="t-ref">Account / reference no.</label><input id="t-ref" name="reference" value="${esc(t.reference)}"></div>
        <div class="field"><label for="t-contact">Contact (email/phone)</label><input id="t-contact" name="contact" value="${esc(t.contact)}"></div>
        <div class="field"><label for="t-fu">Follow-up date</label><input id="t-fu" name="follow_up" type="date" value="${esc(t.follow_up || '')}"></div>
      </div>
      <div class="inline-fields">
        <div class="field"><label for="t-prio">Priority</label><select id="t-prio" name="priority">${S.meta.priorities.map((p) => `<option value="${p}" ${t.priority === p ? 'selected' : ''}>${esc(S.meta.priorityLabels[p])}</option>`).join('')}</select></div>
        <div class="field"><label for="t-cat">Category</label><select id="t-cat" name="category">${Object.entries(S.meta.categories).map(([k, l]) => `<option value="${k}" ${t.category === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
        <div class="field"><label for="t-url">Link</label><input id="t-url" name="url" type="url" value="${esc(t.url)}"></div>
      </div>
      <div class="field"><label for="t-notes">Notes</label><textarea id="t-notes" name="notes" placeholder="Who you spoke to, what they asked for…">${esc(t.notes)}</textarea></div>
      <div class="row spread"><button class="primary" type="submit">Save</button><button type="button" class="ghost danger" data-action="delete-task" data-id="${t.id}">Delete item</button></div>
    </form>
    ${t.category === 'foundation' ? '' : `<div class="card">
      <h3>Write to them</h3>
      <p class="muted small">Auto-fills a notification using your details from Settings.</p>
      <div class="row">
        <button class="small" data-action="letter" data-mode="email" data-id="${t.id}">Draft email</button>
        <button class="small" data-action="letter" data-mode="letter" data-id="${t.id}">Draft posted letter</button>
        ${S.settings.aiEnabled ? `<button class="small" data-action="letter" data-mode="email" data-ai="1" data-id="${t.id}">✨ AI draft</button>` : ''}
      </div>
      <div id="letter-out"></div>
    </div>`}
    <div class="card">
      <h3>History</h3>
      <form id="comment-form" class="row"><input name="comment" placeholder="Add an update, e.g. “Called, they need the original certificate”" aria-label="Add update"><button class="small" type="submit">Add</button></form>
      <ul class="timeline">${t.events.map((e) => `<li><strong>${esc(e.text || e.type)}</strong><div class="muted small">${fmtDate(e.at)}${e.user_name ? ` · ${esc(e.user_name)}` : e.type === 'auto' ? ' · automatic' : ''}</div></li>`).join('')}</ul>
    </div>`;
  $('#drawer').hidden = false;
  $('#task-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('PATCH', `/api/tasks/${t.id}`, formData(e.target)); toast('Saved'); await refreshCurrent(t.id); } catch (err) { toast(err.message, true); }
  });
  $('#comment-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const comment = e.target.comment.value.trim();
    if (!comment) return;
    try { await api('PATCH', `/api/tasks/${t.id}`, { comment }); await openTask(t.id); } catch (err) { toast(err.message, true); }
  });
}

async function refreshCurrent(openId) {
  await refresh();
  const view = (location.hash.replace(/^#/, '') || 'overview').split('/')[0];
  if (view === 'checklist' || view === 'task') renderChecklist();
  else if (view === 'overview') renderOverview();
  if (openId && !$('#drawer').hidden) await openTask(openId);
}

async function setStatus(id, status, extra = {}) {
  try {
    await api('PATCH', `/api/tasks/${id}`, { status, ...extra });
    toast(status === 'done' ? 'Marked done ✓' : status === 'waiting' ? 'Marked as submitted — follow-up date set' : `Marked ${STATUS_LABEL[status].toLowerCase()}`);
    await refreshCurrent(id);
  } catch (e) { toast(e.message, true); }
}

async function showLetter(btn) {
  const out = $('#letter-out');
  out.innerHTML = '<p class="muted small">Drafting…</p>';
  try {
    const t = S.tasks.find((x) => x.id === Number(btn.dataset.id));
    const l = await api('GET', `/api/tasks/${btn.dataset.id}/letter?mode=${btn.dataset.mode}${btn.dataset.ai ? '&ai=1' : ''}`);
    const email = /\S+@\S+\.\S+/.exec(t?.contact || '')?.[0] || '';
    const text = (l.subject ? `Subject: ${l.subject}\n\n` : '') + l.body;
    out.innerHTML = `<textarea class="letter" id="letter-text" aria-label="Draft">${esc(text)}</textarea>
      <div class="row"><button class="small" data-action="copy-letter">Copy</button>
      ${btn.dataset.mode === 'email' ? `<a class="btn small" id="mailto" href="#">Open in email app</a>` : LOCAL ? '<button class="small" data-action="save-letter">Save letter</button>' : '<button class="small" data-action="print-letter">Print</button>'}</div>
      ${!S.settings.profile.oldName || !S.settings.profile.newName ? '<p class="small muted">Tip: add your names and address in Settings to fill the placeholders.</p>' : ''}`;
    const m = $('#mailto');
    if (m) m.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(l.subject || '')}&body=${encodeURIComponent(l.body)}`;
  } catch (e) { out.innerHTML = `<div class="error">${esc(e.message)}</div>`; }
}

async function addCommonList() {
  let list;
  try { list = await api('GET', '/api/directory'); } catch (e) { return toast(e.message, true); }
  const cats = Object.entries(S.meta.categories).filter(([k]) => list.some((o) => o.category === k));
  drawerPanel().innerHTML = `
    <div class="row spread"><h1 id="drawer-title">Add from common list</h1><button class="ghost" data-action="close-drawer" aria-label="Close">✕</button></div>
    <p class="muted small">Tick everywhere you have an account. Each one is added with a direct link to that organisation's name-change page (where they publish one) and what they need.</p>
    <input id="cl-q" type="search" placeholder="Search, e.g. Monzo, Aviva, Octopus…" aria-label="Search organisations">
    <form id="cl-form">
      ${cats.map(([k, label]) => `<fieldset class="card cl-group" data-cat="${k}"><legend><strong>${esc(label)}</strong></legend>
        ${list.filter((o) => o.category === k).map((o) => `<label class="check cl-item" data-name="${esc(o.name.toLowerCase())}">
          <input type="checkbox" name="org" value="${esc(o.name)}" ${o.added ? 'checked disabled' : ''}>
          <span>${esc(o.name)}${o.added ? ' <span class="muted small">(on checklist)</span>' : ''}${o.url ? ' <span class="chip">direct link</span>' : ''}</span>
        </label>`).join('')}
      </fieldset>`).join('')}
      <div class="sticky-foot"><button class="primary" type="submit">Add selected</button></div>
    </form>`;
  $('#drawer').hidden = false;
  $('#cl-q').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    document.querySelectorAll('.cl-item').forEach((el) => { el.hidden = q && !el.dataset.name.includes(q); });
    document.querySelectorAll('.cl-group').forEach((g) => { g.hidden = ![...g.querySelectorAll('.cl-item')].some((i) => !i.hidden); });
  });
  $('#cl-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const names = [...e.target.querySelectorAll('input[name="org"]:checked:not(:disabled)')].map((i) => i.value);
    if (!names.length) return toast('Tick at least one organisation.', true);
    try {
      const r = await api('POST', '/api/directory/add', { names });
      toast(`Added ${r.added} item${r.added === 1 ? '' : 's'}`);
      closeDrawer(); await refresh(); renderChecklist();
    } catch (err) { toast(err.message, true); }
  });
}

// ---------- the full version ----------
function showUnlock() {
  const p = plan();
  drawerPanel().innerHTML = `
    <div class="row spread"><h1 id="drawer-title">${p.unlocked ? 'Full version' : 'Unlock the full version'}</h1><button class="ghost" data-action="close-drawer" aria-label="Close">✕</button></div>
    ${p.unlocked ? '<div class="card"><p>You have the full version. Thank you!</p><button class="primary" data-action="close-drawer">Carry on</button></div>' : `
    <div class="card">
      <ul class="benefits">
        <li><strong>The whole checklist</strong>: bank, employer, tax, insurance and everything else, with steps, links and documents needed</li>
        <li><strong>Letters and emails</strong> filled in with your details</li>
        <li><strong>Bank statement search</strong> to find accounts in your old name</li>
        <li><strong>The common list</strong>, your own items, and follow-up dates in your calendar</li>
      </ul>
      <p><strong>Pay once.</strong> No subscription.</p>
      ${p.pending ? '<div class="note small">Your purchase is waiting for approval or payment. The full version unlocks by itself when it goes through.</div>' : ''}
      <div id="unlock-err"></div>
      <div class="row"><button class="primary" data-action="buy">${p.price ? `Unlock for ${esc(p.price)}` : 'Unlock'}</button><button class="ghost" data-action="restore-purchase">Restore purchase</button><button class="ghost" data-action="redeem-code">Have a code?</button></div>
      <p class="small muted">Bought it before, or on another phone with the same store account? Use Restore purchase. Certificates, travel, passport, driving licence and backups stay free.</p>
    </div>`}`;
  $('#drawer').hidden = false;
}
async function purchaseAction(el, run) {
  const err = (m) => { const box = $('#unlock-err'); if (box && !$('#drawer').hidden) box.innerHTML = `<div class="error small">${esc(m)}</div>`; else toast(m, true); };
  el.disabled = true;
  $('#unlock-err')?.replaceChildren();
  try {
    const result = await run();
    if (result === 'none') err('No earlier purchase was found on this store account.');
    else if (result === 'pending') showUnlock();
    // 'owned' is handled by hub-purchase-changed, which also covers purchases approved later.
  } catch (e) { if (!e.cancelled) err(e.message); } finally { el.disabled = false; }
}
let wasUnlocked = null; // so the thank-you shows once, only when it changes
window.addEventListener('hub-purchase-changed', () => {
  if (!S.user) return;
  const now = plan().unlocked;
  const changed = wasUnlocked !== null && now !== wasUnlocked;
  wasUnlocked = now;
  if (changed) { closeDrawer(); toast(now ? 'Full version unlocked. Thank you!' : 'The full version is no longer active on this store account'); route(); }
  else if ($('#unlock-err')) showUnlock(); // the price has arrived
});

function addTaskForm() {
  drawerPanel().innerHTML = `
    <div class="row spread"><h1 id="drawer-title">Add an item</h1><button class="ghost" data-action="close-drawer" aria-label="Close">✕</button></div>
    <form class="card" id="add-form">
      <div class="field"><label for="a-title">What needs updating?</label><input id="a-title" name="title" required placeholder="e.g. Update gym membership"></div>
      <div class="field"><label for="a-org">Organisation</label><input id="a-org" name="org" placeholder="e.g. PureGym"></div>
      <div class="inline-fields">
        <div class="field"><label for="a-prio">Priority</label><select id="a-prio" name="priority">${S.meta.priorities.map((p) => `<option value="${p}" ${p === 'medium' ? 'selected' : ''}>${esc(S.meta.priorityLabels[p])}</option>`).join('')}</select></div>
        <div class="field"><label for="a-cat">Category</label><select id="a-cat" name="category">${Object.entries(S.meta.categories).map(([k, l]) => `<option value="${k}" ${k === 'other' ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
      </div>
      <div class="field"><label for="a-url">Link (optional)</label><input id="a-url" name="url" type="url" placeholder="https://"></div>
      <div class="field"><label for="a-notes">Notes (optional)</label><textarea id="a-notes" name="notes"></textarea></div>
      <button class="primary" type="submit">Add to checklist</button>
    </form>`;
  $('#drawer').hidden = false;
  $('#a-title').focus();
  $('#add-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { const t = await api('POST', '/api/tasks', formData(e.target)); toast('Added'); await refresh(); renderChecklist(); location.hash = `#task/${t.id}`; } catch (err) { toast(err.message, true); }
  });
}

// ---------- discover ----------
let presets = null;
async function renderDiscover() {
  if (S.settings.emailScan) presets = presets || await api('GET', '/api/discover/imap-presets');
  const [suggestions, items] = await Promise.all([
    api('GET', `/api/suggestions?status=${S.showDismissed ? 'dismissed' : 'pending'}`),
    api('GET', '/api/plaid/items'),
  ]);
  const st = S.settings;
  const last = st.lastEmailScan;
  app().innerHTML = `
  <h1>Discover your accounts</h1>
  <p class="muted">Find organisations that hold your old name by uploading bank statements, then add them to the checklist in one click.</p>
  <div class="grid grid-3">
    ${st.emailScan ? `    <section class="card">
      <h2>📧 Scan your email</h2>
      <p class="small muted">Reads only <strong>sender addresses and subject lines</strong> — never message contents. Also spots “your details have been updated” emails and flags those items as likely confirmed.</p>
      <h3>Hotmail / Outlook.com / Live</h3>
      ${!st.microsoft.available ? `<p class="small muted">Microsoft blocks password sign-in for Hotmail, so this uses “Sign in with Microsoft” (read-only). It needs a one-off setup on the server — see <em>Connecting Hotmail</em> in the README. Until then, the bank statement upload works for everyone.</p>`
        : st.microsoft.status ? `<div class="note small">Connected: ${esc(st.microsoft.status.email)}. Re-checked weekly for new accounts and confirmations.</div>
          <div class="row"><button class="small primary" data-action="ms-scan">Scan now</button><button class="small ghost" data-action="ms-disconnect">Disconnect</button></div>`
        : `<p class="small muted">Sign in securely with Microsoft. You'll be asked to allow read-only access; your password never comes here.</p>
          <a class="btn primary" href="/api/oauth/microsoft/start">Sign in with Microsoft</a>`}
      <div id="ms-status"></div>
      <details class="imap"${st.imapSaved ? ' open' : ''}><summary>Gmail, iCloud, Yahoo or other</summary>
      ${st.imapSaved ? `<div class="note small">Saved mailbox: ${esc(st.imapSaved.user)}. It's re-checked weekly for confirmations.</div>
        <div class="row"><button class="small primary" data-action="scan-saved">Re-scan now</button><button class="small ghost" data-action="forget-imap">Forget</button></div>` : ''}
      <form id="email-form" class="stack">
        <div><label for="e-preset">Provider</label><select id="e-preset" name="preset">${Object.entries(presets).map(([k, p]) => `<option value="${k}">${esc(p.label)}</option>`).join('')}</select>
          <div class="hint" id="e-help">${esc(presets.gmail.help)}</div></div>
        <div id="e-custom" hidden class="inline-fields"><div><label for="e-host">IMAP server</label><input id="e-host" name="host" placeholder="imap.example.com"></div><div><label for="e-port">Port</label><input id="e-port" name="port" value="993"></div></div>
        <div><label for="e-user">Email address</label><input id="e-user" name="user" type="email" required autocomplete="off"></div>
        <div><label for="e-pass">App password</label><input id="e-pass" name="pass" type="password" required autocomplete="off"></div>
        <div><label for="e-months">Look back</label><select id="e-months" name="months"><option value="12">1 year</option><option value="24" selected>2 years</option><option value="60">5 years</option></select></div>
        <label class="check"><input type="checkbox" name="remember"> Remember (encrypted) to auto-check for confirmations weekly</label>
        <button class="primary" type="submit">Scan mailbox</button>
      </form>
      </details>
      <div id="scan-status">${last ? `<p class="small muted">Last scan ${fmtDate(last.at)}: ${last.scanned} emails, ${last.new} new accounts${last.confirmations ? `, ${last.confirmations} confirmations` : ''}.</p>` : ''}</div>
    </section>`
    : ''}

    <section class="card">
      <h2>🏦 Upload a bank statement</h2>
      <p class="small muted">Export 6–12 months of transactions as <strong>CSV</strong> from your banking app or website (works with any bank, for each account or card). Direct debits, standing orders and subscriptions are matched to organisations. ${LOCAL ? 'The file is read on this phone and never uploaded.' : 'The file is analysed and discarded — not stored.'}</p>
      <details class="small"><summary>How to export from common UK banks</summary>
        <ul class="small">
          <li><strong>Monzo</strong>: in the app, tap your account, then <em>Statements</em> (or search transactions), choose a date range and pick <em>CSV</em>. Export each joint or personal account separately.</li>
          <li><strong>NatWest</strong>: in online banking (website, not the app), open the account, then <em>Statements → Download transactions</em>, choose <em>CSV</em>. It only goes back about 3 months per download, so do 2–4 downloads and upload them all together.</li>
          <li><strong>Others</strong>: look for “Export”, “Download transactions” or “Statements” and choose CSV (not PDF).</li>
        </ul>
      </details>
      ${locked() ? '<button class="primary" data-action="unlock">Unlock bank statement search</button>' : `<form id="csv-form" class="stack">
        <input type="file" id="csv-file" accept=".csv,text/csv,text/comma-separated-values,application/vnd.ms-excel,text/plain" multiple aria-label="CSV statements">
        <button class="primary" type="submit">Analyse statements</button>
      </form>`}
      <div id="csv-status"></div>
    </section>

    ${LOCAL ? '' : `<section class="card">
      <h2>🔗 Connect a bank (Open Banking)</h2>
      ${st.plaid ? `<p class="small muted">Securely link a bank through Plaid (read-only). The bank itself and your recurring payments are added as suggestions.${st.plaidEnv === 'sandbox' ? ' <strong>Sandbox mode</strong>: test data only.' : ''}</p>
        <div class="row"><button class="primary" data-action="plaid-link">Connect a bank</button>${items.length ? '<button data-action="plaid-sync">Refresh</button>' : ''}</div>
        <ul class="small">${items.map((i) => `<li>${esc(i.institution || 'Linked bank')} ${i.lastSync ? `· synced ${fmtDate(i.lastSync)}` : ''} <button class="small ghost" data-action="plaid-remove" data-id="${esc(i.item_id)}">Unlink</button></li>`).join('')}</ul>`
        : `<p class="small muted">Not switched on. To link banks directly, add Plaid API keys to the server (see README). Until then, the CSV upload gets you the same result.</p>`}
      <div id="plaid-status"></div>
    </section>`}
  </div>

  <section class="card">
    <div class="row spread">
      <h2>${S.showDismissed ? 'Dismissed suggestions' : `Found accounts to review (${suggestions.length})`}</h2>
      <div class="row">
        ${!S.showDismissed && suggestions.length ? '<button class="small primary" data-action="accept-all">Add all to checklist</button>' : ''}
        <button class="small ghost" data-action="toggle-dismissed">${S.showDismissed ? 'Back to pending' : 'Show dismissed'}</button>
      </div>
    </div>
    ${st.aiAvailable && !st.aiEnabled ? '<p class="small muted">Tip: turn on AI classification in Settings to recognise organisations that aren\'t in the built-in directory.</p>' : ''}
    ${suggestions.length ? `<div class="list">${suggestions.map((s) => `
      <div class="sugg" data-sid="${s.id}">
        <span class="chip ${s.priority}">${esc(S.meta.priorityLabels[s.priority])}</span>
        <div>
          <div class="row"><strong>${esc(s.name)}</strong>
            <select aria-label="Category" data-field="category">${Object.entries(S.meta.categories).map(([k, l]) => `<option value="${k}" ${s.category === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
            <select aria-label="Priority" data-field="priority">${S.meta.priorities.map((p) => `<option value="${p}" ${s.priority === p ? 'selected' : ''}>${esc(S.meta.priorityLabels[p])}</option>`).join('')}</select>
          </div>
          <div class="evidence">${esc(s.source)} · ${esc(s.evidence)} · <span title="Confidence">${Math.round(s.confidence * 100)}% sure</span></div>
        </div>
        <div class="row">${S.showDismissed
          ? `<button class="small" data-action="restore-sugg" data-id="${s.id}">Restore</button>`
          : `<button class="small primary" data-action="accept-sugg" data-id="${s.id}">Add</button><button class="small ghost" data-action="dismiss-sugg" data-id="${s.id}">Not needed</button>`}</div>
      </div>`).join('')}</div>` : `<div class="empty">${S.showDismissed ? 'Nothing dismissed.' : 'No suggestions yet — upload a bank statement.'}</div>`}
  </section>`;

  const msArg = location.hash.split('/').slice(1);
  if (!st.emailScan) { if (msArg[0]?.startsWith('ms-')) history.replaceState(null, '', '#discover'); }
  else if (msArg[0] === 'ms-connected') {
    history.replaceState(null, '', '#discover');
    toast('Microsoft account connected — scanning now');
    runEmailScan({ months: 24 }, '/api/discover/microsoft', '#ms-status');
  } else if (msArg[0] === 'ms-error') {
    history.replaceState(null, '', '#discover');
    $('#ms-status').innerHTML = `<div class="error small">Microsoft sign-in didn't complete: ${esc(decodeURIComponent(msArg.slice(1).join('/')))}</div>`;
  }

  const preset = $('#e-preset');
  if (preset) preset.addEventListener('change', () => {
    $('#e-help').textContent = presets[preset.value].help;
    $('#e-custom').hidden = preset.value !== 'custom';
  });
  $('#email-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = formData(e.target);
    runEmailScan(f);
    e.target.pass.value = '';
  });
  $('#csv-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const files = [...$('#csv-file').files];
    if (!files.length) return toast('Choose one or more CSV files first.', true);
    const status = $('#csv-status');
    status.innerHTML = '<p class="small muted">Analysing…</p>';
    try {
      const payload = await Promise.all(files.map(async (f) => ({ name: f.name, text: await f.text() })));
      const r = await api('POST', '/api/discover/csv', { files: payload });
      toast(`Found ${r.new} new account${r.new === 1 ? '' : 's'}`);
      await refresh();
      await renderDiscover();
      $('#csv-status').innerHTML = `<p class="small">✓ ${r.transactions} transactions, ${r.payees} payees → <strong>${r.new} new</strong>, ${r.updated} already suggested.</p>`;
    } catch (err) { status.innerHTML = `<div class="error small">${esc(err.message)}</div>`; }
  });
}

async function runEmailScan(body, endpoint = '/api/discover/email', target = '#scan-status') {
  const status = $(target);
  status.innerHTML = '<p class="small muted">Connecting…</p><progress></progress>';
  try {
    const { jobId } = await api('POST', endpoint, body);
    for (;;) {
      await new Promise((r) => setTimeout(r, 1500));
      const j = await api('GET', `/api/jobs/${jobId}`);
      const el = $(target);
      if (!el) return; // navigated away; the scan continues on the server
      if (j.status === 'running') {
        const p = j.progress || {};
        el.innerHTML = p.total ? `<p class="small muted">Reading headers… ${p.scanned} / ${p.total}</p><progress max="${p.total}" value="${p.scanned}"></progress>`
          : `<p class="small muted">${p.phase === 'analysing' ? 'Analysing senders…' : p.scanned ? `Reading headers… ${p.scanned} emails` : 'Connecting…'}</p><progress></progress>`;
        continue;
      }
      if (j.status === 'error') { el.innerHTML = `<div class="error small">${esc(j.error)}</div>`; return; }
      const r = j.result;
      toast(`Scan complete: ${r.new} new account${r.new === 1 ? '' : 's'} found`);
      S.settings = await api('GET', '/api/settings');
      await refresh();
      await renderDiscover();
      $(target).innerHTML = `<p class="small">✓ Scanned ${r.scanned} emails from ${r.senders} senders → <strong>${r.new} new</strong>, ${r.updated} already suggested${r.confirmations ? `, <strong>${r.confirmations} likely confirmations</strong> flagged` : ''}.</p>`;
      return;
    }
  } catch (e) { const el = $(target); if (el) el.innerHTML = `<div class="error small">${esc(e.message)}</div>`; }
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('Could not load Plaid Link.'));
    document.head.appendChild(s);
  });
}

async function plaidLink() {
  const status = $('#plaid-status');
  try {
    const { linkToken } = await api('POST', '/api/plaid/link-token');
    await loadScript('https://cdn.plaid.com/link/v2/stable/link-initialize.js');
    const handler = window.Plaid.create({
      token: linkToken,
      onSuccess: async (publicToken) => {
        status.innerHTML = '<p class="small muted">Linking and analysing…</p>';
        try {
          const r = await api('POST', '/api/plaid/exchange', { publicToken });
          toast(`Bank linked: ${r.new} new suggestion${r.new === 1 ? '' : 's'}`);
          await refresh(); await renderDiscover();
          if (r.notReady) $('#plaid-status').innerHTML = '<p class="small muted">Transactions are still loading at the bank. Press Refresh in a few minutes to find recurring payments.</p>';
        } catch (e) { status.innerHTML = `<div class="error small">${esc(e.message)}</div>`; }
      },
    });
    handler.open();
  } catch (e) { status.innerHTML = `<div class="error small">${esc(e.message)}</div>`; }
}

// ---------- settings ----------
async function renderSettings() {
  S.settings = await api('GET', '/api/settings');
  const users = LOCAL ? [] : await api('GET', '/api/users');
  const cat = await api('GET', '/api/catalog').catch(() => null);
  const st = S.settings, p = st.profile, r = st.reminders;
  app().innerHTML = `
  <h1>Settings</h1>
  <div class="grid grid-2">
    <form class="card" id="profile-form">
      <h2>Name change details</h2>
      <p class="small muted">Used to fill in letters and emails.</p>
      <div class="inline-fields">
        <div class="field"><label for="p-old">Previous full name</label><input id="p-old" name="oldName" value="${esc(p.oldName)}"></div>
        <div class="field"><label for="p-new">New full name</label><input id="p-new" name="newName" value="${esc(p.newName)}"></div>
      </div>
      <div class="field"><label for="p-date">Date of marriage</label><input id="p-date" name="marriageDate" type="date" value="${esc(p.marriageDate)}"></div>
      <div class="field"><label for="p-addr">Postal address</label><textarea id="p-addr" name="address">${esc(p.address)}</textarea></div>
      <div class="inline-fields">
        <div class="field"><label for="p-email">Contact email</label><input id="p-email" name="email" type="email" value="${esc(p.email)}"></div>
        <div class="field"><label for="p-phone">Phone</label><input id="p-phone" name="phone" value="${esc(p.phone)}"></div>
      </div>
      <div class="field"><label for="p-country">Checklist country</label><select id="p-country" name="country"><option value="UK" ${st.country === 'UK' ? 'selected' : ''}>United Kingdom</option><option value="US" ${st.country === 'US' ? 'selected' : ''}>United States</option></select>
        <div class="hint">Switching adds that country's standard items; your existing items are kept.</div></div>
      <button class="primary" type="submit">Save</button>
    </form>

    <div>
      <form class="card" id="auto-form">
        <h2>Reminders & automation</h2>
        <div class="field"><label for="r-days">Default follow-up after submitting</label><select id="r-days" name="followUpDays">${[7, 10, 14, 21, 28].map((d) => `<option value="${d}" ${Number(st.followUpDays) === d ? 'selected' : ''}>${d} days</option>`).join('')}</select></div>
        ${LOCAL ? '' : `<div class="field"><label for="r-digest">Email digest to all users</label><select id="r-digest" name="digest" ${st.smtp ? '' : 'disabled'}>
          ${[['off', 'Off'], ['weekly', 'Weekly (Mondays)'], ['daily', 'Daily']].map(([v, l]) => `<option value="${v}" ${r.digest === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          ${st.smtp ? '' : '<div class="hint">Email sending isn\'t configured on the server (SMTP settings in README).</div>'}</div>
        <label class="check"><input type="checkbox" name="autoRescan" ${r.autoRescan ? 'checked' : ''}> Weekly automatic re-scan of saved mailbox & linked banks</label>
        <label class="check"><input type="checkbox" name="aiEnabled" ${st.aiEnabled ? 'checked' : ''} ${st.aiAvailable ? '' : 'disabled'}> Use AI (Claude) to classify unknown senders/payees and draft letters</label>
        <div class="hint">${st.aiAvailable ? 'Sends sender domains, subject lines or payee names (never passwords or message bodies) to Anthropic\'s API.' : 'Not available: no ANTHROPIC_API_KEY on the server.'}</div>`}
        <div class="row"><button class="primary" type="submit">Save</button>
          ${st.smtp ? '<button type="button" data-action="send-digest">Send digest now</button>' : ''}
          <a class="btn" href="/api/calendar.ics">Calendar (.ics)</a></div>
      </form>

      ${LOCAL ? '' : `<div class="card">
        <h2>People</h2>
        <ul>${users.map((u) => `<li>${esc(u.name)} — ${esc(u.email)} ${u.id === S.user.id ? '<span class="muted small">(you)</span>' : `<button class="small ghost danger" data-action="remove-user" data-id="${u.id}">Remove</button>`}</li>`).join('')}</ul>
        <form id="user-form" class="stack">
          <h3>Add a login</h3>
          <div class="inline-fields"><input name="name" placeholder="Name" required aria-label="Name"><input name="email" type="email" placeholder="Email" required aria-label="Email"></div>
          <input name="password" type="password" placeholder="Temporary password (10+ chars)" minlength="10" required aria-label="Password" autocomplete="new-password">
          <button type="submit">Add person</button>
        </form>
      </div>`}

      ${(() => {
        const b = bio();
        if (!b.available) return '';
        return `<div class="card">
        <h2>${esc(bioTitle())} unlock</h2>
        ${!b.enrolled ? `<p class="small muted">Set up ${esc(bioName())} in your phone's settings first, then come back here.</p>`
          : b.enabled ? `<p class="small">On. Your password still works too.</p><button class="small" data-action="bio-off">Turn off</button>`
          : `<p class="small muted">Unlock with ${esc(bioName())} instead of typing the password. Anyone whose fingerprint or face is registered on this phone could then open the app.</p>
            <form id="bio-form" class="stack"><input name="password" type="password" placeholder="Your password" required aria-label="Password" autocomplete="current-password"><button class="small primary" type="submit">Turn on</button></form>`}
      </div>`;
      })()}
      <form class="card" id="pw-form">
        <h2>Change password</h2>
        <div class="field"><input name="current" type="password" placeholder="Current password" required aria-label="Current password" autocomplete="current-password"></div>
        <div class="field"><input name="next" type="password" placeholder="New password (${LOCAL ? window.LocalHub.minPassword : 10}+ chars)" minlength="${LOCAL ? window.LocalHub.minPassword : 10}" required aria-label="New password" autocomplete="new-password"></div>
        <button type="submit">Update password</button>
      </form>

      ${plan().store ? `<div class="card">
        <h2>Full version</h2>
        ${plan().early ? '<p class="small">Included: you had the app before it went on sale.</p>'
          : plan().owned ? '<p class="small">Unlocked. Thank you!</p>'
          : `<p class="small muted">A one-off purchase unlocks the whole checklist, letters, bank statement search and calendar.</p>
        <div class="row"><button class="small primary" data-action="unlock">See what's included</button><button class="small ghost" data-action="restore-purchase">Restore purchase</button></div>`}
      </div>` : ''}
      ${cat ? `<div class="card">
        <h2>Links and tips</h2>
        <p class="small muted">The list of organisations, links and tips is kept up to date centrally, so a changed page gets fixed without an app update. The app downloads the latest signed copy about once a day. Nothing about you or your checklist is sent. Anything you've edited yourself is never overwritten.</p>
        <p class="small">${cat.published ? `List updated ${esc(fmtDate(cat.published))}` : 'Using the list built into the app'}${cat.lastCheck ? ` · checked ${esc(fmtDate(cat.lastCheck.at))}` : ''}</p>
        ${cat.lastCheck && !cat.lastCheck.ok ? `<p class="small muted">Last check didn't work: ${esc(cat.lastCheck.error || 'unknown error')}</p>` : ''}
        <label class="check"><input type="checkbox" id="catalog-auto" ${cat.enabled ? 'checked' : ''}> Check for updated links automatically</label>
        <div class="row"><button class="small" data-action="catalog-check">Check now</button></div>
      </div>` : ''}
      <div class="card">
        <h2>Data</h2>
        ${LOCAL ? `<p class="small muted">Stored only on this phone, encrypted with your password. Uninstalling the app or losing the phone loses it, so save a backup now and then (e.g. to Google Drive). Backups stay encrypted with your password.</p>
        <div class="row"><button class="small primary" data-action="backup">Save backup</button><a class="btn small" href="/api/export.csv">Export checklist (CSV)</a><button class="small" data-action="restore-defaults">Restore deleted standard items</button></div>
        <form id="restore-form" class="stack">
          <h3>Restore a backup</h3>
          <input type="file" name="file" accept=".nchub,application/octet-stream,application/json,*/*" required aria-label="Backup file">
          <input type="password" name="password" placeholder="Password used when the backup was made" required aria-label="Backup password" autocomplete="off">
          <button class="small" type="submit">Restore (replaces what's on this phone)</button>
        </form>
        <div class="row"><button class="small ghost" data-action="logout">Lock now</button><button class="small ghost danger" data-action="erase">Delete everything from this phone</button></div>`
        : `<div class="row"><a class="btn small" href="/api/export.csv">Export checklist (CSV)</a><button class="small" data-action="restore-defaults">Restore deleted standard items</button><button class="small ghost" data-action="logout">Sign out</button></div>`}
      </div>
      ${LOCAL ? `<div class="card">
        <h2>About</h2>
        <p class="small">${DISCLAIMER} Steps and costs come from the organisations' own pages, linked on each item. Check there before you send documents or pay for anything.</p>
        <div class="row"><a class="btn small" href="${SITE}privacy/" target="_blank" rel="noopener noreferrer">Privacy policy</a><a class="btn small" href="${esc(supportLink())}" target="_blank" rel="noopener noreferrer">Get help</a></div>
      </div>` : ''}
    </div>
  </div>`;

  $('#profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = formData(e.target);
    const { country, ...prof } = f;
    try { await api('PUT', '/api/settings', { profile: prof, country }); toast('Saved'); boot(); } catch (err) { toast(err.message, true); }
  });
  $('#auto-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = formData(e.target);
    try {
      await api('PUT', '/api/settings', LOCAL ? { followUpDays: f.followUpDays } : { followUpDays: f.followUpDays, reminders: { digest: f.digest || 'off', autoRescan: f.autoRescan }, aiEnabled: f.aiEnabled });
      toast('Saved'); S.settings = await api('GET', '/api/settings');
    } catch (err) { toast(err.message, true); }
  });
  $('#user-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('POST', '/api/users', formData(e.target)); toast('Person added — share the password with them privately'); renderSettings(); } catch (err) { toast(err.message, true); }
  });
  $('#restore-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    if (!confirm('Replace everything on this phone with the backup?')) return;
    try {
      await window.LocalHub.restore(await f.file.files[0].text(), f.password.value);
      toast('Backup restored'); location.hash = '#overview'; boot();
    } catch (err) { toast(err.message, true); }
  });
  $('#catalog-auto')?.addEventListener('change', async (e) => {
    try { await api('PUT', '/api/catalog', { enabled: e.target.checked }); toast(e.target.checked ? 'Automatic link updates on' : 'Automatic link updates off'); } catch (err) { toast(err.message, true); }
  });
  $('#bio-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await window.LocalHub.biometric.enable(e.target.password.value); toast(`${bioTitle()} unlock is on`); renderSettings(); }
    catch (err) { if (!err.cancelled) toast(err.message, true); }
  });
  $('#pw-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await api('POST', '/api/password', formData(e.target));
      if (r?.biometricOff) { toast(`Password updated. Turn ${bioTitle()} unlock back on below.`); return renderSettings(); }
      toast('Password updated'); e.target.reset();
    } catch (err) { toast(err.message, true); }
  });
}

// ---------- delegated actions ----------
// On the phone, export links are produced locally and saved to Downloads (Android) or handed to the share sheet (iPhone).
const savedMsg = (where, what = 'Saved') => (where === 'share' ? 'Choose where to save it (e.g. Save to Files)' : `${what} to ${where || 'Downloads'}`);
document.addEventListener('click', async (e) => {
  const a = LOCAL && e.target.closest('a[href^="/api/"]');
  if (!a) return;
  e.preventDefault();
  const kind = a.getAttribute('href').endsWith('.ics') ? 'ics' : 'csv';
  try { const where = await window.LocalHub.download(kind); toast(savedMsg(where)); } catch (err) { if (err.status === 402) showUnlock(); else toast(err.message, true); }
});
window.addEventListener('hub-locked', () => { S.user = null; S.bioDeclined = false; boot(); });
const catalogUpdatedMsg = (r) => `Links and tips updated${r.newItems ? `. ${r.newItems} new item${r.newItems > 1 ? 's' : ''} to look at in Discover` : ''}`;
window.addEventListener('hub-catalog-updated', (e) => toast(catalogUpdatedMsg(e.detail || {})));

// "Report a broken link": opens a pre-filled email (or a GitHub issue if no address is set). She sees it before sending.
const REPORT_EMAIL = '';
const supportLink = () => (REPORT_EMAIL ? `mailto:${REPORT_EMAIL}?subject=${encodeURIComponent('Name Change Hub help')}` : SITE);
function reportLink(t) {
  const subject = `Broken or out-of-date link: ${t.org || t.title}`;
  const body = `Task: ${t.title}\nOrganisation: ${t.org || '-'}\nLink: ${t.url || '(none)'}\n\nWhat's wrong (page gone, process changed, wrong tip...):\n`;
  return REPORT_EMAIL
    ? `mailto:${REPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    : `https://github.com/DRourke-87/jubilant-doodle/issues/new?title=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}&labels=broken-link`;
}

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const { action } = el.dataset;
  const id = Number(el.dataset.id);
  if (action !== 'open') e.stopPropagation();
  if (el.tagName === 'A' && el.getAttribute('href')?.startsWith('/api/')) return; // downloads

  try {
    if (action === 'open') { if (!e.target.closest('button, a, select, input')) location.hash = `#task/${id}`; return; }
    if (action.startsWith('set-')) return setStatus(id, action.slice(4));
    switch (action) {
      case 'skip': {
        const reason = prompt('Why skip this? (e.g. “Don’t have one”, “Keeping old name for work”)', 'Not needed');
        if (reason !== null) await setStatus(id, 'skipped', { skip_reason: reason || 'Not needed' });
        return;
      }
      case 'snooze': {
        const d = new Date(); d.setDate(d.getDate() + 7);
        await api('PATCH', `/api/tasks/${id}`, { follow_up: d.toISOString().slice(0, 10), comment: 'Chased — follow up again in 7 days' });
        toast('Follow-up moved on a week');
        return refreshCurrent(id);
      }
      case 'close-drawer': return closeDrawer();
      case 'unlock': return showUnlock();
      case 'buy': return await purchaseAction(el, () => window.LocalHub.purchase.buy());
      case 'redeem-code': return await purchaseAction(el, () => window.LocalHub.purchase.redeem());
      case 'restore-purchase': return await purchaseAction(el, () => window.LocalHub.purchase.restore());
      case 'add-task': return locked() ? showUnlock() : addTaskForm();
      case 'add-common': return locked() ? showUnlock() : addCommonList();
      case 'ms-scan': return runEmailScan({ months: 24 }, '/api/discover/microsoft', '#ms-status');
      case 'ms-disconnect':
        if (!confirm('Disconnect the Microsoft account? Weekly checks for confirmations will stop.')) return;
        await api('POST', '/api/discover/microsoft/disconnect'); S.settings = await api('GET', '/api/settings'); toast('Disconnected'); return renderDiscover();
      case 'delete-task':
        if (!confirm('Delete this item? Use “Skip” instead if it just doesn’t apply.')) return;
        await api('DELETE', `/api/tasks/${id}`); toast('Deleted'); closeDrawer(); return refreshCurrent();
      case 'letter': return locked() ? showUnlock() : showLetter(el);
      case 'copy-letter': await navigator.clipboard.writeText($('#letter-text').value); return toast('Copied');
      case 'save-letter': return toast(savedMsg(window.LocalHub.saveText('name-change-letter.txt', $('#letter-text').value), 'Letter saved'));
      case 'print-letter': {
        const w = window.open('', '_blank');
        if (!w) return toast('Allow pop-ups to print.', true);
        w.document.body.innerText = $('#letter-text').value;
        w.document.body.style.cssText = 'font: 12pt/1.5 Georgia, serif; white-space: pre-wrap; padding: 2cm;';
        w.print();
        return;
      }
      case 'accept-sugg': {
        const row = el.closest('.sugg');
        await api('POST', `/api/suggestions/${id}/accept`, { category: $('[data-field="category"]', row).value, priority: $('[data-field="priority"]', row).value });
        toast('Added to checklist'); await refresh(); return renderDiscover();
      }
      case 'dismiss-sugg': await api('POST', `/api/suggestions/${id}/dismiss`); await refresh(); return renderDiscover();
      case 'restore-sugg': await api('POST', `/api/suggestions/${id}/restore`); await refresh(); return renderDiscover();
      case 'toggle-dismissed': S.showDismissed = !S.showDismissed; return renderDiscover();
      case 'accept-all': {
        const ids = [...document.querySelectorAll('.sugg')].map((r) => Number(r.dataset.sid));
        if (!confirm(`Add all ${ids.length} to your checklist?`)) return;
        const r = await api('POST', '/api/suggestions/accept-many', { ids });
        toast(`Added ${r.accepted} items`); await refresh(); return renderDiscover();
      }
      case 'scan-saved': return runEmailScan({ useSaved: true, months: 24 });
      case 'forget-imap': await api('POST', '/api/discover/email/forget'); S.settings = await api('GET', '/api/settings'); toast('Mailbox forgotten'); return renderDiscover();
      case 'plaid-link': return plaidLink();
      case 'plaid-sync': { const r = await api('POST', '/api/plaid/sync'); toast(`${r.new} new suggestion(s)`); await refresh(); return renderDiscover(); }
      case 'plaid-remove': if (!confirm('Unlink this bank?')) return; await api('DELETE', `/api/plaid/items/${encodeURIComponent(el.dataset.id)}`); return renderDiscover();
      case 'remove-user': if (!confirm('Remove this login?')) return; await api('DELETE', `/api/users/${id}`); return renderSettings();
      case 'send-digest': await api('POST', '/api/digest/send'); return toast('Digest sent');
      case 'restore-defaults': await api('POST', '/api/tasks/restore-defaults'); await refresh(); return toast('Standard items restored');
      case 'logout': await api('POST', '/api/logout'); S.user = null; S.bioDeclined = true; location.hash = ''; return boot();
      case 'bio-unlock': return bioUnlock();
      case 'catalog-check': {
        el.disabled = true;
        const r = await api('POST', '/api/catalog/check').finally(() => { el.disabled = false; });
        if (r.error) toast(r.error, true); else toast(r.updated ? catalogUpdatedMsg(r) : 'Already up to date');
        return renderSettings();
      }
      case 'bio-off': window.LocalHub.biometric.disable(); toast(`${bioTitle()} unlock is off`); return renderSettings();
      case 'backup': { const where = await window.LocalHub.download('backup'); return toast(savedMsg(where, 'Backup saved')); }
      case 'erase': {
        if (!confirm('Delete ALL name change data from this phone? This cannot be undone (unless you have a backup).')) return;
        if (prompt('Type DELETE to confirm') !== 'DELETE') return toast('Cancelled');
        await window.LocalHub.erase(); S.user = null; location.hash = ''; return boot();
      }
      default:
    }
  } catch (err) { toast(err.message, true); }
});

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {});
