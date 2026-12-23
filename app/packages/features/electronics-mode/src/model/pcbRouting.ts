import type {
  ElectronicsPointMm,
  ElectronicsProjectData,
  PcbCopperLayer,
  PcbTraceSegment,
} from '@3da/core';
import { distanceToSegmentMm, roundMm } from './geometry';
import type { WorldPad } from './ratsnest';

export type PcbRouteAngleMode = '45' | '90';
export type PcbRouteLayer = PcbCopperLayer;
export type PcbBendFlip = 'a' | 'b';

export type RouteSegmentCoords = {
  readonly x1Mm: number;
  readonly y1Mm: number;
  readonly x2Mm: number;
  readonly y2Mm: number;
};

/** Computes 1 or 2 trace segments between `start` and `end` under 45-degree or 90-degree lock. */
export function computeRouteSegments(
  start: ElectronicsPointMm,
  end: ElectronicsPointMm,
  angleMode: PcbRouteAngleMode,
  bendFlip: PcbBendFlip,
): readonly RouteSegmentCoords[] {
  const x1 = roundMm(start.xMm);
  const y1 = roundMm(start.yMm);
  const x2 = roundMm(end.xMm);
  const y2 = roundMm(end.yMm);
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return [];
  if (Math.abs(dx) < 0.01 || Math.abs(dy) < 0.01) {
    return [{ x1Mm: x1, y1Mm: y1, x2Mm: x2, y2Mm: y2 }];
  }
  if (angleMode === '90') {
    const mx = bendFlip === 'a' ? x2 : x1;
    const my = bendFlip === 'a' ? y1 : y2;
    return [
      { x1Mm: x1, y1Mm: y1, x2Mm: mx, y2Mm: my },
      { x1Mm: mx, y1Mm: my, x2Mm: x2, y2Mm: y2 },
    ];
  }
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  if (Math.abs(adx - ady) < 0.01) {
    return [{ x1Mm: x1, y1Mm: y1, x2Mm: x2, y2Mm: y2 }];
  }
  const diag = Math.min(adx, ady);
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  const mx =
    bendFlip === 'a' ? roundMm(x1 + sx * diag) : roundMm(x1 + (adx > ady ? sx * (adx - diag) : 0));
  const my =
    bendFlip === 'a' ? roundMm(y1 + sy * diag) : roundMm(y1 + (ady > adx ? sy * (ady - diag) : 0));
  return [
    { x1Mm: x1, y1Mm: y1, x2Mm: mx, y2Mm: my },
    { x1Mm: mx, y1Mm: my, x2Mm: x2, y2Mm: y2 },
  ];
}

/** Finds the closest snap-eligible pad within `maxRadiusMm`, preferring `filterNetId`. */
export function findNearestPadSnap(
  worldPads: readonly WorldPad[],
  xMm: number,
  yMm: number,
  maxRadiusMm: number,
  filterNetId?: string | null,
): WorldPad | null {
  let best: WorldPad | null = null;
  let bestScore = Infinity;
  for (const pad of worldPads) {
    if (pad.kind === 'npth') continue;
    const d = Math.hypot(pad.xMm - xMm, pad.yMm - yMm);
    if (d > maxRadiusMm) continue;
    const penalty = filterNetId && pad.netId === filterNetId ? 0 : 0.25;
    const score = d + penalty;
    if (score < bestScore) {
      bestScore = score;
      best = pad;
    }
  }
  return best;
}

/** Resolves trace width and via dimensions for a net from its net class. */
export function resolveNetRouteRules(
  data: ElectronicsProjectData,
  netId: string | null,
): { readonly widthMm: number; readonly drillMm: number; readonly diameterMm: number } {
  const net = netId ? data.nets.find((n) => n.id === netId) : undefined;
  const nc =
    (net ? data.netClasses.find((c) => c.id === net.classId) : undefined) ?? data.netClasses[0];
  return {
    widthMm: nc?.traceWidthMm ?? 0.25,
    drillMm: nc?.viaDrillMm ?? 0.3,
    diameterMm: nc?.viaDiameterMm ?? 0.6,
  };
}

