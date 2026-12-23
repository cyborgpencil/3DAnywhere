import type {
  ElectronicsPointMm,
  ElectronicsProjectData,
  NodeId,
  PcbCutout,
  PcbMountingHole,
  SketchCircleEntity,
  SketchEntity,
  SketchLineEntity,
  SketchPointEntity,
} from '@3da/core';
import { pointKey, roundMm } from './geometry';

/** Lightweight mechanical sketch contract keeping Electronics Mode decoupled from app stores. */
export type MechanicalSketchSource = {
  readonly id: NodeId;
  readonly name: string;
  readonly entities: Readonly<Record<NodeId, SketchEntity>>;
};

export type ExtractedPcbGeometry = {
  readonly boardOutlineMm: readonly ElectronicsPointMm[];
  readonly cutouts: readonly PcbCutout[];
  readonly mountingHoles: readonly PcbMountingHole[];
  readonly sourceMode: 'loops' | 'bounds';
};

function signedPolygonArea(pts: readonly ElectronicsPointMm[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (!a || !b) continue;
    sum += a.xMm * b.yMm - b.xMm * a.yMm;
  }
  return sum / 2;
}

function normalizeCcw(pts: readonly ElectronicsPointMm[]): readonly ElectronicsPointMm[] {
  const rounded = pts.map((p) => ({ xMm: roundMm(p.xMm), yMm: roundMm(p.yMm) }));
  return signedPolygonArea(rounded) < 0 ? [...rounded].reverse() : rounded;
}

function pointInPolygon(pt: ElectronicsPointMm, poly: readonly ElectronicsPointMm[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const pi = poly[i];
    const pj = poly[j];
    if (!pi || !pj) continue;
    const intersects =
      pi.yMm > pt.yMm !== pj.yMm > pt.yMm &&
      pt.xMm < ((pj.xMm - pi.xMm) * (pt.yMm - pi.yMm)) / (pj.yMm - pi.yMm + 1e-12) + pi.xMm;
    if (intersects) inside = !inside;
  }
  return inside;
}

function centroidOf(poly: readonly ElectronicsPointMm[]): ElectronicsPointMm {
  let sx = 0;
  let sy = 0;
  for (const p of poly) {
    sx += p.xMm;
    sy += p.yMm;
  }
  const n = Math.max(poly.length, 1);
  return { xMm: sx / n, yMm: sy / n };
}

function circleToPolygon(
  cx: number,
  cy: number,
  diameterMm: number,
  segments = 16,
): readonly ElectronicsPointMm[] {
  const r = diameterMm / 2;
  const out: ElectronicsPointMm[] = [];
  for (let i = 0; i < segments; i += 1) {
    const a = (i / segments) * Math.PI * 2;
    out.push({ xMm: roundMm(cx + Math.cos(a) * r), yMm: roundMm(cy + Math.sin(a) * r) });
  }
  return out;
}

type EdgeItem = {
  readonly id: string;
  readonly aKey: string;
  readonly bKey: string;
  readonly aPt: ElectronicsPointMm;
  readonly bPt: ElectronicsPointMm;
};

function traceClosedLoops(edges: readonly EdgeItem[]): readonly (readonly ElectronicsPointMm[])[] {
  const adj = new Map<string, EdgeItem[]>();
  for (const edge of edges) {
    const la = adj.get(edge.aKey) ?? [];
    la.push(edge);
    adj.set(edge.aKey, la);
    const lb = adj.get(edge.bKey) ?? [];
    lb.push(edge);
    adj.set(edge.bKey, lb);
  }
  const used = new Set<string>();
  const loops: ElectronicsPointMm[][] = [];
  for (const startEdge of edges) {
    if (used.has(startEdge.id)) continue;
    const poly: ElectronicsPointMm[] = [startEdge.aPt];
    let currentKey = startEdge.bKey;
    const startKey = startEdge.aKey;
    used.add(startEdge.id);
    let closed = false;
    for (let step = 0; step < edges.length + 1; step += 1) {
      if (currentKey === startKey) {
        closed = true;
        break;
      }
      const next = (adj.get(currentKey) ?? []).find((e) => !used.has(e.id));
      if (!next) break;
      used.add(next.id);
      const curPt = next.aKey === currentKey ? next.aPt : next.bPt;
      currentKey = next.aKey === currentKey ? next.bKey : next.aKey;
      poly.push(curPt);
    }
    if (closed && poly.length >= 3) loops.push(poly);
  }
  return loops;
}

function collectEntities(sketch: MechanicalSketchSource): {
  readonly points: Map<NodeId, SketchPointEntity>;
  readonly edges: readonly EdgeItem[];
  readonly circles: readonly SketchCircleEntity[];
} {
  const points = new Map<NodeId, SketchPointEntity>();
  const lines: SketchLineEntity[] = [];
  const circles: SketchCircleEntity[] = [];
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind === 'point') points.set(entity.id, entity);
    else if (entity.kind === 'line' && !entity.construction) lines.push(entity);
    else if (entity.kind === 'circle' && !entity.construction) circles.push(entity);
  }
  const edges: EdgeItem[] = [];
  for (const line of lines) {
    const p1 = points.get(line.startPointId);
    const p2 = points.get(line.endPointId);
    if (!p1 || !p2) continue;
    const aPt = { xMm: roundMm(p1.xMm), yMm: roundMm(p1.yMm) };
    const bPt = { xMm: roundMm(p2.xMm), yMm: roundMm(p2.yMm) };
    const aKey = pointKey(aPt.xMm, aPt.yMm);
    const bKey = pointKey(bPt.xMm, bPt.yMm);
    if (aKey === bKey) continue;
    edges.push({ id: line.id, aKey, bKey, aPt, bPt });
  }
  return { points, edges, circles };
}

