const db = require('../config/db');
const one = (sql, ...a) => db.prepare(sql).get(...a).c;

exports.student = (req, res) => {
  const me = req.user.id;
  const incoming = one(`SELECT COUNT(*) c FROM claims c JOIN items i ON i.id = c.item_id WHERE i.user_id = ? AND c.status = 'Pending'`, me);
  const outgoing = one(`SELECT COUNT(*) c FROM claims WHERE claimant_id = ? AND status = 'Pending'`, me);
  res.json({
    my_reports: one('SELECT COUNT(*) c FROM items WHERE user_id = ?', me),
    found_items: one(`SELECT COUNT(*) c FROM items WHERE type='found' AND source='community' AND moderation_status='Approved' AND status IN ('Active','Pending Claim')`),
    pending_claims: incoming + outgoing, incoming_claims: incoming, submitted_claims: outgoing,
  });
};

exports.office = (req, res) => {
  res.json({
    total_items: one(`SELECT COUNT(*) c FROM items WHERE source='office'`),
    pending_claims: one(`SELECT COUNT(*) c FROM claims c JOIN items i ON i.id=c.item_id WHERE i.source='office' AND c.status='Pending'`),
    resolved_items: one(`SELECT COUNT(*) c FROM items WHERE source='office' AND status IN ('Claimed','Resolved')`),
    by_status: db.prepare(`SELECT status AS label, COUNT(*) AS count FROM items WHERE source='office' GROUP BY status`).all(),
    by_category: db.prepare(`SELECT category AS label, COUNT(*) AS count FROM items WHERE source='office' GROUP BY category ORDER BY count DESC`).all(),
    by_claim_status: db.prepare(`SELECT c.status AS label, COUNT(*) AS count FROM claims c JOIN items i ON i.id=c.item_id WHERE i.source='office' GROUP BY c.status`).all(),
  });
};
