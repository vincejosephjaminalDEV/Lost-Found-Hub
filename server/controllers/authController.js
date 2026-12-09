const bcrypt = require('bcrypt');
const db = require('../config/db');
const { publicUser } = require('../middleware/auth');
const { clean } = require('../utils/helpers');

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const getUser = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);

function startSession(req, res, userId, status = 200) {
  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: 'Could not start session.' });
    req.session.userId = userId;
    res.status(status).json({ user: publicUser(getUser(userId)) });
  });
}

exports.register = (req, res) => {
  const b = req.body || {};
  const full_name = clean(b.full_name), email = clean(b.email).toLowerCase();
  const student_id = clean(b.student_id), course = clean(b.course), year_level = clean(b.year_level);
  const password = typeof b.password === 'string' ? b.password : '';
  let error = null;
  if (!full_name || !student_id || !email || !course || !year_level || !password) error = 'Please fill in all required fields.';
  else if (!emailRe.test(email)) error = 'Please enter a valid email address.';
  else if (password.length < 6) error = 'Password must be at least 6 characters.';
  else if (password !== b.confirm_password) error = 'Passwords do not match.';
  if (error) return res.status(400).json({ error });
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return res.status(409).json({ error: 'That email is already registered.' });
  if (db.prepare('SELECT 1 FROM users WHERE student_id = ?').get(student_id)) return res.status(409).json({ error: 'That Student ID is already registered.' });
  // Public registration can ONLY create students.
  const info = db.prepare(
    `INSERT INTO users (full_name,email,password_hash,role,student_id,course,year_level) VALUES (?,?,?, 'student', ?,?,?)`
  ).run(full_name, email, bcrypt.hashSync(password, 10), student_id, course, year_level);
  startSession(req, res, info.lastInsertRowid, 201);
};

exports.login = (req, res) => {
  const email = clean(req.body && req.body.email).toLowerCase();
  const password = (req.body && req.body.password) || '';
  const role = req.body && req.body.role;
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash) || (role && !(role === user.role || (role === 'admin' && user.is_admin === 1)))) {
    return res.status(401).json({ error: 'Invalid email, password, or account type.' });
  }
  startSession(req, res, user.id);
};

exports.logout = (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('foundit.sid');
    res.json({ ok: true });
  });
};

exports.me = (req, res) => res.json({ user: publicUser(req.user) });

exports.updateProfile = (req, res) => {
  const b = req.body || {};
  const u = req.user;
  const full_name = clean(b.full_name), email = clean(b.email).toLowerCase();
  if (!full_name || !email) return res.status(400).json({ error: 'Name and email are required.' });
  if (!emailRe.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (db.prepare('SELECT 1 FROM users WHERE email = ? AND id != ?').get(email, u.id)) return res.status(409).json({ error: 'That email is already in use.' });
  let student_id = u.student_id, course = u.course, year_level = u.year_level;
  if (u.role === 'student') {
    student_id = clean(b.student_id); course = clean(b.course); year_level = clean(b.year_level);
    if (!student_id || !course || !year_level) return res.status(400).json({ error: 'Student ID, course and year level are required.' });
    if (db.prepare('SELECT 1 FROM users WHERE student_id = ? AND id != ?').get(student_id, u.id)) return res.status(409).json({ error: 'That Student ID is already in use.' });
  }
  db.prepare('UPDATE users SET full_name=?, email=?, student_id=?, course=?, year_level=? WHERE id=?')
    .run(full_name, email, student_id, course, year_level, u.id);
  res.json({ user: publicUser(getUser(u.id)) });
};

exports.changePassword = (req, res) => {
  const { current_password, new_password, confirm_password } = req.body || {};
  if (!current_password || !new_password) return res.status(400).json({ error: 'Please fill in all password fields.' });
  if (!bcrypt.compareSync(current_password, req.user.password_hash)) return res.status(400).json({ error: 'Current password is incorrect.' });
  if (new_password.length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  if (new_password !== confirm_password) return res.status(400).json({ error: 'New passwords do not match.' });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(new_password, 10), req.user.id);
  res.json({ ok: true });
};
