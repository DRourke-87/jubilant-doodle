// Scan a mailbox over IMAP (headers only: sender + subject + date) to find
// organisations that hold accounts in your name. Message bodies are never read.
import { ImapFlow } from 'imapflow';
import { db, logEvent, getSetting } from '../db.js';
import { baseDomain, findByDomain, PERSONAL_EMAIL_DOMAINS } from '../catalog.js';
import { addSuggestion } from './suggest.js';
import { classifyCandidates } from '../ai.js';

export const IMAP_PRESETS = {
  gmail: { label: 'Gmail', host: 'imap.gmail.com', port: 993, help: 'Turn on 2-Step Verification, then create an App Password at myaccount.google.com/apppasswords and use it here.' },
  icloud: { label: 'iCloud Mail', host: 'imap.mail.me.com', port: 993, help: 'Create an app-specific password at appleid.apple.com (Sign-In and Security).' },
  yahoo: { label: 'Yahoo Mail', host: 'imap.mail.yahoo.com', port: 993, help: 'Generate an app password in Yahoo Account Security.' },
  custom: { label: 'Other (IMAP)', host: '', port: 993, help: 'Use your provider\'s IMAP server details.' },
};

const ACCOUNT_RE = /\b(statement|account|bill|invoice|payment|policy|renewal|renew|direct debit|receipt|subscription|membership|member|welcome|verify|password|security|sign[- ]?in|log[- ]?in|booking|tariff|contract|plan|pension|premium|tax|order|your (card|loan|mortgage|claim)|meter|balance|annual summary)\b/i;
const MARKETING_RE = /\b(sale|% off|discount|deal|offer|newsletter|webinar|black friday|last chance|new arrivals|win|competition)\b/i;
const CONFIRM_RE = /\b(name|personal details|details (have been |were )?updated|change (of|to) (your )?name|we('ve| have) updated|confirm(ation|ed)?)\b/i;

function pickMailbox(list) {
  const all = list.find((m) => m.specialUse === '\\All');
  return all ? all.path : 'INBOX';
}

/** Collects sender statistics from message headers (from address, subject, date). */
export function createTally(ownEmail) {
  const senders = new Map(); // baseDomain -> stats
  const ownDomain = baseDomain(String(ownEmail || '').split('@')[1] || '');
  let scanned = 0;
  return {
    senders,
    get scanned() { return scanned; },
    add(from, subjectRaw, dateRaw) {
      scanned += 1;
      if (!from || !String(from).includes('@')) return;
      const host = String(from).split('@')[1].toLowerCase();
      const base = baseDomain(host);
      if (!base || PERSONAL_EMAIL_DOMAINS.has(base) || PERSONAL_EMAIL_DOMAINS.has(host) || base === ownDomain) return;
      const subject = String(subjectRaw || '').slice(0, 160);
      const date = dateRaw ? new Date(dateRaw) : null;
      let s = senders.get(base);
      if (!s) { s = { base, host, count: 0, accountHits: 0, marketingHits: 0, subjects: [], recent: [] }; senders.set(base, s); }
      s.count += 1;
      if (ACCOUNT_RE.test(subject)) s.accountHits += 1;
      if (MARKETING_RE.test(subject)) s.marketingHits += 1;
      if (s.subjects.length < 8 && !s.subjects.includes(subject)) s.subjects.push(subject);
      if (date && !Number.isNaN(date.getTime())) s.recent.push({ subject, date });
    },
  };
}

export async function scanMailbox({ host, port = 993, user, pass, months = 24, limit = 8000 }, userId, onProgress = () => {}) {
  const client = new ImapFlow({ host, port: Number(port) || 993, secure: true, auth: { user, pass }, logger: false, socketTimeout: 120000 });
  const tally = createTally(user);
  await client.connect();
  try {
    const mailbox = pickMailbox(await client.list());
    const lock = await client.getMailboxLock(mailbox);
    try {
      const since = new Date();
      since.setMonth(since.getMonth() - months);
      let uids = await client.search({ since }, { uid: true });
      uids = (uids || []).slice(-limit);
      onProgress({ phase: 'fetching', total: uids.length, scanned: 0, mailbox });
      if (uids.length) {
        for await (const msg of client.fetch(uids, { envelope: true }, { uid: true })) {
          tally.add(msg.envelope?.from?.[0]?.address, msg.envelope?.subject, msg.envelope?.date);
          if (tally.scanned % 250 === 0) onProgress({ phase: 'fetching', total: uids.length, scanned: tally.scanned, mailbox });
        }
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
  onProgress({ phase: 'analysing', scanned: tally.scanned });
  return analyseSenders(tally, userId);
}

/** Turn collected sender statistics into suggestions and confirmation flags. */
export async function analyseSenders(tally, userId) {
  const { senders, scanned } = tally;
  const result = { scanned, senders: senders.size, new: 0, updated: 0, confirmations: 0 };
  const unknown = [];

  for (const s of senders.values()) {
    const org = findByDomain(s.host) || findByDomain(s.base);
    if (org) {
      const r = addSuggestion({
        name: org.name, category: org.category, priority: org.priority, source: 'email', domain: s.base,
        evidence: `${s.count} email${s.count > 1 ? 's' : ''} from ${s.base}`, confidence: 0.9,
      });
      if (r === 'new') result.new += 1; else if (r === 'updated') result.updated += 1;
    } else if (s.accountHits >= 2 || (s.accountHits >= 1 && s.count >= 3)) {
      const score = s.accountHits * 2 + Math.min(s.count, 20) - s.marketingHits;
      unknown.push({ ...s, score });
    }
  }

  unknown.sort((a, b) => b.score - a.score);
  const shortlist = unknown.slice(0, 60);
  const ai = await classifyCandidates(
    shortlist.map((s) => ({ id: s.base, label: s.base, samples: s.subjects, count: s.count })), 'email', getSetting('country', 'UK'),
  );
  for (const s of shortlist) {
    const verdict = ai.get(s.base);
    if (verdict && !verdict.is_account) continue;
    if (!verdict && s.score < 6) continue; // without AI, only keep strong signals
    const r = addSuggestion({
      name: verdict?.name || prettyDomain(s.base),
      category: verdict?.category || 'other',
      priority: verdict?.priority || 'low',
      source: 'email',
      domain: s.base,
      evidence: `${s.count} emails from ${s.base}, e.g. "${s.subjects[0] || ''}"${verdict ? ` — AI: ${verdict.reason}` : ''}`,
      confidence: verdict ? 0.75 : Math.min(0.7, 0.3 + s.accountHits * 0.05),
    });
    if (r === 'new') result.new += 1; else if (r === 'updated') result.updated += 1;
  }

  result.confirmations = detectConfirmations(senders, userId);
  return result;
}

// Automation: tasks that are "waiting" (or in progress) get flagged when an
// email arrives from that organisation that looks like a name-change confirmation.
function detectConfirmations(senders, userId) {
  const tasks = db.prepare("SELECT id, domain, submitted_at, updated_at, flag FROM tasks WHERE domain != '' AND status IN ('waiting', 'in_progress')").all();
  let n = 0;
  for (const t of tasks) {
    const s = senders.get(t.domain);
    if (!s) continue;
    const since = new Date(t.submitted_at || t.updated_at.replace(' ', 'T') + 'Z');
    const hit = s.recent.filter((m) => m.date >= since && CONFIRM_RE.test(m.subject)).sort((a, b) => b.date - a.date)[0];
    if (!hit) continue;
    const flag = `Possible confirmation email on ${hit.date.toISOString().slice(0, 10)}: "${hit.subject}"`;
    if (flag === t.flag) continue;
    db.prepare("UPDATE tasks SET flag = ?, updated_at = datetime('now') WHERE id = ?").run(flag, t.id);
    logEvent(t.id, userId, 'auto', flag);
    n += 1;
  }
  return n;
}

function prettyDomain(base) {
  const name = base.split('.')[0].replace(/[-_]/g, ' ');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

