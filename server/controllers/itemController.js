const db = require('../config/db');
const { CATEGORIES, clean, removeFile, removeMessageImage } = require('../utils/helpers');
const { compareItems } = require('../utils/itemMatcher');
const { ensureEmbedding, readEmbedding, cosineSimilarity, getAnalysisStatus, clearEmbedding } = require('../utils/imageMatcher');

const ITEM_SQL = `SELECT i.*, u.full_name AS reporter_name,
  (SELECT COUNT(*) FROM claims c WHERE c.item_id = i.id AND c.status = 'Pending') AS pending_claims
  FROM items i JOIN users u ON u.id = i.user_id`;

// Community items: only the student who posted them. Office items: any Office Staff.
const canManage = (user, item) =>
  item.source === 'office' ? user.role === 'office' : user.role === 'student' && item.user_id === user.id;

function validateFields(b, needType) {
  const v = {
    name: clean(b.name), category: clean(b.category), location: clean(b.location),
    item_date: clean(b.item_date), description: clean(b.description), type: clean(b.type),
  };
  const maxDate = new Date(Date.now() + 36 * 3600 * 1000).toISOString().slice(0, 10);
  let error = null;
  if (needType && !['lost', 'found'].includes(v.type)) error = 'Please choose Lost Item or Found Item.';
  else if (!v.name || !v.category || !v.location || !v.item_date || !v.description) error = 'Please fill in all required fields.';
  else if (!CATEGORIES.includes(v.category)) error = 'Invalid category.';
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(v.item_date) || isNaN(new Date(v.item_date))) error = 'Please enter a valid date.';
  else if (v.item_date > maxDate) error = 'The date cannot be in the future.';
  else if (v.name.length > 100) error = 'Item name is too long (max 100 characters).';
  else if (v.description.length > 1000) error = 'Description is too long (max 1000 characters).';
  return { v, error };
}

// Statuses the CURRENT user may choose for this item (server-side source of truth; also sent to the UI).
//  - Office Staff, official listings:  Active / Claimed / Resolved
//  - Student, own Found report:        Active / Claimed / Resolved
//  - Student, own Lost report:         Active / Resolved   (a lost report is never "claimed")
// 'Pending Claim' and 'Rejected' are system states and can never be picked by hand.
// 'Active' is hidden once a claim has been approved so a claimed item can't be silently re-opened.
function allowedStatuses(user, item) {
  if (!canManage(user, item)) return [];
  const list = item.type === 'found' ? ['Active', 'Claimed', 'Resolved'] : ['Active', 'Resolved'];
  const approved = item.type === 'found' &&
    db.prepare(`SELECT 1 FROM claims WHERE item_id = ? AND status = 'Approved'`).get(item.id);
  return approved ? list.filter((s) => s !== 'Active') : list;
}

exports.list = (req, res) => {
  const q = req.query;
  const where = [], args = [];
  const isStaff = req.user.role === 'office';
  const source = isStaff ? 'office' : q.source === 'office' ? 'office' : 'community';
  where.push('i.source = ?'); args.push(source);
  if (!isStaff && q.mine === '1') { where.push('i.user_id = ?'); args.push(req.user.id); }
  if (['lost', 'found'].includes(q.type)) { where.push('i.type = ?'); args.push(q.type); }
  if (CATEGORIES.includes(q.category)) { where.push('i.category = ?'); args.push(q.category); }
  if (q.q && q.q.trim()) { where.push('(i.name LIKE ? OR i.description LIKE ?)'); args.push(`%${q.q.trim()}%`, `%${q.q.trim()}%`); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.date || '')) { where.push('i.item_date >= ?'); args.push(q.date); }
  const statuses = ['Active', 'Pending Claim', 'Claimed', 'Resolved', 'Rejected'];
  if (isStaff || q.mine === '1') {
    if (statuses.includes(q.status)) { where.push('i.status = ?'); args.push(q.status); }
  } else {
    where.push("i.status IN ('Active','Pending Claim')"); // public listings hide finished items
    where.push("i.moderation_status = 'Approved'"); // only approved community posts are public
  }
  const limit = Math.min(parseInt(q.limit, 10) || 100, 100);
  const items = db.prepare(`${ITEM_SQL} WHERE ${where.join(' AND ')} ORDER BY i.created_at DESC, i.id DESC LIMIT ?`).all(...args, limit);
  res.json({ items: items.map((it) => ({ ...it, allowed_statuses: it.pending_claims > 0 ? [] : allowedStatuses(req.user, it) })) });
};

