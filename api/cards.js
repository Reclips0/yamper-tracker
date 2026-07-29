const path = require('path');
const { readCardsFile, refreshPriceData } = require('../price-service');

module.exports = async function handler(req, res) {
  try {
    const cards = readCardsFile(path.join(__dirname, '..', 'cards.json'));
    const refreshed = await refreshPriceData(cards, { persist: false });
    res.setHeader('Content-Type', 'application/json');
    res.status(200).json(refreshed);
  } catch (error) {
    res.setHeader('Content-Type', 'application/json');
    res.status(500).json({ error: error.message });
  }
};
