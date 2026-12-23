import type { ElectronicsProjectData, PcbCopperLayer, PcbTraceSegment, PcbVia } from '@3da/core';
import { roundMm } from './geometry';
import { computeRatsnest } from './ratsnest';
import { resolveNetRouteRules } from './pcbRouting';

export type AutorouterEffort = 'fast' | 'balanced' | 'thorough';
export type AutorouterScope = 'all' | 'selected';

export type AutorouterOptions = {
  readonly scope: AutorouterScope;
  readonly selectedNetIds?: readonly string[] | undefined;
  readonly effort: AutorouterEffort;
  readonly gridStepMm?: number | undefined;
};

export type AutorouterResult = {
  readonly traces: readonly PcbTraceSegment[];
  readonly vias: readonly PcbVia[];
  readonly routedNetCount: number;
  readonly unroutedCount: number;
  readonly totalLengthMm: number;
  readonly viaCount: number;
  readonly effort: AutorouterEffort;
  readonly elapsedMs: number;
};

type GridConfig = {
  readonly minX: number;
  readonly minY: number;
  readonly cols: number;
  readonly rows: number;
  readonly step: number;
  readonly layers: readonly PcbCopperLayer[];
};

const DIRS: readonly { readonly dx: number; readonly dy: number }[] = [
  { dx: 1, dy: 0 },
  { dx: -1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: 0, dy: -1 },
];

function buildGridConfig(
  data: ElectronicsProjectData,
  effort: AutorouterEffort,
  customStep?: number,
): GridConfig {
  const pts = data.pcb2d.boardOutlineMm;
  const xs = pts.length > 0 ? pts.map((p) => p.xMm) : [0, 60];
  const ys = pts.length > 0 ? pts.map((p) => p.yMm) : [0, 40];
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const step = customStep ?? (effort === 'thorough' ? 0.5 : effort === 'balanced' ? 1.0 : 1.5);
  const cols = Math.max(8, Math.min(180, Math.ceil((maxX - minX) / step) + 1));
  const rows = Math.max(8, Math.min(180, Math.ceil((maxY - minY) / step) + 1));
  const layers: PcbCopperLayer[] =
    data.pcb2d.layerCount === 4
      ? ['top', 'in1', 'in2', 'bottom']
      : data.pcb2d.layerCount === 2
        ? ['top', 'bottom']
        : ['top'];
  return { minX, minY, cols, rows, step, layers };
}

function cellIndex(g: GridConfig, l: number, cx: number, cy: number): number {
  return l * g.rows * g.cols + cy * g.cols + cx;
}

function markSegmentOccupied(
  g: GridConfig,
  occupied: Int32Array,
  netTag: number,
  layerIdx: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / g.step));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const cx = Math.max(
      0,
      Math.min(g.cols - 1, Math.round((x1 + (x2 - x1) * t - g.minX) / g.step)),
    );
    const cy = Math.max(
      0,
      Math.min(g.rows - 1, Math.round((y1 + (y2 - y1) * t - g.minY) / g.step)),
    );
    occupied[cellIndex(g, layerIdx, cx, cy)] = netTag;
  }
}

type OpenNode = { idx: number; f: number; l: number; x: number; y: number };

function reconstructGridPath(
  g: GridConfig,
  cameFrom: Int32Array,
  endIdx: number,
): readonly { l: number; x: number; y: number }[] {
  const path: { l: number; x: number; y: number }[] = [];
  let cur = endIdx;
  const plane = g.rows * g.cols;
  while (cur !== -1) {
    const l = Math.floor(cur / plane);
    const rem = cur - l * plane;
    const y = Math.floor(rem / g.cols);
    const x = rem - y * g.cols;
    path.push({ l, x, y });
    cur = cameFrom[cur] ?? -1;
  }
  return path.reverse();
}

