import { describe, expect, it } from 'vitest';
import type { CamStockBox, CncExportSettings } from '@3da/core';
import { buildCam25dInputFromSvgCncLayer } from './svgCncBridge';
import { generateCam25dToolpath } from '../../../features/cam-mode/src/cam25dPocketVcarve';

const SAMPLE_CNC: CncExportSettings = {
  profile: 'carvera-air',
  stockZMm: 6,
  stockMarginMm: 5,
  stepDownMm: 1.5,
  stepoverPercent: 40,
  climb: true,
  tabsEnabled: true,
  tabCount: 4,
  tabWidthMm: 4,
  tabHeightMm: 1.5,
  feedMmPerMin: 600,
  plungeMmPerMin: 200,
  spindleRpm: 12000,
  safeZMm: 5,
  layers: {},
};

const SAMPLE_STOCK: CamStockBox = {
  min: { x: 0, y: 0, z: 0 },
  max: { x: 40, y: 40, z: 6 },
  wcsOriginMm: { x: 0, y: 0, z: 6 },
};

describe('svgCncBridge', () => {
  it('converts SVG Mode CNC layer settings into shared 2.5D CAM contour & pocket inputs', () => {
    const loops = {
      regions: [
        {
          outer: [
            { x: 5, y: 5 },
            { x: 35, y: 5 },
            { x: 35, y: 35 },
            { x: 5, y: 35 },
          ],
          islands: [],
        },
      ],
      openChains: [],
    };
    expect(
      buildCam25dInputFromSvgCncLayer({
        settings: SAMPLE_CNC,
        layerOp: { operation: 'off', depthMm: 2, tool: 't1' },
        loops,
        stock: SAMPLE_STOCK,
      }),
    ).toBeNull();

    const contourInput = buildCam25dInputFromSvgCncLayer({
      settings: SAMPLE_CNC,
      layerOp: { operation: 'profile-outside', depthMm: 3, tool: 't1' },
      loops,
      stock: SAMPLE_STOCK,
    });
    expect(contourInput?.kind).toBe('contour-2d');
    expect(contourInput?.side).toBe('outside');
    if (!contourInput) return;
    const toolpath = generateCam25dToolpath(contourInput);
    expect(toolpath.passCount).toBe(2);
    expect(toolpath.segments.length).toBeGreaterThan(4);
  });
});
