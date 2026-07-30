#!/usr/bin/env node
/**
 * One-off CLI price refresh: `npm run update-prices`.
 *
 * Reads cards.json, fetches fresh prices from TCGdex for any card whose price
 * is older than the freshness window, and writes the file back. All the actual
 * work lives in price-service.js, which the server and the Vercel functions
 * share -- this script is just a command-line entry point to it.
 */
const { readCardsFile, refreshPriceData } = require('./price-service');

refreshPriceData(readCardsFile(), { persist: true })
  .then((cards) => {
    console.log(`Updated ${cards.filter((card) => card.last_updated).length} card entries.`);
  })
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
