const db = require('../config/db');
const fs = require('fs');
const path = require('path');

const CATEGORIES = ['Electronics', 'Bags', 'Accessories', 'School Supplies', 'Clothing', 'Other'];
const clean = (v) => (typeof v === 'string' ? v.trim() : '');

function notify(userId, title, message, link = null) {
  db.prepare('INSERT INTO notifications (user_id,title,message,link) VALUES (?,?,?,?)').run(userId, title, message, link);
}

function removeFile(imagePath) {
  if (!imagePath) return;
  fs.unlink(path.join(__dirname, '..', 'uploads', path.basename(imagePath)), () => {});
}

// Message images live in uploads/messages/. basename() makes path traversal impossible.
const MESSAGE_DIR = path.join(__dirname, '..', 'uploads', 'messages');
function removeMessageImage(imagePath) {
  if (!imagePath || !imagePath.startsWith('/uploads/messages/')) return;
  fs.unlink(path.join(MESSAGE_DIR, path.basename(imagePath)), () => {});
}

module.exports = { CATEGORIES, clean, notify, removeFile, removeMessageImage, MESSAGE_DIR };
