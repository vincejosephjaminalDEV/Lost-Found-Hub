const db = require('../config/db');
const { clean, notify } = require('../utils/helpers');

// Who may review a claim? Community item -> the Finder who posted it. Office item -> Office Staff.
const canReview = (user, item) =>
  item.source === 'office' ? user.role === 'office' : user.role === 'student' && item.user_id === user.id;

exports.submit = (req, res) => {
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Item not found.' });
  if (item.type !== 'found') return res.status(400).json({ error: 'Ownership verification is only for Found items.' });
  if (item.user_id === req.user.id) return res.status(400).json({ error: 'You cannot claim your own report.' });
  if (!['Active', 'Pending Claim'].includes(item.status)) return res.status(400).json({ error: 'This item is no longer available for claims.' });
  const text = clean(req.body && req.body.verification_description);
  if (text.length < 10) return res.status(400).json({ error: 'Please describe the unique characteristic in at least 10 characters.' });
  if (text.length > 1000) return res.status(400).json({ error: 'Description is too long (max 1000 characters).' });
  if (db.prepare(`SELECT 1 FROM claims WHERE item_id = ? AND claimant_id = ? AND status IN ('Pending','Approved')`).get(item.id, req.user.id))
    return res.status(409).json({ error: 'You already have an active claim on this item.' });

  const run = db.transaction(() => {
    const info = db.prepare('INSERT INTO claims (item_id, claimant_id, verification_description) VALUES (?,?,?)').run(item.id, req.user.id, text);
    db.prepare(`UPDATE items SET status='Pending Claim', updated_at=datetime('now') WHERE id=?`).run(item.id);
    if (item.source === 'office') {
      for (const s of db.prepare(`SELECT id FROM users WHERE role='office'`).all())
        notify(s.id, 'New ownership claim', `${req.user.full_name} submitted a claim for "${item.name}".`, '/office/claims');
    } else {
      notify(item.user_id, 'New ownership claim', `${req.user.full_name} says "${item.name}" belongs to them. Please review the verification.`, `/items/${item.id}`);
    }
    return info.lastInsertRowid;
  });
  res.status(201).json({ id: run() });
};

exports.mine = (req, res) => {
  const claims = db.prepare(`SELECT c.id, c.item_id, c.status, c.review_note, c.created_at, c.reviewed_at,
      i.name AS item_name, i.image_path, i.source FROM claims c JOIN items i ON i.id = c.item_id
      WHERE c.claimant_id = ? ORDER BY c.id DESC`).all(req.user.id);
  res.json({ claims });
};

exports.forItem = (req, res) => {
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Item not found.' });
  if (!canReview(req.user, item)) return res.status(403).json({ error: 'Only the authorised reviewer can see claims.' });
  const claims = db.prepare(`SELECT c.*, u.full_name AS claimant_name FROM claims c JOIN users u ON u.id = c.claimant_id
    WHERE c.item_id = ? ORDER BY c.id DESC`).all(item.id);
  res.json({ claims });
};

exports.office = (req, res) => {
  const args = [];
  let sql = `SELECT c.*, u.full_name AS claimant_name, i.name AS item_name, i.image_path FROM claims c
    JOIN users u ON u.id = c.claimant_id JOIN items i ON i.id = c.item_id WHERE i.source = 'office'`;
  if (['Pending', 'Approved', 'Rejected'].includes(req.query.status)) { sql += ' AND c.status = ?'; args.push(req.query.status); }
  sql += ` ORDER BY CASE c.status WHEN 'Pending' THEN 0 ELSE 1 END, c.id DESC`;
  res.json({ claims: db.prepare(sql).all(...args) });
};

function review(req, res, decision) {
  const claim = db.prepare('SELECT * FROM claims WHERE id = ?').get(req.params.id);
  if (!claim) return res.status(404).json({ error: 'Claim not found.' });
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(claim.item_id);
  if (!canReview(req.user, item)) return res.status(403).json({ error: 'You are not authorised to review this claim.' });
  if (claim.status !== 'Pending') return res.status(400).json({ error: 'This claim has already been reviewed.' });
  const note = clean(req.body && req.body.review_note).slice(0, 500) || null;

  try {
    db.transaction(() => {
      if (decision === 'approve') {
        db.prepare(`UPDATE claims SET status='Approved', reviewer_id=?, review_note=?, reviewed_at=datetime('now') WHERE id=?`).run(req.user.id, note, claim.id);
        // Auto-reject competing pending claims so there is never a conflict.
        const others = db.prepare(`SELECT * FROM claims WHERE item_id=? AND status='Pending' AND id != ?`).all(item.id, claim.id);
        for (const o of others) {
          db.prepare(`UPDATE claims SET status='Rejected', reviewer_id=?, review_note='Another ownership claim was approved for this item.', reviewed_at=datetime('now') WHERE id=?`).run(req.user.id, o.id);
          notify(o.claimant_id, 'Verification rejected', `Your claim for "${item.name}" was closed because another claim was approved.`, `/items/${item.id}`);
        }
        db.prepare(`UPDATE items SET status='Claimed', updated_at=datetime('now') WHERE id=?`).run(item.id);
        const next = item.source === 'office'
          ? 'Please visit the Lost & Found Office (Main Branch) with your valid school ID to collect it.'
          : 'Please message the finder to arrange how to get it back.';
        notify(claim.claimant_id, 'Verification approved', `Your ownership claim for "${item.name}" was approved. ${next}`, `/items/${item.id}`);
      } else {
        db.prepare(`UPDATE claims SET status='Rejected', reviewer_id=?, review_note=?, reviewed_at=datetime('now') WHERE id=?`).run(req.user.id, note, claim.id);
        const left = db.prepare(`SELECT COUNT(*) c FROM claims WHERE item_id=? AND status='Pending'`).get(item.id).c;
        if (left === 0 && item.status === 'Pending Claim')
          db.prepare(`UPDATE items SET status='Active', updated_at=datetime('now') WHERE id=?`).run(item.id);
        notify(claim.claimant_id, 'Verification rejected', `Your ownership claim for "${item.name}" was not approved.${note ? ' Note: ' + note : ''}`, `/items/${item.id}`);
      }
    })();
  } catch (e) {
    return res.status(409).json({ error: 'This item already has an approved claim.' });
  }
  res.json({ ok: true, status: decision === 'approve' ? 'Approved' : 'Rejected' });
}

exports.review = (req, res) => {
  const d = req.body && req.body.decision;
  if (!['approve', 'reject'].includes(d)) return res.status(400).json({ error: 'Decision must be approve or reject.' });
  review(req, res, d);
};
exports.approve = (req, res) => review(req, res, 'approve');
exports.reject = (req, res) => review(req, res, 'reject');
