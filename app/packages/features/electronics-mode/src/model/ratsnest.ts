import type {
  ElectronicsProjectData,
  PcbFootprintInstance,
  PcbTraceSegment,
  SchematicPartInstance,
} from '@3da/core';
import { getLibraryPart } from '../library';
import { roundMm } from './geometry';

/** World-space PCB pad synced with its owning footprint and canonical net ID. */
export type WorldPad = {
  readonly id: string;
  readonly footprintId: string;
  readonly partId: string;
  readonly refDes: string;
  readonly padNumber: string;
  readonly netId: string | null;
  readonly xMm: number;
  readonly yMm: number;
  readonly wMm: number;
  readonly hMm: number;
  readonly kind: 'smd' | 'tht' | 'npth';
  readonly drillMm?: number | undefined;
  readonly shape: 'rect' | 'round' | 'oval';
  readonly side: 'top' | 'bottom';
};

/** One unrouted minimum-spanning-tree airwire connecting two copper islands of a net. */
export type RatsnestAirwire = {
  readonly id: string;
  readonly netId: string;
  readonly netName: string;
  readonly color: string;
  readonly x1Mm: number;
  readonly y1Mm: number;
  readonly x2Mm: number;
  readonly y2Mm: number;
  readonly fromPadId: string;
  readonly toPadId: string;
};

export type RatsnestResult = {
  readonly airwires: readonly RatsnestAirwire[];
  readonly unroutedCount: number;
  readonly routedNetCount: number;
};

const CONNECT_EPS_MM = 0.35;

function findSchematicPartForFootprint(
  data: ElectronicsProjectData,
  fp: PcbFootprintInstance,
): SchematicPartInstance | undefined {
  for (const sheet of data.sheets) {
    for (const part of sheet.parts) {
      if ((part.deviceGroupId ?? part.id) === fp.partId) return part;
    }
  }
  return undefined;
}

function rotateLocalMm(
  xMm: number,
  yMm: number,
  rotDeg: 0 | 90 | 180 | 270,
): { readonly xMm: number; readonly yMm: number } {
  if (rotDeg === 90) return { xMm: -yMm, yMm: xMm };
  if (rotDeg === 180) return { xMm: -xMm, yMm: -yMm };
  if (rotDeg === 270) return { xMm: yMm, yMm: -xMm };
  return { xMm, yMm };
}

function buildPadNetLookup(data: ElectronicsProjectData): Map<string, string> {
  const map = new Map<string, string>();
  for (const net of data.nets) {
    for (const pin of net.pins) {
      map.set(`${pin.partId}|${pin.pinNumber}`, net.id);
    }
  }
  return map;
}

/** Projects all placed PCB footprint pads into world mm coordinates with net IDs. */
export function computeWorldPads(data: ElectronicsProjectData): readonly WorldPad[] {
  const padNet = buildPadNetLookup(data);
  const out: WorldPad[] = [];
  for (const fp of data.pcb2d.footprints) {
    const schPart = findSchematicPartForFootprint(data, fp);
    const lib = schPart ? getLibraryPart(schPart.libraryPartId) : undefined;
    const variant = lib?.packageVariants?.find((v) => v.footprintId === fp.footprintId);
    const rawPads = variant?.footprintPads ?? lib?.footprintPads ?? [];
    for (const pad of rawPads) {
      const mirroredX = fp.side === 'bottom' ? -pad.xMm : pad.xMm;
      const rot = rotateLocalMm(mirroredX, pad.yMm, fp.rotationDeg);
      const isRotated = fp.rotationDeg === 90 || fp.rotationDeg === 270;
      out.push({
        id: `${fp.id}:${pad.number}`,
        footprintId: fp.id,
        partId: fp.partId,
        refDes: fp.refDes,
        padNumber: pad.number,
        netId: padNet.get(`${fp.partId}|${pad.number}`) ?? null,
        xMm: roundMm(fp.xMm + rot.xMm),
        yMm: roundMm(fp.yMm + rot.yMm),
        wMm: isRotated ? pad.hMm : pad.wMm,
        hMm: isRotated ? pad.wMm : pad.hMm,
        kind: pad.kind,
        ...(pad.drillMm !== undefined ? { drillMm: pad.drillMm } : {}),
        shape: pad.shape ?? (pad.kind === 'tht' ? 'round' : 'rect'),
        side: fp.side,
      });
    }
  }
  return out;
}

class IslandUnionFind {
  private readonly parent: number[];

  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, i) => i);
  }

  find(i: number): number {
    let cur = i;
    while (this.parent[cur] !== cur) {
      cur = this.parent[cur] ?? cur;
    }
    let step = i;
    while (step !== cur) {
      const next = this.parent[step] ?? cur;
      this.parent[step] = cur;
      step = next;
    }
    return cur;
  }

  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent[rb] = ra;
  }
}

