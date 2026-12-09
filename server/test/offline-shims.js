// Only loaded when better-sqlite3 / bcrypt are NOT installed (e.g. a sandbox with no internet).
// Maps the small part of the better-sqlite3 API that FoundIt uses onto Node's built-in node:sqlite.
const Module = require('module');
const { DatabaseSync } = require('node:sqlite');

class Shim {
  constructor(file) { this.d = new DatabaseSync(file); }
  pragma(s) { this.d.exec(`PRAGMA ${s}`); }
  exec(sql) { this.d.exec(sql); }
  transaction(fn) {
    return (...a) => {
      this.d.exec('BEGIN');
      try { const r = fn(...a); this.d.exec('COMMIT'); return r; }
      catch (e) { this.d.exec('ROLLBACK'); throw e; }
    };
  }
  prepare(sql) {
    const st = this.d.prepare(sql);
    return {
      run: (...a) => st.run(...a),
      get: (...a) => st.get(...a),
      all: (...a) => st.all(...a),
    };
  }
}
const bcryptStub = { hashSync: (p) => 'hash:' + p, compareSync: (p, h) => h === 'hash:' + p };
const orig = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'better-sqlite3') return Shim;
  if (request === 'bcrypt') return bcryptStub;
  return orig.call(this, request, ...rest);
};
process.removeAllListeners('warning');
