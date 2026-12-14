// Automation: letter/email templates, calendar feed, reminder digests and
// scheduled background re-scans.
import nodemailer from 'nodemailer';
import { db, getSetting, setSetting } from './db.js';
import { listTasks, summary } from './tasks.js';
import { decrypt } from './auth.js';
import { scanMailbox } from './discovery/email.js';
import { plaidAvailable, plaidSync } from './discovery/bank.js';
import { microsoftStatus, scanMicrosoft } from './discovery/microsoft.js';

export function profile() {
  return getSetting('profile', { oldName: '', newName: '', marriageDate: '', address: '', email: '', phone: '' });
}

function fmtDate(iso) {
  if (!iso) return '[date of marriage]';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function templateLetter(task, mode = 'email') {
  const p = profile();
  const org = task.org && !/^local|^your/i.test(task.org) ? task.org : (/^Update /i.test(task.title) ? task.title.replace(/^Update (your )?/i, '') : '');
  const ref = task.reference ? `Account / reference: ${task.reference}\n` : 'Account / reference: [account or reference number]\n';
  const body = `I am writing to let you know that I have changed my name following my marriage on ${fmtDate(p.marriageDate)}.

Previous name: ${p.oldName || '[previous name]'}
New name: ${p.newName || '[new name]'}
${ref}
Please update your records to my new name and issue any cards, documents or correspondence in that name from now on. ${mode === 'email' ? 'A copy of my marriage certificate is attached' : 'I enclose a certified copy of my marriage certificate; please return it to the address below'}.

Could you please confirm once this has been done?

Kind regards,

${p.newName || '[new name]'}
(formerly ${p.oldName || '[previous name]'})
${p.address ? p.address + '\n' : ''}${p.phone ? p.phone + '\n' : ''}${p.email || ''}`.trim();

  if (mode === 'email') {
    const subject = `Change of name: ${p.oldName || '[previous name]'} to ${p.newName || '[new name]'}${task.reference ? ` (ref ${task.reference})` : ''}`;
    return { subject, body: `${org ? `Dear ${org} team` : 'Dear Sir or Madam'},\n\n${body}` };
  }
  const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  return { subject: '', body: `${p.newName || '[new name]'}\n${p.address || '[your address]'}\n\n${today}\n\n${org || '[organisation]'}\n[their address]\n\nDear Sir or Madam,\n\nRe: Change of name\n\n${body}` };
}

// ---------- calendar (.ics) ----------
function icsEscape(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/[,;]/g, (m) => `\\${m}`).replace(/\n/g, '\\n'); }

export function calendarIcs(baseUrl) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Name Change Hub//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Name change follow-ups'];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  for (const t of listTasks()) {
    if (!t.follow_up || ['done', 'skipped'].includes(t.status)) continue;
    const d = t.follow_up.replace(/-/g, '');
    lines.push('BEGIN:VEVENT', `UID:task-${t.id}-${d}@namechangehub`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d}`,
      `SUMMARY:${icsEscape(`Chase: ${t.title}`)}`,
      `DESCRIPTION:${icsEscape(`Check whether ${t.org || 'they'} have confirmed the name change.\n${baseUrl}/#task/${t.id}`)}`,
      'BEGIN:VALARM', 'TRIGGER:PT9H', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(t.title)}`, 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

// ---------- reminder digest ----------
export function smtpConfigured() { return !!process.env.SMTP_HOST; }

function transport() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
}

export function digestText(baseUrl) {
  const s = summary();
  const lines = [`Name change progress: ${s.percent}% done (${s.counts.done} of ${s.total - s.counts.skipped}).`, ''];
  if (s.overdue.length) {
    lines.push('Time to chase:');
    s.overdue.forEach((t) => lines.push(` - ${t.title} (follow-up was due ${t.follow_up})`));
    lines.push('');
  }
  if (s.flagged.length) {
    lines.push('Possible confirmations to check:');
    s.flagged.forEach((t) => lines.push(` - ${t.title}: ${t.flag}`));
    lines.push('');
  }
  if (s.next.length) {
    lines.push('Next up:');
    s.next.forEach((t) => lines.push(` - [${t.priority}] ${t.title}`));
    lines.push('');
  }
  if (s.pendingSuggestions) lines.push(`${s.pendingSuggestions} discovered account(s) waiting for review.`, '');
  lines.push(baseUrl);
  return { subject: `Name change: ${s.percent}% done${s.overdue.length ? `, ${s.overdue.length} to chase` : ''}`, text: lines.join('\n') };
}

export async function sendDigest(baseUrl) {
  if (!smtpConfigured()) throw new Error('Email sending is not configured (set SMTP_HOST etc.).');
  const users = db.prepare('SELECT email FROM users').all().map((u) => u.email);
  const { subject, text } = digestText(baseUrl);
  await transport().sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to: users.join(', '), subject, text });
}

// ---------- scheduler ----------
export function startScheduler(baseUrl) {
  const tick = async () => {
    const today = new Date().toISOString().slice(0, 10);
    const r = getSetting('reminders', { digest: 'weekly', autoRescan: true });
    const last = getSetting('lastDaily', '');
    if (last === today) return;
    setSetting('lastDaily', today);

    // Weekly/daily digest
    const dow = new Date().getDay();
    if (smtpConfigured() && (r.digest === 'daily' || (r.digest === 'weekly' && dow === 1))) {
      await sendDigest(baseUrl).catch((e) => console.warn('[digest]', e.message));
    }
    // Automatic weekly re-scan of saved mailbox / linked banks (looks for confirmations and new accounts)
    if (r.autoRescan && dow === 0) {
      const emailOn = /^(on|1|true|yes)$/i.test(process.env.EMAIL_SCAN || '');
      const imap = emailOn ? getSetting('imap', null) : null;
      if (imap?.pass) {
        await scanMailbox({ ...imap, pass: decrypt(imap.pass), months: 2 }, null)
          .then((res) => setSetting('lastEmailScan', { at: new Date().toISOString(), ...res, auto: true }))
          .catch((e) => console.warn('[auto-scan email]', e.message));
      }
      if (emailOn && microsoftStatus()) {
        await scanMicrosoft({ months: 2 }, null, baseUrl)
          .then((res) => setSetting('lastEmailScan', { at: new Date().toISOString(), ...res, auto: true }))
          .catch((e) => console.warn('[auto-scan microsoft]', e.message));
      }
      if (plaidAvailable() && getSetting('plaidItems', []).length) await plaidSync().catch((e) => console.warn('[auto-scan bank]', e.message));
    }
  };
  setTimeout(() => tick().catch(() => {}), 10_000);
  setInterval(() => tick().catch(() => {}), 60 * 60 * 1000);
}