/** Appends manual routed copper segments onto `pcb2d.traces`. */
export function commitPcbRouteSegments(
  data: ElectronicsProjectData,
  args: {
    readonly netId: string;
    readonly layer: PcbRouteLayer;
    readonly widthMm: number;
    readonly segments: readonly RouteSegmentCoords[];
  },
): ElectronicsProjectData {
  if (args.segments.length === 0) return data;
  const baseIdx = data.pcb2d.traces.length;
  const next: PcbTraceSegment[] = args.segments.map((seg, i) => ({
    id: `tr-${String(baseIdx + i)}-${String(Math.round(seg.x1Mm * 10))}`,
    netId: args.netId,
    layer: args.layer,
    widthMm: Math.max(0.1, roundMm(args.widthMm)),
    x1Mm: roundMm(seg.x1Mm),
    y1Mm: roundMm(seg.y1Mm),
    x2Mm: roundMm(seg.x2Mm),
    y2Mm: roundMm(seg.y2Mm),
  }));
  return {
    ...data,
    pcb2d: {
      ...data.pcb2d,
      traces: [...data.pcb2d.traces, ...next],
    },
  };
}

/** Drops a plated via and switches the active layer (blocked on 1-layer PCBs). */
export function dropViaAndSwitchLayer(
  data: ElectronicsProjectData,
  args: {
    readonly netId: string;
    readonly xMm: number;
    readonly yMm: number;
    readonly currentLayer: PcbRouteLayer;
  },
): {
  readonly data: ElectronicsProjectData;
  readonly nextLayer: PcbRouteLayer;
  readonly blockedReason?: string | undefined;
} {
  if (data.pcb2d.layerCount < 2) {
    return {
      data,
      nextLayer: args.currentLayer,
      blockedReason: 'Switch to 2-Layer PCB to place vias',
    };
  }
  const rules = resolveNetRouteRules(data, args.netId);
  const nextLayer: PcbRouteLayer = args.currentLayer === 'bottom' ? 'top' : 'bottom';
  const id = `via-${String(data.pcb2d.vias.length)}-${String(Math.round(args.xMm * 10))}`;
  return {
    nextLayer,
    data: {
      ...data,
      pcb2d: {
        ...data.pcb2d,
        vias: [
          ...data.pcb2d.vias,
          {
            id,
            netId: args.netId,
            xMm: roundMm(args.xMm),
            yMm: roundMm(args.yMm),
            drillMm: rules.drillMm,
            diameterMm: rules.diameterMm,
          },
        ],
      },
    },
  };
}

/** Removes one routed trace segment or via by hit test. */
export function ripUpTraceOrVia(
  data: ElectronicsProjectData,
  target: { readonly kind: 'trace' | 'via'; readonly id: string },
): ElectronicsProjectData {
  if (target.kind === 'via') {
    return {
      ...data,
      pcb2d: { ...data.pcb2d, vias: data.pcb2d.vias.filter((v) => v.id !== target.id) },
    };
  }
  return {
    ...data,
    pcb2d: { ...data.pcb2d, traces: data.pcb2d.traces.filter((t) => t.id !== target.id) },
  };
}

/** Rips up every trace and via belonging to one net. */
export function ripUpNet(data: ElectronicsProjectData, netId: string): ElectronicsProjectData {
  return {
    ...data,
    pcb2d: {
      ...data.pcb2d,
      traces: data.pcb2d.traces.filter((t) => t.netId !== netId),
      vias: data.pcb2d.vias.filter((v) => v.netId !== netId),
    },
  };
}

/** Finds the closest routed trace segment or via under a pointer click. */
export function hitTestCopper(
  data: ElectronicsProjectData,
  xMm: number,
  yMm: number,
  toleranceMm = 1.4,
): { readonly kind: 'trace' | 'via'; readonly id: string; readonly netId: string } | null {
  for (const via of data.pcb2d.vias) {
    if (Math.hypot(via.xMm - xMm, via.yMm - yMm) <= Math.max(toleranceMm, via.diameterMm)) {
      return { kind: 'via', id: via.id, netId: via.netId };
    }
  }
  for (const tr of data.pcb2d.traces) {
    const tol = Math.max(toleranceMm, tr.widthMm / 2 + 0.6);
    if (distanceToSegmentMm(xMm, yMm, tr) <= tol) {
      return { kind: 'trace', id: tr.id, netId: tr.netId };
    }
  }
  return null;
}
