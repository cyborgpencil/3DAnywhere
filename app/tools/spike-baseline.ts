import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const toolsDir = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(toolsDir, '..');
const distDir = path.resolve(appDir, 'dist');
const outputPath = path.resolve(appDir, 'test-results', 'spike-baseline.json');

const MIME_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.map': 'application/json; charset=utf-8',
};

function startDistServer(): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
      let pathname = decodeURIComponent(reqUrl.pathname);
      if (pathname === '/spike') {
        pathname = '/spike.html';
      } else if (pathname === '/') {
        pathname = '/index.html';
      }

      const candidate = path.resolve(distDir, `.${pathname}`);
      if (!candidate.startsWith(distDir) || !fs.existsSync(candidate)) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }

      const ext = path.extname(candidate).toLowerCase();
      res.setHeader('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream');
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
      res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      fs.createReadStream(candidate).pipe(res);
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        reject(new Error('Failed to bind baseline HTTP server'));
        return;
      }
      resolve({ server, baseUrl: `http://127.0.0.1:${String(address.port)}` });
    });
  });
}

async function run(): Promise<void> {
  if (!fs.existsSync(path.join(distDir, 'spike.html'))) {
    throw new Error('dist/spike.html does not exist. Run npm run build first.');
  }

  const { server, baseUrl } = await startDistServer();
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();

    const errors: string[] = [];
    page.on('pageerror', (err) => {
      errors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(msg.text());
      }
    });

    await page.goto(`${baseUrl}/spike.html`);
    await page.getByTestId('spike-run-all').click();
    await page.waitForSelector(
      '[data-testid="spike-status"][data-state="done"], [data-testid="spike-status"][data-state="error"]',
      {
        timeout: 180_000,
      },
    );

    const state = await page.getByTestId('spike-status').getAttribute('data-state');
    const statusText = await page.getByTestId('spike-status').textContent();
    if (state !== 'done') {
      throw new Error(`Spike run failed (${String(state)}): ${statusText ?? ''}`);
    }
    if (errors.length > 0) {
      throw new Error(`Browser console/page errors during spike: ${errors.join('; ')}`);
    }

    const jsonText = (await page.getByTestId('spike-json').textContent()) ?? '';
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, `${jsonText}\n`, 'utf8');
    process.stdout.write(`${jsonText}\n`);
  } finally {
    await browser.close();
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  }
}

await run();
