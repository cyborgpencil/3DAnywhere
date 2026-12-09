import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride } from '@3da/core';
import {
  CAM_10_POINT_ORIGINS,
  CAM_MACHINE_PROFILES,
  CAM_WCS_CODES,
  CamSetupPanel,
  DEFAULT_CAM_SETUP,
  DEFAULT_CAM_TOOLS,
  DEFAULT_FINISHING_OP,
  checkToolpathFixtureCollisions,
  computeFixtureKeepOuts,
  computeStockBox,
  createFlipSetupRecord,
  flipPointForSetup,
  generateSetupSheetHtml,
  getMachineProfile,
} from './index';

describe('cam-setup v1: profiles, 10-point WCS, flip, fixtures, and setup sheet', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('provides Carvera Air default profile plus GRBL, Smoothie, and LinuxCNC profiles', () => {
    const air = getMachineProfile('carvera-air');
    expect(air.workAreaMm).toEqual({ x: 300, y: 200, z: 130 });
    expect(air.maxRpm).toBe(13_000);
    expect(air.maxFeedMmMin).toBe(4000);
    expect(air.toolChangeStyle).toBe('manual-m6');
    expect(CAM_MACHINE_PROFILES.smoothie.supportsM6).toBe(true);
    expect(CAM_MACHINE_PROFILES.grbl.supportsM6).toBe(false);
    expect(CAM_WCS_CODES).toEqual([
      'G54',
      'G55',
      'G56',
      'G57',
      'G58',
      'G59',
      'G59.1',
      'G59.2',
      'G59.3',
    ]);
  });

  it('resolves all 10 stock WCS control points and computes back-side flip transforms', () => {
    const bounds = { min: { x: 0, y: 0, z: 0 }, max: { x: 100, y: 60, z: 19 } };
    const topCenter = computeStockBox(bounds, {
      ...DEFAULT_CAM_SETUP,
      mode: 'fixed',
      fixedSizeMm: { x: 100, y: 60, z: 19 },
      wcsOrigin: 'stock-top-center',
    });
    expect(topCenter.wcsOriginMm).toEqual({ x: 50, y: 30, z: 19 });

    const resolved = CAM_10_POINT_ORIGINS.map(
      (pt) =>
        computeStockBox(bounds, {
          ...DEFAULT_CAM_SETUP,
          mode: 'fixed',
          fixedSizeMm: { x: 100, y: 60, z: 19 },
          wcsOrigin: pt.id,
        }).wcsOriginMm,
    );
    expect(resolved).toHaveLength(10);
    expect(resolved[0]).toEqual({ x: 0, y: 0, z: 19 }); // top front-left
    expect(resolved[9]).toEqual({ x: 50, y: 30, z: 0 }); // bottom center

    const flipped = createFlipSetupRecord(
      { ...DEFAULT_CAM_SETUP, wcsCode: 'G54', wcsOrigin: 'stock-top-front-left' },
      'x',
    );
    expect(flipped.flipped).toBe(true);
    expect(flipped.setup.wcsCode).toBe('G55');
    expect(flipped.setup.wcsOrigin).toBe('stock-bottom-front-left');
    expect(flipPointForSetup({ x: 10, y: 10, z: 19 }, topCenter, 'x')).toEqual({
      x: 10,
      y: 50,
      z: 0,
    });
  });

  it('computes SMW plate and Hobby Mod Vise keep-out boxes and detects rapid collisions', () => {
    const stock = {
      min: { x: -50, y: -30, z: 0 },
      max: { x: 50, y: 30, z: 19 },
      wcsOriginMm: { x: 0, y: 0, z: 19 },
    };
    const keepOuts = computeFixtureKeepOuts('smw-and-vise', stock);
    expect(keepOuts).toHaveLength(3);

    const safeHits = checkToolpathFixtureCollisions(
      [{ start: { x: 0, y: -45, z: 25 }, end: { x: 0, y: 45, z: 25 }, kind: 'rapid' }],
      keepOuts,
      1.5,
    );
    expect(safeHits).toEqual([]);

    const crashHits = checkToolpathFixtureCollisions(
      [{ start: { x: 0, y: -45, z: -2 }, end: { x: 0, y: 45, z: -2 }, kind: 'rapid' }],
      keepOuts,
      1.5,
    );
    expect(crashHits.length).toBeGreaterThanOrEqual(2);
  });

  it('generates self-contained printable Setup Sheet HTML with probing checklist & warnings', () => {
    const stock = {
      min: { x: -50, y: -30, z: 0 },
      max: { x: 50, y: 30, z: 19 },
      wcsOriginMm: { x: -50, y: -30, z: 19 },
    };
    const html = generateSetupSheetHtml({
      projectName: 'Bracket <Test>',
      setup: { ...DEFAULT_CAM_SETUP, wcsCode: 'G54', wcsOrigin: 'stock-top-front-left' },
      stock,
      fixturePreset: 'smw-and-vise',
      keepOuts: computeFixtureKeepOuts('smw-and-vise', stock),
      flipped: true,
      flipAxis: 'x',
      tools: DEFAULT_CAM_TOOLS,
      operations: [DEFAULT_FINISHING_OP],
      estimatedMinutes: 4.5,
    });
    expect(html).toContain('Bracket &lt;Test&gt;');
    expect(html).toContain('M495');
    expect(html).toContain('M491');
    expect(html).toContain('100.0 x 60.0 x 19.0 mm');
    expect(html).toContain('3D Parallel Finishing');
    expect(html).toContain('4.5 min');
  });

  it('gates v1 setup controls behind camV1 feature flag in CamSetupPanel', () => {
    const stock = {
      min: { x: -50, y: -30, z: 0 },
      max: { x: 50, y: 30, z: 19 },
      wcsOriginMm: { x: 0, y: 0, z: 19 },
    };

    setFeatureFlagOverride('camV1', false);
    const legacyHtml = renderToStaticMarkup(
      createElement(CamSetupPanel, {
        setup: DEFAULT_CAM_SETUP,
        stockPreview: stock,
        onChange: () => undefined,
        onApply: () => undefined,
        onCancel: () => undefined,
      }),
    );
    expect(legacyHtml).not.toContain('cam-setup-wcs-10pt');
    expect(legacyHtml).not.toContain('cam-setup-sheet-btn');

    setFeatureFlagOverride('camV1', true);
    const v1Html = renderToStaticMarkup(
      createElement(CamSetupPanel, {
        setup: DEFAULT_CAM_SETUP,
        stockPreview: stock,
        onChange: () => undefined,
        onApply: () => undefined,
        onCancel: () => undefined,
      }),
    );
    expect(v1Html).toContain('cam-setup-wcs-10pt');
    expect(v1Html).toContain('G59.3');
    expect(v1Html).toContain('cam-setup-fixture');
    expect(v1Html).toContain('cam-setup-sheet-btn');
  });
});
