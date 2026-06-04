const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = process.cwd();
const port = Number(process.env.PORT || '4174');
const host = process.env.HOST || '127.0.0.1';
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function resolveFile(requestPath) {
  const cleanPath = decodeURIComponent(requestPath.split('?')[0] || '/');
  const resolved = cleanPath === '/' ? '/pwa/' : cleanPath;
  const filePath = path.join(root, resolved);

  try {
    const stat = fs.statSync(filePath);

    if (stat.isDirectory()) {
      return path.join(filePath, 'index.html');
    }

    return filePath;
  } catch {
    return null;
  }
}

http
  .createServer((req, res) => {
    const filePath = resolveFile(req.url || '/');

    if (!filePath) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Not found');
      return;
    }

    fs.readFile(filePath, (error, data) => {
      if (error) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('Not found');
        return;
      }

      res.statusCode = 200;
      res.setHeader('Content-Type', mime[path.extname(filePath)] || 'text/plain; charset=utf-8');
      res.end(data);
    });
  })
  .listen(port, host, () => {
    process.stdout.write(`Static server listening at http://${host}:${port}/\n`);
  });
