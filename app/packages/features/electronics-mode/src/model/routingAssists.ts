import type {
  ElectronicsPointMm,
  ElectronicsProjectData,
  PcbCopperLayer,
  PcbTraceSegment,
} from '@3da/core';
import { segmentsProperlyIntersect } from './drcEngine';
import { distanceToSegmentMm, roundMm } from './geometry';
import {
  commitPcbRouteSegments,
  computeRouteSegments,
  dropViaAndSwitchLayer,
  resolveNetRouteRules,
  type PcbBendFlip,
  type PcbRouteAngleMode,
  type RouteSegmentCoords,
} from './pcbRouting';
import { computeRatsnest, type WorldPad } from './ratsnest';

export type PcbRoutingAssistMode = 'manual' | 'walk-around' | 'push-shove';

export type TeardropPolygon = {
  readonly id: string;
  readonly layer: PcbCopperLayer;
  readonly netId: string;
  readonly pointsMm: readonly ElectronicsPointMm[];
};

function segmentsIntersectApprox(a: RouteSegmentCoords, b: PcbTraceSegment): boolean {
  if (segmentsProperlyIntersect(a, b)) return true;
  const minD = Math.min(
    distanceToSegmentMm(a.x1Mm, a.y1Mm, b),
    distanceToSegmentMm(a.x2Mm, a.y2Mm, b),
    distanceToSegmentMm(b.x1Mm, b.y1Mm, a),
    distanceToSegmentMm(b.x2Mm, b.y2Mm, a),
  );
  return minD < 0.05;
}

function findBlockingTraces(
  data: ElectronicsProjectData,
  layer: PcbCopperLayer,
  netId: string,
  segs: readonly RouteSegmentCoords[],
  clearanceMm: number,
  widthMm: number,
): readonly PcbTraceSegment[] {
  const minGap = clearanceMm + widthMm / 2;
  return data.pcb2d.traces.filter((t) => {
    if (t.layer !== layer || t.netId === netId) return false;
    return segs.some(
      (s) =>
        segmentsIntersectApprox(s, t) ||
        Math.min(
          distanceToSegmentMm(t.x1Mm, t.y1Mm, s),
          distanceToSegmentMm(t.x2Mm, t.y2Mm, s),
          distanceToSegmentMm(s.x1Mm, s.y1Mm, t),
          distanceToSegmentMm(s.x2Mm, s.y2Mm, t),
        ) <
          minGap + t.widthMm / 2,
    );
  });
}

function walkAroundDetour(
  start: ElectronicsPointMm,
  end: ElectronicsPointMm,
  blocker: PcbTraceSegment,
  offsetMm: number,
): readonly RouteSegmentCoords[] {
  const bxMin = Math.min(blocker.x1Mm, blocker.x2Mm) - offsetMm;
  const bxMax = Math.max(blocker.x1Mm, blocker.x2Mm) + offsetMm;
  const byMin = Math.min(blocker.y1Mm, blocker.y2Mm) - offsetMm;
  const byMax = Math.max(blocker.y1Mm, blocker.y2Mm) + offsetMm;
  const pathA: readonly ElectronicsPointMm[] = [
    start,
    { xMm: roundMm(start.xMm), yMm: roundMm(byMin) },
    { xMm: roundMm(end.xMm), yMm: roundMm(byMin) },
    end,
  ];
  const pathB: readonly ElectronicsPointMm[] = [
    start,
    { xMm: roundMm(bxMax), yMm: roundMm(start.yMm) },
    { xMm: roundMm(bxMax), yMm: roundMm(byMax) },
    { xMm: roundMm(end.xMm), yMm: roundMm(byMax) },
    end,
  ];
  const len = (pts: readonly ElectronicsPointMm[]): number => {
    let s = 0;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const a = pts[i];
      const b = pts[i + 1];
      if (a && b) s += Math.hypot(b.xMm - a.xMm, b.yMm - a.yMm);
    }
    return s;
  };
  const chosen = len(pathA) <= len(pathB) || bxMin < 0 ? pathA : pathB;
  const segs: RouteSegmentCoords[] = [];
  for (let i = 0; i < chosen.length - 1; i += 1) {
    const a = chosen[i];
    const b = chosen[i + 1];
    if (!a || !b) continue;
    if (Math.hypot(b.xMm - a.xMm, b.yMm - a.yMm) > 0.05) {
      segs.push({ x1Mm: a.xMm, y1Mm: a.yMm, x2Mm: b.xMm, y2Mm: b.yMm });
    }
  }
  return segs;
}

