// Keeps the checklist's links and tips current from the central, signed list (catalog/catalog.json).
// Only a download happens: nothing about the user or their checklist is sent anywhere.
import { getSetting, setSetting } from './db.js';
import { useCatalog } from './catalog.js';
import { CATALOG_VERSION } from './catalog-version.js';
import { verifyCatalog, validateCatalog, CATALOG_URL } from './catalog-format.js';
import { syncCatalogToTasks } from './tasks.js';

const DAY = 24 * 3600e3;
let active = { version: CATALOG_VERSION, published: '' };

// Versions are UTC date-times (YYYYMMDDHHmm), so the built-in list's date can be read from its version.
const versionDate = (v) => (/^\d{12}$/.test(String(v)) ? `${String(v).replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/, '$1-$2-$3T$4:$5')}:00Z` : null);

export const catalogInfo = () => ({
  enabled: getSetting('catalogUpdates', true),
  version: active.version,
  published: active.published || versionDate(active.version),
  lastCheck: getSetting('catalogLastCheck', null),
  builtIn: CATALOG_VERSION,
});

/** At start / unlock: use the newest list we already have, then bring the checklist in line with it. */
export function activateCatalog(country) {
  const saved = getSetting('catalogUpdate', null);
  if (saved && saved.version > active.version) {
    try { const data = validateCatalog(saved); useCatalog(data); active = data; } catch { setSetting('catalogUpdate', null); }
  }
  syncCatalogToTasks(country);
}

/**
 * Download and check the central list. fetchText(url) returns the file's text (native on the phone, fetch() on the server).
 * Returns { updated, version, error? }.
 */
export async function checkForUpdate(fetchText, country) {
  const at = new Date().toISOString();
  try {
    const data = await verifyCatalog(await fetchText(CATALOG_URL));
    setSetting('catalogLastCheck', { at, ok: true });
    if (data.version <= active.version) return { updated: false, version: active.version };
    setSetting('catalogUpdate', data);
    useCatalog(data);
    active = data;
    const added = syncCatalogToTasks(country);
    return { updated: true, version: data.version, newItems: added };
  } catch (e) {
    setSetting('catalogLastCheck', { at, ok: false, error: String(e.message || e).slice(0, 300) });
    return { updated: false, version: active.version, error: e.message };
  }
}

/** Automatic checks: at most once a day, and only if the switch is on. */
export function checkDue() {
  if (!getSetting('catalogUpdates', true)) return false;
  const last = getSetting('catalogLastCheck', null);
  return !last || Date.now() - Date.parse(last.at) > DAY;
}
