import type {
  ElectronicsPointMm,
  ElectronicsRotationDeg,
  SchematicPartInstance,
  SchematicSheet,
  SchematicWire,
} from '@3da/core';
import {
  getLibraryPart,
  resolvePartActiveSymbol,
  type ElectronicsLibraryPart,
  type SymbolPin,
} from '../library';

const COORD_EPS = 0.01;

/** Rounds coordinates to 0.001 mm so identical grid points always share canonical keys. */
export function roundMm(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Canonical string key for a schematic point snapped to 0.01 mm precision. */
export function pointKey(xMm: number, yMm: number): string {
  return `${String(Math.round(xMm * 100))},${String(Math.round(yMm * 100))}`;
}

/** True when two schematic coordinates coincide within 0.01 mm. */
export function samePoint(ax: number, ay: number, bx: number, by: number): boolean {
  return Math.abs(ax - bx) <= COORD_EPS && Math.abs(ay - by) <= COORD_EPS;
}

/** Rotates and optionally mirrors (horizontal flip) a local symbol point into world mm. */
export function transformLocalPoint(
  part: Pick<SchematicPartInstance, 'xMm' | 'yMm' | 'rotationDeg' | 'mirrored'>,
  localXMm: number,
  localYMm: number,
): ElectronicsPointMm {
  const mx = part.mirrored ? -localXMm : localXMm;
  const my = localYMm;
  let rx = mx;
  let ry = my;
  if (part.rotationDeg === 90) {
    rx = -my;
    ry = mx;
  } else if (part.rotationDeg === 180) {
    rx = -mx;
    ry = -my;
  } else if (part.rotationDeg === 270) {
    rx = my;
    ry = -mx;
  }
  return { xMm: roundMm(part.xMm + rx), yMm: roundMm(part.yMm + ry) };
}

/** Computes a placed symbol pin's world schematic position in mm. */
export function transformPinWorldMm(
  part: Pick<SchematicPartInstance, 'xMm' | 'yMm' | 'rotationDeg' | 'mirrored'>,
  pin: Pick<SymbolPin, 'xMm' | 'yMm'>,
): ElectronicsPointMm {
  return transformLocalPoint(part, pin.xMm, pin.yMm);
}

/** Next orthogonal rotation step (+90 deg CW). */
export function rotate90Deg(current: ElectronicsRotationDeg): ElectronicsRotationDeg {
  if (current === 0) return 90;
  if (current === 90) return 180;
  if (current === 180) return 270;
  return 0;
}

/** Computes axis-aligned world bounds of a placed part symbol for hit testing and marquee. */
export function partBoundsMm(
  part: SchematicPartInstance,
  libPart: ElectronicsLibraryPart | undefined,
): { readonly minX: number; readonly minY: number; readonly maxX: number; readonly maxY: number } {
  const hw = (libPart?.bodyWidthMm ?? 10) / 2;
  const hh = (libPart?.bodyHeightMm ?? 8) / 2;
  const rotated = part.rotationDeg === 90 || part.rotationDeg === 270;
  const rx = rotated ? hh : hw;
  const ry = rotated ? hw : hh;
  return {
    minX: part.xMm - rx,
    minY: part.yMm - ry,
    maxX: part.xMm + rx,
    maxY: part.yMm + ry,
  };
}

/** Builds 1 or 2 orthogonal wire segments between `start` and `end`. */
export function orthogonalWireSegments(
  start: ElectronicsPointMm,
  end: ElectronicsPointMm,
  horizontalFirst = true,
): readonly {
  readonly x1Mm: number;
  readonly y1Mm: number;
  readonly x2Mm: number;
  readonly y2Mm: number;
}[] {
  const x1 = roundMm(start.xMm);
  const y1 = roundMm(start.yMm);
  const x2 = roundMm(end.xMm);
  const y2 = roundMm(end.yMm);
  if (samePoint(x1, y1, x2, y2)) return [];
  if (Math.abs(x1 - x2) <= COORD_EPS || Math.abs(y1 - y2) <= COORD_EPS) {
    return [{ x1Mm: x1, y1Mm: y1, x2Mm: x2, y2Mm: y2 }];
  }
  const elbowX = horizontalFirst ? x2 : x1;
  const elbowY = horizontalFirst ? y1 : y2;
  return [
    { x1Mm: x1, y1Mm: y1, x2Mm: elbowX, y2Mm: elbowY },
    { x1Mm: elbowX, y1Mm: elbowY, x2Mm: x2, y2Mm: y2 },
  ];
}

/** True when point `(px, py)` lies strictly inside wire segment `seg` (not at either endpoint). */
export function isPointOnSegmentInterior(
  px: number,
  py: number,
  seg: Pick<SchematicWire, 'x1Mm' | 'y1Mm' | 'x2Mm' | 'y2Mm'>,
): boolean {
  if (samePoint(px, py, seg.x1Mm, seg.y1Mm) || samePoint(px, py, seg.x2Mm, seg.y2Mm)) {
    return false;
  }
  const dx = seg.x2Mm - seg.x1Mm;
  const dy = seg.y2Mm - seg.y1Mm;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= COORD_EPS * COORD_EPS) return false;
  const t = ((px - seg.x1Mm) * dx + (py - seg.y1Mm) * dy) / lenSq;
  if (t <= COORD_EPS || t >= 1 - COORD_EPS) return false;
  const projX = seg.x1Mm + t * dx;
  const projY = seg.y1Mm + t * dy;
  return Math.hypot(px - projX, py - projY) <= 0.15;
}

/** Finds the closest symbol pin within `maxDistMm` of `worldPt` for snap-to-pin wiring. */
export function findNearestPinSnap(
  sheet: SchematicSheet,
  worldPt: ElectronicsPointMm,
  maxDistMm = 2.0,
): { readonly partId: string; readonly pin: SymbolPin; readonly point: ElectronicsPointMm } | null {
  let best: { partId: string; pin: SymbolPin; point: ElectronicsPointMm; dist: number } | null =
    null;
  for (const part of sheet.parts) {
    const lib = getLibraryPart(part.libraryPartId);
    if (!lib) continue;
    const sym = resolvePartActiveSymbol(part, lib);
    for (const pin of sym.pins) {
      const pt = transformPinWorldMm(part, pin);
      const dist = Math.hypot(pt.xMm - worldPt.xMm, pt.yMm - worldPt.yMm);
      if (dist <= maxDistMm && (!best || dist < best.dist)) {
        best = { partId: part.id, pin, point: pt, dist };
      }
    }
  }
  return best ? { partId: best.partId, pin: best.pin, point: best.point } : null;
}

/** Distance from a point to a wire segment in mm (used for wire hit testing). */
export function distanceToSegmentMm(
  px: number,
  py: number,
  seg: Pick<SchematicWire, 'x1Mm' | 'y1Mm' | 'x2Mm' | 'y2Mm'>,
): number {
  const dx = seg.x2Mm - seg.x1Mm;
  const dy = seg.y2Mm - seg.y1Mm;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-6) return Math.hypot(px - seg.x1Mm, py - seg.y1Mm);
  const t = Math.max(0, Math.min(1, ((px - seg.x1Mm) * dx + (py - seg.y1Mm) * dy) / lenSq));
  return Math.hypot(px - (seg.x1Mm + t * dx), py - (seg.y1Mm + t * dy));
}