/**
 * Computes manual, Walk-Around detour, or Push-and-Shove routed segments around foreign-net
 * copper obstacles on the active layer.
 */
export function computeAssistedRoute(
  data: ElectronicsProjectData,
  args: {
    readonly start: ElectronicsPointMm;
    readonly end: ElectronicsPointMm;
    readonly netId: string;
    readonly layer: PcbCopperLayer;
    readonly widthMm: number;
    readonly angleMode: PcbRouteAngleMode;
    readonly bendFlip: PcbBendFlip;
    readonly assistMode: PcbRoutingAssistMode;
    readonly clearanceMm: number;
  },
): {
  readonly segments: readonly RouteSegmentCoords[];
  readonly updatedTraces: readonly PcbTraceSegment[];
  readonly shovedCount: number;
} {
  const direct = computeRouteSegments(args.start, args.end, args.angleMode, args.bendFlip);
  if (args.assistMode === 'manual' || direct.length === 0) {
    return { segments: direct, updatedTraces: data.pcb2d.traces, shovedCount: 0 };
  }
  const blockers = findBlockingTraces(
    data,
    args.layer,
    args.netId,
    direct,
    args.clearanceMm,
    args.widthMm,
  );
  if (blockers.length === 0) {
    return { segments: direct, updatedTraces: data.pcb2d.traces, shovedCount: 0 };
  }
  if (args.assistMode === 'walk-around') {
    const first = blockers[0];
    if (!first) return { segments: direct, updatedTraces: data.pcb2d.traces, shovedCount: 0 };
    const offset = args.clearanceMm + args.widthMm / 2 + first.widthMm / 2 + 0.4;
    return {
      segments: walkAroundDetour(args.start, args.end, first, offset),
      updatedTraces: data.pcb2d.traces,
      shovedCount: 0,
    };
  }
  // Push and Shove: nudge blocking foreign-net traces laterally by required clearance.
  const shovedIds = new Set(blockers.map((b) => b.id));
  const updatedTraces = data.pcb2d.traces.map((t) => {
    if (!shovedIds.has(t.id)) return t;
    const shift = roundMm(args.clearanceMm + args.widthMm / 2 + t.widthMm / 2 + 0.35);
    const horizontal = Math.abs(t.x2Mm - t.x1Mm) >= Math.abs(t.y2Mm - t.y1Mm);
    return horizontal
      ? { ...t, y1Mm: roundMm(t.y1Mm + shift), y2Mm: roundMm(t.y2Mm + shift) }
      : { ...t, x1Mm: roundMm(t.x1Mm + shift), x2Mm: roundMm(t.x2Mm + shift) };
  });
  return { segments: direct, updatedTraces, shovedCount: shovedIds.size };
}

