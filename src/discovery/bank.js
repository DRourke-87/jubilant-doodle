// Find accounts from bank data: either an exported CSV statement (works with
// any bank, no credentials shared) or a live Open Banking link via Plaid.
import { findByMerchant } from '../catalog.js';
import { addSuggestion } from './suggest.js';
import { classifyCandidates } from '../ai.js';
import { getSetting, setSetting } from '../db.js';
import { encrypt, decrypt } from '../auth.js';

// ---------- CSV ----------
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  const s = String(text).replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === ';' || c === '\t') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows;
}

const DESC_HEADERS = /description|narrative|details|payee|merchant|name|memo|counter ?party|transaction|reference|particulars/i;
const DATE_HEADERS = /date/i;
const AMOUNT_HEADERS = /amount|debit|paid out|money out|value|withdrawal/i;

export function extractTransactions(text) {
  const rows = parseCsv(text);
  // Header = first row (within the first 10) that contains a description-like column.
  let h = rows.slice(0, 10).findIndex((r) => r.some((c) => DESC_HEADERS.test(c)) && r.some((c) => DATE_HEADERS.test(c)));
  if (h < 0) h = 0;
  const header = rows[h] || [];
  const descCols = header.map((c, i) => (DESC_HEADERS.test(c) && !DATE_HEADERS.test(c) && !/balance|category|type|account|sort|\bid\b|emoji|receipt|currency|address/i.test(c) ? i : -1)).filter((i) => i >= 0);
  const dateCol = header.findIndex((c) => DATE_HEADERS.test(c));
  const amountCol = header.findIndex((c) => AMOUNT_HEADERS.test(c));
  const typeCol = header.findIndex((c) => /^\s*(type|transaction type)\s*$/i.test(c));
  if (!descCols.length) throw new Error('Could not find a description/payee column. Export your statement as CSV with headers.');
  // Skip moves between her own accounts/pots (Monzo "Pot transfer", NatWest "TFR"-type rows are kept: they can be standing orders).
  return rows.slice(h + 1).filter((r) => !(typeCol >= 0 && /^pot transfer$/i.test((r[typeCol] || '').trim()))).map((r) => ({
    // NatWest prefixes descriptions with an apostrophe to stop Excel treating them as formulas.
    description: [...new Set(descCols.map((i) => (r[i] || '').trim().replace(/^'+/, '')).filter(Boolean))].join(' ').trim(),
    date: dateCol >= 0 ? r[dateCol] : '',
    amount: amountCol >= 0 ? r[amountCol] : '',
    type: typeCol >= 0 ? r[typeCol] : '',
  })).filter((t) => t.description);
}

const NOISE = /\b(CARD PAYMENT TO|CARD PURCHASE|DIRECT DEBIT( PAYMENT)?( TO)?|STANDING ORDER( TO)?|FASTER PAYMENT|PAYMENT TO|BILL PAYMENT|CONTACTLESS|DEBIT CARD|VIS|POS|DD|SO|BGC|FPO|FPI|BP|CPT|TFR|ON \d{1,2} [A-Z]{3}|GBP|USD|EUR|GB|UK|LTD|LIMITED|PLC|INC|LLC|WWW|COM|CO|REF|REFERENCE|PURCHASE|RECURRING|PAYPAL \*)\b/g;

export function merchantKey(desc) {
  return String(desc).toUpperCase()
    .replace(/[*#/\\_.:]+/g, ' ')
    .replace(NOISE, ' ')
    .replace(/\b[A-Z]*\d[A-Z0-9-]*\b/g, ' ') // refs / dates / card numbers
    .replace(/[^A-Z&' -]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 3)
    .join(' ');
}

function monthOf(dateStr) {
  const d = String(dateStr || '').trim();
  let m = d.match(/^(\d{4})-(\d{2})/); if (m) return `${m[1]}-${m[2]}`;
  m = d.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}`; // treat as day/month/year
  const t = Date.parse(d); if (!Number.isNaN(t)) return new Date(t).toISOString().slice(0, 7);
  return d.slice(0, 7);
}

export async function analyseTransactions(txns, sourceLabel = 'bank statement') {
  const groups = new Map();
  for (const t of txns) {
    const key = merchantKey(t.description);
    if (!key || key.length < 2) continue;
    let g = groups.get(key);
    if (!g) { g = { key, count: 0, months: new Set(), mandate: false, samples: [], raw: t.description }; groups.set(key, g); }
    g.count += 1;
    g.months.add(monthOf(t.date));
    if (/\b(DIRECT DEBIT|DD|STANDING ORDER|SO)\b/i.test(t.description) || /^(DD|SO|D\/D|S\/O|DIRECT DEBIT|STANDING ORDER)$/i.test((t.type || '').trim())) g.mandate = true;
    if (g.samples.length < 5 && !g.samples.includes(t.description)) g.samples.push(t.description.slice(0, 120));
  }

  const result = { transactions: txns.length, payees: groups.size, new: 0, updated: 0 };
  const unknown = [];
  const seenOrgs = new Set();
  for (const g of groups.values()) {
    const org = findByMerchant(g.raw) || findByMerchant(g.key);
    const recurring = g.months.size >= 2 || g.mandate;
    if (org) {
      if (seenOrgs.has(org.name)) continue;
      seenOrgs.add(org.name);
      // Low-priority shops only count if they look recurring (a subscription / membership).
      if (org.priority === 'low' && !recurring) continue;
      const r = addSuggestion({
        name: org.name, category: org.category, priority: org.priority, source: sourceLabel, domain: org.domains[0] || '',
        evidence: `${g.count} payment${g.count > 1 ? 's' : ''}${g.mandate ? ' (direct debit/standing order)' : ''} e.g. "${g.samples[0]}"`,
        confidence: recurring ? 0.9 : 0.7,
      });
      if (r === 'new') result.new += 1; else if (r === 'updated') result.updated += 1;
    } else if (recurring) {
      unknown.push(g);
    }
  }

  unknown.sort((a, b) => (b.mandate - a.mandate) || (b.months.size - a.months.size));
  const shortlist = unknown.slice(0, 60);
  const ai = await classifyCandidates(shortlist.map((g) => ({ id: g.key, label: g.key, samples: g.samples, count: g.count })), 'bank', getSetting('country', 'UK'));
  for (const g of shortlist) {
    const v = ai.get(g.key);
    if (v && !v.is_account) continue;
    if (!v && !g.mandate && g.months.size < 3) continue; // without AI keep only strong recurring signals
    const r = addSuggestion({
      name: v?.name || titleCase(g.key),
      category: v?.category || (g.mandate ? 'home' : 'shopping'),
      priority: v?.priority || (g.mandate ? 'medium' : 'low'),
      source: sourceLabel,
      evidence: `${g.count} payments over ${g.months.size} month(s)${g.mandate ? ', direct debit/standing order' : ''}, e.g. "${g.samples[0]}"${v ? ` — AI: ${v.reason}` : ''}`,
      confidence: v ? 0.75 : (g.mandate ? 0.65 : 0.5),
    });
    if (r === 'new') result.new += 1; else if (r === 'updated') result.updated += 1;
  }
  return result;
}

function titleCase(s) { return s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()); }

// ---------- Plaid (Open Banking, UK + US) ----------
const PLAID_HOSTS = { sandbox: 'https://sandbox.plaid.com', production: 'https://production.plaid.com' };
export function plaidAvailable() { return !!(process.env.PLAID_CLIENT_ID && process.env.PLAID_SECRET); }

async function plaid(path, body) {
  const host = PLAID_HOSTS[process.env.PLAID_ENV || 'sandbox'] || PLAID_HOSTS.sandbox;
  const res = await fetch(host + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: process.env.PLAID_CLIENT_ID, secret: process.env.PLAID_SECRET, ...body }),
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error_message || data.display_message || 'Plaid request failed');
    err.code = data.error_code;
    throw err;
  }
  return data;
}

export async function plaidLinkToken(userId) {
  const country = getSetting('country', 'UK') === 'US' ? 'US' : 'GB';
  const data = await plaid('/link/token/create', {
    user: { client_user_id: `user-${userId}` },
    client_name: 'Name Change Hub',
    products: ['transactions'],
    transactions: { days_requested: 730 },
    country_codes: [country],
    language: 'en',
  });
  return data.link_token;
}

export async function plaidExchange(publicToken) {
  const data = await plaid('/item/public_token/exchange', { public_token: publicToken });
  const items = getSetting('plaidItems', []);
  items.push({ item_id: data.item_id, token: encrypt(data.access_token), added: new Date().toISOString() });
  setSetting('plaidItems', items);
  return data.item_id;
}

export function plaidItems() {
  return getSetting('plaidItems', []).map(({ item_id, institution, added, lastSync }) => ({ item_id, institution, added, lastSync }));
}

export async function plaidRemove(itemId) {
  const items = getSetting('plaidItems', []);
  const item = items.find((i) => i.item_id === itemId);
  if (item) await plaid('/item/remove', { access_token: decrypt(item.token) }).catch(() => {});
  setSetting('plaidItems', items.filter((i) => i.item_id !== itemId));
}

export async function plaidSync() {
  const items = getSetting('plaidItems', []);
  const total = { new: 0, updated: 0, notReady: 0, institutions: [] };
  for (const item of items) {
    const access_token = decrypt(item.token);
    // 1. The bank itself is an account to update.
    const { item: it } = await plaid('/item/get', { access_token });
    if (it.institution_id) {
      const country = getSetting('country', 'UK') === 'US' ? 'US' : 'GB';
      const inst = await plaid('/institutions/get_by_id', { institution_id: it.institution_id, country_codes: [country] }).catch(() => null);
      if (inst?.institution?.name) {
        item.institution = inst.institution.name;
        total.institutions.push(item.institution);
        const r = addSuggestion({ name: item.institution, category: 'bank', priority: 'critical', source: 'open banking', evidence: 'Linked bank account', confidence: 1 });
        if (r === 'new') total.new += 1;
      }
    }
    // 2. Recurring payments (direct debits, subscriptions) -> organisations.
    try {
      const rec = await plaid('/transactions/recurring/get', { access_token });
      const txns = (rec.outflow_streams || []).map((s) => ({
        description: `${s.merchant_name || ''} ${s.description || ''}`.trim(),
        date: s.last_date,
        amount: s.average_amount?.amount,
        type: 'DD',
      }));
      // Feed each stream twice in different months so the analyser treats it as recurring.
      const expanded = txns.flatMap((t) => [t, { ...t, date: s2(t.date) }]);
      const r = await analyseTransactions(expanded, 'open banking');
      total.new += r.new; total.updated += r.updated;
    } catch (e) {
      if (e.code === 'PRODUCT_NOT_READY') total.notReady += 1; else throw e;
    }
    item.lastSync = new Date().toISOString();
  }
  setSetting('plaidItems', items);
  return total;
}

function s2(date) {
  const d = new Date(date || Date.now());
  d.setMonth(d.getMonth() - 1);
  return d.toISOString().slice(0, 10);
}
