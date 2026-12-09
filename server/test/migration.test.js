// Proves the schema migration keeps existing data. Builds a database with the OLD messages table,
// then boots config/db.js against it.  Run with: npm test
const os = require('os'), fs = require('fs'), path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'foundit-mig-'));
process.env.DB_PATH = path.join(tmp, 'old.db');
try { require.resolve('better-sqlite3'); require.resolve('bcrypt'); } catch { require('./offline-shims'); }

test('old database keeps every row and gains the new columns', () => {
  // 1. create the OLD schema (no image_path / updated_at) and some real-looking data
  const Database = require('better-sqlite3');
  const old = new Database(process.env.DB_PATH);
  const schema = fs.readFileSync(path.join(__dirname, '..', 'database', 'schema.sql'), 'utf8')
    .replace(/,\s*image_path TEXT[^\n]*\n\s*updated_at TEXT[^\n]*\n/, '\n')
    .replace("read_at TEXT\n", "read_at TEXT\n");
  old.exec(schema.replace(/read_at TEXT,\s*\n\s*\)/, 'read_at TEXT\n)'));
  old.exec(`DROP TABLE messages; CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id INTEGER NOT NULL, sender_id INTEGER NOT NULL, message TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), read_at TEXT);`);
  old.exec(`INSERT INTO users (full_name,email,password_hash,role) VALUES ('Old A','oa@x','x','student'),('Old B','ob@x','x','student');
            INSERT INTO items (user_id,name,category,description,type,source,location,item_date) VALUES (1,'Old item','Other','d','lost','community','l','2025-01-01');
            INSERT INTO conversations (item_id,user_a,user_b) VALUES (1,1,2);
            INSERT INTO messages (conversation_id,sender_id,message) VALUES (1,1,'old message one'),(1,2,'old message two');`);
  assert.equal(old.prepare('PRAGMA table_info(messages)').all().some((c) => c.name === 'image_path'), false, 'precondition: old schema');

  // 2. boot the app's db module against it (runs schema.sql + migrate())
  const db = require('../config/db');
  const cols = db.prepare('PRAGMA table_info(messages)').all().map((c) => c.name);
  assert.ok(cols.includes('image_path') && cols.includes('updated_at'));
  const rows = db.prepare('SELECT message, image_path, updated_at FROM messages ORDER BY id').all();
  assert.deepEqual(rows.map((r) => r.message), ['old message one', 'old message two']);
  assert.ok(rows.every((r) => r.image_path == null && r.updated_at == null));
  assert.equal(db.prepare("SELECT COUNT(*) c FROM users WHERE email IN ('oa@x','ob@x')").get().c, 2, 'existing users untouched');
  assert.equal(db.prepare("SELECT COUNT(*) c FROM conversations").get().c, 1, 'existing conversations untouched');
});
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
