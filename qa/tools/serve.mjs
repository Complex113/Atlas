// Static file server for the Atlas single-file app. No dependencies.
// Serves the repo root so index.html and its icons resolve exactly as they do on Pages.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.env.ATLAS_ROOT || path.join(process.cwd(), '..'));
const PORT = Number(process.env.PORT || 8811);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  const rel = url === '/' ? '/index.html' : url;
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT)) { res.writeHead(403).end('forbidden'); return; }
  const send = (f, buf) => {
    res.writeHead(200, {
      'content-type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(buf);
  };
  fs.readFile(file, (err, buf) => {
    if (!err) { send(file, buf); return; }
    // Pages serves /privacy from privacy.html; without this the harness 404s a path the real
    // site resolves, which is a harness gap rather than a page defect.
    if (!path.extname(file)) {
      fs.readFile(file + '.html', (err2, buf2) => {
        if (err2) { res.writeHead(404).end('not found'); return; }
        send(file + '.html', buf2);
      });
      return;
    }
    res.writeHead(404).end('not found');
  });
}).listen(PORT, '127.0.0.1', () => {
  process.stdout.write(`atlas-qa serving ${ROOT} on http://127.0.0.1:${PORT}\n`);
});