type CopperNode = {
  readonly xMm: number;
  readonly yMm: number;
  readonly layer: 'top' | 'bottom' | 'any';
  readonly padIndex?: number | undefined;
};

function distMm(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

function layersConnect(a: CopperNode['layer'], b: CopperNode['layer']): boolean {
  return a === 'any' || b === 'any' || a === b;
}

function buildNetNodes(
  pads: readonly WorldPad[],
  traces: readonly PcbTraceSegment[],
  vias: readonly { readonly xMm: number; readonly yMm: number }[],
): readonly CopperNode[] {
  const nodes: CopperNode[] = [];
  for (let i = 0; i < pads.length; i += 1) {
    const p = pads[i];
    if (!p) continue;
    nodes.push({ xMm: p.xMm, yMm: p.yMm, layer: p.kind === 'tht' ? 'any' : p.side, padIndex: i });
  }
  for (const t of traces) {
    const layer = t.layer === 'bottom' ? 'bottom' : 'top';
    nodes.push({ xMm: t.x1Mm, yMm: t.y1Mm, layer });
    nodes.push({ xMm: t.x2Mm, yMm: t.y2Mm, layer });
  }
  for (const v of vias) {
    nodes.push({ xMm: v.xMm, yMm: v.yMm, layer: 'any' });
  }
  return nodes;
}

function computeNetAirwires(
  netId: string,
  netName: string,
  color: string,
  pads: readonly WorldPad[],
  data: ElectronicsProjectData,
): readonly RatsnestAirwire[] {
  const traces = data.pcb2d.traces.filter((t) => t.netId === netId);
  const vias = data.pcb2d.vias.filter((v) => v.netId === netId);
  const nodes = buildNetNodes(pads, traces, vias);
  const uf = new IslandUnionFind(nodes.length);

  // Union each trace's two endpoints.
  const traceStart = pads.length;
  for (let i = 0; i < traces.length; i += 1) {
    uf.union(traceStart + i * 2, traceStart + i * 2 + 1);
  }
  // Union colocated copper points on compatible layers.
  for (let i = 0; i < nodes.length; i += 1) {
    const a = nodes[i];
    if (!a) continue;
    for (let j = i + 1; j < nodes.length; j += 1) {
      const b = nodes[j];
      if (!b || !layersConnect(a.layer, b.layer)) continue;
      if (distMm(a.xMm, a.yMm, b.xMm, b.yMm) <= CONNECT_EPS_MM) uf.union(i, j);
    }
  }

  // Group pads by island root and connect remaining islands via Kruskal MST.
  const padRoots = pads.map((_, idx) => uf.find(idx));
  const distinctRoots = new Set(padRoots);
  if (distinctRoots.size <= 1) return [];

  const edges: { a: number; b: number; d: number }[] = [];
  for (let i = 0; i < pads.length; i += 1) {
    const pa = pads[i];
    if (!pa) continue;
    for (let j = i + 1; j < pads.length; j += 1) {
      const pb = pads[j];
      if (!pb || padRoots[i] === padRoots[j]) continue;
      edges.push({ a: i, b: j, d: distMm(pa.xMm, pa.yMm, pb.xMm, pb.yMm) });
    }
  }
  edges.sort((x, y) => x.d - y.d);
  const mst = new IslandUnionFind(nodes.length);
  for (let i = 0; i < nodes.length; i += 1) {
    mst.union(i, uf.find(i));
  }
  const out: RatsnestAirwire[] = [];
  for (const e of edges) {
    if (mst.find(e.a) === mst.find(e.b)) continue;
    const pa = pads[e.a];
    const pb = pads[e.b];
    if (!pa || !pb) continue;
    mst.union(e.a, e.b);
    out.push({
      id: `air-${netId}-${String(out.length)}`,
      netId,
      netName,
      color,
      x1Mm: pa.xMm,
      y1Mm: pa.yMm,
      x2Mm: pb.xMm,
      y2Mm: pb.yMm,
      fromPadId: pa.id,
      toPadId: pb.id,
    });
  }
  return out;
}

/** Computes live MST ratsnest airwires across all nets with 2+ pads. */
export function computeRatsnest(
  data: ElectronicsProjectData,
  worldPads?: readonly WorldPad[],
): RatsnestResult {
  const pads = worldPads ?? computeWorldPads(data);
  const classColors = new Map(data.netClasses.map((c) => [c.id, c.color]));
  const airwires: RatsnestAirwire[] = [];
  let routedNetCount = 0;
  for (const net of data.nets) {
    const netPads = pads.filter((p) => p.netId === net.id && p.kind !== 'npth');
    if (netPads.length < 2) continue;
    const color = classColors.get(net.classId) ?? '#ffd166';
    const netAir = computeNetAirwires(net.id, net.name, color, netPads, data);
    if (netAir.length === 0) routedNetCount += 1;
    else airwires.push(...netAir);
  }
  return { airwires, unroutedCount: airwires.length, routedNetCount };
}
