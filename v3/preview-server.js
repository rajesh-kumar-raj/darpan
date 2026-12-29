const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.resolve(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (parsedUrl.pathname.startsWith('/api/')) {
    delete require.cache[require.resolve('../lib/supabase-bridge')];
    delete require.cache[require.resolve('../lib/coupons')];
    delete require.cache[require.resolve('../api/index')];
    const apiHandler = require('../api/index');
    await apiHandler(req, res);
    return;
  }

  let reqPath = parsedUrl.pathname;
  const v3Pages = new Set([
    '/index.html',
    '/styles.css',
    '/app.js',
    '/about.html',
    '/contact.html',
    '/privacy.html',
    '/refund-policy.html',
    '/shipping.html',
    '/terms.html',
    '/mobile.html'
  ]);
  const v3CleanSlugs = new Set([
    '/about',
    '/contact',
    '/privacy',
    '/refund-policy',
    '/shipping',
    '/terms',
    '/mobile'
  ]);

  if (reqPath === '/' || reqPath === '/v3' || reqPath === '/v3/') {
    reqPath = '/v3/index.html';
  } else if (v3Pages.has(reqPath)) {
    reqPath = `/v3${reqPath}`;
  } else if (v3CleanSlugs.has(reqPath)) {
    reqPath = `/v3${reqPath}.html`;
  } else if (
    reqPath.startsWith('/rooms/') ||
    reqPath.startsWith('/samples/') ||
    reqPath.startsWith('/walls/')
  ) {
    reqPath = `/v3${reqPath}`;
  } else if (reqPath === '/v2' || reqPath === '/v2/') {
    reqPath = '/v2/index.html';
  } else if (reqPath === '/admin' || reqPath === '/admin/') {
    reqPath = '/admin.html';
  }

  const safePath = path.normalize(reqPath).replace(/^(\.\.[\/\\])+/, '');
  const filePath = path.join(PUBLIC_DIR, safePath);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache'
    });
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Darpan V3 Local Preview Server listening on http://localhost:${PORT}/v3/index.html and http://127.0.0.1:${PORT}/v3/index.html`);
});
