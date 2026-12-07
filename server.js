const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 8080;
const SAVED_MAP_PATH = path.join(__dirname, 'saved-map.json');
const SAVED_MAP_TMP_PATH = path.join(__dirname, 'saved-map.json.tmp');
const MAX_BODY_BYTES = 50 * 1024 * 1024; // 50MB

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml'
};

let writeQueue = Promise.resolve();

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

function handleLoadMap(req, res) {
  fs.readFile(SAVED_MAP_PATH, 'utf8', (err, raw) => {
    if (err) {
      if (err.code === 'ENOENT') {
        sendJson(res, 200, { ok: true, exists: false });
        return;
      }
      sendJson(res, 500, { ok: false, error: 'Failed to read saved map' });
      return;
    }
    try {
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.buildings)) {
        sendJson(res, 500, { ok: false, error: 'Saved map file has invalid format' });
        return;
      }
      sendJson(res, 200, { ok: true, exists: true, data });
    } catch (parseErr) {
      sendJson(res, 500, { ok: false, error: 'Saved map file is corrupted' });
    }
  });
}

function handleSaveMap(req, res) {
  const chunks = [];
  let totalBytes = 0;
  let aborted = false;

  req.on('data', (chunk) => {
    if (aborted) return;
    totalBytes += chunk.length;
    if (totalBytes > MAX_BODY_BYTES) {
      aborted = true;
      sendJson(res, 413, { ok: false, error: 'Payload too large (max 50MB)' });
      return;
    }
    chunks.push(chunk);
  });

  req.on('error', () => {
    if (!aborted) {
      aborted = true;
      sendJson(res, 400, { ok: false, error: 'Request stream error' });
    }
  });

  req.on('end', () => {
    if (aborted) return;
    let parsed;
    try {
      const raw = Buffer.concat(chunks).toString('utf8');
      parsed = JSON.parse(raw);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON body' });
      return;
    }

    const data = (parsed && parsed.data && typeof parsed.data === 'object') ? parsed.data : parsed;
    if (!data || !Array.isArray(data.buildings)) {
      sendJson(res, 400, { ok: false, error: 'Invalid map data: buildings array is required' });
      return;
    }

    const updatedAt = (typeof data.updatedAt === 'string' && !Number.isNaN(Date.parse(data.updatedAt)))
      ? data.updatedAt
      : new Date().toISOString();
    data.updatedAt = updatedAt;

    const serialized = JSON.stringify(data);

    writeQueue = writeQueue
      .then(async () => {
        await fs.promises.writeFile(SAVED_MAP_TMP_PATH, serialized, 'utf8');
        await fs.promises.rename(SAVED_MAP_TMP_PATH, SAVED_MAP_PATH);
      })
      .then(() => {
        sendJson(res, 200, { ok: true, updatedAt });
      })
      .catch((err) => {
        console.error('Failed to save map:', err);
        sendJson(res, 500, { ok: false, error: 'Failed to write saved map' });
      });
  });
}

http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/api/load-map' && req.method === 'GET') {
    handleLoadMap(req, res);
    return;
  }

  if (urlPath === '/api/save-map' && req.method === 'POST') {
    handleSaveMap(req, res);
    return;
  }

  const filePath = path.join(__dirname, urlPath === '/' ? 'index.html' : urlPath);
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Phimai Wittaya 3D Map server running at http://localhost:${PORT}`);
});
