const fs = require('fs');
const path = require('path');
const https = require('https');

const DEFAULT_MAX_AGE_MS = 12 * 60 * 60 * 1000;

function readCardsFile(filePath = path.join(__dirname, 'cards.json')) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeCardsFile(cards, filePath = path.join(__dirname, 'cards.json')) {
  fs.writeFileSync(filePath, JSON.stringify(cards, null, 2) + '\n');
  return cards;
}

function formatPrice(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
  return `$${Number(value).toFixed(2)}`;
}

function getCardApiUrl(card) {
  const candidates = [];
  if (typeof card?.tcgdex_api_url === 'string' && card.tcgdex_api_url.trim()) {
    candidates.push(card.tcgdex_api_url.trim());
  }
  if (typeof card?.price_source === 'string' && card.price_source.trim()) {
    candidates.push(card.price_source.trim());
  }

  for (const candidate of candidates) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' && parsed.hostname === 'api.tcgdex.net' && parsed.pathname.startsWith('/v2/en/cards/')) {
        return parsed.toString();
      }
    } catch {
      // Ignore malformed values and fall through.
    }
  }

  return null;
}

function isFresh(card, now = Date.now(), maxAgeMs = DEFAULT_MAX_AGE_MS) {
  if (!card?.last_updated) return false;
  const parsed = Date.parse(card.last_updated);
  if (Number.isNaN(parsed)) return false;
  return now - parsed < maxAgeMs;
}

function extractPrice(payload) {
  const variants = payload?.variants_detailed || [];
  const firstVariant = variants[0] || {};
  const pricing = firstVariant.pricing || {};
  const tcgplayer = pricing.tcgplayer || {};
  const normal = tcgplayer.normal || {};
  const marketPrice = normal.marketPrice ?? tcgplayer.marketPrice ?? null;
  if (marketPrice !== null && marketPrice !== undefined) return marketPrice;

  const cardmarket = pricing.cardmarket || {};
  return cardmarket.avg ?? null;
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, {
      headers: { 'User-Agent': 'yamper-tracker/1.0' }
    }, (res) => {
      if (res.statusCode && res.statusCode >= 400) {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => reject(new Error(`HTTP ${res.statusCode}: ${body}`)));
        return;
      }

      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch (err) {
          reject(err);
        }
      });
    });

    request.on('error', reject);
    request.setTimeout(10000, () => {
      request.destroy(new Error('Request timed out'));
    });
  });
}

async function refreshPriceData(cards, options = {}) {
  const filePath = options.filePath || path.join(__dirname, 'cards.json');
  const now = options.now || Date.now();
  const maxAgeMs = options.maxAgeMs || DEFAULT_MAX_AGE_MS;
  const persist = options.persist !== false;

  const updatedCards = cards.map(card => ({ ...card }));
  const staleCards = updatedCards.filter((card) => {
    const apiUrl = getCardApiUrl(card);
    return Boolean(apiUrl) && !isFresh(card, now, maxAgeMs);
  });

  for (const card of staleCards) {
    try {
      const apiUrl = getCardApiUrl(card);
      if (!apiUrl) continue;
      const payload = await getJson(apiUrl);
      const price = extractPrice(payload);
      if (price !== null && price !== undefined) {
        card.est_price = formatPrice(price);
        card.market_price = price;
        card.last_updated = new Date(now).toISOString();
      }
    } catch (err) {
      console.warn(`Failed to refresh ${card.card_id}:`, err.message);
    }
  }

  if (persist) {
    writeCardsFile(updatedCards, filePath);
  }

  return updatedCards;
}

module.exports = {
  DEFAULT_MAX_AGE_MS,
  extractPrice,
  formatPrice,
  getCardApiUrl,
  isFresh,
  readCardsFile,
  refreshPriceData,
  writeCardsFile
};
