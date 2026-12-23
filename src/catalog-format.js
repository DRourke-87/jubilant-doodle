// The central checklist file: signature check and strict validation. No database access here,
// so the publish script, the server and the phone app all share it.
//
// catalog/catalog.json = { "format": 1, "payload": "<JSON text>", "signature": "<base64 ECDSA P-256 / SHA-256, r||s>" }
// payload = { version, published, templates: { UK: [...], US: [...] }, directory: [[name, category, priority, domains, merchants]], links: { name: [url, tip] } }
import { CATEGORIES, PRIORITIES } from './catalog.js';

/** Where the app looks for updates. Android (MainActivity.java) and iOS (WebViewController.swift) hard-code the same address. */
export const CATALOG_URL = 'https://raw.githubusercontent.com/DRourke-87/jubilant-doodle/HEAD/catalog/catalog.json';

/** Only lists signed with the matching private key (kept off GitHub) are accepted. */
export const CATALOG_PUBLIC_KEY = { kty: 'EC', crv: 'P-256', x: 'Be6PMZgrqsbX5HNGDYthABa8qQVqw_AHiIW0nc1fHIo', y: 'xsx_1AVIt6-VNPt0HEjdsy5N3y7YUdvvc5jQU4ZQT7M' };

const MAX_BYTES = 2 * 1024 * 1024;
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function verifyCatalog(text, publicKey = CATALOG_PUBLIC_KEY) {
  if (typeof text !== 'string' || text.length > MAX_BYTES) throw new Error('The update file is missing or too large.');
  let env;
  try { env = JSON.parse(text); } catch { throw new Error('The update file is not valid.'); }
  if (env?.format !== 1 || typeof env.payload !== 'string' || typeof env.signature !== 'string') throw new Error('The update file is not in a format this app understands.');
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('This device cannot check the update\'s signature.');
  const key = await subtle.importKey('jwk', { ...publicKey, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  let ok = false;
  try { ok = await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, fromB64(env.signature), new TextEncoder().encode(env.payload)); } catch { ok = false; }
  if (!ok) throw new Error('The update file\'s signature is not valid, so it was ignored.');
  return validateCatalog(JSON.parse(env.payload));
}

// ---------- validation: everything is checked and copied, nothing passes through unseen ----------
const str = (v, max, field) => {
  if (v == null) return '';
  if (typeof v !== 'string' || v.length > max) throw new Error(`Bad ${field}`);
  return v;
};
const link = (v, field) => {
  const s = str(v, 1000, field);
  if (s && !/^https:\/\/[^\s"'<>]+$/i.test(s)) throw new Error(`${field} must be an https:// link`);
  return s;
};
const key = (v) => { if (typeof v !== 'string' || !/^[a-z0-9-]{1,60}$/.test(v)) throw new Error('Bad task key'); return v; };
const list = (v, max, field) => { if (!Array.isArray(v) || v.length > max) throw new Error(`Bad ${field}`); return v; };
const enumOf = (v, allowed, field) => { if (!allowed.includes(v)) throw new Error(`Bad ${field}: ${v}`); return v; };

function template(t) {
  if (!t || typeof t !== 'object') throw new Error('Bad task');
  const out = {
    key: key(t.key), title: str(t.title, 200, 'title'), org: str(t.org, 200, 'org'),
    category: enumOf(t.category, Object.keys(CATEGORIES), 'category'), priority: enumOf(t.priority, PRIORITIES, 'priority'),
    url: link(t.url, 'url'), how: str(t.how, 4000, 'how'), docs: str(t.docs, 1000, 'docs'), cost: str(t.cost, 500, 'cost'),
  };
  if (!out.title) throw new Error('A task has no title');
  if (t.after != null) out.after = list(t.after, 20, 'after').map(key);
  if (t.optional) out.optional = true;
  return out;
}

export function validateCatalog(data) {
  if (!data || typeof data !== 'object') throw new Error('Bad catalog');
  if (!Number.isSafeInteger(data.version) || data.version < 1) throw new Error('Bad version');
  const templates = {};
  for (const c of ['UK', 'US']) {
    templates[c] = list(data.templates?.[c], 500, `${c} checklist`).map(template);
    if (!templates[c].length) throw new Error(`The ${c} checklist is empty`);
    if (new Set(templates[c].map((t) => t.key)).size !== templates[c].length) throw new Error(`Duplicate task key in ${c}`);
  }
  const directory = list(data.directory, 5000, 'directory').map((row) => {
    const [name, category, priority, domains, merchants] = list(row, 5, 'directory row');
    if (!str(name, 200, 'name')) throw new Error('Directory entry without a name');
    return [name, enumOf(category, Object.keys(CATEGORIES), 'category'), enumOf(priority, PRIORITIES, 'priority'),
      list(domains, 50, 'domains').map((d) => { if (!/^[a-z0-9.-]{1,100}$/.test(d)) throw new Error(`Bad domain ${d}`); return d; }),
      list(merchants, 50, 'merchants').map((m) => str(m, 100, 'merchant'))];
  });
  const links = {};
  if (!data.links || typeof data.links !== 'object' || Array.isArray(data.links)) throw new Error('Bad links');
  for (const [name, pair] of Object.entries(data.links)) {
    const [url, tip] = list(pair, 2, 'link');
    links[str(name, 200, 'name')] = [link(url, `link for ${name}`), str(tip, 4000, 'tip')];
  }
  return { version: data.version, published: str(data.published, 40, 'published'), templates, directory, links };
}