/** Quick Route finish: automatically routes unrouted ratsnest airwires with Walk-Around. */
export function quickRouteAirwires(
  data: ElectronicsProjectData,
  args: {
    readonly layer: PcbCopperLayer;
    readonly angleMode: PcbRouteAngleMode;
    readonly clearanceMm: number;
    readonly netId?: string | undefined;
  },
): {
  readonly data: ElectronicsProjectData;
  readonly routedCount: number;
  readonly remainingCount: number;
} {
  let next = data;
  const initialRats = computeRatsnest(next);
  const targets = args.netId
    ? initialRats.airwires.filter((a) => a.netId === args.netId)
    : initialRats.airwires;
  let routedCount = 0;

  for (const wire of targets) {
    const rules = resolveNetRouteRules(next, wire.netId);
    const assisted = computeAssistedRoute(next, {
      start: { xMm: wire.x1Mm, yMm: wire.y1Mm },
      end: { xMm: wire.x2Mm, yMm: wire.y2Mm },
      netId: wire.netId,
      layer: args.layer,
      widthMm: rules.widthMm,
      angleMode: args.angleMode,
      bendFlip: 'a',
      assistMode: 'walk-around',
      clearanceMm: args.clearanceMm,
    });
    if (assisted.segments.length === 0) continue;
    next = commitPcbRouteSegments(next, {
      netId: wire.netId,
      layer: args.layer,
      widthMm: rules.widthMm,
      segments: assisted.segments,
    });
    if (args.layer === 'bottom' && next.pcb2d.layerCount >= 2) {
      const via1 = dropViaAndSwitchLayer(next, {
        netId: wire.netId,
        xMm: wire.x1Mm,
        yMm: wire.y1Mm,
        currentLayer: 'bottom',
      });
      const via2 = dropViaAndSwitchLayer(via1.data, {
        netId: wire.netId,
        xMm: wire.x2Mm,
        yMm: wire.y2Mm,
        currentLayer: 'bottom',
      });
      next = via2.data;
    }
    routedCount += 1;
  }
  return {
    data: next,
    routedCount,
    remainingCount: computeRatsnest(next).unroutedCount,
  };
}

/** Generates flared copper teardrop fillets where traces meet circular pads or vias. */
export function computeTeardropPolygons(
  data: ElectronicsProjectData,
  worldPads: readonly WorldPad[],
): readonly TeardropPolygon[] {
  if (data.pcb2d.teardropsEnabled !== true) return [];
  const out: TeardropPolygon[] = [];
  const anchors = [
    ...worldPads
      .filter((p) => p.kind === 'tht')
      .map((p) => ({
        id: p.id,
        x: p.xMm,
        y: p.yMm,
        r: Math.max(p.wMm, p.hMm) / 2,
        netId: p.netId,
      })),
    ...data.pcb2d.vias.map((v) => ({
      id: v.id,
      x: v.xMm,
      y: v.yMm,
      r: v.diameterMm / 2,
      netId: v.netId,
    })),
  ];
  for (const tr of data.pcb2d.traces) {
    for (const a of anchors) {
      if (a.netId !== tr.netId) continue;
      const atStart = Math.hypot(tr.x1Mm - a.x, tr.y1Mm - a.y) <= 0.35;
      const atEnd = Math.hypot(tr.x2Mm - a.x, tr.y2Mm - a.y) <= 0.35;
      if (!atStart && !atEnd) continue;
      const ox = atStart ? tr.x2Mm : tr.x1Mm;
      const oy = atStart ? tr.y2Mm : tr.y1Mm;
      const len = Math.hypot(ox - a.x, oy - a.y);
      if (len < a.r * 0.8) continue;
      const ux = (ox - a.x) / len;
      const uy = (oy - a.y) / len;
      const nx = -uy;
      const ny = ux;
      const tipDist = Math.min(len, a.r * 1.9);
      out.push({
        id: `td-${a.id}-${tr.id}`,
        layer: tr.layer,
        netId: tr.netId,
        pointsMm: [
          { xMm: roundMm(a.x + nx * a.r * 0.9), yMm: roundMm(a.y + ny * a.r * 0.9) },
          { xMm: roundMm(a.x + ux * tipDist), yMm: roundMm(a.y + uy * tipDist) },
          { xMm: roundMm(a.x - nx * a.r * 0.9), yMm: roundMm(a.y - ny * a.r * 0.9) },
        ],
      });
    }
  }
  return out;
}
