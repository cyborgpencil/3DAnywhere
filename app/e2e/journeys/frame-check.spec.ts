import { existsSync } from 'node:fs';
import path from 'node:path';
import { env } from 'node:process';
import { expect, test } from '@playwright/test';
import { resolveFrameScenario } from '../frame-check/registry.ts';
import { resolveDesignRoot, runFrameCheckEntry } from '../frame-check/runner.ts';

function readEnvNumber(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

test.describe('Frame check helper', () => {
  test('renders a design frame side-by-side against the built app and emits a region report', async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only frame check.');
    const isCli = env.FRAME_CHECK_MODE === 'cli';
    const rawFrames = env.FRAME_CHECK_FRAMES ?? 'desk-01-sketch-main';
    const queries = rawFrames
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    test.setTimeout(Math.max(120_000, queries.length * 180_000));

    const designRoot = resolveDesignRoot();
    const entries = queries.map((query) => {
      const entry = resolveFrameScenario(query);
      if (!entry) throw new Error(`Unknown frame-check scenario: ${query}`);
      return entry;
    });

    if (!isCli && !existsSync(path.resolve(designRoot, entries[0]?.htmlRelPath ?? ''))) {
      test.skip(true, 'Design mockup HTML path unavailable in this environment.');
    }

    const outDir = env.FRAME_CHECK_OUT_DIR ?? testInfo.outputPath('frame-check');
    const baseUrl = testInfo.project.use.baseURL ?? 'http://127.0.0.1:4173';
    const channelTolerance = readEnvNumber(env.FRAME_CHECK_TOLERANCE);
    const maxDiffRatio = readEnvNumber(env.FRAME_CHECK_MAX_DIFF);

    for (const entry of entries) {
      const result = await runFrameCheckEntry({
        browser,
        entry,
        designRoot,
        outDir,
        baseUrl,
        channelTolerance,
        maxDiffRatio,
      });
      expect(existsSync(path.join(outDir, result.sideBySideFile))).toBe(true);
      expect(existsSync(path.join(outDir, result.frameFile))).toBe(true);
      expect(existsSync(path.join(outDir, result.builtFile))).toBe(true);
      expect(existsSync(path.join(outDir, result.reportFile))).toBe(true);
      expect(result.report).toContain(entry.id);
      expect(result.report).toContain('Top: hint / status pill');
      expect(result.report).not.toMatch(/[A-Za-z]:\\|\/Users\/|\/home\//);
    }
  });
});
