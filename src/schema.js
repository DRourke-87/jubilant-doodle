// Database schema and helpers shared by the server (node:sqlite) and the on-device app (sql.js).
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  pw_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY,
  template_key TEXT UNIQUE,
  title TEXT NOT NULL,
  org TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT 'other',
  priority TEXT NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'todo',
  url TEXT DEFAULT '',
  how TEXT DEFAULT '',
  docs TEXT DEFAULT '',
  cost TEXT DEFAULT '',
  after TEXT DEFAULT '[]',
  optional INTEGER DEFAULT 0,
  notes TEXT DEFAULT '',
  contact TEXT DEFAULT '',
  reference TEXT DEFAULT '',
  domain TEXT DEFAULT '',
  source TEXT NOT NULL DEFAULT 'template',
  source_detail TEXT DEFAULT '',
  follow_up TEXT,
  submitted_at TEXT,
  completed_at TEXT,
  skip_reason TEXT DEFAULT '',
  flag TEXT DEFAULT '',
  edited TEXT DEFAULT '',
  sort INTEGER DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS task_events (
  id INTEGER PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id INTEGER,
  type TEXT NOT NULL,
  text TEXT DEFAULT '',
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS suggestions (
  id INTEGER PRIMARY KEY,
  dedupe_key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'other',
  priority TEXT NOT NULL DEFAULT 'medium',
  source TEXT NOT NULL,
  evidence TEXT DEFAULT '',
  domain TEXT DEFAULT '',
  confidence REAL DEFAULT 0.5,
  status TEXT NOT NULL DEFAULT 'pending',
  task_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

/** Bring an older database up to the current schema. */
export function migrate(db) {
  const cols = db.prepare('PRAGMA table_info(tasks)').all().map((c) => c.name);
  // Which built-in fields (title, org, url, how, docs) she changed herself, so list updates leave them alone.
  if (!cols.includes('edited')) db.exec("ALTER TABLE tasks ADD COLUMN edited TEXT DEFAULT ''");
}

export function bindHelpers(db) {
  function getSetting(key, fallback = null) {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    if (!row) return fallback;
    try { return JSON.parse(row.value); } catch { return fallback; }
  }

  function setSetting(key, value) {
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(key, JSON.stringify(value));
  }

  function logEvent(taskId, userId, type, text = '') {
    db.prepare('INSERT INTO task_events (task_id, user_id, type, text) VALUES (?, ?, ?, ?)').run(taskId, userId ?? null, type, text);
  }

  function tx(fn) {
    db.exec('BEGIN');
    try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  return { getSetting, setSetting, logEvent, tx };
}
