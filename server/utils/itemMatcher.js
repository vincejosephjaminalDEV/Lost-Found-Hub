// Explainable text matching plus optional local-CLIP visual similarity.
// Image similarity is a candidate-ranking signal, never proof of ownership.
const normalize = (value) => String(value || '')
  .toLowerCase()
  .normalize('NFKD')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()
  .replace(/\s+/g, ' ');

function tokenSimilarity(a, b) {
  const left = new Set(normalize(a).split(' ').filter((x) => x.length > 1));
  const right = new Set(normalize(b).split(' ').filter((x) => x.length > 1));
  if (!left.size || !right.size) return null;
  let overlap = 0;
  for (const token of left) if (right.has(token)) overlap++;
  return (2 * overlap) / (left.size + right.size);
}

function dateSimilarity(lostDate, foundDate) {
  if (!lostDate || !foundDate) return null;
  const a = Date.parse(`${lostDate}T00:00:00Z`);
  const b = Date.parse(`${foundDate}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  const days = Math.abs(a - b) / 86400000;
  return days <= 1 ? 1 : days <= 3 ? 0.85 : days <= 7 ? 0.65 : days <= 14 ? 0.4 : days <= 30 ? 0.2 : 0;
}

function exactOrToken(a, b) {
  const x = normalize(a), y = normalize(b);
  if (!x || !y) return null;
  if (x === y) return 1;
  return tokenSimilarity(x, y);
}

function visualScoreFromCosine(cosine) {
  if (!Number.isFinite(cosine)) return null;
  // Heuristic mapping for ranking only. This is not a calibrated probability.
  // Tune using real FoundIt images before treating thresholds as production metrics.
  return Math.round(Math.max(0, Math.min(1, (cosine - 0.20) / 0.60)) * 100);
}

function compareItems(lost, found, imageCosine = null) {
  const fields = [
    ['name', 0.30, exactOrToken(lost.name, found.name)],
    ['category', 0.20, normalize(lost.category) && normalize(found.category) ? (normalize(lost.category) === normalize(found.category) ? 1 : 0) : null],
    ['description', 0.25, tokenSimilarity(lost.description, found.description)],
    ['location', 0.15, exactOrToken(lost.location, found.location)],
    ['date', 0.10, dateSimilarity(lost.item_date, found.item_date)],
  ];
  let earned = 0, available = 0;
  for (const [, weight, score] of fields) {
    if (score === null) continue;
    earned += weight * score;
    available += weight;
  }
  const textPercentage = available ? Math.round((earned / available) * 100) : 0;
  const imagePercentage = visualScoreFromCosine(imageCosine);
  // When both images were analyzed, combine 60% text and 40% visual similarity.
  // If either image is unavailable, preserve the text-only result rather than penalizing it.
  const percentage = imagePercentage === null
    ? textPercentage
    : Math.round(textPercentage * 0.60 + imagePercentage * 0.40);

  return {
    match_percentage: percentage,
    text_match_percentage: textPercentage,
    image_match_percentage: imagePercentage,
    image_similarity_available: imagePercentage !== null,
    match_level: percentage >= 80 ? 'Strong Match' : percentage >= 60 ? 'Possible Match' : 'Low Match',
    match_breakdown: fields.filter(([, , score]) => score !== null).map(([field, weight, score]) => ({ field, score: Math.round(score * 100), weight: Math.round(weight * 100) })),
  };
}

module.exports = { compareItems, visualScoreFromCosine };
