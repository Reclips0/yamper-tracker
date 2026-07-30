/**
 * Vercel function: GET /api/cards
 *
 * Returns the whole collection with prices refreshed if they have gone stale.
 * Nothing is written back -- a serverless filesystem is read-only and throwaway,
 * so `persist` is false here and refreshed prices live only for this response.
 */
const path = require('path');
const { readCardsFile, refreshPriceData } = require('../price-service');

const CARDS_PATH = path.join(__dirname, '..', 'cards.json');

module.exports = async function handler(req, res) {
  try {
    const cards = readCardsFile(CARDS_PATH);
    const refreshed = await refreshPriceData(cards, { persist: false });
    res.setHeader('Content-Type', 'application/json');
    res.status(200).json(refreshed);
  } catch (error) {
    res.setHeader('Content-Type', 'application/json');
    res.status(500).json({ error: error.message });
  }
};