function boundsFallback(
  points: Map<NodeId, SketchPointEntity>,
  edges: readonly EdgeItem[],
  circles: readonly SketchCircleEntity[],
): readonly ElectronicsPointMm[] | null {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const include = (x: number, y: number): void => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  for (const e of edges) {
    include(e.aPt.xMm, e.aPt.yMm);
    include(e.bPt.xMm, e.bPt.yMm);
  }
  for (const c of circles) {
    const ctr = points.get(c.centerPointId);
    if (!ctr) continue;
    const r = c.diameterMm / 2;
    include(ctr.xMm - r, ctr.yMm - r);
    include(ctr.xMm + r, ctr.yMm + r);
  }
  if (!Number.isFinite(minX) || maxX - minX < 1 || maxY - minY < 1) return null;
  return [
    { xMm: roundMm(minX), yMm: roundMm(minY) },
    { xMm: roundMm(maxX), yMm: roundMm(minY) },
    { xMm: roundMm(maxX), yMm: roundMm(maxY) },
    { xMm: roundMm(minX), yMm: roundMm(maxY) },
  ];
}

/**
 * Extracts a 2D PCB outline polygon, inner cutouts, and locked mounting holes from a
 * mechanical 3DAnywhere sketch (ignoring construction geometry).
 */
export function extractPcbGeometryFromSketch(
  sketch: MechanicalSketchSource,
): ExtractedPcbGeometry | null {
  const { points, edges, circles } = collectEntities(sketch);
  const loops = traceClosedLoops(edges)
    .map((pts) => ({ pts: normalizeCcw(pts), area: Math.abs(signedPolygonArea(pts)) }))
    .filter((l) => l.area >= 1)
    .sort((a, b) => b.area - a.area);
  const largest = loops[0];
  const fallback = largest ? null : boundsFallback(points, edges, circles);
  const outline = largest ? largest.pts : fallback;
  if (!outline) return null;

  const cutouts: PcbCutout[] = [];
  for (let i = 1; i < loops.length; i += 1) {
    const inner = loops[i];
    if (!inner || !pointInPolygon(centroidOf(inner.pts), outline)) continue;
    cutouts.push({
      id: `sketch-cutout-${String(i)}`,
      name: `Cutout ${String(i)}`,
      pointsMm: inner.pts,
    });
  }

  const mountingHoles: PcbMountingHole[] = [];
  let holeIdx = 1;
  let circCutIdx = 1;
  for (const circle of circles) {
    const ctr = points.get(circle.centerPointId);
    if (!ctr || circle.diameterMm <= 0) continue;
    if (!pointInPolygon({ xMm: ctr.xMm, yMm: ctr.yMm }, outline)) continue;
    if (circle.diameterMm <= 6.5) {
      mountingHoles.push({
        id: `sketch-hole-${String(holeIdx)}`,
        name: `MH${String(holeIdx)}`,
        xMm: roundMm(ctr.xMm),
        yMm: roundMm(ctr.yMm),
        drillMm: roundMm(circle.diameterMm),
        padDiameterMm: roundMm(circle.diameterMm + 1.8),
        plated: false,
        locked: true,
      });
      holeIdx += 1;
    } else {
      cutouts.push({
        id: `sketch-ccut-${String(circCutIdx)}`,
        name: `Opening ${String(circCutIdx)}`,
        pointsMm: circleToPolygon(ctr.xMm, ctr.yMm, circle.diameterMm),
      });
      circCutIdx += 1;
    }
  }
  return {
    boardOutlineMm: outline,
    cutouts,
    mountingHoles,
    sourceMode: largest ? 'loops' : 'bounds',
  };
}

/** Applies mechanical sketch geometry onto `pcb2d`, preserving footprints/traces/vias. */
export function applySketchToPcb(
  data: ElectronicsProjectData,
  sketch: MechanicalSketchSource,
): { readonly data: ElectronicsProjectData; readonly summary: string } | null {
  const extracted = extractPcbGeometryFromSketch(sketch);
  if (!extracted) return null;
  const manualHoles = (data.pcb2d.mountingHoles ?? []).filter((h) => !h.id.startsWith('sketch-'));
  const manualCutouts = (data.pcb2d.cutouts ?? []).filter((c) => !c.id.startsWith('sketch-'));
  const next: ElectronicsProjectData = {
    ...data,
    pcb2d: {
      ...data.pcb2d,
      linkedSketchId: sketch.id,
      boardOutlineMm: extracted.boardOutlineMm,
      cutouts: [...manualCutouts, ...extracted.cutouts],
      mountingHoles: [...manualHoles, ...extracted.mountingHoles],
    },
  };
  return {
    data: next,
    summary: `Synced ${sketch.name}: ${String(extracted.boardOutlineMm.length)} pts, ${String(extracted.mountingHoles.length)} locked hole(s), ${String(extracted.cutouts.length)} cutout(s)`,
  };
}
