/** Serves the exported Expo web bundle (SPA fallback) and proxies /api to the Nest API. */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { API_PORT, WEB_PORT } from './constants.mjs';
import { webDir } from './paths.mjs';

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
};

export function serveWeb() {
  const server = http.createServer((req, res) => {
    // Same-origin like production (the edge worker proxies /api): no CORS, cookies just work.
    if (req.url.startsWith('/api/')) {
      const up = http.request(
        {
          host: '127.0.0.1',
          port: API_PORT,
          path: req.url,
          method: req.method,
          headers: req.headers,
        },
        (r) => {
          res.writeHead(r.statusCode, r.headers);
          r.pipe(res);
        },
      );
      up.on('error', () => res.writeHead(502).end());
      req.pipe(up);
      return;
    }
    let file = path.join(webDir, 'index.html'); // SPA fallback (expo-router single output)
    try {
      const candidate = path.resolve(
        webDir,
        `.${decodeURIComponent(new URL(req.url, 'http://x').pathname)}`,
      );
      const rel = path.relative(webDir, candidate);
      // Boundary-aware containment: a sibling like `e2e-web-evil` must not pass.
      const inside = rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
      if (inside && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) file = candidate;
    } catch {
      /* malformed URI: fall back to index.html */
    }
    res.setHeader('content-type', MIME[path.extname(file)] ?? 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(WEB_PORT, '127.0.0.1', () => resolve(server)));
}
