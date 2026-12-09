// Zero-dependency static server for the Shakedown rendered fixture.
// Serves an explicit allowlist from this directory only, bound to 127.0.0.1.
import http from 'node:http';
import { realpathSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1';

const ASSETS = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/clean.html', ['clean.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/design/', ['design/index.html', 'text/html; charset=utf-8']],
  ['/design/clean.html', ['design/clean.html', 'text/html; charset=utf-8']],
  ['/design/styles.css', ['design/styles.css', 'text/css; charset=utf-8']],
  ['/scenarios/', ['scenarios/index.html', 'text/html; charset=utf-8']],
  ['/scenarios/clean.html', ['scenarios/clean.html', 'text/html; charset=utf-8']],
  ['/scenarios/app.js', ['scenarios/app.js', 'text/javascript; charset=utf-8']],
  ['/scenarios/styles.css', ['scenarios/styles.css', 'text/css; charset=utf-8']],
]);

function reply(res, status, body, extra = {}) {
  res.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...extra,
  });
  res.end(body);
}

async function handle(req, res) {
  if (req.method !== 'GET') {
    reply(res, 405, 'method not allowed', { allow: 'GET' });
    return;
  }
  // Only the raw path is considered; query strings are dropped and nothing is decoded or
  // joined, so traversal sequences simply fail the exact-match allowlist.
  const pathname = (req.url ?? '').split('?')[0];
  const asset = ASSETS.get(pathname);
  if (!asset) {
    reply(res, 404, 'not found');
    return;
  }
  try {
    const body = await fs.readFile(path.join(ROOT, asset[0]));
    res.writeHead(200, {
      'content-type': asset[1],
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    res.end(body);
  } catch (error) {
    reply(res, error.code === 'ENOENT' ? 404 : 500, error.code === 'ENOENT' ? 'not found' : 'asset unavailable');
  }
}

export async function startFixture({ port = 0 } = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new RangeError(`invalid port: ${port}`);
  }
  const server = http.createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) reply(res, 500, 'error');
      else res.destroy();
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, HOST, () => {
      server.off('error', reject);
      resolve();
    });
  });
  const actual = server.address().port;
  let stopping = null;
  return {
    port: actual,
    origin: `http://${HOST}:${actual}`,
    stop() {
      stopping ??= new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
      return stopping;
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const flag = process.argv.indexOf('--port');
  const port = flag === -1 ? 0 : Number(process.argv[flag + 1]);
  const handle = await startFixture({ port });
  console.log(`fixture listening ${handle.origin}`);
  const shutdown = () => {
    handle.stop().then(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
