import { describe, expect, it } from 'vitest';
import type { CamOverlaySpec, CamHeightfieldVisualInput } from '@3da/core';
import { buildControllerRailChromeInputs } from './meshScreenAdapter';

const SAMPLE_STOCK: CamHeightfieldVisualInput = {
  stock: {
    min: { x: 0, y: 0, z: 0 },
    max: { x: 100, y: 60, z: 18 },
    wcsOriginMm: { x: 50, y: 30, z: 18 },
  },
  nx: 2,
  ny: 2,
  heights: new Float32Array([18, 18, 18, 18]),
  materialTone: 'wood',
};

const SAMPLE_CAM_OVERLAY: CamOverlaySpec = {
  stock: SAMPLE_STOCK.stock,
  segments: [],
};

function makeDeps(args: {
  renderActive: boolean;
  showCarvedStock: boolean;
  carvedStockVisual: CamHeightfieldVisualInput | null;
  camOverlay?: CamOverlaySpec | null;
}): Parameters<typeof buildControllerRailChromeInputs>[0] {
  return {
    uiMode: 'part',
    cam: {
      active: false,
      carvedStockVisual: args.carvedStockVisual,
      overlay: args.camOverlay ?? null,
    },
    scanMode: { active: false, worldClouds: [] },
    meshMode: { active: false, toolPreview: null },
    motionMode: { motionDisplay: undefined },
    renderMode: {
      active: args.renderActive,
      showCarvedStock: args.showCarvedStock,
      renderLook: {
        active: args.renderActive,
        presetId: 'raking-relief',
        keyAzimuthDeg: 35,
        keyElevationDeg: 18,
        keyIntensity: 2.35,
        ambientFill: 0.22,
        softShadows: true,
        creviceAo: true,
        creviceStrength: 0.68,
        finish: 'hardwood',
        slopeContrast: true,
        woodGrain: true,
        cleanView: true,
        hideGrid: true,
      },
    },
    solids: [],
  } as unknown as Parameters<typeof buildControllerRailChromeInputs>[0];
}

describe('buildControllerRailChromeInputs Render Mode CAM overlay gating', () => {
  it('sets cleanStockView true with empty segments when showing carved stock in Render Mode', () => {
    const out = buildControllerRailChromeInputs(
      makeDeps({
        renderActive: true,
        showCarvedStock: true,
        carvedStockVisual: SAMPLE_STOCK,
        camOverlay: SAMPLE_CAM_OVERLAY,
      }),
    );
    expect(out.uiMode).toBe('render');
    expect(out.camOverlay?.cleanStockView).toBe(true);
    expect(out.camOverlay?.segments).toEqual([]);
    expect(out.camOverlay?.heightfield).toBe(SAMPLE_STOCK);
  });

  it('hides camOverlay completely in Render Mode when carved stock is disabled or absent', () => {
    const hidden = buildControllerRailChromeInputs(
      makeDeps({
        renderActive: true,
        showCarvedStock: false,
        carvedStockVisual: SAMPLE_STOCK,
        camOverlay: SAMPLE_CAM_OVERLAY,
      }),
    );
    expect(hidden.camOverlay).toBeNull();

    const absent = buildControllerRailChromeInputs(
      makeDeps({
        renderActive: true,
        showCarvedStock: true,
        carvedStockVisual: null,
        camOverlay: SAMPLE_CAM_OVERLAY,
      }),
    );
    expect(absent.camOverlay).toBeNull();
  });

  it('preserves cam.overlay untouched outside Render Mode', () => {
    const out = buildControllerRailChromeInputs(
      makeDeps({
        renderActive: false,
        showCarvedStock: false,
        carvedStockVisual: SAMPLE_STOCK,
        camOverlay: SAMPLE_CAM_OVERLAY,
      }),
    );
    expect(out.camOverlay).toBe(SAMPLE_CAM_OVERLAY);
  });
});
