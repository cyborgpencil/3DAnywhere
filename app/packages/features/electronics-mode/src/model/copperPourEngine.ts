import {
  EndType,
  FillRule,
  JoinType,
  PointInPolygonResult,
  areaD,
  differenceD,
  inflatePathsD,
  intersectD,
  pointInPolygonD,
  rectClipLinesD,
  type PathD,
  type PathsD,
} from 'clipper2-ts';
import type {
  ElectronicsPointMm,
  ElectronicsProjectData,
  PcbCopperLayer,
  PcbCopperPour,
} from '@3da/core';
import { roundMm } from './geometry';
import type { WorldPad } from './ratsnest';

const DIGITS = 4;
const MITER = 2;

export type PourHatchLine = {
  readonly x1Mm: number;
  readonly y1Mm: number;
  readonly x2Mm: number;
  readonly y2Mm: number;
};

export type PourThermalSpoke = PourHatchLine & { readonly widthMm: number };

export type ComputedPourRegion = {
  readonly pourId: string;
  readonly netId: string;
  readonly layer: PcbCopperLayer;
  readonly fillStyle: 'solid' | 'hatched';
  readonly polygonsMm: readonly (readonly ElectronicsPointMm[])[];
  readonly hatchLinesMm: readonly PourHatchLine[];
  readonly thermalSpokesMm: readonly PourThermalSpoke[];
  readonly orphanCountRemoved: number;
};

function toPathD(pts: readonly ElectronicsPointMm[]): PathD {
  return pts.map((p) => ({ x: p.xMm, y: p.yMm }));
}

function fromPathD(path: PathD): readonly ElectronicsPointMm[] {
  return path.map((p) => ({ xMm: roundMm(p.x), yMm: roundMm(p.y) }));
}

function circlePathD(cx: number, cy: number, radiusMm: number, segs = 14): PathD {
  const out: PathD = [];
  for (let i = 0; i < segs; i += 1) {
    const a = (i / segs) * Math.PI * 2;
    out.push({ x: cx + Math.cos(a) * radiusMm, y: cy + Math.sin(a) * radiusMm });
  }
  return out;
}

function rectPathD(cx: number, cy: number, w: number, h: number): PathD {
  const hw = w / 2;
  const hh = h / 2;
  return [
    { x: cx - hw, y: cy - hh },
    { x: cx + hw, y: cy - hh },
    { x: cx + hw, y: cy + hh },
    { x: cx - hw, y: cy + hh },
  ];
}

function buildExclusionPaths(
  data: ElectronicsProjectData,
  pour: PcbCopperPour,
  worldPads: readonly WorldPad[],
): { readonly exclusions: PathsD; readonly spokes: PourThermalSpoke[] } {
  const exclusions: PathsD = [];
  const spokes: PourThermalSpoke[] = [];
  const iso = pour.isolateMm;

  for (const cut of data.pcb2d.cutouts ?? []) {
    if (cut.pointsMm.length >= 3) {
      exclusions.push(
        ...inflatePathsD(
          [toPathD(cut.pointsMm)],
          iso,
          JoinType.Round,
          EndType.Polygon,
          MITER,
          DIGITS,
        ),
      );
    }
  }
  for (const ko of data.pcb2d.keepouts ?? []) {
    if (ko.kind !== 'copper' || (ko.layer !== 'all' && ko.layer !== pour.layer)) continue;
    if (ko.pointsMm.length >= 3) exclusions.push(toPathD(ko.pointsMm));
  }
  for (const hole of data.pcb2d.mountingHoles ?? []) {
    exclusions.push(circlePathD(hole.xMm, hole.yMm, hole.drillMm / 2 + iso));
  }
  for (const tr of data.pcb2d.traces) {
    if (tr.layer !== pour.layer || tr.netId === pour.netId) continue;
    const seg: PathD = [
      { x: tr.x1Mm, y: tr.y1Mm },
      { x: tr.x2Mm, y: tr.y2Mm },
    ];
    exclusions.push(
      ...inflatePathsD([seg], tr.widthMm / 2 + iso, JoinType.Round, EndType.Round, MITER, DIGITS),
    );
  }
  for (const v of data.pcb2d.vias) {
    if (v.netId === pour.netId) continue;
    exclusions.push(circlePathD(v.xMm, v.yMm, v.diameterMm / 2 + iso));
  }
  for (const pad of worldPads) {
    const onLayer = pad.kind === 'tht' || pad.side === pour.layer;
    if (!onLayer) continue;
    if (pad.netId === pour.netId) {
      if (pour.thermalRelief) {
        const half = Math.max(pad.wMm, pad.hMm) / 2;
        exclusions.push(circlePathD(pad.xMm, pad.yMm, half + iso));
        const reach = half + iso + 0.45;
        const sw = pour.thermalSpokeWidthMm ?? 0.35;
        spokes.push(
          {
            x1Mm: roundMm(pad.xMm - reach),
            y1Mm: pad.yMm,
            x2Mm: roundMm(pad.xMm + reach),
            y2Mm: pad.yMm,
            widthMm: sw,
          },
          {
            x1Mm: pad.xMm,
            y1Mm: roundMm(pad.yMm - reach),
            x2Mm: pad.xMm,
            y2Mm: roundMm(pad.yMm + reach),
            widthMm: sw,
          },
        );
      }
      continue;
    }
    exclusions.push(rectPathD(pad.xMm, pad.yMm, pad.wMm + iso * 2, pad.hMm + iso * 2));
  }
  return { exclusions, spokes };
}

