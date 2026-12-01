// Local preview + test server (never deployed). Serves only the files the deploy uploads.
//
//   npm run preview   → http://127.0.0.1:4173/
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) || process.env.PORT || 4173);

// Same files the deploy uploads. Everything else is a 404.
const ALLOW = /^\/(index\.html|config\.js|(css|js|fonts|img)\/[\w.-]+)$/;
const ROUTES = { '/': '/index.html' };
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
};

const send = (res, code, body, type) => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
};

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, `http://${req.headers.host}`);
  const path = ROUTES[pathname] || pathname;
  if (!ALLOW.test(path)) return send(res, 404, 'Not found', 'text/plain');
  try {
    send(res, 200, await readFile(join(ROOT, path)), TYPES[extname(path)] || 'application/octet-stream');
  } catch {
    send(res, 404, 'Not found', 'text/plain');
  }
});

server.listen(PORT, '127.0.0.1', () => console.log(`Preview on http://127.0.0.1:${PORT}/`));
