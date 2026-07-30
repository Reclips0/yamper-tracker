/**
 * Vercel function: POST /api/refresh-prices
 *
 * Forces a price refresh and reports how many cards ended up with a price.
 * The UI calls this and then re-fetches /api/cards.
 *
 * NOTE: this persists to cards.json, which only works when running locally.
 * On Vercel the filesystem is read-only, so the write throws and the endpoint
 * returns 500. Committing prices from the `npm run update-prices` CLI is the
 * intended path for the deployed copy.
 */
const path = require('path');
const { readCardsFile, refreshPriceData } = require('../price-service');

const CARDS_PATH = path.join(__dirname, '..', 'cards.json');

module.exports = async function handler(req, res) {
  try {
    const cards = readCardsFile(CARDS_PATH);
    const refreshed = await refreshPriceData(cards, { filePath: CARDS_PATH, persist: true });
    res.setHeader('Content-Type', 'application/json');
    res.status(200).json({ updated: refreshed.filter(card => card.last_updated).length });
  } catch (error) {
    res.setHeader('Content-Type', 'application/json');
    res.status(500).json({ error: error.message });
  }
};
