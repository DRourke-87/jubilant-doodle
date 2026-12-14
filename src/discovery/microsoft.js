// Hotmail / Outlook.com / Live mailbox scan through Microsoft Graph.
// Microsoft no longer lets personal accounts sign in to IMAP with a password or
// app password, so this uses "Sign in with Microsoft" (OAuth 2.0 + PKCE) with the
// read-only Mail.Read permission. Only sender, subject and date are requested.
import crypto from 'node:crypto';
import { getSetting, setSetting } from '../db.js';
import { encrypt, decrypt } from '../auth.js';
import { createTally, analyseSenders } from './email.js';

const TENANT = process.env.MS_TENANT || 'consumers'; // 'consumers' = personal accounts (Hotmail/Outlook.com/Live)
const AUTH = `https://login.microsoftonline.com/${TENANT}/oauth2/v2.0`;
const SCOPES = 'offline_access User.Read Mail.Read';
const pending = new Map(); // state -> { verifier, userId, created }

export function microsoftAvailable() { return !!process.env.MS_CLIENT_ID; }
export const redirectUri = (baseUrl) => `${baseUrl}/api/oauth/microsoft/callback`;

export function microsoftStatus() {
  const m = getSetting('microsoft', null);
  return m ? { email: m.email, connected: m.connected, lastScan: m.lastScan || null } : null;
}

export function startAuth(userId, baseUrl) {
  const state = crypto.randomBytes(24).toString('base64url');
  const verifier = crypto.randomBytes(48).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  pending.set(state, { verifier, userId, created: Date.now() });
  for (const [k, v] of pending) if (Date.now() - v.created > 15 * 60e3) pending.delete(k);
  const q = new URLSearchParams({
    client_id: process.env.MS_CLIENT_ID, response_type: 'code', redirect_uri: redirectUri(baseUrl), response_mode: 'query',
    scope: SCOPES, state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account',
  });
  return `${AUTH}/authorize?${q}`;
}

async function tokenRequest(params, baseUrl) {
  const body = new URLSearchParams({ client_id: process.env.MS_CLIENT_ID, scope: SCOPES, redirect_uri: redirectUri(baseUrl), ...params });
  if (process.env.MS_CLIENT_SECRET) body.set('client_secret', process.env.MS_CLIENT_SECRET);
  const res = await fetch(`${AUTH}/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error_description?.split('\r\n')[0] || data.error || 'Microsoft sign-in failed');
  return data;
}

export async function finishAuth(state, code, baseUrl) {
  const p = pending.get(state);
  pending.delete(state);
  if (!p) throw new Error('This sign-in link has expired. Please try again.');
  const tok = await tokenRequest({ grant_type: 'authorization_code', code, code_verifier: p.verifier }, baseUrl);
  const me = await graph('/me?$select=mail,userPrincipalName,displayName', tok.access_token);
  setSetting('microsoft', { email: me.mail || me.userPrincipalName || '', refresh: encrypt(tok.refresh_token), connected: new Date().toISOString() });
  return p.userId;
}

export function disconnect() { setSetting('microsoft', null); }

async function accessToken(baseUrl) {
  const m = getSetting('microsoft', null);
  if (!m?.refresh) throw new Error('No Microsoft account connected.');
  const tok = await tokenRequest({ grant_type: 'refresh_token', refresh_token: decrypt(m.refresh) }, baseUrl);
  if (tok.refresh_token) setSetting('microsoft', { ...m, refresh: encrypt(tok.refresh_token) }); // Microsoft rotates refresh tokens
  return tok.access_token;
}

async function graph(pathOrUrl, token) {
  const url = pathOrUrl.startsWith('https://') ? pathOrUrl : `https://graph.microsoft.com/v1.0${pathOrUrl}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 429 || res.status === 503) {
      await new Promise((r) => setTimeout(r, (Number(res.headers.get('retry-after')) || 5) * 1000));
      continue;
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `Microsoft Graph error ${res.status}`);
    return data;
  }
  throw new Error('Microsoft is rate-limiting requests; try again in a few minutes.');
}

export async function scanMicrosoft({ months = 24, limit = 10000 }, userId, baseUrl, onProgress = () => {}) {
  const token = await accessToken(baseUrl);
  const m = getSetting('microsoft', null);
  const since = new Date();
  since.setMonth(since.getMonth() - months);
  const tally = createTally(m?.email);
  const q = new URLSearchParams({
    $select: 'from,subject,receivedDateTime',
    $filter: `receivedDateTime ge ${since.toISOString()}`,
    $orderby: 'receivedDateTime desc',
    $top: '500',
  });
  let next = `/me/messages?${q}`;
  onProgress({ phase: 'fetching', scanned: 0 });
  while (next && tally.scanned < limit) {
    const page = await graph(next, token);
    for (const msg of page.value || []) tally.add(msg.from?.emailAddress?.address, msg.subject, msg.receivedDateTime);
    onProgress({ phase: 'fetching', scanned: tally.scanned });
    next = page['@odata.nextLink'] || null;
  }
  onProgress({ phase: 'analysing', scanned: tally.scanned });
  const result = await analyseSenders(tally, userId);
  setSetting('microsoft', { ...getSetting('microsoft', {}), lastScan: { at: new Date().toISOString(), ...result } });
  return result;
}
