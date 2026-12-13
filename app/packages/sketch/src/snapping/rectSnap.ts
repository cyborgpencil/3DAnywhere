import type { NodeId, SnapCrossSection2D, SnapResult, Vec2Mm } from '@3da/core';
import { midpointMm, roundCoordMm } from '../geometry/primitives';

export type RectSnapLine = {
  readonly id: NodeId;
  readonly start: Vec2Mm;
  readonly end: Vec2Mm;
};

type EdgeRef = { readonly edgeId: NodeId; readonly toKey: string };

function ptKey(p: Vec2Mm): string {
  return `${String(Math.round(p.x * 1000))},${String(Math.round(p.y * 1000))}`;
}

function unitDir(
  a: Vec2Mm,
  b: Vec2Mm,
): { readonly dx: number; readonly dy: number; readonly len: number } | null {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const len = Math.hypot(vx, vy);
  return len > 1e-6 ? { dx: vx / len, dy: vy / len, len } : null;
}

function classifyDir(
  mid: Vec2Mm,
  center: Vec2Mm,
  u: Vec2Mm,
  v: Vec2Mm,
): 'top' | 'right' | 'bottom' | 'left' {
  const rx = mid.x - center.x;
  const ry = mid.y - center.y;
  const du = rx * u.x + ry * u.y;
  const dv = rx * v.x + ry * v.y;
  if (Math.abs(du) >= Math.abs(dv)) return du >= 0 ? 'right' : 'left';
  return dv >= 0 ? 'top' : 'bottom';
}

function buildRectCrossResults(
  pts: readonly [Vec2Mm, Vec2Mm, Vec2Mm, Vec2Mm],
  edgeIds: readonly [NodeId, NodeId, NodeId, NodeId],
  u: Vec2Mm,
  v: Vec2Mm,
): { readonly centers: SnapResult; readonly midpoints: readonly SnapResult[] } | null {
  const centerMm: Vec2Mm = {
    x: roundCoordMm((pts[0].x + pts[1].x + pts[2].x + pts[3].x) * 0.25),
    y: roundCoordMm((pts[0].y + pts[1].y + pts[2].y + pts[3].y) * 0.25),
  };
  const midsByDir = new Map<
    'top' | 'right' | 'bottom' | 'left',
    { readonly pos: Vec2Mm; readonly edgeId: NodeId }
  >();
  for (let i = 0; i < 4; i += 1) {
    const rawMid = midpointMm(pts[i] ?? pts[0], pts[(i + 1) % 4] ?? pts[0]);
    const pos: Vec2Mm = { x: roundCoordMm(rawMid.x), y: roundCoordMm(rawMid.y) };
    midsByDir.set(classifyDir(pos, centerMm, u, v), { pos, edgeId: edgeIds[i] ?? edgeIds[0] });
  }
  const top = midsByDir.get('top');
  const right = midsByDir.get('right');
  const bottom = midsByDir.get('bottom');
  const left = midsByDir.get('left');
  if (!top || !right || !bottom || !left) return null;

  const crossSection: SnapCrossSection2D = {
    shape: 'rect',
    centerMm,
    topMm: top.pos,
    rightMm: right.pos,
    bottomMm: bottom.pos,
    leftMm: left.pos,
  };
  const labelMap = {
    top: 'Snap · Midpoint (Top)',
    right: 'Snap · Midpoint (Right)',
    bottom: 'Snap · Midpoint (Bottom)',
    left: 'Snap · Midpoint (Left)',
  } as const;
  const entries = [
    ['top', top],
    ['right', right],
    ['bottom', bottom],
    ['left', left],
  ] as const;

  return {
    centers: {
      positionMm: centerMm,
      kind: 'face-center',
      label: 'Snap · Face Center',
      crossSection,
    },
    midpoints: entries.map(([dir, info]) => ({
      positionMm: info.pos,
      kind: 'midpoint',
      targetId: info.edgeId,
      quadrant: dir,
      label: labelMap[dir],
      crossSection,
    })),
  };
}

