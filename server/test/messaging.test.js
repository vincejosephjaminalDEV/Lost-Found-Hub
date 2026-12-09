// Run with:  npm test      (from the server/ folder)
// Uses a throw-away database in the OS temp folder - your real foundit.db is never touched.
const os = require('os'), fs = require('fs'), path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'foundit-test-'));
process.env.DB_PATH = path.join(tmp, 'test.db');
process.env.NODE_ENV = 'test';
try { require.resolve('better-sqlite3'); require.resolve('bcrypt'); } catch { require('./offline-shims'); }

const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../config/db');
const msgs = require('../controllers/messageController');
const items = require('../controllers/itemController');
const { requireAuth } = require('../middleware/auth');
const { detectImage } = require('../utils/imageType');
const { MESSAGE_DIR } = require('../utils/helpers');

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 2)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 0, 0, 0]), Buffer.from('WEBP'), Buffer.alloc(100, 3)]);
const EXE = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(300, 4)]);   // a Windows program renamed to .jpg

const user = (email) => db.prepare('SELECT * FROM users WHERE email = ?').get(email);
const A = user('student@foundit.test'), B = user('student2@foundit.test');
const C = db.prepare(`INSERT INTO users (full_name,email,password_hash,role,student_id) VALUES ('Casey Outsider','c@x.test','x','student','9')`).run();
const outsider = db.prepare('SELECT * FROM users WHERE id = ?').get(C.lastInsertRowid);

const call = (fn, { me, params = {}, body = {}, query = {}, file } = {}) => {
  const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  fn({ user: me, params, body, query, file }, res);
  return res;
};
const upload = (buf, name = 'p.jpg', mimetype = 'image/jpeg') => ({ buffer: buf, size: buf.length, originalname: name, mimetype });
const itemOfB = db.prepare(`SELECT id FROM items WHERE user_id = ? AND source = 'community'`).get(B.id).id;
const convId = call(msgs.start, { me: A, body: { item_id: itemOfB } }).body.id;
const send = (me, body, file, id = convId) => call(msgs.send, { me, params: { id }, body, file });
const fileOnDisk = (p) => fs.existsSync(path.join(MESSAGE_DIR, path.basename(p)));

test('magic-byte detection', () => {
  assert.equal(detectImage(JPG).ext, '.jpg');
  assert.equal(detectImage(PNG).ext, '.png');
  assert.equal(detectImage(WEBP).ext, '.webp');
  assert.equal(detectImage(EXE), null);
  assert.equal(detectImage(Buffer.from('<svg onload=alert(1)>............')), null);
});

test('text messages: A -> B, B replies, correct sender names', () => {
  assert.equal(send(A, { message: 'Hi, is this your bag?' }).code, 201);
  const seenByB = call(msgs.messages, { me: B, params: { id: convId } }).body;
  assert.equal(seenByB.messages.length, 1);
  assert.equal(seenByB.messages[0].sender_name, A.full_name);
  assert.equal(seenByB.messages[0].sender_id, A.id);
  assert.equal(call(msgs.list, { me: B }).body.conversations[0].unread, 0, 'opening the chat marks it read');
  assert.equal(send(B, { message: 'Yes it is!' }).code, 201);
  const seenByA = call(msgs.messages, { me: A, params: { id: convId } }).body.messages;
  assert.deepEqual(seenByA.map((m) => m.sender_name), [A.full_name, B.full_name]);
});

test('sender is taken from the session, never from the request body', () => {
  const r = send(A, { message: 'spoof attempt', sender_id: B.id, user_id: B.id });
  assert.equal(r.body.message.sender_id, A.id);
  assert.equal(r.body.message.sender_name, A.full_name);
});

test('outsiders cannot read, send, edit or delete in a conversation', () => {
  assert.equal(call(msgs.messages, { me: outsider, params: { id: convId } }).code, 404);
  assert.equal(send(outsider, { message: 'hello' }).code, 404);
  const m = send(A, { message: 'private' }).body.id;
  assert.equal(call(msgs.edit, { me: outsider, params: { id: convId, messageId: m }, body: { message: 'x' } }).code, 404);
  assert.equal(call(msgs.remove, { me: outsider, params: { id: convId, messageId: m } }).code, 404);
});

