// Cross-origin isolation headers (ARCHITECTURE.md section 19.5).
// Checks COOP and COEP on the live server response, on the precached responses the
// service worker stores, and again after an offline reload that the worker serves.
// Desktop only: the headers do not depend on the pointer profile.
import { expect, test, type Page, type Response } from '@playwright/test';

const COOP = 'same-origin';
const COEP = 'require-corp';

type HeaderSnap = {
  readonly coop: string | null;
  readonly coep: string | null;
};

type CachedHeader = HeaderSnap & { readonly path: string };

function fromResponse(response: Response | null): HeaderSnap {
  const headers = response?.headers() ?? {};
  return {
    coop: headers['cross-origin-opener-policy'] ?? null,
    coep: headers['cross-origin-embedder-policy'] ?? null,
  };
}

function expectIsolation(snap: HeaderSnap, where: string): void {
  expect(snap.coop, `${where} Cross-Origin-Opener-Policy`).toBe(COOP);
  expect(snap.coep, `${where} Cross-Origin-Embedder-Policy`).toBe(COEP);
}

async function waitForPrecache(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const reg = await navigator.serviceWorker.ready;
          return reg.active?.state ?? null;
        }),
      { timeout: 120_000 },
    )
    .toBe('activated');
}

async function cachedHeaders(page: Page): Promise<CachedHeader[]> {
  return page.evaluate(async () => {
    const snaps: CachedHeader[] = [];
    for (const name of await caches.keys()) {
      if (!name.includes('precache')) continue;
      const cache = await caches.open(name);
      for (const req of await cache.keys()) {
        const res = await cache.match(req);
        if (!res) continue;
        const path = new URL(req.url).pathname;
        const keep = path.endsWith('.html') || path.endsWith('.js') || path.endsWith('.svg');
        if (!keep) continue;
        snaps.push({
          path,
          coop: res.headers.get('cross-origin-opener-policy'),
          coep: res.headers.get('cross-origin-embedder-policy'),
        });
      }
    }
    return snaps;
  });
}

test.describe('cross-origin isolation headers', () => {
  test('COOP and COEP are present online and on service-worker responses offline', async ({
    page,
    context,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Header check runs once');
    test.setTimeout(180_000);
    page.setDefaultNavigationTimeout(60_000);

    const online = await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible();
    const onlineHeaders = fromResponse(online);
    expectIsolation(onlineHeaders, 'online navigation');
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(false);

    await waitForPrecache(page);
    if ((await page.evaluate(() => navigator.serviceWorker.controller)) === null) {
      await page.reload();
    }
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

    const cached = await cachedHeaders(page);
    const cachedHtml = cached.find((row) => row.path.endsWith('.html'));
    const cachedScript = cached.find((row) => row.path.endsWith('.js'));
    expect(cachedHtml, 'precached html').toBeTruthy();
    expect(cachedScript, 'precached script').toBeTruthy();
    expectIsolation(cachedHtml ?? { coop: null, coep: null }, 'precached html');
    expectIsolation(cachedScript ?? { coop: null, coep: null }, 'precached script');

    await context.setOffline(true);
    const offline = await page.reload();
    await expect(page.getByTestId('app-shell')).toBeVisible();
    const offlineHeaders = fromResponse(offline);
    expectIsolation(offlineHeaders, 'offline navigation');
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);

    const fetched = await page.evaluate(
      async (paths: { html: string; script: string }) => {
        const read = async (path: string) => {
          const res = await fetch(path);
          return {
            path,
            status: res.status,
            coop: res.headers.get('cross-origin-opener-policy'),
            coep: res.headers.get('cross-origin-embedder-policy'),
          };
        };
        return { html: await read(paths.html), script: await read(paths.script) };
      },
      { html: cachedHtml?.path ?? '', script: cachedScript?.path ?? '' },
    );
    expect(fetched.html.status).toBe(200);
    expect(fetched.script.status).toBe(200);
    expectIsolation(fetched.html, 'offline fetch html');
    expectIsolation(fetched.script, 'offline fetch script');

    process.stdout.write(
      `isolation-check ${JSON.stringify({
        online: onlineHeaders,
        precacheHtml: cachedHtml,
        precacheScript: cachedScript,
        offlineNavigation: offlineHeaders,
        offlineFetch: fetched,
        crossOriginIsolated: true,
      })}\n`,
    );
  });

  test('spike page reports wasm, simd, threads, isolation, webgpu and webgl2', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Capability probe runs once');
    await page.goto('/spike.html');
    await expect(page.getByTestId('spike-wasm-features')).toBeVisible();

    const ids = ['wasm', 'simd', 'threads', 'cross-origin-isolated', 'webgpu', 'webgl2'] as const;
    const rows: Record<string, string> = {};
    for (const id of ids) {
      const row = page.getByTestId(`spike-wasm-${id}`);
      await expect(row).toBeVisible();
      rows[id] = (await row.getAttribute('data-supported')) ?? 'missing';
    }
    expect(rows.wasm).toBe('true');

    const payload = JSON.parse(await page.getByTestId('spike-json').innerText()) as {
      wasmFeatures: Record<string, boolean>;
    };
    expect(payload.wasmFeatures.wasm).toBe(true);
    expect(payload.wasmFeatures.simd).toBe(rows.simd === 'true');
    expect(payload.wasmFeatures.threads).toBe(rows.threads === 'true');
    expect(payload.wasmFeatures.crossOriginIsolated).toBe(rows['cross-origin-isolated'] === 'true');
    expect(payload.wasmFeatures.webgpu).toBe(rows.webgpu === 'true');
    expect(payload.wasmFeatures.webgl2).toBe(rows.webgl2 === 'true');

    process.stdout.write(`wasm-probe ${JSON.stringify(rows)}\n`);
  });
});