exports.get = (req, res) => {
  const item = db.prepare(`${ITEM_SQL} WHERE i.id = ?`).get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Item not found.' });
  if (item.source === 'community' && item.moderation_status !== 'Approved' && item.user_id !== req.user.id && req.user.is_admin !== 1) return res.status(404).json({ error: 'Item not found.' });
  if (req.user.role === 'office' && item.source !== 'office') return res.status(403).json({ error: 'Office Staff can only access Office Branch listings.' });
  const manage = canManage(req.user, item);
  const out = {
    ...item,
    reporter_name: item.source === 'office' ? 'Lost & Found Office (Main Branch)' : item.reporter_name,
    is_owner: item.user_id === req.user.id,
    can_manage: manage,
    allowed_statuses: allowedStatuses(req.user, item),
    my_claim: db.prepare('SELECT id,status,review_note,created_at,reviewed_at FROM claims WHERE item_id = ? AND claimant_id = ? ORDER BY id DESC LIMIT 1').get(item.id, req.user.id) || null,
  };
  // Verification evidence is ONLY sent to the authorised reviewer.
  if (manage) {
    out.claims = db.prepare(`SELECT c.*, u.full_name AS claimant_name FROM claims c JOIN users u ON u.id = c.claimant_id
      WHERE c.item_id = ? ORDER BY CASE c.status WHEN 'Pending' THEN 0 ELSE 1 END, c.id DESC`).all(item.id);
  }
  res.json(out);
};

