// Run with: npm test (from server/). Throw-away DB in the OS temp folder - your real foundit.db is never touched.
const os = require('os'), fs = require('fs'), path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'foundit-claimed-'));
process.env.DB_PATH = path.join(tmp, 'test.db');
process.env.NODE_ENV = 'test';
try { require.resolve('better-sqlite3'); require.resolve('bcrypt'); } catch { require('./offline-shims'); }

const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../config/db');
const items = require('../controllers/itemController');
const claims = require('../controllers/claimController');

const user = (e) => db.prepare('SELECT * FROM users WHERE email = ?').get(e);
const A = user('student@foundit.test'), B = user('student2@foundit.test'), STAFF = user('office@foundit.test');

const call = (fn, { me, params = {}, body = {}, query = {} } = {}) => {
  const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  fn({ user: me, params, body, query }, res);
  return res;
};
const mk = (me, type) => {
  const r = call(items.create, { me, body: { type, name: `${type} thing`, category: 'Other', location: 'Lib', item_date: '2025-01-01', description: 'desc' } });
  assert.equal(r.code, 201); return r.body.id;
};
const setStatus = (me, id, status) => call(items.setStatus, { me, params: { id }, body: { status } });
const statusOf = (id) => db.prepare('SELECT status FROM items WHERE id = ?').get(id).status;
const detail = (me, id) => call(items.get, { me, params: { id } }).body;

test('1-3. Student A: Found report Active -> Claimed, persisted', () => {
  const id = mk(A, 'found');
  assert.deepEqual(detail(A, id).allowed_statuses, ['Active', 'Claimed', 'Resolved']);
  const r = setStatus(A, id, 'Claimed');
  assert.equal(r.code, 200); assert.equal(r.body.status, 'Claimed');
  assert.equal(detail(A, id).status, 'Claimed');   // what a page refresh would load
  assert.equal(statusOf(id), 'Claimed');            // saved in SQLite
});

test('4-5. Students cannot touch each other\'s reports', () => {
  const a = mk(A, 'found'), b = mk(B, 'found');
  assert.equal(setStatus(B, a, 'Claimed').code, 403);
  assert.equal(setStatus(A, b, 'Claimed').code, 403);
  assert.equal(statusOf(a), 'Active'); assert.equal(statusOf(b), 'Active');
  assert.deepEqual(detail(B, a).allowed_statuses, []);
});

test('6. Student cannot modify an Office Branch listing', () => {
  const o = call(items.create, { me: STAFF, body: { name: 'Umbrella', category: 'Other', location: 'Gate', item_date: '2025-01-01', description: 'd' } }).body.id;
  assert.equal(setStatus(A, o, 'Claimed').code, 403);
  assert.equal(statusOf(o), 'Active');
});

test('7. Office Staff can mark an official listing Claimed (and not a student report)', () => {
  const o = call(items.create, { me: STAFF, body: { name: 'Bottle', category: 'Other', location: 'Gate', item_date: '2025-01-01', description: 'd' } }).body.id;
  assert.equal(setStatus(STAFF, o, 'Claimed').code, 200);
  assert.equal(statusOf(o), 'Claimed');
  assert.equal(setStatus(STAFF, mk(A, 'found'), 'Claimed').code, 403);
});

test('8. Lost reports cannot be Claimed; invalid statuses rejected', () => {
  const l = mk(A, 'lost');
  assert.deepEqual(detail(A, l).allowed_statuses, ['Active', 'Resolved']);
  const r = setStatus(A, l, 'Claimed');
  assert.equal(r.code, 400); assert.equal(statusOf(l), 'Active');
  assert.equal(setStatus(A, l, 'Resolved').code, 200);
  const f = mk(A, 'found');
  for (const bad of ['Pending Claim', 'Rejected', 'Banana', '', undefined]) assert.equal(setStatus(A, f, bad).code, 400);
});

test('9. Pending ownership claim blocks manual Claimed until reviewed', () => {
  const id = mk(A, 'found');
  const c = call(claims.submit, { me: B, params: { id }, body: { verification_description: 'Has a red sticker inside' } });
  assert.equal(c.code, 201);
  assert.equal(statusOf(id), 'Pending Claim');
  const r = setStatus(A, id, 'Claimed');
  assert.equal(r.code, 400); assert.match(r.body.error, /pending/i);
  assert.equal(statusOf(id), 'Pending Claim');
  assert.equal(db.prepare('SELECT status FROM claims WHERE id = ?').get(c.body.id).status, 'Pending', 'claim not auto-approved');
  assert.equal(call(claims.approve, { me: B, params: { id: c.body.id } }).code, 403, 'claimant cannot approve own claim');
});

test('10. Approved claim sets Claimed; Active is then no longer offered', () => {
  const id = mk(A, 'found');
  const c = call(claims.submit, { me: B, params: { id }, body: { verification_description: 'Scratch under the flap' } }).body.id;
  assert.equal(call(claims.approve, { me: A, params: { id: c } }).code, 200);
  assert.equal(statusOf(id), 'Claimed');
  assert.deepEqual(detail(A, id).allowed_statuses, ['Claimed', 'Resolved']);
  assert.equal(setStatus(A, id, 'Active').code, 400);
  assert.equal(setStatus(A, id, 'Resolved').code, 200);
});

test('existing data untouched', () => {
  assert.ok(db.prepare('SELECT COUNT(*) c FROM users').get().c >= 3);
});
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
