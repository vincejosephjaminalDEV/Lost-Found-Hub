const test = require('node:test');
const assert = require('node:assert/strict');
const { compareItems } = require('../utils/itemMatcher');

test('similar lost and found descriptions produce a strong match', () => {
  const lost = { name: 'Black wireless headphones', category: 'Electronics', description: 'Black over ear headphones in a gray pouch', location: 'Library second floor', item_date: '2026-12-03' };
  const found = { name: 'Wireless headphones black', category: 'Electronics', description: 'Black over ear headphones found in gray pouch', location: 'Library 2nd floor', item_date: '2026-12-04' };
  const result = compareItems(lost, found);
  assert.ok(result.match_percentage >= 80);
  assert.equal(result.match_level, 'Strong Match');
});

test('unrelated categories and descriptions do not become matches because of date alone', () => {
  const lost = { name: 'Black wireless headphones', category: 'Electronics', description: 'Black over ear headphones in a gray pouch', location: 'Library second floor', item_date: '2026-12-03' };
  const found = { name: 'Blue backpack', category: 'Bags', description: 'Blue school bag with pockets', location: 'Cafeteria', item_date: '2026-12-03' };
  const result = compareItems(lost, found);
  assert.ok(result.match_percentage < 60);
  assert.equal(result.match_level, 'Low Match');
});

test('text matching ignores capitalization and repeated whitespace', () => {
  const lost = { name: 'BLACK   WALLET', category: 'Accessories', description: 'Leather wallet with card slots', location: 'Main Hall', item_date: '2026-12-03' };
  const found = { name: 'black wallet', category: 'Accessories', description: 'leather wallet with card slots', location: 'Main Hall', item_date: '2026-12-03' };
  assert.equal(compareItems(lost, found).match_percentage, 100);
});


test('combined matching includes a visual score when both images were analyzed', () => {
  const lost = { name: 'Black wallet', category: 'Accessories', description: 'Leather wallet', location: 'Library', item_date: '2026-12-03' };
  const found = { name: 'Black wallet', category: 'Accessories', description: 'Leather wallet', location: 'Library', item_date: '2026-12-03' };
  const result = compareItems(lost, found, 0.8);
  assert.equal(result.text_match_percentage, 100);
  assert.equal(result.image_match_percentage, 100);
  assert.equal(result.match_percentage, 100);
  assert.equal(result.image_similarity_available, true);
});

test('text-only matching remains available when CLIP image similarity is unavailable', () => {
  const lost = { name: 'Black wallet', category: 'Accessories', description: 'Leather wallet', location: 'Library', item_date: '2026-12-03' };
  const found = { name: 'Black wallet', category: 'Accessories', description: 'Leather wallet', location: 'Library', item_date: '2026-12-03' };
  const result = compareItems(lost, found, null);
  assert.equal(result.match_percentage, 100);
  assert.equal(result.image_match_percentage, null);
  assert.equal(result.image_similarity_available, false);
});
