// Small SQLite-backed session store so logins survive server restarts.
module.exports = function createStore(session, db) {
  const DAY = 24 * 60 * 60 * 1000;
  class SQLiteStore extends session.Store {
    get(sid, cb) {
      try {
        const row = db.prepare('SELECT sess FROM sessions WHERE sid = ? AND expires > ?').get(sid, Date.now());
        cb(null, row ? JSON.parse(row.sess) : null);
      } catch (e) { cb(e); }
    }
    set(sid, sess, cb) {
      try {
        const exp = sess.cookie && sess.cookie.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + DAY;
        db.prepare(`INSERT INTO sessions (sid,sess,expires) VALUES (?,?,?)
          ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires = excluded.expires`).run(sid, JSON.stringify(sess), exp);
        cb && cb(null);
      } catch (e) { cb && cb(e); }
    }
    touch(sid, sess, cb) { this.set(sid, sess, cb); }
    destroy(sid, cb) {
      try { db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid); cb && cb(null); } catch (e) { cb && cb(e); }
    }
  }
  db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
  return new SQLiteStore();
};
