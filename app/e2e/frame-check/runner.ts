import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { env } from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Browser, Page } from '@playwright/test';
import {
  composeSideBySideRgba,
  decodePng,
  diffRgbaImages,
  encodePng,
  formatFrameCheckReport,
} from '../../tools/frameCheckDiff.ts';
import { createHarnessClient, gotoApp } from '../drivers/index.ts';
import { createMouseDriver } from '../drivers/mouse.ts';
import type { FrameScenarioEntry } from './registry.ts';

export type FrameCheckRunOptions = {
  readonly browser: Browser;
  readonly entry: FrameScenarioEntry;
  readonly designRoot: string;
  readonly outDir: string;
  readonly baseUrl: string;
  readonly channelTolerance?: number | undefined;
  readonly maxDiffRatio?: number | undefined;
};

export type FrameCheckOutput = {
  readonly frameName: string;
  readonly report: string;
  readonly changedRatio: number;
  readonly sideBySideFile: string;
  readonly frameFile: string;
  readonly builtFile: string;
  readonly reportFile: string;
};

/** Resolves the committed design directory (`<repo>/design`) relative to this runner module. */
export function resolveDesignRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..', '..', '..', 'design');
}

async function settlePage(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
    });
  });
}

async function captureHtmlFrame(browser: Browser, htmlPath: string): Promise<Uint8Array> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  try {
    const htmlPage = await ctx.newPage();
    await htmlPage.goto(pathToFileURL(htmlPath).href);
    await settlePage(htmlPage);
    const buf = await htmlPage.screenshot({ animations: 'disabled' });
    return new Uint8Array(buf);
  } finally {
    await ctx.close();
  }
}

/** Resolves the frame-check entry URL while preserving query params (e.g. `?3da-test=1`). */
export function resolveFrameCheckTargetUrl(baseUrl: string): string {
  const parsed = new URL(baseUrl);
  if (!parsed.search && env.PLAYWRIGHT_LIVE_URL) {
    const live = new URL(env.PLAYWRIGHT_LIVE_URL);
    if (live.origin === parsed.origin && live.search) {
      return `${parsed.origin}${live.pathname || '/'}${live.search}`;
    }
  }
  return parsed.href;
}

/** Captures the design HTML and built app side-by-side for one frame and writes the report. */
export async function runFrameCheckEntry(opts: FrameCheckRunOptions): Promise<FrameCheckOutput> {
  const htmlPath = path.resolve(opts.designRoot, opts.entry.htmlRelPath);
  if (!existsSync(htmlPath)) {
    throw new Error(`Missing committed frame HTML for ${opts.entry.id}`);
  }

  mkdirSync(opts.outDir, { recursive: true });
  const framePng = await captureHtmlFrame(opts.browser, htmlPath);

  const builtContext = await opts.browser.newContext({
    viewport: { width: 1280, height: 720 },
    baseURL: opts.baseUrl,
  });
  let builtPng: Uint8Array;
  try {
    const builtPage = await builtContext.newPage();
    await gotoApp(builtPage, resolveFrameCheckTargetUrl(opts.baseUrl));
    const harness = createHarnessClient(builtPage);
    const driver = createMouseDriver(builtPage);
    try {
      await opts.entry.run({ page: builtPage, harness, driver });
      await settlePage(builtPage);
      builtPng = new Uint8Array(await builtPage.screenshot({ animations: 'disabled' }));
    } finally {
      await driver.dispose();
    }
  } finally {
    await builtContext.close();
  }

  const frameImg = decodePng(framePng);
  const builtImg = decodePng(builtPng);
  const diff = diffRgbaImages(frameImg, builtImg, {
    channelTolerance: opts.channelTolerance,
    maxDiffRatio: opts.maxDiffRatio,
  });
  const sideBySideImg = composeSideBySideRgba(frameImg, builtImg, diff.diffImage);
  const sideBySidePng = encodePng(sideBySideImg);

  const report = formatFrameCheckReport({
    frameName: opts.entry.id,
    is3d: opts.entry.is3d,
    diff,
  });

  const frameFile = `${opts.entry.id}-frame.png`;
  const builtFile = `${opts.entry.id}-built.png`;
  const sideBySideFile = `${opts.entry.id}-side-by-side.png`;
  const reportFile = `${opts.entry.id}-report.md`;

  writeFileSync(path.join(opts.outDir, frameFile), framePng);
  writeFileSync(path.join(opts.outDir, builtFile), builtPng);
  writeFileSync(path.join(opts.outDir, sideBySideFile), sideBySidePng);
  writeFileSync(path.join(opts.outDir, reportFile), report, 'utf8');

  return {
    frameName: opts.entry.id,
    report,
    changedRatio: diff.changedRatio,
    sideBySideFile,
    frameFile,
    builtFile,
    reportFile,
  };
}
