const fs = require('fs');
const path = require('path');
const https = require('https');

const cardsPath = path.join(__dirname, 'cards.json');
const cards = JSON.parse(fs.readFileSync(cardsPath, 'utf8'));
const now = Date.now();
const maxAgeMs = 12 * 60 * 60 * 1000;

function readJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'yamper-tracker/1.0' } }, (res) => {
      if (res.statusCode >= 400) {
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
    }).on('error', reject);
  });
}

function formatPrice(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
  return `$${Number(value).toFixed(2)}`;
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

async function refreshCards() {
  const updatedCards = cards.map((card) => {
    const lastUpdated = card.last_updated ? new Date(card.last_updated).getTime() : 0;
    if (card.price_source && card.last_updated && now - lastUpdated < maxAgeMs) {
      return card;
    }

    return card;
  });

  const requests = [];
  updatedCards.forEach((card) => {
    if (card.price_source && card.last_updated && now - new Date(card.last_updated).getTime() < maxAgeMs) {
      return;
    }

    if (!card.price_source) {
      return;
    }

    requests.push((async () => {
      try {
        const apiUrl = card.tcgdex_api_url || (card.price_source ? `https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(card.price_source)}` : null);
        if (!apiUrl) return;
        const payload = await readJson(apiUrl);
        const price = extractPrice(payload);
        if (price !== null && price !== undefined) {
          card.est_price = formatPrice(price);
          card.market_price = price;
          card.last_updated = new Date().toISOString();
          card.price_source = card.price_source;
        }
      } catch (err) {
        console.warn(`Failed to refresh ${card.card_id}:`, err.message);
      }
    })());
  });

  await Promise.all(requests);

  fs.writeFileSync(cardsPath, JSON.stringify(updatedCards, null, 2) + '\n');
  return updatedCards;
}

refreshCards().then((data) => {
  console.log(`Updated ${data.filter((card) => card.last_updated).length} card entries.`);
}).catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
