import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const rootDir = resolve(process.cwd(), 'playground');
const preferredPort = Number(process.env.PLAYGROUND_PORT ?? '4174');
const portCandidates = [preferredPort, preferredPort + 1, preferredPort + 2, preferredPort + 3];
const runtimeDir = resolve(process.cwd(), '.tmp');
const runtimePortFile = resolve(runtimeDir, 'playground-port.txt');

const files = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/app.js', 'app.js'],
  ['/arkhe-sdk.browser.js', 'arkhe-sdk.browser.js'],
  ['/favicon.ico', 'favicon.ico'],
]);

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
};

function contentTypeFor(fileName) {
  const dot = fileName.lastIndexOf('.');
  if (dot === -1) return 'application/octet-stream';
  return contentTypes[fileName.slice(dot)] ?? 'application/octet-stream';
}

async function createPlaygroundServer(port) {
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`).pathname;
    const fileName = files.get(pathname);

    if (!fileName) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    try {
      const body = await readFile(resolve(rootDir, fileName));
      res.writeHead(200, {
        'content-type': contentTypeFor(fileName),
        'cache-control': 'no-store',
      });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    }
  });

  await new Promise((resolvePromise, rejectPromise) => {
    server.once('error', rejectPromise);
    server.listen(port, '127.0.0.1', () => resolvePromise());
  });

  await mkdir(runtimeDir, { recursive: true });
  await writeFile(runtimePortFile, String(port), 'utf8');
  console.log(`Playground server listening on http://127.0.0.1:${port}/`);
  return server;
}

for (const candidate of portCandidates) {
  try {
    await createPlaygroundServer(candidate);
    break;
  } catch (error) {
    if (candidate === portCandidates[portCandidates.length - 1]) {
      throw error;
    }
  }
}
