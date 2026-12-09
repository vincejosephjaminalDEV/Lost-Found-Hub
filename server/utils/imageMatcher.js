// Local CLIP image embeddings for visual similarity matching.
// The model is downloaded from Hugging Face on first use and then cached locally.
// No image is sent to a third-party inference API.
const fs = require('fs');
const path = require('path');
const db = require('../config/db');

const MODEL_ID = process.env.FOUNDIT_CLIP_MODEL || 'Xenova/clip-vit-base-patch32';
const uploadDir = path.join(__dirname, '..', 'uploads');
let extractorPromise = null;
let processingQueue = Promise.resolve();
const inFlight = new Map();

async function getExtractor() {
  if (!extractorPromise) {
    extractorPromise = (async () => {
      // Transformers.js is ESM-only, so load it dynamically from this CommonJS server.
      const transformers = await import('@huggingface/transformers');
      transformers.env.allowLocalModels = true;
      transformers.env.useBrowserCache = false;
      const extractor = await transformers.pipeline('image-feature-extraction', MODEL_ID, {
        device: 'cpu',
      });
      return { extractor, RawImage: transformers.RawImage };
    })().catch((error) => {
      extractorPromise = null; // permit retry after a temporary download/runtime failure
      throw error;
    });
  }
  return extractorPromise;
}

function resolveImagePath(imagePath) {
  if (!imagePath || typeof imagePath !== 'string') return null;
  const filename = path.basename(imagePath);
  if (!filename || filename === '.' || filename === '..') return null;
  const absolute = path.join(uploadDir, filename);
  return fs.existsSync(absolute) ? absolute : null;
}

async function createEmbedding(absolutePath) {
  const { extractor, RawImage } = await getExtractor();
  const image = await RawImage.read(absolutePath);
  const output = await extractor(image);
  const vector = Array.from(output.data || []);
  if (!vector.length || vector.some((n) => !Number.isFinite(n))) {
    throw new Error('The image model returned an invalid embedding.');
  }
  return vector;
}

function readEmbedding(itemId) {
  const row = db.prepare('SELECT embedding_json FROM item_image_embeddings WHERE item_id = ? AND status = ?').get(itemId, 'ready');
  if (!row) return null;
  try {
    const vector = JSON.parse(row.embedding_json);
    return Array.isArray(vector) && vector.length ? vector : null;
  } catch {
    return null;
  }
}

function ensureEmbedding(item) {
  if (!item || !item.id || !item.image_path) return Promise.resolve(null);
  const cached = readEmbedding(item.id);
  if (cached) return Promise.resolve(cached);
  if (inFlight.has(item.id)) return inFlight.get(item.id);

  const task = processingQueue.then(async () => {
    // Another queued task may have completed this item while it waited.
    const existing = readEmbedding(item.id);
    if (existing) return existing;
    const absolutePath = resolveImagePath(item.image_path);
    if (!absolutePath) {
      db.prepare(`INSERT INTO item_image_embeddings (item_id, model_id, status, error_message, updated_at)
        VALUES (?, ?, 'failed', ?, datetime('now'))
        ON CONFLICT(item_id) DO UPDATE SET model_id=excluded.model_id, status='failed', error_message=excluded.error_message, updated_at=datetime('now')`)
        .run(item.id, MODEL_ID, 'Uploaded image file is missing.');
      return null;
    }
    try {
      const vector = await createEmbedding(absolutePath);
      db.prepare(`INSERT INTO item_image_embeddings (item_id, model_id, embedding_json, status, error_message, updated_at)
        VALUES (?, ?, ?, 'ready', NULL, datetime('now'))
        ON CONFLICT(item_id) DO UPDATE SET model_id=excluded.model_id, embedding_json=excluded.embedding_json,
        status='ready', error_message=NULL, updated_at=datetime('now')`)
        .run(item.id, MODEL_ID, JSON.stringify(vector));
      return vector;
    } catch (error) {
      const message = String(error && error.message || 'Image analysis failed').slice(0, 500);
      db.prepare(`INSERT INTO item_image_embeddings (item_id, model_id, status, error_message, updated_at)
        VALUES (?, ?, 'failed', ?, datetime('now'))
        ON CONFLICT(item_id) DO UPDATE SET model_id=excluded.model_id, status='failed', error_message=excluded.error_message, updated_at=datetime('now')`)
        .run(item.id, MODEL_ID, message);
      console.error(`[FoundIt CLIP] Could not analyze item ${item.id}:`, message);
      return null;
    }
  });

  // Keep the queue alive if a task rejects unexpectedly.
  processingQueue = task.catch(() => null);
  inFlight.set(item.id, task);
  return task.finally(() => inFlight.delete(item.id));
}

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length || a.length !== b.length) return null;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (!normA || !normB) return null;
  return Math.max(-1, Math.min(1, dot / (Math.sqrt(normA) * Math.sqrt(normB))));
}

function getAnalysisStatus(itemId) {
  return db.prepare('SELECT status, model_id, error_message, updated_at FROM item_image_embeddings WHERE item_id = ?').get(itemId) || null;
}

function clearEmbedding(itemId) {
  db.prepare('DELETE FROM item_image_embeddings WHERE item_id = ?').run(itemId);
}

module.exports = { MODEL_ID, ensureEmbedding, readEmbedding, cosineSimilarity, getAnalysisStatus, clearEmbedding };
