const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../config/db');
const { clean, notify, removeMessageImage, MESSAGE_DIR } = require('../utils/helpers');
const { detectImage } = require('../utils/imageType');

const MAX_TEXT = 1000;
const PAGE_DEFAULT = 30, PAGE_MAX = 100;
const MAX_MB = Number(process.env.MAX_MESSAGE_IMAGE_MB) || 5;

// A user may only ever see a conversation they are one of the two participants of.
const getConv = (id, userId) =>
  db.prepare('SELECT * FROM conversations WHERE id = ? AND (user_a = ? OR user_b = ?)').get(Number(id) || 0, userId, userId);

const MSG_SELECT = `SELECT m.id, m.conversation_id, m.sender_id, u.full_name AS sender_name,
  m.message, m.image_path, m.created_at, m.updated_at
  FROM messages m JOIN users u ON u.id = m.sender_id`;

const preview = (text) => text || '[Photo]';

exports.list = (req, res) => {
  const conversations = db.prepare(`
    SELECT c.id, c.item_id, i.name AS item_name, i.image_path, u.id AS other_id, u.full_name AS other_name,
      (SELECT CASE WHEN message != '' THEN message WHEN image_path IS NOT NULL THEN '[Photo]' ELSE '' END
         FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) AS last_message,
      COALESCE((SELECT created_at FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1), c.created_at) AS last_at,
      (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id != @me AND m.read_at IS NULL) AS unread
    FROM conversations c
    JOIN items i ON i.id = c.item_id
    JOIN users u ON u.id = CASE WHEN c.user_a = @me THEN c.user_b ELSE c.user_a END
    WHERE c.user_a = @me OR c.user_b = @me
    ORDER BY last_at DESC, c.id DESC`).all({ me: req.user.id });
  res.json({ conversations });
};

// Start (or reopen) a conversation about an item.
exports.start = (req, res) => {
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(req.body && req.body.item_id);
  if (!item) return res.status(404).json({ error: 'Item not found.' });
  if (item.source !== 'community') return res.status(400).json({ error: 'Office items are handled through ownership claims at the Main Branch.' });
  let other = item.user_id;
  if (item.user_id === req.user.id) {
    // The reporter may message someone who submitted a claim on their item.
    other = Number(req.body.user_id);
    const ok = other && db.prepare('SELECT 1 FROM claims WHERE item_id = ? AND claimant_id = ?').get(item.id, other);
    if (!ok) return res.status(400).json({ error: 'You cannot start a conversation with yourself.' });
  }
  const [a, b] = [req.user.id, other].sort((x, y) => x - y);
  db.prepare('INSERT OR IGNORE INTO conversations (item_id, user_a, user_b) VALUES (?,?,?)').run(item.id, a, b);
  const conv = db.prepare('SELECT id FROM conversations WHERE item_id = ? AND user_a = ? AND user_b = ?').get(item.id, a, b);
  res.json({ id: conv.id });
};

// Paginated: returns the newest `limit` messages (oldest -> newest), or the `limit` messages
// older than `before`. `has_more` tells the client whether an older page exists.
exports.messages = (req, res) => {
  const conv = getConv(req.params.id, req.user.id);
  if (!conv) return res.status(404).json({ error: 'Conversation not found.' });
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || PAGE_DEFAULT, 1), PAGE_MAX);
  const before = parseInt(req.query.before, 10) || null;

  if (!before) { // opening / refreshing the latest page counts as "read"
    db.prepare(`UPDATE messages SET read_at = datetime('now') WHERE conversation_id = ? AND sender_id != ? AND read_at IS NULL`)
      .run(conv.id, req.user.id);
  }
  const rows = before
    ? db.prepare(`${MSG_SELECT} WHERE m.conversation_id = ? AND m.id < ? ORDER BY m.id DESC LIMIT ?`).all(conv.id, before, limit + 1)
    : db.prepare(`${MSG_SELECT} WHERE m.conversation_id = ? ORDER BY m.id DESC LIMIT ?`).all(conv.id, limit + 1);
  const has_more = rows.length > limit;
  const messages = rows.slice(0, limit).reverse();
  const item = db.prepare('SELECT id, name, type FROM items WHERE id = ?').get(conv.item_id);
  res.json({ conversation_id: conv.id, messages, has_more, item });
};