function expandAstarNeighbors(
  g: GridConfig,
  occupied: Int32Array,
  cameFrom: Int32Array,
  gScore: Float32Array,
  open: OpenNode[],
  cur: OpenNode,
  gx: number,
  gy: number,
  netTag: number,
): void {
  const baseG = gScore[cur.idx] ?? Infinity;
  for (const d of DIRS) {
    const nx = cur.x + d.dx;
    const ny = cur.y + d.dy;
    if (nx < 0 || nx >= g.cols || ny < 0 || ny >= g.rows) continue;
    const nIdx = cellIndex(g, cur.l, nx, ny);
    const occ = occupied[nIdx] ?? 0;
    if (occ !== 0 && occ !== netTag && !(nx === gx && ny === gy)) continue;
    const tentative = baseG + 1;
    if (tentative < (gScore[nIdx] ?? Infinity)) {
      cameFrom[nIdx] = cur.idx;
      gScore[nIdx] = tentative;
      open.push({
        idx: nIdx,
        f: tentative + Math.abs(gx - nx) + Math.abs(gy - ny),
        l: cur.l,
        x: nx,
        y: ny,
      });
    }
  }
  for (let nl = 0; nl < g.layers.length; nl += 1) {
    if (nl === cur.l) continue;
    const nIdx = cellIndex(g, nl, cur.x, cur.y);
    const occ = occupied[nIdx] ?? 0;
    if (occ !== 0 && occ !== netTag) continue;
    const tentative = baseG + 4;
    if (tentative < (gScore[nIdx] ?? Infinity)) {
      cameFrom[nIdx] = cur.idx;
      gScore[nIdx] = tentative;
      open.push({
        idx: nIdx,
        f: tentative + Math.abs(gx - cur.x) + Math.abs(gy - cur.y),
        l: nl,
        x: cur.x,
        y: cur.y,
      });
    }
  }
}

function astarRoute(
  g: GridConfig,
  occupied: Int32Array,
  netTag: number,
  start: { x: number; y: number },
  goal: { x: number; y: number },
  maxExpand: number,
): readonly { l: number; x: number; y: number }[] | null {
  const sx = Math.max(0, Math.min(g.cols - 1, Math.round((start.x - g.minX) / g.step)));
  const sy = Math.max(0, Math.min(g.rows - 1, Math.round((start.y - g.minY) / g.step)));
  const gx = Math.max(0, Math.min(g.cols - 1, Math.round((goal.x - g.minX) / g.step)));
  const gy = Math.max(0, Math.min(g.rows - 1, Math.round((goal.y - g.minY) / g.step)));
  const total = g.layers.length * g.rows * g.cols;
  const cameFrom = new Int32Array(total).fill(-1);
  const gScore = new Float32Array(total).fill(Infinity);
  const startIdx = cellIndex(g, 0, sx, sy);
  gScore[startIdx] = 0;
  const open: OpenNode[] = [
    { idx: startIdx, f: Math.abs(gx - sx) + Math.abs(gy - sy), l: 0, x: sx, y: sy },
  ];
  let expanded = 0;
  while (open.length > 0 && expanded < maxExpand) {
    open.sort((a, b) => a.f - b.f);
    const cur = open.shift();
    if (!cur) break;
    expanded += 1;
    if (cur.x === gx && cur.y === gy) return reconstructGridPath(g, cameFrom, cur.idx);
    expandAstarNeighbors(g, occupied, cameFrom, gScore, open, cur, gx, gy, netTag);
  }
  return null;
}

