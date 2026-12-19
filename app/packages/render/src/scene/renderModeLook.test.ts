import { describe, expect, it } from 'vitest';
import type { CamHeightfieldVisualInput, RenderLookSpec } from '@3da/core';
import {
  computeSphericalLightDir,
  paintRenderModeHeightfieldCells,
  renderLookSignature,
  resolveRenderFinishProfile,
} from '../index';

const BASE_LOOK: RenderLookSpec = {
  active: true,
  presetId: 'raking-relief',
  keyAzimuthDeg: 35,
  keyElevationDeg: 18,
  keyIntensity: 2.35,
  ambientFill: 0.22,
  softShadows: true,
  creviceAo: true,
  creviceStrength: 0.7,
  finish: 'hardwood',
  slopeContrast: true,
  woodGrain: false,
  cleanView: false,
  hideGrid: true,
};

describe('renderModeLook & camHeightfieldRenderShading', () => {
  it('computes unit spherical light direction (+Z up, low elevation yields low Z)', () => {
    const low = computeSphericalLightDir(35, 18);
    const high = computeSphericalLightDir(35, 59);
    const lowLen = Math.hypot(low.x, low.y, low.z);
    const highLen = Math.hypot(high.x, high.y, high.z);
    expect(lowLen).toBeCloseTo(1, 5);
    expect(highLen).toBeCloseTo(1, 5);
    expect(low.z).toBeLessThan(high.z);
    expect(low.z).toBeCloseTo(Math.sin((18 * Math.PI) / 180), 4);
  });

  it('produces stable signatures and resolves all finish profiles', () => {
    expect(renderLookSignature(null)).toBe('off');
    expect(renderLookSignature({ ...BASE_LOOK, active: false })).toBe('off');
    expect(renderLookSignature(BASE_LOOK)).not.toBe(
      renderLookSignature({ ...BASE_LOOK, finish: 'clay' }),
    );
    expect(resolveRenderFinishProfile('walnut').textureKind).toBe('wood');
    expect(resolveRenderFinishProfile('brushed-aluminium').metalness).toBeGreaterThan(0.5);
    expect(resolveRenderFinishProfile('clay').roughness).toBeGreaterThan(0.85);
  });

  it('darkens carved crevice troughs & steep walls vs flat top face', () => {
    const nx = 9;
    const ny = 9;
    const heights = new Float32Array(nx * ny).fill(18);
    // Carve a deep crisp groove/pocket in the center.
    for (let y = 3; y <= 5; y += 1) {
      for (let x = 3; x <= 5; x += 1) {
        heights[y * nx + x] = 12;
      }
    }
    const input: CamHeightfieldVisualInput = {
      stock: {
        min: { x: 0, y: 0, z: 0 },
        max: { x: 90, y: 90, z: 18 },
        wcsOriginMm: { x: 0, y: 0, z: 18 },
      },
      nx,
      ny,
      heights,
      materialTone: 'wood',
    };
    const pos = new Float32Array(nx * ny * 3);
    const texels = new Uint8Array(nx * ny * 4);
    paintRenderModeHeightfieldCells(input, pos, texels, BASE_LOOK);

    const rgbSum = (buf: Uint8Array, i: number): number =>
      (buf[i] ?? 0) + (buf[i + 1] ?? 0) + (buf[i + 2] ?? 0);
    const flatIdx = (0 * nx + 0) * 4;
    const wallIdx = (4 * nx + 3) * 4;
    const pocketIdx = (4 * nx + 4) * 4;
    const flatLum = rgbSum(texels, flatIdx);
    const wallLum = rgbSum(texels, wallIdx);
    const pocketLum = rgbSum(texels, pocketIdx);
    expect(wallLum).toBeLessThan(flatLum);
    expect(pocketLum).toBeLessThan(flatLum);
    expect(texels[pocketIdx + 3]).toBe(255);
  });

  it('paints gouge mask cells bright red regardless of finish', () => {
    const nx = 3;
    const ny = 3;
    const heights = new Float32Array(nx * ny).fill(18);
    const gougeMask = new Uint8Array(nx * ny);
    gougeMask[4] = 1;
    const input: CamHeightfieldVisualInput = {
      stock: {
        min: { x: 0, y: 0, z: 0 },
        max: { x: 30, y: 30, z: 18 },
        wcsOriginMm: { x: 0, y: 0, z: 18 },
      },
      nx,
      ny,
      heights,
      gougeMask,
      materialTone: 'metal',
    };
    const pos = new Float32Array(nx * ny * 3);
    const texels = new Uint8Array(nx * ny * 4);
    paintRenderModeHeightfieldCells(input, pos, texels, { ...BASE_LOOK, finish: 'clay' });
    const gIdx = 4 * 4;
    expect(texels[gIdx]).toBe(229);
    expect(texels[gIdx + 1]).toBe(83);
    expect(texels[gIdx + 2]).toBe(75);
  });
});
