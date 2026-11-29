import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolvePort(): number {
  const portArgIdx = process.argv.findIndex((arg) => arg === '--port' || arg === '-p');
  if (portArgIdx !== -1 && process.argv[portArgIdx + 1]) {
    const val = Number(process.argv[portArgIdx + 1]);
    if (!isNaN(val) && val > 0) return val;
  }
  const envPort =
    process.env.PORT || process.env.DEFAULT_APP_PORT || process.env.APP_PORT;
  if (envPort) {
    const val = Number(envPort);
    if (!isNaN(val) && val > 0) return val;
  }
  return 3000;
}

const PORT = resolvePort();

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.zip': 'application/zip',
  '.wasm': 'application/wasm',
};

async function startServer() {
  const distPath = path.join(__dirname, 'dist');
  const distIndexPath = path.join(distPath, 'index.html');
  const useStaticDist =
    process.env.NODE_ENV === 'production' && fs.existsSync(distIndexPath);

  let viteInstance: any = null;
  let viteReadyPromise: Promise<any> | null = null;

  if (!useStaticDist) {
    process.env.DISABLE_HMR = 'true';
    viteReadyPromise = (async () => {
      const { createServer: createViteServer } = await import('vite');
      viteInstance = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
          watch: null,
        },
        appType: 'spa',
      });
      return viteInstance;
    })();

    viteReadyPromise.catch((err) => {
      console.error('Failed to initialize Vite dev middleware:', err);
    });
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');

    const rawUrl = req.url || '/';
    const pathname = rawUrl.split('?')[0];

    if (pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, engine: 'voxl', dependencies: 0 }));
      return;
    }

    if (!useStaticDist && viteReadyPromise) {
      try {
        const vite = viteInstance || (await viteReadyPromise);
        vite.middlewares(req, res, async () => {
          try {
            const indexPath = path.join(__dirname, 'index.html');
            let template = fs.readFileSync(indexPath, 'utf-8');
            template = await vite.transformIndexHtml(rawUrl, template);
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(template);
          } catch (e) {
            if (viteInstance) {
              viteInstance.ssrFixStacktrace(e as Error);
            }
            res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end(String(e));
          }
        });
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(String(err));
      }
      return;
    }

    // Static production handler using native node:fs
    const safeRel = path.normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, '');
    let targetFile = path.join(distPath, safeRel === '/' ? 'index.html' : safeRel);
    if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
      targetFile = distIndexPath;
    }

    const ext = path.extname(targetFile).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    fs.createReadStream(targetFile).pipe(res);
  });

  server.on('error', (err) => {
    console.error(`HTTP server error on port ${PORT}:`, err);
    process.exit(1);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`VOXL Engine native server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    if (viteInstance && typeof viteInstance.close === 'function') {
      viteInstance.close().catch(() => {});
    }
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