function validateCycleCorners(
  pts: readonly [Vec2Mm, Vec2Mm, Vec2Mm, Vec2Mm],
  edgeIds: readonly [NodeId, NodeId, NodeId, NodeId],
): { readonly centers: SnapResult; readonly midpoints: readonly SnapResult[] } | null {
  const dirs: { readonly dx: number; readonly dy: number; readonly len: number }[] = [];
  for (let i = 0; i < 4; i += 1) {
    const d = unitDir(pts[i] ?? pts[0], pts[(i + 1) % 4] ?? pts[0]);
    if (!d || d.len < 0.5) return null;
    dirs.push(d);
  }
  for (let i = 0; i < 4; i += 1) {
    const a = dirs[i];
    const b = dirs[(i + 1) % 4];
    if (!a || !b || Math.abs(a.dx * b.dx + a.dy * b.dy) > 0.055) return null;
  }
  const [l0 = 0, l1 = 0, l2 = 0, l3 = 0] = dirs.map((d) => d.len);
  if (Math.abs(l0 - l2) / Math.max(l0, l2) > 0.02 || Math.abs(l1 - l3) / Math.max(l1, l3) > 0.02) {
    return null;
  }

  const d0 = dirs[0];
  const d1 = dirs[1];
  if (!d0 || !d1) return null;
  const axisPool: readonly Vec2Mm[] = [
    { x: d0.dx, y: d0.dy },
    { x: -d0.dx, y: -d0.dy },
    { x: d1.dx, y: d1.dy },
    { x: -d1.dx, y: -d1.dy },
  ];
  let u: Vec2Mm = axisPool[0] ?? { x: 1, y: 0 };
  for (const cand of axisPool) {
    if (cand.x > u.x + 1e-6 || (Math.abs(cand.x - u.x) <= 1e-6 && cand.y > u.y)) u = cand;
  }
  let v: Vec2Mm = { x: -u.y, y: u.x };
  if (v.y < 0 || (Math.abs(v.y) < 1e-6 && v.x < 0)) v = { x: u.y, y: -u.x };
  return buildRectCrossResults(pts, edgeIds, u, v);
}

/** Finds closed 4-edge rectangles/squares in 2D sketch lines and emits Face Center + 4 local edge Midpoints. */
export function collectRectCrossSectionCandidates(lines: readonly RectSnapLine[]): {
  readonly centers: SnapResult[];
  readonly midpoints: SnapResult[];
} {
  if (lines.length < 4) return { centers: [], midpoints: [] };
  const adj = new Map<string, EdgeRef[]>();
  const keyToPt = new Map<string, Vec2Mm>();

  for (const l of lines) {
    const kA = ptKey(l.start);
    const kB = ptKey(l.end);
    if (kA === kB) continue;
    keyToPt.set(kA, l.start);
    keyToPt.set(kB, l.end);
    const listA = adj.get(kA) ?? [];
    listA.push({ edgeId: l.id, toKey: kB });
    adj.set(kA, listA);
    const listB = adj.get(kB) ?? [];
    listB.push({ edgeId: l.id, toKey: kA });
    adj.set(kB, listB);
  }

  const seenCycles = new Set<string>();
  const centers: SnapResult[] = [];
  const midpoints: SnapResult[] = [];

  for (const [kA, edgesA] of adj.entries()) {
    const pA = keyToPt.get(kA);
    if (!pA) continue;
    for (const eAB of edgesA) {
      const kB = eAB.toKey;
      const pB = keyToPt.get(kB);
      if (!pB) continue;
      for (const eBC of adj.get(kB) ?? []) {
        const kC = eBC.toKey;
        if (kC === kA || kC === kB) continue;
        const pC = keyToPt.get(kC);
        if (!pC) continue;
        for (const eCD of adj.get(kC) ?? []) {
          const kD = eCD.toKey;
          if (kD === kA || kD === kB || kD === kC) continue;
          const pD = keyToPt.get(kD);
          if (!pD) continue;
          const closing = (adj.get(kD) ?? []).find(
            (e) => e.toKey === kA && e.edgeId !== eCD.edgeId,
          );
          if (!closing) continue;
          const sig = [eAB.edgeId, eBC.edgeId, eCD.edgeId, closing.edgeId].sort().join('|');
          if (seenCycles.has(sig)) continue;
          seenCycles.add(sig);
          const built = validateCycleCorners(
            [pA, pB, pC, pD],
            [eAB.edgeId, eBC.edgeId, eCD.edgeId, closing.edgeId],
          );
          if (built) {
            centers.push(built.centers);
            midpoints.push(...built.midpoints);
          }
        }
      }
    }
  }
  return { centers, midpoints };
}
