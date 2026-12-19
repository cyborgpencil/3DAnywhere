import { describe, expect, it } from 'vitest';
import {
  collidesToolPoint,
  computeSimCellSizeMm,
  createSimHeightfield,
  measureHeightfield,
  renderHeightfieldToRgba,
  stampCutSegment,
  stampToolPoint,
  toToolSpecMap,
  toolProfileOffsetMm,
} from './cncSimHeightfield';
import type { CncStockBounds } from './types';

function makeStock(widthMm: number, heightMm: number, thicknessMm = 6): CncStockBounds {
  return {
    minX: 0,
    minY: 0,
    maxX: widthMm,
    maxY: heightMm,
    widthMm,
    heightMm,
    thicknessMm,
  };
}

describe('cncSimHeightfield', () => {
  it('computes cell size >= 0.25 mm and stamps flat T1/T2 radius and depth accurately', () => {
    expect(computeSimCellSizeMm(70, 50)).toBe(0.25);
    expect(computeSimCellSizeMm(300, 250)).toBeCloseTo(0.5, 5);

    const hf = createSimHeightfield(makeStock(20, 20, 6), 0.25);
    stampToolPoint(hf, 10, 10, -2, 1);

    // Center cell near (10, 10) is stamped to -2.
    const centerCol = Math.floor(10 / 0.25);
    const centerRow = Math.floor((20 - 10) / 0.25);
    expect(hf.cells[centerRow * hf.cols + centerCol]).toBeCloseTo(-2, 5);

    // Cell at distance 1.4 mm (< 1.5875) is cut; cell at 2.0 mm (> 1.5875) is uncut (0).
    const insideCol = Math.floor(11.3 / 0.25);
    const outsideCol = Math.floor(12.2 / 0.25);
    expect(hf.cells[centerRow * hf.cols + insideCol]).toBeCloseTo(-2, 5);
    expect(hf.cells[centerRow * hf.cols + outsideCol]).toBe(0);

    // T2 (radius 3 mm) cuts at distance 2.5 mm.
    stampToolPoint(hf, 10, 10, -1, 2);
    const t2Col = Math.floor(12.4 / 0.25);
    expect(hf.cells[centerRow * hf.cols + t2Col]).toBeCloseTo(-1, 5);
  });

  it('stamps V-bit 60 deg profile with ~0.35 mm width at depth 0.3 mm', () => {
    const hf = createSimHeightfield(makeStock(10, 10, 6), 0.05);
    stampToolPoint(hf, 5, 5, -0.3, 3);
    const row = Math.floor((10 - 5) / 0.05);
    let cutCols = 0;
    for (let col = 0; col < hf.cols; col += 1) {
      if ((hf.cells[row * hf.cols + col] ?? 0) < -1e-6) {
        cutCols += 1;
      }
    }
    const widthMm = cutCols * hf.cellSizeMm;
    expect(widthMm).toBeGreaterThan(0.28);
    expect(widthMm).toBeLessThan(0.42);
  });

  it('measures slot volume accurately and ignores volume below stock bottom', () => {
    // 10 mm edge-to-edge slot with T1 (width 3.175 mm), 1 mm deep => ~31.75 mm3
    const hf = createSimHeightfield(makeStock(10, 20, 6), 0.25);
    stampCutSegment(hf, { x: 0, y: 10, z: -1 }, { x: 10, y: 10, z: -1 }, 1, 1);
    const measured = measureHeightfield(hf);
    const oneCellColVol = 3.175 * 1 * hf.cellSizeMm;
    expect(Math.abs(measured.removedVolumeMm3 - 31.75)).toBeLessThan(oneCellColVol + 1.5);
    expect(measured.paintedCells).toBeGreaterThan(0);

    // Cutting to -10 mm on 6 mm stock never counts volume below -6 mm.
    const hfDeep = createSimHeightfield(makeStock(10, 20, 6), 0.25);
    stampCutSegment(hfDeep, { x: 0, y: 10, z: -10 }, { x: 10, y: 10, z: -10 }, 1, 1);
    const measuredDeep = measureHeightfield(hfDeep);
    expect(measuredDeep.removedVolumeMm3).toBeCloseTo(measured.removedVolumeMm3 * 6, 4);
    expect(Math.abs(measuredDeep.removedVolumeMm3 - 31.75 * 6)).toBeLessThan(
      10 * 6 * hfDeep.cellSizeMm,
    );
  });

  it('detects collisions inside uncut material and passes above it', () => {
    const hf = createSimHeightfield(makeStock(20, 20, 6), 0.25);
    expect(collidesToolPoint(hf, 10, 10, 1, 1)).toBe(false);
    expect(collidesToolPoint(hf, 10, 10, 0, 1)).toBe(false);
    expect(collidesToolPoint(hf, 10, 10, -0.5, 1)).toBe(true);

    stampToolPoint(hf, 10, 10, -2, 1);
    // Inside the cleared pocket at Z = -1.5, T1 no longer collides.
    expect(collidesToolPoint(hf, 10, 10, -1.5, 1)).toBe(false);
    // Deeper than cleared floor at Z = -2.5 still collides.
    expect(collidesToolPoint(hf, 10, 10, -2.5, 1)).toBe(true);
  });

  it('renders RGBA colours for top, intermediate, cut-through, and out-of-bounds cells', () => {
    const hf = createSimHeightfield(makeStock(4, 4, 6), 1);
    // Row 0 = top (y=3.5), Row 3 = bottom (y=0.5)
    hf.cells[0] = 0; // stock top -> #c9b79a (201, 183, 154)
    hf.cells[1] = -3; // mid depth
    hf.cells[2] = -6.2; // cut through -> #2a2118 (42, 33, 24)
    const rgba = renderHeightfieldToRgba(hf);

    expect([rgba[0], rgba[1], rgba[2], rgba[3]]).toEqual([201, 183, 154, 255]);
    expect(rgba[4]).toBeGreaterThan(74);
    expect(rgba[4]).toBeLessThan(201);
    expect([rgba[8], rgba[9], rgba[10], rgba[11]]).toEqual([42, 33, 24, 255]);
  });

  it('uses custom toolSpecs for bull nose and tapered ball heightfield profiles', () => {
    const map = toToolSpecMap([
      {
        id: 't-bull',
        number: 10,
        label: 'T10 Bull',
        shortLabel: 'T10 Bull',
        kind: 'bull',
        diameterMm: 6,
        cornerRadiusMm: 1,
      },
      {
        id: 't-taper',
        number: 11,
        label: 'T11 Taper',
        shortLabel: 'T11 Taper',
        kind: 'tapered',
        diameterMm: 3.175,
        angleDeg: 5.4,
        tipDiameterMm: 0.5,
      },
    ]);
    expect(toolProfileOffsetMm(10, 1.5, map)).toBe(0);
    expect(toolProfileOffsetMm(10, 2.8, map)).toBeGreaterThan(0.1);
    expect(toolProfileOffsetMm(11, 0, map)).toBeCloseTo(0, 5);
    expect(toolProfileOffsetMm(11, 0.25, map)).toBeCloseTo(0.25, 5);
    expect(toolProfileOffsetMm(11, 1, map)).toBeGreaterThan(1);
  });
});
