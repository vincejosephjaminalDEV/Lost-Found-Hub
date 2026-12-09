const db = require('../config/db');
const { publicUser } = require('../middleware/auth');
const { compareItems } = require('../utils/itemMatcher');
const { ensureEmbedding, cosineSimilarity } = require('../utils/imageMatcher');

exports.students = (req, res) => {
  const students = db.prepare(`SELECT * FROM users WHERE role='student' ORDER BY created_at DESC, full_name COLLATE NOCASE`).all();
  res.json({ students: students.map(publicUser) });
};

exports.setPostingPermission = (req, res) => {
  const id = Number(req.params.id);
  const { can_post } = req.body || {};
  if (!Number.isInteger(id) || ![true, false, 0, 1].includes(can_post)) {
    return res.status(400).json({ error: 'A valid student and permission value are required.' });
  }
  const student = db.prepare("SELECT * FROM users WHERE id=? AND role='student'").get(id);
  if (!student) return res.status(404).json({ error: 'Student account not found.' });
  db.prepare('UPDATE users SET can_post=? WHERE id=?').run(can_post ? 1 : 0, id);
  const updated = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  // Notify the student whenever the administrator changes their posting access.
  db.prepare('INSERT INTO notifications (user_id,title,message,link) VALUES (?,?,?,?)').run(
    id,
    can_post ? 'Posting permission approved' : 'Posting permission restricted',
    can_post ? 'The FoundIt administrator has allowed your account to publish listings.' : 'Your permission to publish listings has been disabled. You can still browse and use other student features.',
    '/profile'
  );
  res.json({ student: publicUser(updated) });
};


exports.posts = (req, res) => {
  const status = ['Pending', 'Approved', 'Rejected'].includes(req.query.status) ? req.query.status : 'Pending';
  const posts = db.prepare(`SELECT i.*, u.full_name AS reporter_name, u.email AS reporter_email,
    u.student_id, u.course FROM items i JOIN users u ON u.id=i.user_id
    WHERE i.source='community' AND i.moderation_status=? ORDER BY i.created_at DESC, i.id DESC`).all(status);
  res.json({ posts });
};

exports.reviewPost = (req, res) => {
  const id = Number(req.params.id);
  const decision = req.body && req.body.decision;
  const note = typeof (req.body && req.body.note) === 'string' ? req.body.note.trim().slice(0, 500) : '';
  if (!Number.isInteger(id) || !['Approved', 'Rejected'].includes(decision)) {
    return res.status(400).json({ error: 'Choose approve or reject for a valid listing.' });
  }
  if (decision === 'Rejected' && !note) return res.status(400).json({ error: 'Please provide a reason when rejecting a listing.' });
  const item = db.prepare("SELECT * FROM items WHERE id=? AND source='community'").get(id);
  if (!item) return res.status(404).json({ error: 'Community listing not found.' });
  if (item.moderation_status !== 'Pending') return res.status(409).json({ error: 'This listing has already been reviewed.' });
  db.prepare(`UPDATE items SET moderation_status=?, moderation_note=?, moderated_by=?, moderated_at=datetime('now'), updated_at=datetime('now') WHERE id=?`)
    .run(decision, decision === 'Rejected' ? note : null, req.user.id, id);
  const title = decision === 'Approved' ? 'Your report was approved' : 'Your report was rejected';
  const message = decision === 'Approved'
    ? `Your listing “${item.name}” has been approved and is now visible to students.`
    : `Your listing “${item.name}” was not approved. Reason: ${note}`;
  db.prepare('INSERT INTO notifications (user_id,title,message,link) VALUES (?,?,?,?)').run(item.user_id, title, message, '/my-reports');
  if (decision === 'Approved' && item.type === 'found') {
    (async () => {
      const approved = db.prepare('SELECT * FROM items WHERE id=?').get(id);
      const lostReports = db.prepare("SELECT * FROM items WHERE type='lost' AND status='Active' AND moderation_status='Approved' AND id != ?").all(id);
      const addNotification = db.prepare('INSERT INTO notifications (user_id,title,message,link) VALUES (?,?,?,?)');
      const foundVector = approved.image_path ? await ensureEmbedding(approved) : null;
      for (const lost of lostReports) {
        const lostVector = lost.image_path ? await ensureEmbedding(lost) : null;
        const visual = foundVector && lostVector ? cosineSimilarity(lostVector, foundVector) : null;
        const match = compareItems(lost, approved, visual);
        if (match.match_percentage >= 60) addNotification.run(lost.user_id, 'A potential match was found', `${approved.name} may match your lost report (${match.match_percentage}% combined similarity). Check the listing details.`, '/my-reports');
      }
    })().catch((error) => console.error('[FoundIt matching after approval]', error.message));
  }
  res.json({ ok: true, id, moderation_status: decision, moderation_note: decision === 'Rejected' ? note : null });
};
