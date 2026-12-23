// sql.js (SQLite compiled to WebAssembly) behind the same small API that node:sqlite offers,
// so src/tasks.js, src/discovery/*.js etc. run unchanged on the phone.
import { SCHEMA, bindHelpers, migrate } from '../src/schema.js';

let inner = null;
const bind = (params) => params.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'bigint' ? Number(v) : v));
const need = () => { if (!inner) throw Object.assign(new Error('Please sign in.'), { status: 401 }); return inner; };

export const db = {
  exec(sql) { need().exec(sql); },
  prepare(sql) {
    return {
      run(...p) {
        const d = need();
        d.run(sql, bind(p));
        return { changes: d.getRowsModified(), lastInsertRowid: d.exec('SELECT last_insert_rowid()')[0].values[0][0] };
      },
      get(...p) {
        const st = need().prepare(sql);
        try { st.bind(bind(p)); return st.step() ? st.getAsObject() : undefined; } finally { st.free(); }
      },
      all(...p) {
        const st = need().prepare(sql);
        const out = [];
        try { st.bind(bind(p)); while (st.step()) out.push(st.getAsObject()); } finally { st.free(); }
        return out;
      },
    };
  },
};

export const { getSetting, setSetting, logEvent, tx } = bindHelpers(db);

export function openDb(SQL, bytes) {
  inner = bytes ? new SQL.Database(bytes) : new SQL.Database();
  inner.exec('PRAGMA foreign_keys = ON;');
  inner.exec(SCHEMA);
  migrate(db);
}
export function exportDb() {
  const bytes = inner.export();
  inner.exec('PRAGMA foreign_keys = ON;'); // export() resets connection pragmas
  return bytes;
}
export function closeDb() { if (inner) inner.close(); inner = null; }
export const isOpen = () => !!inner;