// The sender is ALWAYS req.user (loaded from the server-side session). Any sender_id in the
// request is ignored. Accepts JSON {message} or multipart {message, image}.
exports.send = (req, res) => {
  const conv = getConv(req.params.id, req.user.id);
  if (!conv) return res.status(404).json({ error: 'Conversation not found.' });
  const text = clean(req.body && req.body.message);
  const file = req.file;
  if (text.length > MAX_TEXT) return res.status(400).json({ error: `Message is too long (max ${MAX_TEXT} characters).` });
  if (!text && !file) return res.status(400).json({ error: 'Write a message or attach an image.' });

  let imagePath = null, savedFile = null;
  if (file) {
    if (!file.buffer || file.size === 0) return res.status(400).json({ error: 'That image file is empty.' });
    if (file.size > MAX_MB * 1024 * 1024) return res.status(400).json({ error: `Image must be ${MAX_MB}MB or smaller.` });
    const type = detectImage(file.buffer); // real signature check, not just the extension/mimetype
    if (!type) return res.status(400).json({ error: 'That file is not a valid JPG, PNG or WEBP image.' });
    const name = crypto.randomBytes(16).toString('hex') + type.ext;
    try {
      fs.mkdirSync(MESSAGE_DIR, { recursive: true });
      savedFile = path.join(MESSAGE_DIR, name);
      fs.writeFileSync(savedFile, file.buffer, { flag: 'wx' });
    } catch (e) {
      console.error('Image save failed:', e);
      return res.status(500).json({ error: 'Could not save the image. Please try again.' });
    }
    imagePath = `/uploads/messages/${name}`;
  }

  let id;
  try {
    id = db.prepare('INSERT INTO messages (conversation_id, sender_id, message, image_path) VALUES (?,?,?,?)')
      .run(conv.id, req.user.id, text, imagePath).lastInsertRowid;
  } catch (e) {
    if (savedFile) fs.unlink(savedFile, () => {}); // never leave a file without a message
    console.error('Message insert failed:', e);
    return res.status(500).json({ error: 'Could not send the message. Please try again.' });
  }
  const other = conv.user_a === req.user.id ? conv.user_b : conv.user_a;
  notify(other, 'New message', `${req.user.full_name}: ${preview(text).slice(0, 60)}`, `/messages?c=${conv.id}`);
  const message = db.prepare(`${MSG_SELECT} WHERE m.id = ?`).get(id);
  res.status(201).json({ id, message });
};

// Only the original sender may edit their own message. Only the text changes - the image stays.
exports.edit = (req, res) => {
  const conv = getConv(req.params.id, req.user.id);
  if (!conv) return res.status(404).json({ error: 'Conversation not found.' });
  const messageId = Number(req.params.messageId);
  const existing = db.prepare('SELECT id, sender_id, message, image_path FROM messages WHERE id = ? AND conversation_id = ?').get(messageId, conv.id);
  if (!existing) return res.status(404).json({ error: 'Message not found.' });
  if (existing.sender_id !== req.user.id) return res.status(403).json({ error: 'You can only edit your own messages.' });
  if (!existing.message && existing.image_path) return res.status(400).json({ error: 'Image-only messages cannot be edited. You can delete them instead.' });
  const text = clean(req.body && req.body.message);
  if (!text && !existing.image_path) return res.status(400).json({ error: 'Message cannot be empty.' });
  if (text.length > MAX_TEXT) return res.status(400).json({ error: `Message is too long (max ${MAX_TEXT} characters).` });
  db.prepare(`UPDATE messages SET message = ?, updated_at = datetime('now') WHERE id = ? AND sender_id = ?`).run(text, messageId, req.user.id);
  res.json({ ok: true, message: db.prepare(`${MSG_SELECT} WHERE m.id = ?`).get(messageId) });
};

// Only the original sender may delete their own message (the row and its image file are removed).
exports.remove = (req, res) => {
  const conv = getConv(req.params.id, req.user.id);
  if (!conv) return res.status(404).json({ error: 'Conversation not found.' });
  const messageId = Number(req.params.messageId);
  const existing = db.prepare('SELECT id, sender_id, image_path FROM messages WHERE id = ? AND conversation_id = ?').get(messageId, conv.id);
  if (!existing) return res.status(404).json({ error: 'Message not found.' });
  if (existing.sender_id !== req.user.id) return res.status(403).json({ error: 'You can only delete your own messages.' });
  db.prepare('DELETE FROM messages WHERE id = ? AND sender_id = ?').run(messageId, req.user.id);
  removeMessageImage(existing.image_path);
  res.json({ ok: true });
};