test('image uploads: jpg, png, webp, caption, image-only', () => {
  for (const [buf, ext, name, mime] of [[JPG, '.jpg', 'a.jpg', 'image/jpeg'], [PNG, '.png', 'b.png', 'image/png'], [WEBP, '.webp', 'c.webp', 'image/webp']]) {
    const r = send(A, {}, upload(buf, name, mime));
    assert.equal(r.code, 201, JSON.stringify(r.body));
    assert.match(r.body.message.image_path, new RegExp(`^/uploads/messages/[0-9a-f]{32}\\${ext}$`));
    assert.equal(r.body.message.message, '');
    assert.ok(fileOnDisk(r.body.message.image_path));
    assert.ok(fs.readFileSync(path.join(MESSAGE_DIR, path.basename(r.body.message.image_path))).equals(buf));
  }
  const cap = send(B, { message: 'here it is' }, upload(JPG));
  assert.equal(cap.body.message.message, 'here it is');
  assert.ok(cap.body.message.image_path);
  assert.equal(call(msgs.list, { me: A }).body.conversations[0].last_message, 'here it is');
});

test('unique filenames', () => {
  const a = send(A, {}, upload(JPG)).body.message.image_path, b = send(A, {}, upload(JPG)).body.message.image_path;
  assert.notEqual(a, b);
});

test('rejections leave no broken message and no stray file', () => {
  const before = db.prepare('SELECT COUNT(*) c FROM messages').get().c;
  const filesBefore = fs.readdirSync(MESSAGE_DIR).length;
  assert.equal(send(A, {}, upload(EXE, 'virus.jpg')).code, 400, 'executable disguised as .jpg');
  assert.equal(send(A, {}, upload(Buffer.alloc(0))).code, 400, 'empty file');
  assert.equal(send(A, {}, upload(Buffer.alloc(5 * 1024 * 1024 + 1, 0xff))).code, 400, 'over 5MB');
  assert.equal(send(A, { message: '   ' }).code, 400, 'blank text, no image');
  assert.equal(send(A, {}).code, 400, 'nothing at all');
  assert.equal(send(A, { message: 'x'.repeat(1001) }).code, 400, 'too long');
  assert.equal(db.prepare('SELECT COUNT(*) c FROM messages').get().c, before);
  assert.equal(fs.readdirSync(MESSAGE_DIR).length, filesBefore);
});

test('edit: own text only, image kept, others blocked', () => {
  const m = send(A, { message: 'original' }, upload(PNG, 'k.png', 'image/png')).body.message;
  const e = call(msgs.edit, { me: A, params: { id: convId, messageId: m.id }, body: { message: 'changed' } });
  assert.equal(e.code, 200);
  assert.equal(e.body.message.message, 'changed');
  assert.equal(e.body.message.image_path, m.image_path, 'image survives an edit');
  assert.ok(e.body.message.updated_at);
  assert.ok(fileOnDisk(m.image_path));
  assert.equal(call(msgs.edit, { me: B, params: { id: convId, messageId: m.id }, body: { message: 'hacked' } }).code, 403);
  assert.equal(db.prepare('SELECT message FROM messages WHERE id = ?').get(m.id).message, 'changed');
  assert.equal(call(msgs.edit, { me: A, params: { id: convId, messageId: m.id }, body: { message: '' } }).code, 200, 'clearing a caption is fine when an image remains');
  const imgOnly = send(A, {}, upload(JPG)).body.message;
  assert.equal(call(msgs.edit, { me: A, params: { id: convId, messageId: imgOnly.id }, body: { message: 'x' } }).code, 400);
  const plain = send(A, { message: 'text only' }).body.message;
  assert.equal(call(msgs.edit, { me: A, params: { id: convId, messageId: plain.id }, body: { message: '  ' } }).code, 400);
});

test('delete: own only, image file removed, others blocked', async () => {
  const m = send(A, { message: 'bye' }, upload(JPG)).body.message;
  assert.equal(call(msgs.remove, { me: B, params: { id: convId, messageId: m.id } }).code, 403);
  assert.ok(db.prepare('SELECT 1 FROM messages WHERE id = ?').get(m.id));
  assert.equal(call(msgs.remove, { me: A, params: { id: convId, messageId: m.id } }).code, 200);
  assert.equal(db.prepare('SELECT 1 FROM messages WHERE id = ?').get(m.id), undefined);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(fileOnDisk(m.image_path), false);
  assert.equal(call(msgs.remove, { me: A, params: { id: convId, messageId: m.id } }).code, 404);
});