exports.create = (req, res) => {
  const isOffice = req.user.role === 'office' && req.user.is_admin !== 1;
  if (!isOffice && !req.user.can_post) {
    if (req.file) removeFile(req.file.filename);
    return res.status(403).json({ code: 'POSTING_NOT_PERMITTED', error: 'Your account is not yet permitted to publish listings. Please contact the FoundIt administrator.' });
  }
  const { v, error } = validateFields(req.body || {}, !isOffice);
  if (error) { if (req.file) removeFile(req.file.filename); return res.status(400).json({ error }); }
  const moderation = isOffice ? 'Approved' : 'Pending';
  const info = db.prepare(`INSERT INTO items (user_id,name,category,description,type,source,location,item_date,image_path,moderation_status)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
    req.user.id, v.name, v.category, v.description, isOffice ? 'found' : v.type, isOffice ? 'office' : 'community',
    v.location, v.item_date, req.file ? `/uploads/${req.file.filename}` : null, moderation);
  const newItem = db.prepare('SELECT * FROM items WHERE id = ?').get(info.lastInsertRowid);
  // Analyze uploaded photos in the background so report submission stays responsive.
  if (newItem.image_path) ensureEmbedding(newItem).catch((error) => console.error('[FoundIt CLIP]', error.message));

  // A new found report is compared with active lost reports, including their images when available.
  if (newItem.type === 'found' && moderation === 'Approved') {
    (async () => {
      const lostReports = db.prepare(`SELECT * FROM items WHERE type='lost' AND status='Active' AND moderation_status='Approved' AND id != ?`).all(newItem.id);
      const addNotification = db.prepare(`INSERT INTO notifications (user_id,title,message,link) VALUES (?,?,?,?)`);
      const foundVector = newItem.image_path ? await ensureEmbedding(newItem) : null;
      for (const lost of lostReports) {
        const lostVector = lost.image_path ? await ensureEmbedding(lost) : null;
        const visual = foundVector && lostVector ? cosineSimilarity(lostVector, foundVector) : null;
        const match = compareItems(lost, newItem, visual);
        if (match.match_percentage >= 60) {
          addNotification.run(lost.user_id, 'A potential match was found',
            `${newItem.name} may match your lost report (${match.match_percentage}% combined similarity). Check the office/source and item details.`,
            '/my-reports');
        }
      }
    })().catch((error) => console.error('[FoundIt matching]', error.message));
  }
  if (!isOffice) db.prepare('INSERT INTO notifications (user_id,title,message,link) VALUES (?,?,?,?)').run(req.user.id, 'Report submitted for review', 'Your listing is pending administrator approval and will appear publicly after it is approved.', '/my-reports');
  res.status(201).json({ id: info.lastInsertRowid, moderation_status: moderation, image_analysis: newItem.image_path ? 'queued' : 'no_image' });
};

// Return active found reports that may match the authenticated student's own lost report.
// The query intentionally spans community and office sources (not just one listing feed).
exports.matches = (req, res) => {
  const lost = db.prepare("SELECT * FROM items WHERE id = ? AND type = 'lost'").get(req.params.id);
  if (!lost) return res.status(404).json({ error: 'Lost report not found.' });
  if (req.user.role !== 'student' || lost.user_id !== req.user.id) {
    return res.status(403).json({ error: 'You can only view matches for your own lost reports.' });
  }
  if (lost.moderation_status !== 'Approved') return res.json({ lost_item: { id: lost.id, name: lost.name }, image_analysis: 'not_started', image_analysis_pending: false, model: 'CLIP (local)', matches: [] });
  const foundItems = db.prepare(`${ITEM_SQL} WHERE i.type='found' AND i.status='Active' AND i.moderation_status='Approved' ORDER BY i.created_at DESC, i.id DESC`).all();
  // Queue older photos in the background. This endpoint remains responsive while
  // the local model downloads/warms up or analyzes a large set of reports.
  let lostVector = lost.image_path ? readEmbedding(lost.id) : null;
  const lostAnalysis = lost.image_path ? getAnalysisStatus(lost.id) : null;
  if (lost.image_path && !lostVector && lostAnalysis?.status !== 'failed') {
    ensureEmbedding(lost).catch((error) => console.error('[FoundIt CLIP]', error.message));
  }
  let imageAnalysisPending = Boolean(lost.image_path && !lostVector && lostAnalysis?.status !== 'failed');
  const matches = [];
  for (const item of foundItems) {
    let foundVector = lost.image_path && item.image_path ? readEmbedding(item.id) : null;
    const foundAnalysis = item.image_path ? getAnalysisStatus(item.id) : null;
    if (lost.image_path && item.image_path && !foundVector && lostAnalysis?.status !== 'failed' && foundAnalysis?.status !== 'failed') {
      imageAnalysisPending = true;
      ensureEmbedding(item).catch((error) => console.error('[FoundIt CLIP]', error.message));
    }
    const visual = lostVector && foundVector ? cosineSimilarity(lostVector, foundVector) : null;
    const imageAnalysisStatus = !lost.image_path || !item.image_path ? 'no_image'
      : visual !== null ? 'ready'
      : (lostAnalysis?.status === 'failed' || foundAnalysis?.status === 'failed') ? 'failed' : 'pending';
    const match = compareItems(lost, item, visual);
    if (match.match_percentage >= 60) matches.push({
      ...item,
      branch_label: item.source === 'office' ? 'Office Branch · Main Branch' : 'Community Report',
      image_analysis_status: imageAnalysisStatus,
      ...match,
    });
  }
  matches.sort((a, b) => b.match_percentage - a.match_percentage || b.id - a.id);
  res.json({
    lost_item: { id: lost.id, name: lost.name },
    image_analysis: lost.image_path ? (lostAnalysis?.status || 'pending') : 'no_image',
    image_analysis_pending: imageAnalysisPending,
    model: 'CLIP (local)',
    matches: matches.slice(0, 20),
  });
};

exports.update = (req, res) => {
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(req.params.id);
  const fail = (code, error) => { if (req.file) removeFile(req.file.filename); return res.status(code).json({ error }); };
  if (!item) return fail(404, 'Item not found.');
  if (!canManage(req.user, item)) return fail(403, 'You can only edit your own reports.');
  if (req.user.role === 'student' && item.status === 'Resolved') return fail(400, 'Resolved reports can no longer be edited.');
  const { v, error } = validateFields(req.body || {}, false);
  if (error) return fail(400, error);
  const image = req.file ? `/uploads/${req.file.filename}` : item.image_path;
  const needsReview = item.source === 'community' && req.user.role === 'student';
  db.prepare(`UPDATE items SET name=?, category=?, description=?, location=?, item_date=?, image_path=?,
    moderation_status=CASE WHEN ? THEN 'Pending' ELSE moderation_status END, moderation_note=CASE WHEN ? THEN NULL ELSE moderation_note END,
    moderated_by=CASE WHEN ? THEN NULL ELSE moderated_by END, moderated_at=CASE WHEN ? THEN NULL ELSE moderated_at END, updated_at=datetime('now') WHERE id=?`)
    .run(v.name, v.category, v.description, v.location, v.item_date, image, needsReview ? 1 : 0, needsReview ? 1 : 0, needsReview ? 1 : 0, needsReview ? 1 : 0, item.id);
  if (needsReview) db.prepare('INSERT INTO notifications (user_id,title,message,link) VALUES (?,?,?,?)').run(item.user_id, 'Edited report submitted for review', 'Your edited listing is pending administrator approval again.', '/my-reports');
  if (req.file) {
    clearEmbedding(item.id);
    removeFile(item.image_path);
    ensureEmbedding({ id: item.id, image_path: image }).catch((error) => console.error('[FoundIt CLIP]', error.message));
  }
  res.json({ id: item.id, image_analysis: req.file ? 'queued' : 'unchanged' });
};

exports.setStatus = (req, res) => {
  // Identity and role come ONLY from the session (req.user); nothing about the actor is read from the body.
  const item = db.prepare(`${ITEM_SQL} WHERE i.id = ?`).get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Item not found.' });
  if (!canManage(req.user, item)) return res.status(403).json({ error: 'You cannot change the status of this item.' });
  const status = clean(req.body && req.body.status);
  if (!['Active', 'Claimed', 'Resolved'].includes(status)) return res.status(400).json({ error: 'Invalid status. Choose Active, Claimed or Resolved.' });
  if (status === 'Claimed' && item.type === 'lost') return res.status(400).json({ error: 'Lost reports cannot be marked as Claimed.' });
  if (item.pending_claims > 0) return res.status(400).json({ error: 'Review the pending ownership claims first.' });
  if (status === 'Active' && item.type === 'found' && db.prepare(`SELECT 1 FROM claims WHERE item_id = ? AND status = 'Approved'`).get(item.id))
    return res.status(400).json({ error: 'This item already has an approved claim.' });
  if (!allowedStatuses(req.user, item).includes(status)) return res.status(400).json({ error: 'That status is not allowed.' });
  if (status === item.status) return res.json({ ok: true, status });
  db.prepare(`UPDATE items SET status=?, updated_at=datetime('now') WHERE id=?`).run(status, item.id);
  res.json({ ok: true, status, allowed_statuses: allowedStatuses(req.user, { ...item, status }) });
};

exports.remove = (req, res) => {
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Item not found.' });
  if (!canManage(req.user, item)) return res.status(403).json({ error: 'You can only delete your own reports.' });
  if (req.user.role === 'student' && ['Pending Claim', 'Claimed'].includes(item.status))
    return res.status(400).json({ error: 'This report has an active claim. Review it or mark the item Resolved first.' });
  // Deleting an item cascades to its conversations and messages, so clean up their image files too.
  const chatImages = db.prepare(`SELECT m.image_path FROM messages m JOIN conversations c ON c.id = m.conversation_id
    WHERE c.item_id = ? AND m.image_path IS NOT NULL`).all(item.id);
  db.prepare('DELETE FROM items WHERE id = ?').run(item.id);
  removeFile(item.image_path);
  chatImages.forEach((r) => removeMessageImage(r.image_path));
  res.json({ ok: true });
};
