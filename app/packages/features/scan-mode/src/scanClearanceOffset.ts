import {
  EndType,
  FillRule,
  JoinType,
  areaD,
  inflatePathsD,
  unionD,
  type PathD,
  type PathsD,
} from 'clipper2-ts';
import {
  addSketchEntityCommand,
  upsertScanReFeatureCommand,
  type Command,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';

export { CLEARANCE_PRESETS, type ClearancePresetId } from './scanClearancePresets';

export type ClearanceOffsetOptions = {
  readonly offsetMm: number;
  readonly wallThicknessMm?: number | undefined;
  readonly joinType?: 'round' | 'miter' | 'square' | undefined;
  readonly arcToleranceMm?: number | undefined;
};

export type ClearanceOffsetResult = {
  readonly offsetLoops2D: readonly (readonly Vec2Mm[])[];
  readonly outerWallLoops2D: readonly (readonly Vec2Mm[])[];
  readonly combinedLoops2D: readonly (readonly Vec2Mm[])[];
  readonly areaDeltaMm2: number;
  readonly collapsedCount: number;
};

function toPathD(loop: readonly Vec2Mm[]): PathD {
  return loop.map((p) => ({ x: p.x, y: p.y }));
}

function fromPathD(path: PathD): readonly Vec2Mm[] {
  return path.map((p) => ({ x: p.x, y: p.y }));
}

function sumAbsArea(paths: PathsD): number {
  let sum = 0;
  for (const p of paths) sum += Math.abs(areaD(p));
  return sum;
}

function mapJoinType(join: ClearanceOffsetOptions['joinType']): JoinType {
  if (join === 'miter') return JoinType.Miter;
  if (join === 'square') return JoinType.Square;
  return JoinType.Round;
}

function runInflate(paths: PathsD, deltaMm: number, opts: ClearanceOffsetOptions): PathsD {
  if (paths.length === 0 || Math.abs(deltaMm) < 1e-6) return paths;
  const join = mapJoinType(opts.joinType);
  const inflated = inflatePathsD(
    paths,
    deltaMm,
    join,
    EndType.Polygon,
    2,
    4,
    opts.arcToleranceMm ?? 0.05,
  );
  // Keep valid closed rings with non-trivial area.
  return inflated.filter((p) => p.length >= 3 && Math.abs(areaD(p)) > 1e-3);
}

/**
 * Computes inward (`< 0`) or outward (`> 0`) 2D polygon clearance offsets using `clipper2-ts`,
 * optionally adding an outer wall boundary (`wallThicknessMm > 0`) for clip/cavity shells.
 * Preserves holes via signed-area winding (`FillRule.EvenOdd` / `areaD`).
 */
export function computeClearanceOffset(
  loops2D: readonly (readonly Vec2Mm[])[],
  opts: ClearanceOffsetOptions,
): ClearanceOffsetResult {
  const valid = loops2D.filter((l) => l.length >= 3);
  if (valid.length === 0) {
    return {
      offsetLoops2D: [],
      outerWallLoops2D: [],
      combinedLoops2D: [],
      areaDeltaMm2: 0,
      collapsedCount: 0,
    };
  }
  const rawPaths: PathsD = valid.map(toPathD);
  // Normalize winding via EvenOdd union so same-wound outer+hole rings keep inner holes.
  const srcPaths: PathsD = unionD(rawPaths, FillRule.EvenOdd, 4);
  const srcArea = sumAbsArea(srcPaths);
  const offPaths = runInflate(srcPaths, opts.offsetMm, opts);
  const collapsedCount = Math.max(0, srcPaths.length - offPaths.length);
  const wallMm = opts.wallThicknessMm ?? 0;
  const outerPaths = wallMm > 1e-4 && offPaths.length > 0 ? runInflate(offPaths, wallMm, opts) : [];

  const offsetLoops2D = offPaths.map(fromPathD);
  const outerWallLoops2D = outerPaths.map(fromPathD);
  const combinedLoops2D =
    outerWallLoops2D.length > 0 ? [...outerWallLoops2D, ...offsetLoops2D] : offsetLoops2D;

  return {
    offsetLoops2D,
    outerWallLoops2D,
    combinedLoops2D,
    areaDeltaMm2: sumAbsArea(offPaths) - srcArea,
    collapsedCount,
  };
}

/** Extracts closed polygon approximations from a native `SketchNode` (circles, lines, arcs). */
export function extractClosedLoopsFromSketch(sketch: SketchNode): readonly (readonly Vec2Mm[])[] {
  const pts = new Map<NodeId, Vec2Mm>();
  for (const e of Object.values(sketch.entities)) {
    if (e.kind === 'point') pts.set(e.id, { x: e.xMm, y: e.yMm });
  }
  const loops: Vec2Mm[][] = [];
  const adj = new Map<NodeId, NodeId[]>();
  for (const e of Object.values(sketch.entities)) {
    if (e.kind === 'circle') {
      const c = pts.get(e.centerPointId);
      if (!c) continue;
      const r = e.diameterMm * 0.5;
      const segs = 36;
      const ring: Vec2Mm[] = [];
      for (let i = 0; i < segs; i += 1) {
        const a = (i / segs) * Math.PI * 2;
        ring.push({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r });
      }
      loops.push(ring);
    } else if (e.kind === 'line' && !e.construction) {
      const aList = adj.get(e.startPointId) ?? [];
      aList.push(e.endPointId);
      adj.set(e.startPointId, aList);
      const bList = adj.get(e.endPointId) ?? [];
      bList.push(e.startPointId);
      adj.set(e.endPointId, bList);
    }
  }

  const visitedEdges = new Set<string>();
  const edgeKey = (a: NodeId, b: NodeId) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (const [start, neighbors] of adj.entries()) {
    for (const next of neighbors) {
      const ek = edgeKey(start, next);
      if (visitedEdges.has(ek)) continue;
      const chain: NodeId[] = [start];
      visitedEdges.add(ek);
      let cur = next;
      while (cur !== start) {
        chain.push(cur);
        const nxtList = adj.get(cur) ?? [];
        const pick = nxtList.find((nb) => !visitedEdges.has(edgeKey(cur, nb)));
        if (!pick) break;
        visitedEdges.add(edgeKey(cur, pick));
        cur = pick;
      }
      if (cur === start && chain.length >= 3) {
        const ring = chain.map((id) => pts.get(id)).filter((p): p is Vec2Mm => Boolean(p));
        if (ring.length >= 3) loops.push(ring);
      }
    }
  }
  return loops;
}

/** Appends `clipper2-ts` clearance offset entities directly into an existing Parts `SketchNode`. */
export function buildSketchClearanceOffsetCommands(
  doc: ProjectDocument,
  sketchId: NodeId,
  opts: ClearanceOffsetOptions,
  nextId: IdGenerator,
  scanId?: NodeId,
): { readonly commands: readonly Command[]; readonly result: ClearanceOffsetResult } {
  const node = doc.nodes[sketchId];
  if (node?.kind !== 'sketch') {
    throw new Error(`Sketch "${sketchId}" not found.`);
  }
  const sourceLoops = extractClosedLoopsFromSketch(node);
  const result = computeClearanceOffset(sourceLoops, opts);
  const cmds: Command[] = [];
  for (const loop of result.combinedLoops2D) {
    if (loop.length < 3) continue;
    const ptIds = loop.map((p) => {
      const id = nextId();
      cmds.push(
        addSketchEntityCommand(sketchId, {
          id,
          kind: 'point',
          xMm: p.x,
          yMm: p.y,
          construction: false,
        }),
      );
      return id;
    });
    for (let i = 0; i < ptIds.length; i += 1) {
      const a = ptIds[i];
      const b = ptIds[(i + 1) % ptIds.length];
      if (!a || !b) continue;
      cmds.push(
        addSketchEntityCommand(sketchId, {
          id: nextId(),
          kind: 'line',
          startPointId: a,
          endPointId: b,
          construction: false,
        }),
      );
    }
  }
  if (scanId && cmds.length > 0) {
    cmds.push(
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-clearance-offset',
        name: 'Clearance Offset',
        scanId,
        suppressed: false,
        params: {
          sketchId,
          offsetMm: opts.offsetMm,
          wallThicknessMm: opts.wallThicknessMm ?? 0,
        },
      }),
    );
  }
  return { commands: cmds, result };
}