test('150 messages: pagination reaches everything, no duplicates, correct order', () => {
  const itemOfA = db.prepare(`SELECT id FROM items WHERE user_id = ? AND source = 'community'`).get(A.id).id;
  const c2 = call(msgs.start, { me: B, body: { item_id: itemOfA } }).body.id;
  assert.notEqual(c2, convId);
  for (let i = 1; i <= 150; i++) assert.equal(send(i % 2 ? A : B, { message: `bulk ${i}` }, undefined, c2).code, 201);
  let page = call(msgs.messages, { me: A, params: { id: c2 }, query: { limit: '30' } }).body;
  assert.equal(page.messages.length, 30);
  assert.equal(page.messages.at(-1).message, 'bulk 150', 'newest message is in the first page');
  assert.equal(page.has_more, true);
  const all = [...page.messages];
  while (page.has_more) {
    page = call(msgs.messages, { me: A, params: { id: c2 }, query: { limit: '30', before: String(page.messages[0].id) } }).body;
    all.unshift(...page.messages);
  }
  assert.equal(all.length, 150);
  assert.equal(new Set(all.map((m) => m.id)).size, 150, 'no duplicates');
  assert.deepEqual(all.map((m) => m.message), Array.from({ length: 150 }, (_, i) => `bulk ${i + 1}`));
  assert.ok(all.every((m, i) => m.sender_id === (i % 2 === 0 ? A.id : B.id)), 'every bubble has the right sender');
  assert.equal(call(msgs.messages, { me: A, params: { id: c2 }, query: { limit: '100000' } }).body.messages.length, 100, 'limit is capped');
});

test('switching conversations never mixes messages', () => {
  const m1 = call(msgs.messages, { me: A, params: { id: convId } }).body.messages;
  const itemOfA = db.prepare(`SELECT id FROM items WHERE user_id = ? AND source = 'community'`).get(A.id).id;
  const c2 = call(msgs.start, { me: B, body: { item_id: itemOfA } }).body.id;
  const m2 = call(msgs.messages, { me: A, params: { id: c2 } }).body.messages;
  assert.ok(m1.every((m) => m.conversation_id === convId));
  assert.ok(m2.every((m) => m.conversation_id === c2));
  assert.equal(m1.filter((m) => m2.some((x) => x.id === m.id)).length, 0);
});

test('session-mismatch guard (two accounts, one browser)', () => {
  const run = (header, uid) => {
    const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
    let passed = false;
    requireAuth({ session: { userId: uid }, get: (h) => (h === 'x-foundit-user' ? header : undefined) }, res, () => { passed = true; });
    return { res, passed };
  };
  assert.equal(run(String(A.id), A.id).passed, true);
  assert.equal(run(undefined, A.id).passed, true);
  const bad = run(String(A.id), B.id);          // tab thinks "A", cookie now says "B"
  assert.equal(bad.passed, false);
  assert.equal(bad.res.code, 409);
  assert.equal(bad.res.body.code, 'SESSION_MISMATCH');
});

test('deleting an item removes its chat images from disk', async () => {
  const it = db.prepare(`INSERT INTO items (user_id,name,category,description,type,source,location,item_date) VALUES (?,?,?,?,?,?,?,?)`)
    .run(B.id, 'Temp item', 'Other', 'd', 'lost', 'community', 'x', '2026-01-01').lastInsertRowid;
  const cid = call(msgs.start, { me: A, body: { item_id: it } }).body.id;
  const img = send(A, {}, upload(PNG), cid).body.message.image_path;
  assert.ok(fileOnDisk(img));
  assert.equal(call(items.remove, { me: B, params: { id: it } }).code, 200);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(fileOnDisk(img), false);
});

test('all uploaded files are on disk and referenced by SQLite (survive a restart)', () => {
  const rows = db.prepare('SELECT image_path FROM messages WHERE image_path IS NOT NULL').all();
  assert.ok(rows.length > 0);
  rows.forEach((r) => assert.ok(fileOnDisk(r.image_path), r.image_path));
});

test.after(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.readdirSync(MESSAGE_DIR).filter((f) => /^[0-9a-f]{32}\./.test(f)).forEach((f) => fs.unlinkSync(path.join(MESSAGE_DIR, f)));
});
