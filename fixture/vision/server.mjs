import http from 'node:http';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
const assets = new Map([['/', ['index.html', 'text/html; charset=utf-8']], ['/app.js', ['app.js', 'text/javascript; charset=utf-8']], ['/styles.css', ['styles.css', 'text/css; charset=utf-8']]]);
// Bind this server only to loopback; callers choose an ephemeral port.
export function createFixtureServer(directory) {
  const media = readFileSync(join(directory, 'clip.webm'));
  if (!media.length) throw new Error('Empty media is not supported');
  return http.createServer(async (request, response) => {
    const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'self'; img-src 'self' data:; worker-src 'none'" };
    if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(404, headers); response.end(); return; }
    try {
      if (request.url === '/clip.webm') {
        let start = 0, end = media.length - 1, status = 200;
        if (request.headers.range) {
          const match = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range);
          if (!match || (!match[1] && !match[2])) { response.writeHead(416, { ...headers, 'content-range': `bytes */${media.length}` }); response.end(); return; }
          if (!match[1]) start = Math.max(0, media.length - Number(match[2]));
          else { start = Number(match[1]); if (match[2]) end = Math.min(Number(match[2]), end); }
          if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= media.length || start > end) { response.writeHead(416, { ...headers, 'content-range': `bytes */${media.length}` }); response.end(); return; }
          status = 206;
        }
        const mediaHeaders = { ...headers, 'content-type': 'video/webm', 'content-length': end - start + 1, 'accept-ranges': 'bytes' };
        if (status === 206) mediaHeaders['content-range'] = `bytes ${start}-${end}/${media.length}`;
        response.writeHead(status, mediaHeaders); response.end(request.method === 'HEAD' ? undefined : media.subarray(start, end + 1)); return;
      }
      const asset = assets.get(request.url);
      if (!asset) { response.writeHead(404, headers); response.end(); return; }
      const bytes = await readFile(join(directory, asset[0]));
      response.writeHead(200, { ...headers, 'content-type': asset[1], 'content-length': bytes.length });
      response.end(request.method === 'HEAD' ? undefined : bytes);
    } catch { if (!response.headersSent) response.writeHead(500, headers); response.end(); }
  });
}
