import type { CamHeightfieldVisualInput, RenderLookSpec } from '@3da/core';
import { resolveRenderFinishProfile } from './renderModeLook';

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function sampleZ(
  heights: Float32Array,
  nx: number,
  ny: number,
  ix: number,
  iy: number,
  fallback: number,
): number {
  const cx = ix < 0 ? 0 : ix >= nx ? nx - 1 : ix;
  const cy = iy < 0 ? 0 : iy >= ny ? ny - 1 : iy;
  return heights[cy * nx + cx] ?? fallback;
}

/**
 * Multi-radius local ambient occlusion factor in `[0.25, 1.0]`.
 * Darkens recessed grooves, star points, stripe valleys, and V-bit crevices while leaving flat crests bright.
 */
function computeCreviceAo(
  heights: Float32Array,
  nx: number,
  ny: number,
  ix: number,
  iy: number,
  z: number,
  strength: number,
  hSpan: number,
): number {
  if (strength <= 0.001) return 1;
  const radii = [1, 2, 4] as const;
  const weights = [0.5, 0.32, 0.18] as const;
  const normScale = Math.max(0.5, Math.min(4.0, hSpan * 0.25));
  let occ = 0;
  for (let ri = 0; ri < radii.length; ri += 1) {
    const r = radii[ri] ?? 1;
    let sum = 0;
    let cnt = 0;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const nz = sampleZ(heights, nx, ny, ix + dx * r, iy + dy * r, z);
        if (nz > z) {
          sum += Math.min(1, (nz - z) / normScale);
        }
        cnt += 1;
      }
    }
    occ += (cnt > 0 ? sum / cnt : 0) * (weights[ri] ?? 0);
  }
  return Math.max(0.22, 1 - occ * strength * 1.45);
}

function computeSlopeFactor(
  heights: Float32Array,
  nx: number,
  ny: number,
  ix: number,
  iy: number,
  z: number,
  dxMm: number,
  dyMm: number,
): number {
  const zL = sampleZ(heights, nx, ny, ix - 1, iy, z);
  const zR = sampleZ(heights, nx, ny, ix + 1, iy, z);
  const zD = sampleZ(heights, nx, ny, ix, iy - 1, z);
  const zU = sampleZ(heights, nx, ny, ix, iy + 1, z);
  const dzdx = (zR - zL) / (2 * dxMm);
  const dzdy = (zU - zD) / (2 * dyMm);
  return Math.max(0, Math.min(1, 1 - 1 / Math.sqrt(dzdx * dzdx + dzdy * dzdy + 1)));
}

function writeCellRgba(
  texels: Uint8Array,
  p4: number,
  rgb: readonly [number, number, number],
  textureKind: 'none' | 'wood' | 'brushed',
  woodGrain: boolean,
  ix: number,
  iy: number,
  carveFactor: number,
  shade: number,
): void {
  let [r, g, b] = rgb;
  if (textureKind === 'wood') {
    if (woodGrain) {
      const grain =
        Math.sin(iy * 0.34 + Math.sin(ix * 0.07) * 1.9) * 14 + Math.sin(iy * 0.96 + ix * 0.025) * 6;
      r += grain;
      g += grain * 0.78;
      b += grain * 0.52;
    }
    const carveTint = 1 - carveFactor * 0.09;
    r *= carveTint;
    g *= carveTint * 0.97;
    b *= carveTint * 0.92;
  } else if (textureKind === 'brushed') {
    const brush = Math.sin(iy * 1.7 + Math.sin(ix * 0.08)) * 5;
    r += brush;
    g += brush;
    b += brush;
  }
  texels[p4] = clampByte(r * shade);
  texels[p4 + 1] = clampByte(g * shade);
  texels[p4 + 2] = clampByte(b * shade);
  texels[p4 + 3] = 255;
}

/**
 * Paints carved CAM heightfield cells with slope-based contrast, multi-radius crevice AO,
 * finish palette overrides, and optional directional wood grain (non-destructive display shading).
 */
export function paintRenderModeHeightfieldCells(
  input: CamHeightfieldVisualInput,
  positions: Float32Array,
  texels: Uint8Array,
  look: RenderLookSpec,
): number {
  const { nx, ny, heights, gougeMask, stock } = input;
  const dxMm = Math.max(0.05, (stock.max.x - stock.min.x) / Math.max(1, nx - 1));
  const dyMm = Math.max(0.05, (stock.max.y - stock.min.y) / Math.max(1, ny - 1));
  const hSpan = Math.max(0.05, stock.max.z - stock.min.z);
  const finishKey =
    look.finish === 'scene'
      ? input.materialTone === 'wood'
        ? 'hardwood'
        : 'brushed-aluminium'
      : look.finish;
  const profile = resolveRenderFinishProfile(finishKey);
  const aoStrength = look.creviceAo ? Math.max(0, Math.min(1, look.creviceStrength)) : 0;

  let updated = 0;
  for (let iy = 0; iy < ny; iy += 1) {
    for (let ix = 0; ix < nx; ix += 1) {
      const i = iy * nx + ix;
      const p4 = i * 4;
      const z = heights[i] ?? stock.max.z;
      positions[i * 3 + 2] = z;
      if ((gougeMask?.[i] ?? 0) > 0) {
        texels[p4] = 229;
        texels[p4 + 1] = 83;
        texels[p4 + 2] = 75;
        texels[p4 + 3] = 255;
        updated += 1;
        continue;
      }
      const slope = computeSlopeFactor(heights, nx, ny, ix, iy, z, dxMm, dyMm);
      const ao = computeCreviceAo(heights, nx, ny, ix, iy, z, aoStrength, hSpan);
      const depthRatio = Math.max(0, Math.min(1, (stock.max.z - z) / hSpan));
      const slopeShade = look.slopeContrast
        ? 1 - slope * 0.62 - depthRatio * 0.16
        : 1 - depthRatio * 0.18;
      const carveFactor = Math.max(0, Math.min(1, (stock.max.z - z) / 0.15));
      writeCellRgba(
        texels,
        p4,
        profile.rgb,
        profile.textureKind,
        look.woodGrain,
        ix,
        iy,
        carveFactor,
        Math.max(0.18, Math.min(1.08, ao * slopeShade)),
      );
      updated += 1;
    }
  }
  return updated;
}
