const http = require('http');
const fs = require('fs');
const path = require('path');
const { readCardsFile, refreshPriceData } = require('../price-service');

const port = process.env.PORT || 3000;

const server = http.createServer(async (req, res) => {
  if (req.url === '/api/cards') {
    try {
      const cards = readCardsFile(path.join(__dirname, 'cards.json'));
      const refreshed = await refreshPriceData(cards, { persist: true });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(refreshed));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  if (req.url === '/api/refresh-prices') {
    try {
      const cards = readCardsFile(path.join(__dirname, 'cards.json'));
      const refreshed = await refreshPriceData(cards, { persist: true });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ updated: refreshed.filter(card => card.last_updated).length }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  const filePath = req.url === '/' ? '/index.html' : req.url;
  const absolutePath = path.join(__dirname, filePath);

  if (!absolutePath.startsWith(__dirname)) {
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
    const contentType = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.json': 'application/json; charset=utf-8'
    }[ext] || 'application/octet-stream';

    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
