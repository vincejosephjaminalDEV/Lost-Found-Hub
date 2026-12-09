const Database = require('better-sqlite3');
const bcrypt = require('bcrypt');
const fs = require('fs');
const path = require('path');

const dbFile = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(__dirname, '..', 'database', 'foundit.db');
fs.mkdirSync(path.dirname(dbFile), { recursive: true });

const db = new Database(dbFile);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
// CREATE TABLE IF NOT EXISTS -> the database is created once and reused on every restart.
db.exec(fs.readFileSync(path.join(__dirname, '..', 'database', 'schema.sql'), 'utf8'));

// Safe, additive migrations for databases created before image attachments existed.
// Only ADD COLUMN / CREATE INDEX IF NOT EXISTS - existing rows are never touched or dropped.
function migrate() {
  const cols = db.prepare('PRAGMA table_info(messages)').all().map((c) => c.name);
  if (!cols.includes('image_path')) db.exec('ALTER TABLE messages ADD COLUMN image_path TEXT');
  if (!cols.includes('updated_at')) db.exec('ALTER TABLE messages ADD COLUMN updated_at TEXT');
  // Pagination reads "newest N messages of one conversation", so index (conversation_id, id).
  db.exec('CREATE INDEX IF NOT EXISTS idx_messages_conv_id ON messages(conversation_id, id)');
  // Additive posting-permission and admin fields. Existing students retain their current posting access.
  const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!userCols.includes('is_admin')) db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0');
  if (!userCols.includes('can_post')) db.exec('ALTER TABLE users ADD COLUMN can_post INTEGER NOT NULL DEFAULT 1');
  // Additive per-listing moderation fields. Existing listings remain approved; new student posts are pending.
  const itemCols = db.prepare('PRAGMA table_info(items)').all().map((c) => c.name);
  if (!itemCols.includes('moderation_status')) db.exec("ALTER TABLE items ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'Approved'");
  if (!itemCols.includes('moderation_note')) db.exec('ALTER TABLE items ADD COLUMN moderation_note TEXT');
  if (!itemCols.includes('moderated_by')) db.exec('ALTER TABLE items ADD COLUMN moderated_by INTEGER REFERENCES users(id) ON DELETE SET NULL');
  if (!itemCols.includes('moderated_at')) db.exec('ALTER TABLE items ADD COLUMN moderated_at TEXT');
  db.exec('CREATE INDEX IF NOT EXISTS idx_items_moderation ON items(source, moderation_status, created_at)');
  // Additive image-analysis table for existing installations.
  db.exec(`CREATE TABLE IF NOT EXISTS item_image_embeddings (
    item_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
    model_id TEXT NOT NULL, embedding_json TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready','failed')),
    error_message TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS idx_item_image_embeddings_status ON item_image_embeddings(status)');
}
migrate();

function seed() {
  const exists = db.prepare('SELECT id FROM users WHERE email = ?');
  const add = db.prepare(
    `INSERT INTO users (full_name,email,password_hash,role,student_id,course,year_level,is_admin,can_post) VALUES (?,?,?,?,?,?,?,?,?)`
  );
  const demo = [
    ['Alex Reyes', 'student@foundit.test', 'student123', 'student', '2024-0001', 'BS Information Technology', '1st Year', 0, 1],
    ['Jamie Cruz', 'student2@foundit.test', 'student123', 'student', '2024-0002', 'BS Computer Science', '2nd Year', 0, 1],
    ['Lost & Found Office', 'office@foundit.test', 'office123', 'office', null, null, null, 0, 1],
    ['FoundIt Administrator', 'admin@foundit.test', 'admin123', 'office', null, null, null, 1, 1],
  ];
  for (const [name, email, pw, role, sid, course, year, isAdmin = 0, canPost = 0] of demo) {
    if (!exists.get(email)) add.run(name, email, bcrypt.hashSync(pw, 10), role, sid, course, year, isAdmin, canPost);
  }

  // Sample listings only on a brand-new database
  if (db.prepare('SELECT COUNT(*) c FROM items').get().c === 0) {
    const id = (e) => exists.get(e).id;
    const today = new Date().toISOString().slice(0, 10);
    const ins = db.prepare(
      `INSERT INTO items (user_id,name,category,description,type,source,location,item_date) VALUES (?,?,?,?,?,?,?,?)`
    );
    ins.run(id('student@foundit.test'), 'Black Wireless Headphones', 'Electronics', 'Black over-ear headphones in a gray pouch. Lost after my afternoon class.', 'lost', 'community', 'Room 204, Main Building', today);
    ins.run(id('student2@foundit.test'), 'Blue Backpack', 'Bags', 'Navy blue backpack with two front pockets. Found on a bench near the library.', 'found', 'community', 'Library entrance', today);
    ins.run(id('office@foundit.test'), 'Silver Water Bottle', 'Accessories', 'Silver stainless water bottle surrendered by the guard on duty.', 'found', 'office', 'Main Gate Guard House', today);
  }
}
seed();

module.exports = db;
