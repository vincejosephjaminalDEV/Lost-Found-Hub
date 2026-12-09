const db = require('../config/db');

const publicUser = (u) => {
  if (!u) return null;
  const { password_hash, ...rest } = u;
  return rest;
};

function requireAuth(req, res, next) {
  const id = req.session && req.session.userId;
  if (!id) return res.status(401).json({ error: 'Please log in to continue.' });
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!user) return res.status(401).json({ error: 'Session expired. Please log in again.' });
  // Safety net for two accounts sharing one browser (same cookie jar): the client says which
  // account it THINKS it is. This is only ever used to REJECT a request - it never decides who
  // the sender is (that always comes from the session above).
  const claimed = req.get('x-foundit-user');
  if (claimed && claimed !== String(user.id)) {
    return res.status(409).json({ code: 'SESSION_MISMATCH', error: 'Your login changed in another tab. Reloading your account...' });
  }
  req.user = user;
  next();
}

const requireRole = (role) => (req, res, next) => {
  const allowed = role === 'admin' ? req.user.is_admin === 1 : req.user.role === role && req.user.is_admin !== 1;
  return allowed ? next() : res.status(403).json({ error: 'You do not have permission to do that.' });
};

module.exports = { requireAuth, requireRole, publicUser };
