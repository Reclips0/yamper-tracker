/**
 * Local development server.
 *
 * Serves the static front end (index.html, categories.json) and implements the
 * same two endpoints that the Vercel functions in api/cards.js and
 * api/refresh-prices.js provide in production:
 *
 *   GET  /api/cards           -> the full card list, prices refreshed if stale
 *   POST /api/refresh-prices  -> force a refresh, returns how many cards have prices
 *
 * Run it with `npm start`. This file is deliberately NOT inside api/ (Vercel
 * would try to deploy it as a serverless function) and is deliberately not
 * named server.js or index.js (Vercel treats those as a Node server entrypoint
 * and would deploy it instead of the static site).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { readCardsFile, refreshPriceData } = require('./price-service');

const PORT = process.env.PORT || 3000;

const ROOT_DIR = __dirname;
const CARDS_PATH = path.join(ROOT_DIR, 'cards.json');

// Only these extensions are ever served; anything else falls back to a
// download-style content type.
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8'
};

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

/**
 * Reads cards.json and brings any stale prices up to date.
 * `persist` controls whether the refreshed prices are written back to disk.
 */
async function loadRefreshedCards({ persist }) {
  const cards = readCardsFile(CARDS_PATH);
  return refreshPriceData(cards, { filePath: CARDS_PATH, persist });
}

function serveStaticFile(urlPath, res) {
  // '/' means the dashboard. Strip any query string before touching the disk.
  const relativePath = urlPath === '/' ? '/index.html' : urlPath.split('?')[0];
  const absolutePath = path.join(ROOT_DIR, relativePath);

  // path.join collapses '..' segments, so this check keeps requests such as
  // /../../etc/passwd from escaping the project directory.
  if (!absolutePath.startsWith(ROOT_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(absolutePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const ext = path.extname(absolutePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': CONTENT_TYPES[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const [urlPath] = req.url.split('?');

  if (urlPath === '/api/cards') {
    try {
      // Read-only endpoint: refresh in memory but leave cards.json alone.
      sendJson(res, 200, await loadRefreshedCards({ persist: false }));
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
    return;
  }

  if (urlPath === '/api/refresh-prices') {
    try {
      const refreshed = await loadRefreshedCards({ persist: true });
      sendJson(res, 200, { updated: refreshed.filter(card => card.last_updated).length });
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
    return;
  }

  serveStaticFile(urlPath, res);
});

server.listen(PORT, () => {
  console.log(`Yamper tracker running at http://localhost:${PORT}`);
});

module.exports = server;
