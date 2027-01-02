// Stores the database in IndexedDB, encrypted with a key derived from her password
// (PBKDF2-SHA256 → AES-256-GCM). Without the password the data cannot be read.
const DB_NAME = 'name-change-hub', STORE = 'vault', KEY = 'db', ITERATIONS = 600000;
const enc = new TextEncoder();

function idb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function idbDo(mode, fn) {
  const d = await idb();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => { d.close(); resolve(req?.result); };
    t.onerror = () => { d.close(); reject(t.error); };
  });
}
const readRecord = () => idbDo('readonly', (s) => s.get(KEY));
const writeRecord = (rec) => idbDo('readwrite', (s) => s.put(rec, KEY));
export const clearVault = () => idbDo('readwrite', (s) => s.delete(KEY));

async function deriveKey(password, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

let current = null; // { key, salt, iterations } while unlocked

export async function hasVault() { return !!(await readRecord()); }

async function seal(bytes, c) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, c.key, bytes);
  return { v: 1, salt: c.salt, iterations: c.iterations, iv, data: new Uint8Array(data) };
}
async function open(rec, password) {
  const key = await deriveKey(password, rec.salt, rec.iterations);
  try {
    const bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: rec.iv }, key, rec.data));
    return { bytes, c: { key, salt: rec.salt, iterations: rec.iterations } };
  } catch { throw Object.assign(new Error('Password is incorrect.'), { status: 401 }); }
}

export async function createVault(password, bytes) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  current = { key: await deriveKey(password, salt, ITERATIONS), salt, iterations: ITERATIONS };
  await writeRecord(await seal(bytes, current));
}
export async function unlock(password) {
  const rec = await readRecord();
  if (!rec) throw new Error('Nothing saved on this device yet.');
  const { bytes, c } = await open(rec, password);
  current = c;
  return bytes;
}
export async function save(bytes) {
  if (!current) throw new Error('Locked.');
  await writeRecord(await seal(bytes, current));
}
export async function checkPassword(password) {
  const rec = await readRecord();
  await open(rec, password);
}
export async function rekey(newPassword, bytes) { await createVault(newPassword, bytes); }
export function lock() { current = null; }

// Backups are the same encrypted record, so they're unreadable without the password.
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
// Given bytes, backs those up instead of what's saved (same password).
export async function backupText(bytes = null) {
  const r = bytes ? await seal(bytes, current) : await readRecord();
  return JSON.stringify({ app: 'name-change-hub', v: r.v, salt: b64(r.salt), iterations: r.iterations, iv: b64(r.iv), data: b64(r.data) });
}
export async function restoreFromBackup(text, password) {
  let j;
  try { j = JSON.parse(text); } catch { throw new Error('That file is not a Name Change Hub backup.'); }
  if (j.app !== 'name-change-hub') throw new Error('That file is not a Name Change Hub backup.');
  const rec = { v: j.v, salt: unb64(j.salt), iterations: j.iterations, iv: unb64(j.iv), data: unb64(j.data) };
  const { bytes, c } = await open(rec, password);
  await writeRecord(rec);
  current = c;
  return bytes;
}