function pathToTracesAndVias(
  g: GridConfig,
  path: readonly { l: number; x: number; y: number }[],
  netId: string,
  widthMm: number,
  drillMm: number,
  diameterMm: number,
  stamp: string,
): { traces: PcbTraceSegment[]; vias: PcbVia[] } {
  const traces: PcbTraceSegment[] = [];
  const vias: PcbVia[] = [];
  for (let i = 0; i + 1 < path.length; i += 1) {
    const a = path[i];
    const b = path[i + 1];
    if (!a || !b) continue;
    const x1 = roundMm(g.minX + a.x * g.step);
    const y1 = roundMm(g.minY + a.y * g.step);
    const x2 = roundMm(g.minX + b.x * g.step);
    const y2 = roundMm(g.minY + b.y * g.step);
    if (a.l !== b.l) {
      vias.push({
        id: `av-${stamp}-${String(i)}`,
        netId,
        xMm: x1,
        yMm: y1,
        drillMm,
        diameterMm,
        viaKind: 'through',
        startLayer: g.layers[a.l] ?? 'top',
        endLayer: g.layers[b.l] ?? 'bottom',
      });
    } else {
      traces.push({
        id: `at-${stamp}-${String(i)}`,
        netId,
        layer: g.layers[a.l] ?? 'top',
        widthMm,
        x1Mm: x1,
        y1Mm: y1,
        x2Mm: x2,
        y2Mm: y2,
      });
    }
  }
  return { traces, vias };
}

/** Deterministic multi-layer grid A* autorouter for whole board or selected nets. */
export function runPcbAutorouter(
  data: ElectronicsProjectData,
  opts: AutorouterOptions,
  hooks?: {
    readonly onProgress?: (done: number, total: number) => void;
    readonly isCancelled?: () => boolean;
  },
): AutorouterResult {
  const startedAt = Date.now();
  const rats = computeRatsnest(data);
  const selectedSet = new Set(opts.selectedNetIds ?? []);
  const targets =
    opts.scope === 'selected' && selectedSet.size > 0
      ? rats.airwires.filter((a) => selectedSet.has(a.netId))
      : rats.airwires;
  const g = buildGridConfig(data, opts.effort, opts.gridStepMm);
  const occupied = new Int32Array(g.layers.length * g.rows * g.cols);
  const netTags = new Map<string, number>();
  const getTag = (netId: string): number => {
    const existing = netTags.get(netId);
    if (existing !== undefined) return existing;
    const tag = netTags.size + 1;
    netTags.set(netId, tag);
    return tag;
  };
  for (const tr of data.pcb2d.traces) {
    const lIdx = Math.max(0, g.layers.indexOf(tr.layer));
    markSegmentOccupied(g, occupied, getTag(tr.netId), lIdx, tr.x1Mm, tr.y1Mm, tr.x2Mm, tr.y2Mm);
  }
  const maxExpand = opts.effort === 'thorough' ? 12000 : opts.effort === 'balanced' ? 6000 : 2500;
  const newTraces: PcbTraceSegment[] = [];
  const newVias: PcbVia[] = [];
  let routedCount = 0;
  let unroutedCount = 0;
  targets.forEach((wire, idx) => {
    if (hooks?.isCancelled?.()) return;
    const tag = getTag(wire.netId);
    const rules = resolveNetRouteRules(data, wire.netId);
    const path = astarRoute(
      g,
      occupied,
      tag,
      { x: wire.x1Mm, y: wire.y1Mm },
      { x: wire.x2Mm, y: wire.y2Mm },
      maxExpand,
    );
    if (!path) {
      unroutedCount += 1;
    } else {
      routedCount += 1;
      for (const node of path) occupied[cellIndex(g, node.l, node.x, node.y)] = tag;
      const built = pathToTracesAndVias(
        g,
        path,
        wire.netId,
        rules.widthMm,
        rules.drillMm,
        rules.diameterMm,
        `${String(idx)}-${String(tag)}`,
      );
      newTraces.push(...built.traces);
      newVias.push(...built.vias);
    }
    hooks?.onProgress?.(idx + 1, targets.length);
  });
  const totalLengthMm = roundMm(
    newTraces.reduce((s, t) => s + Math.hypot(t.x2Mm - t.x1Mm, t.y2Mm - t.y1Mm), 0),
  );
  return {
    traces: [...data.pcb2d.traces, ...newTraces],
    vias: [...data.pcb2d.vias, ...newVias],
    routedNetCount: routedCount,
    unroutedCount,
    totalLengthMm,
    viaCount: newVias.length,
    effort: opts.effort,
    elapsedMs: Date.now() - startedAt,
  };
}
