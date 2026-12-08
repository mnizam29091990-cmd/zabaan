// Zero-dependency static server for the built Zabaan app (used by Docker).
// Serves dist/public with SPA fallback. No env vars required: HOST/PORT are optional.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(process.env.STATIC_DIR ?? join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist', 'public'));
const host = process.env.HOST ?? '0.0.0.0';
const port = Number(process.env.PORT ?? 3000);

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.webmanifest': 'application/manifest+json', '.map': 'application/json',
};

async function fileAt(path) {
  try { const info = await stat(path); return info.isFile() ? info : null; } catch { return null; }
}

const server = createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
  let pathname;
  try {
    const rawUrl = req.url ?? '/';
    const queryIndex = rawUrl.indexOf('?');
    pathname = decodeURIComponent(queryIndex >= 0 ? rawUrl.slice(0, queryIndex) : rawUrl);
  }
  catch { res.writeHead(400).end('Bad request'); return; }
  if (pathname === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok'); return; }
  if (pathname === '/api/health') { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify({ status: 'ok' })); return; }
  if (pathname === '/api/voice-config') { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify({ cloudSttAvailable: false, cloudTtsAvailable: false, provider: 'webspeech' })); return; }

  let target = normalize(join(root, pathname));
  if (target !== root && !target.startsWith(root + sep)) { res.writeHead(403).end('Forbidden'); return; }
  let info = await fileAt(target);
  if (!info) {
    // Unknown asset files are real 404s; everything else is a client-side route.
    if (extname(pathname)) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); return; }
    target = join(root, 'index.html'); info = await fileAt(target);
    if (!info) { res.writeHead(500).end('Build output missing: index.html'); return; }
  }
  const hashedAsset = target.startsWith(join(root, 'assets') + sep);
  res.writeHead(200, {
    'Content-Type': types[extname(target).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': hashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });
  if (req.method === 'HEAD') { res.end(); return; }
  createReadStream(target).on('error', () => res.destroy()).pipe(res);
});

server.listen(port, host, () => console.log(`Zabaan server listening on ${host}:${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
