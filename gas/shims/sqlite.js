'use strict';
// node:sqlite DatabaseSync API on top of sql.js (SQLite compiled to JS), for Apps Script.
// The database lives in memory for one request; gas/platform-gas.js loads it from Drive and saves it back.
function wrap(SQL, bytes) {
  const db = bytes ? new SQL.Database(bytes) : new SQL.Database();
  const norm = (args) => args.map(v => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
  function bindArgs(stmt, args) {
    if (args.length === 1 && args[0] && typeof args[0] === 'object' && !Array.isArray(args[0]) && !(args[0] instanceof Uint8Array)) {
      const o = {}; for (const [k, v] of Object.entries(args[0])) o[/^[:@$]/.test(k) ? k : ':' + k] = v === undefined ? null : v; stmt.bind(o);
    } else if (args.length) stmt.bind(norm(args));
  }
  const self = {
    _sql: db,
    changesTotal: 0,
    exec(sql) { db.exec(sql); self.changesTotal += db.getRowsModified() || 0; },
    prepare(sql) {
      return {
        get(...args) { const st = db.prepare(sql); try { bindArgs(st, args); return st.step() ? st.getAsObject() : undefined; } finally { st.free(); } },
        all(...args) { const st = db.prepare(sql); const rows = []; try { bindArgs(st, args); while (st.step()) rows.push(st.getAsObject()); return rows; } finally { st.free(); } },
        run(...args) {
          const st = db.prepare(sql);
          try { bindArgs(st, args); st.step(); } finally { st.free(); }
          const changes = db.getRowsModified(); self.changesTotal += changes;
          const id = db.exec('SELECT last_insert_rowid()')[0];
          return { changes, lastInsertRowid: id ? id.values[0][0] : 0 };
        },
      };
    },
    export() { return db.export(); },
    close() { db.close(); },
  };
  return self;
}
module.exports = { wrap };
