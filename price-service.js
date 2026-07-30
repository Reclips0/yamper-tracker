/**
 * Shared price-refresh logic.
 *
 * cards.json is the single source of truth for the collection. Each entry
 * carries a TCGdex API URL plus a cached price (`market_price` as a number,
 * `est_price` as a display string) and a `last_updated` timestamp. This module
 * knows how to read that file, top up any prices that have gone stale, and
 * write it back.
 *
 * Consumed by api/server.js (local dev), api/cards.js and api/refresh-prices.js
 * (Vercel functions), and update-prices.js (CLI).
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

// A cached price older than this is considered stale and gets re-fetched.
const DEFAULT_MAX_AGE_MS = 12 * 60 * 60 * 1000;

function readCardsFile(filePath = path.join(__dirname, 'cards.json')) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeCardsFile(cards, filePath = path.join(__dirname, 'cards.json')) {
  fs.writeFileSync(filePath, JSON.stringify(cards, null, 2) + '\n');
  return cards;
}

/** Turns a raw number (0.26) into the display string the UI shows ("$0.26"). */
function formatPrice(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
  return `$${Number(value).toFixed(2)}`;
}

/**
 * Resolves the TCGdex endpoint for a card, preferring `tcgdex_api_url` and
 * falling back to `price_source`.
 *
 * Because these values come out of a JSON file, they are treated as untrusted:
 * only https URLs pointing at the TCGdex card API are accepted, so a bad entry
 * cannot make the server issue requests to somewhere else. Returns null when
 * neither field yields a usable URL, in which case the card is skipped.
 */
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

/** True when the card's cached price is recent enough to reuse as-is. */
function isFresh(card, now = Date.now(), maxAgeMs = DEFAULT_MAX_AGE_MS) {
  if (!card?.last_updated) return false;
  const parsed = Date.parse(card.last_updated);
  if (Number.isNaN(parsed)) return false;
  return now - parsed < maxAgeMs;
}

/**
 * Digs a usable price out of a TCGdex card payload.
 *
 * Preference order: TCGplayer market price for the first variant, then any
 * top-level TCGplayer market price, then the Cardmarket average. Every level of
 * that response is optional, hence the defensive defaults. Returns null when the
 * card has no pricing at all.
 */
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

/** Minimal https GET returning parsed JSON, with a 10s timeout. */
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

/**
 * Refreshes stale prices and returns the updated card list.
 *
 * Never mutates the array it is given -- it works on copies -- and a card whose
 * fetch fails keeps its previous price rather than being blanked out. Requests
 * run one at a time to stay polite to the TCGdex API.
 *
 * @param {object[]} cards           cards as read from cards.json
 * @param {object}   [options]
 * @param {string}   [options.filePath] where to persist (defaults to ./cards.json)
 * @param {number}   [options.now]      current time, injectable for tests
 * @param {number}   [options.maxAgeMs] freshness window
 * @param {boolean}  [options.persist]  write back to disk (default true)
 */
async function refreshPriceData(cards, options = {}) {
  const filePath = options.filePath || path.join(__dirname, 'cards.json');
  const now = options.now || Date.now();
  const maxAgeMs = options.maxAgeMs || DEFAULT_MAX_AGE_MS;
  const persist = options.persist !== false;

  const updatedCards = cards.map(card => ({ ...card }));
  // Objects here are shared with updatedCards, so writing to them below updates
  // the list that gets returned and persisted.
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