function removeOrphanIslands(
  polys: PathsD,
  data: ElectronicsProjectData,
  pour: PcbCopperPour,
  worldPads: readonly WorldPad[],
): { readonly kept: PathsD; readonly removedCount: number } {
  if (!pour.removeOrphans) return { kept: polys, removedCount: 0 };
  const anchors = [
    ...worldPads
      .filter((p) => p.netId === pour.netId && (p.kind === 'tht' || p.side === pour.layer))
      .map((p) => ({ x: p.xMm, y: p.yMm })),
    ...data.pcb2d.vias.filter((v) => v.netId === pour.netId).map((v) => ({ x: v.xMm, y: v.yMm })),
    ...data.pcb2d.traces
      .filter((t) => t.netId === pour.netId && t.layer === pour.layer)
      .map((t) => ({ x: t.x1Mm, y: t.y1Mm })),
  ];
  const kept: PathsD = [];
  let removedCount = 0;
  for (const poly of polys) {
    if (areaD(poly) < 0) {
      kept.push(poly);
      continue;
    }
    const connected = anchors.some(
      (pt) => pointInPolygonD(pt, poly) !== PointInPolygonResult.IsOutside,
    );
    if (connected) kept.push(poly);
    else removedCount += 1;
  }
  return { kept, removedCount };
}

function buildHatchLines(polys: PathsD, spacingMm: number): readonly PourHatchLine[] {
  if (polys.length === 0) return [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const poly of polys) {
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }
  if (!Number.isFinite(minX)) return [];
  const step = Math.max(0.6, spacingMm);
  const clipRect = { left: minX, top: minY, right: maxX, bottom: maxY };
  const rawLines: PathsD = [];
  const span = maxY - minY;
  for (let x = minX - span; x <= maxX + span; x += step) {
    rawLines.push([
      { x, y: minY },
      { x: x + span, y: maxY },
    ]);
  }
  const clipped = rectClipLinesD(clipRect, rawLines, DIGITS);
  const out: PourHatchLine[] = [];
  for (const line of clipped) {
    if (line.length < 2) continue;
    const a = line[0];
    const b = line[line.length - 1];
    if (!a || !b) continue;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const inside = polys.some(
      (poly) =>
        areaD(poly) > 0 &&
        pointInPolygonD({ x: mx, y: my }, poly) !== PointInPolygonResult.IsOutside,
    );
    if (inside) {
      out.push({ x1Mm: roundMm(a.x), y1Mm: roundMm(a.y), x2Mm: roundMm(b.x), y2Mm: roundMm(b.y) });
    }
  }
  return out;
}

/**
 * Computes filled copper pour regions via `clipper2-ts` honoring rank priority,
 * board outline inset, cutouts, keepouts, foreign-net clearance, thermal relief spokes,
 * orphan removal, and solid/hatched fill.
 */
export function computeAllCopperPours(
  data: ElectronicsProjectData,
  worldPads: readonly WorldPad[],
): readonly ComputedPourRegion[] {
  const pours = [...(data.pcb2d.pours ?? [])].sort((a, b) => a.rank - b.rank);
  if (pours.length === 0) return [];
  const board = data.pcb2d.boardOutlineMm;
  const boardClip: PathsD =
    board.length >= 3
      ? inflatePathsD([toPathD(board)], -0.3, JoinType.Miter, EndType.Polygon, MITER, DIGITS)
      : [];
  const higherByLayer = new Map<PcbCopperLayer, PathsD>();
  const results: ComputedPourRegion[] = [];

  for (const pour of pours) {
    let region: PathsD = [toPathD(pour.outlineMm)];
    if (boardClip.length > 0) {
      region = intersectD(region, boardClip, FillRule.NonZero, DIGITS);
    }
    const { exclusions, spokes } = buildExclusionPaths(data, pour, worldPads);
    const higher = higherByLayer.get(pour.layer) ?? [];
    if (higher.length > 0) {
      exclusions.push(
        ...inflatePathsD(higher, pour.isolateMm, JoinType.Round, EndType.Polygon, MITER, DIGITS),
      );
    }
    if (exclusions.length > 0 && region.length > 0) {
      region = differenceD(region, exclusions, FillRule.NonZero, DIGITS);
    }
    const { kept, removedCount } = removeOrphanIslands(region, data, pour, worldPads);
    const prevLayer = higherByLayer.get(pour.layer) ?? [];
    higherByLayer.set(pour.layer, [...prevLayer, ...kept]);
    const positive = kept.filter((p) => Math.abs(areaD(p)) >= 0.05);
    results.push({
      pourId: pour.id,
      netId: pour.netId,
      layer: pour.layer,
      fillStyle: pour.fillStyle,
      polygonsMm: positive.map(fromPathD),
      hatchLinesMm:
        pour.fillStyle === 'hatched' ? buildHatchLines(positive, pour.hatchSpacingMm ?? 1.2) : [],
      thermalSpokesMm: pour.thermalRelief ? spokes : [],
      orphanCountRemoved: removedCount,
    });
  }
  return results;
}
