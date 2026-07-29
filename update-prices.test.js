const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('fs');
const path = require('path');

const cards = JSON.parse(readFileSync(path.join(__dirname, 'cards.json'), 'utf8'));

test('cards.json includes a TCGdex API URL field for at least one entry', () => {
  assert.ok(cards.some((card) => card.tcgdex_api_url), 'expected at least one card to have a TCGdex API URL');
});

test('cards.json contains price metadata fields', () => {
  const sample = cards.find((card) => card.tcgdex_api_url);
  assert.ok(sample);
  assert.ok('last_updated' in sample || 'market_price' in sample || 'est_price' in sample);
});
