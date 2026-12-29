const http = require('http');
const fs = require('fs');
const path = require('path');
const apiHandler = require('./api/index');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = __dirname;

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

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Private-Network': 'true'
    });
    res.end();
    return;
  }

  // 0. Vercel Deployment Payload Helper (for instant local-to-browser deployment)
  if (parsedUrl.pathname === '/api/vercel-payload' && req.method === 'GET') {
    const assetPairs = [
      ['vercel.json', 'vercel.json'],
      ['lib/supabase-bridge.js', 'lib/supabase-bridge.js'],
      ['api/index.js', 'api/index.js'],
      ['admin.html', 'admin.html'],
      ['admin.css', 'admin.css'],
      ['admin.js', 'admin.js'],
      ['index.html', 'v2/index.html'],
      ['styles.css', 'v2/styles.css'],
      ['app.js', 'v2/app.js'],
      ['v2/index.html', 'v2/index.html'],
      ['v2/styles.css', 'v2/styles.css'],
      ['v2/app.js', 'v2/app.js'],
      ['usps/usp-exploded-layers.jpg', 'v2/usps/usp-exploded-layers.jpg'],
      ['usps/usp-mount-dropshield.jpg', 'v2/usps/usp-mount-dropshield.jpg'],
      ['usps/usp-optical-acrylic.jpg', 'v2/usps/usp-optical-acrylic.jpg'],
      ['usps/usp-silver-halide-lab.jpg', 'v2/usps/usp-silver-halide-lab.jpg'],
      ['v2/usps/usp-exploded-layers.jpg', 'v2/usps/usp-exploded-layers.jpg'],
      ['v2/usps/usp-mount-dropshield.jpg', 'v2/usps/usp-mount-dropshield.jpg'],
      ['v2/usps/usp-optical-acrylic.jpg', 'v2/usps/usp-optical-acrylic.jpg'],
      ['v2/usps/usp-silver-halide-lab.jpg', 'v2/usps/usp-silver-halide-lab.jpg'],
      ['walls/indian-bedroom-trio-teak.jpg', 'v2/walls/indian-bedroom-trio-teak.jpg'],
      ['walls/indian-festive-trio-gold.jpg', 'v2/walls/indian-festive-trio-gold.jpg'],
      ['walls/indian-hallway-6-teak.jpg', 'v2/walls/indian-hallway-6-teak.jpg'],
      ['walls/indian-living-sofa-6-black.jpg', 'v2/walls/indian-living-sofa-6-black.jpg'],
      ['walls/indian-parents-16x24-walnut.jpg', 'v2/walls/indian-parents-16x24-walnut.jpg'],
      ['walls/indian-study-diwan-6-white.jpg', 'v2/walls/indian-study-diwan-6-white.jpg'],
      ['v2/walls/indian-bedroom-trio-teak.jpg', 'v2/walls/indian-bedroom-trio-teak.jpg'],
      ['v2/walls/indian-festive-trio-gold.jpg', 'v2/walls/indian-festive-trio-gold.jpg'],
      ['v2/walls/indian-hallway-6-teak.jpg', 'v2/walls/indian-hallway-6-teak.jpg'],
      ['v2/walls/indian-living-sofa-6-black.jpg', 'v2/walls/indian-living-sofa-6-black.jpg'],
      ['v2/walls/indian-parents-16x24-walnut.jpg', 'v2/walls/indian-parents-16x24-walnut.jpg'],
      ['v2/walls/indian-study-diwan-6-white.jpg', 'v2/walls/indian-study-diwan-6-white.jpg']
    ];
    const files = assetPairs.map(([destFile, diskRel]) => ({
      file: destFile,
      data: fs.readFileSync(path.join(__dirname, diskRel)).toString('base64'),
      encoding: 'base64'
    }));
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Private-Network': 'true'
    });
    res.end(JSON.stringify({
      name: 'darpan-framing-studio',
      project: 'prj_XygvfeEmeaB8G0ox15YgEnHynTsf',
      target: 'production',
      projectSettings: { framework: null },
      files
    }));
    return;
  }

  // 1. Unified API routes (backed by Supabase Mumbai Postgres + Storage)
  if (parsedUrl.pathname.startsWith('/api/')) {
    await apiHandler(req, res);
    return;
  }

  // 2. Route /admin to admin.html, / and /v2 to /v2/index.html, and /v1 to /index.html
  let reqPath = parsedUrl.pathname;
  if (reqPath === '/admin' || reqPath === '/admin/') {
    reqPath = '/admin.html';
  } else if (reqPath === '/v2' || reqPath === '/v2/' || reqPath === '/' || reqPath === '\\') {
    reqPath = '/v2/index.html';
  } else if (reqPath === '/v1' || reqPath === '/v1/') {
    reqPath = '/index.html';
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
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff'
    });
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, () => {
  console.log(`Darpan Framing Studio running at http://localhost:${PORT} (Admin: http://localhost:${PORT}/admin)`);
});
