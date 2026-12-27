import { FillRule, unionD, type PathD, type PathsD } from 'clipper2-ts';
import {
  addPlaneCommand,
  addSketchEntityCommand,
  createSketchCommand,
  upsertScanReFeatureCommand,
  type Command,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type ScanTransform,
  type Vec2Mm,
  type Vec3,
} from '@3da/core';
import { Vector3 } from 'three';
import { transformPositionsByScan } from './scanAlignmentMath';
import { computeMultiScanSectionSlice } from './scanSlice';
import {
  douglasPeucker,
  projectToFrame,
  resolveSliceFrame,
  unprojectFromFrame,
} from './scanSliceMath';
import type { ScanPointCloudData, ScanSliceFrame, ScanSliceOptions } from './scanTypes';

export type ScanSectionSeriesMode = 'single' | 'parallel' | 'radial' | 'silhouette' | 'stacked';

export type MultiSectionScanEntry = {
  readonly scanId: NodeId;
  readonly cloud: ScanPointCloudData;
  readonly transform?: ScanTransform | undefined;
  readonly colorHex?: string | undefined;
  readonly triangleFilter?: ReadonlySet<number> | undefined;
};

export type MultiSectionSliceItem = {
  readonly index: number;
  readonly label: string;
  readonly offsetOrAngle: number;
  readonly frame: ScanSliceFrame;
  readonly loops2D: readonly (readonly Vec2Mm[])[];
  readonly loops3D: readonly (readonly Vec3[])[];
  readonly openChains2D: readonly (readonly Vec2Mm[])[];
};

export type MultiSectionResult = {
  readonly mode: Exclude<ScanSectionSeriesMode, 'single'>;
  readonly baseFrame: ScanSliceFrame;
  readonly slices: readonly MultiSectionSliceItem[];
  readonly combinedLoops2D: readonly (readonly Vec2Mm[])[];
  readonly combinedLoops3D: readonly (readonly Vec3[])[];
  readonly outerLoopCount: number;
  readonly holeLoopCount: number;
  readonly totalLoopCount: number;
  readonly spacingMm: number | null;
};

function clampSectionCount(raw: number): number {
  return Math.max(2, Math.min(24, Math.round(raw)));
}

function signedPolyArea(loop: readonly Vec2Mm[]): number {
  let sum = 0;
  for (let i = 0; i < loop.length; i += 1) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    if (!a || !b) continue;
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

/** Generates `count` evenly spaced parallel section slices between `startOffsetMm` and `endOffsetMm`. */
export function computeParallelSections(
  entries: readonly MultiSectionScanEntry[],
  opts: {
    readonly baseOptions: ScanSliceOptions;
    readonly startOffsetMm: number;
    readonly endOffsetMm: number;
    readonly count: number;
  },
): MultiSectionResult {
  const count = clampSectionCount(opts.count);
  const start = Math.min(opts.startOffsetMm, opts.endOffsetMm);
  const end = Math.max(opts.startOffsetMm, opts.endOffsetMm);
  const step = count > 1 ? (end - start) / (count - 1) : 0;
  const slices: MultiSectionSliceItem[] = [];
  const combinedLoops2D: (readonly Vec2Mm[])[] = [];
  const combinedLoops3D: (readonly Vec3[])[] = [];
  for (let i = 0; i < count; i += 1) {
    const offsetMm = start + step * i;
    const res = computeMultiScanSectionSlice(entries, { ...opts.baseOptions, offsetMm });
    const frame = res.frame ?? resolveSliceFrame({ ...opts.baseOptions, offsetMm });
    slices.push({
      index: i,
      label: `Sec ${String(i + 1)} (${offsetMm.toFixed(1)} mm)`,
      offsetOrAngle: offsetMm,
      frame,
      loops2D: res.loops2D,
      loops3D: res.loops3D,
      openChains2D: res.openChains2D ?? [],
    });
    for (const l of res.loops2D) combinedLoops2D.push(l);
    for (const l3 of res.loops3D) combinedLoops3D.push(l3);
  }
  const midOff = (start + end) * 0.5;
  return {
    mode: 'parallel',
    baseFrame: resolveSliceFrame({ ...opts.baseOptions, offsetMm: midOff }),
    slices,
    combinedLoops2D,
    combinedLoops3D,
    outerLoopCount: combinedLoops2D.length,
    holeLoopCount: 0,
    totalLoopCount: combinedLoops2D.length,
    spacingMm: step,
  };
}

/** Generates `count` radial section slices fanned around `axisDirection` through `axisOriginMm`. */
export function computeRadialSections(
  entries: readonly MultiSectionScanEntry[],
  opts: {
    readonly axisOriginMm: Vec3;
    readonly axisDirection: Vec3;
    readonly startAngleDeg?: number | undefined;
    readonly sweepDeg?: number | undefined;
    readonly count: number;
    readonly simplifyTolMm?: number | undefined;
    readonly includeAllVisibleScans?: boolean | undefined;
    readonly selectionSetId?: string | null | undefined;
  },
): MultiSectionResult {
  const count = clampSectionCount(opts.count);
  const startDeg = opts.startAngleDeg ?? 0;
  const sweepDeg = opts.sweepDeg ?? 180;
  const stepDeg = sweepDeg >= 360 - 1e-3 ? sweepDeg / count : sweepDeg / Math.max(1, count - 1);
  const axis = new Vector3(
    opts.axisDirection.x,
    opts.axisDirection.y,
    opts.axisDirection.z,
  ).normalize();
  const ref = Math.abs(axis.x) < 0.85 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  const baseX = ref.sub(axis.clone().multiplyScalar(ref.dot(axis))).normalize();
  const baseNormal = new Vector3().crossVectors(axis, baseX).normalize();

  const slices: MultiSectionSliceItem[] = [];
  const combinedLoops2D: (readonly Vec2Mm[])[] = [];
  const combinedLoops3D: (readonly Vec3[])[] = [];
  for (let i = 0; i < count; i += 1) {
    const angDeg = startDeg + stepDeg * i;
    const rad = (angDeg * Math.PI) / 180;
    const normal = baseNormal.clone().applyAxisAngle(axis, rad).normalize();
    const xAxis = baseX.clone().applyAxisAngle(axis, rad).normalize();
    const res = computeMultiScanSectionSlice(entries, {
      plane: 'XY',
      offsetMm: 0,
      flip: false,
      sourceMode: 'picked-normal',
      customOriginMm: opts.axisOriginMm,
      customNormal: { x: normal.x, y: normal.y, z: normal.z },
      customXAxis: { x: xAxis.x, y: xAxis.y, z: xAxis.z },
      simplifyTolMm: opts.simplifyTolMm,
      includeAllVisibleScans: opts.includeAllVisibleScans,
      selectionSetId: opts.selectionSetId,
    });
    const frame: ScanSliceFrame = res.frame ?? {
      originMm: opts.axisOriginMm,
      normal: { x: normal.x, y: normal.y, z: normal.z },
      xAxis: { x: xAxis.x, y: xAxis.y, z: xAxis.z },
      yAxis: { x: axis.x, y: axis.y, z: axis.z },
    };
    slices.push({
      index: i,
      label: `Rad ${String(i + 1)} (${angDeg.toFixed(0)}°)`,
      offsetOrAngle: angDeg,
      frame,
      loops2D: res.loops2D,
      loops3D: res.loops3D,
      openChains2D: res.openChains2D ?? [],
    });
    for (const l of res.loops2D) combinedLoops2D.push(l);
    for (const l3 of res.loops3D) combinedLoops3D.push(l3);
  }
  const baseFrame =
    slices[0]?.frame ?? resolveSliceFrame({ plane: 'XY', offsetMm: 0, flip: false });
  return {
    mode: 'radial',
    baseFrame,
    slices,
    combinedLoops2D,
    combinedLoops3D,
    outerLoopCount: combinedLoops2D.length,
    holeLoopCount: 0,
    totalLoopCount: combinedLoops2D.length,
    spacingMm: null,
  };
}

function trimHullChain(chain: Vec2Mm[], next: Vec2Mm): void {
  const cross = (o: Vec2Mm, a: Vec2Mm, b: Vec2Mm) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  while (chain.length >= 2) {
    const a = chain[chain.length - 2];
    const b = chain[chain.length - 1];
    if (!a || !b || cross(a, b, next) > 0) break;
    chain.pop();
  }
}

function convexHull2D(points: readonly Vec2Mm[]): readonly Vec2Mm[] {
  if (points.length < 3) return [];
  const sorted = [...points].sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));
  const lower: Vec2Mm[] = [];
  for (const p of sorted) {
    trimHullChain(lower, p);
    lower.push(p);
  }
  const upper: Vec2Mm[] = [];
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const p = sorted[i];
    if (!p) continue;
    trimHullChain(upper, p);
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

function collectProjectedTriangles(
  entries: readonly MultiSectionScanEntry[],
  frame: ScanSliceFrame,
): { readonly paths: PathsD; readonly fallbackPoints: Vec2Mm[] } {
  const paths: PathsD = [];
  const fallbackPoints: Vec2Mm[] = [];
  for (const e of entries) {
    const mesh = e.cloud.mesh;
    if (mesh && mesh.indices.length >= 3) {
      const pos = transformPositionsByScan(mesh.positions, e.transform);
      const idx = mesh.indices;
      const triCount = Math.floor(idx.length / 3);
      for (let t = 0; t < triCount; t += 1) {
        if (e.triangleFilter && !e.triangleFilter.has(t)) continue;
        const o = t * 3;
        const i0 = (idx[o] ?? 0) * 3;
        const i1 = (idx[o + 1] ?? 0) * 3;
        const i2 = (idx[o + 2] ?? 0) * 3;
        const a = projectToFrame(pos[i0] ?? 0, pos[i0 + 1] ?? 0, pos[i0 + 2] ?? 0, frame);
        const b = projectToFrame(pos[i1] ?? 0, pos[i1 + 1] ?? 0, pos[i1 + 2] ?? 0, frame);
        const c = projectToFrame(pos[i2] ?? 0, pos[i2 + 1] ?? 0, pos[i2 + 2] ?? 0, frame);
        const area2 = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
        if (area2 < 1e-4) continue;
        const poly: PathD =
          (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0 ? [a, b, c] : [a, c, b];
        paths.push(poly);
      }
    } else {
      const pos = transformPositionsByScan(e.cloud.positions, e.transform);
      const step = Math.max(1, Math.floor(pos.length / 3 / 500));
      for (let i = 0; i * 3 + 2 < pos.length; i += step) {
        fallbackPoints.push(
          projectToFrame(pos[i * 3] ?? 0, pos[i * 3 + 1] ?? 0, pos[i * 3 + 2] ?? 0, frame),
        );
      }
    }
  }
  return { paths, fallbackPoints };
}

/**
 * Computes a 2D projected silhouette outline onto the resolved plane frame.
 * Uses batched `clipper2-ts` triangle union (`FillRule.NonZero`) to preserve both outer boundaries
 * and interior holes (such as open bores), with convex hull fallback for point-cloud-only scans.
 */
export function computeSilhouetteOutline(
  entries: readonly MultiSectionScanEntry[],
  opts: { readonly baseOptions: ScanSliceOptions; readonly simplifyTolMm?: number | undefined },
): MultiSectionResult {
  const frame = resolveSliceFrame(opts.baseOptions);
  const tol = opts.simplifyTolMm ?? 0.25;
  const { paths, fallbackPoints } = collectProjectedTriangles(entries, frame);
  let loops2D: (readonly Vec2Mm[])[] = [];
  if (paths.length > 0) {
    // Hierarchical batched union avoids quadratic overhead on multi-thousand-triangle meshes.
    const batchSize = 256;
    let level: PathsD[] = [];
    for (let i = 0; i < paths.length; i += batchSize) {
      level.push(unionD(paths.slice(i, i + batchSize), FillRule.NonZero));
    }
    while (level.length > 1) {
      const next: PathsD[] = [];
      for (let i = 0; i < level.length; i += 2) {
        const a = level[i] ?? [];
        const b = level[i + 1];
        next.push(b ? unionD([...a, ...b], FillRule.NonZero) : a);
      }
      level = next;
    }
    const merged = level[0] ?? [];
    loops2D = merged
      .map((path) => {
        const raw = path.map((p) => ({ x: p.x, y: p.y }));
        const simp = douglasPeucker(raw, tol);
        return simp.length >= 3 ? simp : raw;
      })
      .filter((l) => l.length >= 3 && Math.abs(signedPolyArea(l)) > 0.05);
  } else if (fallbackPoints.length >= 3) {
    const hull = convexHull2D(fallbackPoints);
    if (hull.length >= 3) loops2D = [hull];
  }
  const outerLoopCount = loops2D.filter((l) => signedPolyArea(l) > 0).length;
  const holeLoopCount = loops2D.filter((l) => signedPolyArea(l) < 0).length;
  const loops3D = loops2D.map((l) => l.map((p) => unprojectFromFrame(p, frame)));
  return {
    mode: 'silhouette',
    baseFrame: frame,
    slices: [
      {
        index: 0,
        label: 'Silhouette',
        offsetOrAngle: opts.baseOptions.offsetMm,
        frame,
        loops2D,
        loops3D,
        openChains2D: [],
      },
    ],
    combinedLoops2D: loops2D,
    combinedLoops3D: loops3D,
    outerLoopCount: outerLoopCount || (loops2D.length > 0 ? 1 : 0),
    holeLoopCount,
    totalLoopCount: loops2D.length,
    spacingMm: null,
  };
}

/** Projects multiple parallel section slices onto a single shared base plane frame. */
export function computeStackedSections(
  entries: readonly MultiSectionScanEntry[],
  opts: {
    readonly baseOptions: ScanSliceOptions;
    readonly startOffsetMm: number;
    readonly endOffsetMm: number;
    readonly count: number;
  },
): MultiSectionResult {
  const parallel = computeParallelSections(entries, opts);
  const baseFrame = parallel.baseFrame;
  const stackedLoops2D: (readonly Vec2Mm[])[] = [];
  const stackedLoops3D: (readonly Vec3[])[] = [];
  for (const slice of parallel.slices) {
    for (const loop3 of slice.loops3D) {
      const proj = loop3.map((p) => projectToFrame(p.x, p.y, p.z, baseFrame));
      stackedLoops2D.push(proj);
      stackedLoops3D.push(proj.map((p) => unprojectFromFrame(p, baseFrame)));
    }
  }
  return {
    ...parallel,
    mode: 'stacked',
    combinedLoops2D: stackedLoops2D,
    combinedLoops3D: stackedLoops3D,
    outerLoopCount: stackedLoops2D.length,
    holeLoopCount: 0,
    totalLoopCount: stackedLoops2D.length,
  };
}

function appendLoopsToSketch(
  commands: Command[],
  sketchId: NodeId,
  loops: readonly (readonly Vec2Mm[])[],
  nextId: IdGenerator,
): number {
  let entityCount = 0;
  for (const loop of loops) {
    if (loop.length < 3) continue;
    const ptIds = loop.map((p) => {
      const id = nextId();
      commands.push(
        addSketchEntityCommand(sketchId, {
          id,
          kind: 'point',
          xMm: Number(p.x.toFixed(3)),
          yMm: Number(p.y.toFixed(3)),
          construction: false,
        }),
      );
      entityCount += 1;
      return id;
    });
    for (let i = 0; i < ptIds.length; i += 1) {
      const a = ptIds[i];
      const b = ptIds[(i + 1) % ptIds.length];
      if (!a || !b) continue;
      commands.push(
        addSketchEntityCommand(sketchId, {
          id: nextId(),
          kind: 'line',
          startPointId: a,
          endPointId: b,
          construction: false,
        }),
      );
      entityCount += 1;
    }
  }
  return entityCount;
}

function appendPlaneSketchCommands(
  commands: Command[],
  doc: ProjectDocument,
  frame: ScanSliceFrame,
  name: string,
  loops: readonly (readonly Vec2Mm[])[],
  nextId: IdGenerator,
): { readonly planeId: NodeId; readonly sketchId: NodeId } {
  const planeId = nextId();
  const sketchId = nextId();
  commands.push(
    addPlaneCommand({
      id: planeId,
      kind: 'plane',
      name: `${name} Plane`,
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      originMm: frame.originMm,
      normal: frame.normal,
      xAxis: frame.xAxis,
      source: { kind: 'free' },
      fixedPlacement: true,
    }),
    createSketchCommand({
      id: sketchId,
      name,
      parentId: doc.activeComponentId,
      planeId,
      activate: false,
    }),
  );
  appendLoopsToSketch(commands, sketchId, loops, nextId);
  return { planeId, sketchId };
}

/** Emits native Parts `PlaneNode` + `SketchNode` records for Parallel, Radial, Silhouette, or Stacked sections. */
export function buildMultiSectionSketchCommands(
  doc: ProjectDocument,
  scanId: NodeId,
  result: MultiSectionResult,
  nextId: IdGenerator,
): { readonly commands: readonly Command[]; readonly sketchIds: readonly NodeId[] } {
  const commands: Command[] = [];
  const sketchIds: NodeId[] = [];
  if (result.mode === 'silhouette' || result.mode === 'stacked') {
    const label = result.mode === 'silhouette' ? 'Scan Silhouette' : 'Stacked Sections';
    const { planeId, sketchId } = appendPlaneSketchCommands(
      commands,
      doc,
      result.baseFrame,
      label,
      result.combinedLoops2D,
      nextId,
    );
    sketchIds.push(sketchId);
    commands.push(
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: result.mode === 'silhouette' ? 'scan-silhouette-section' : 'scan-stacked-section',
        name: label,
        scanId,
        suppressed: false,
        params: {
          planeId,
          sketchId,
          loopCount: result.totalLoopCount,
          holeCount: result.holeLoopCount,
          sliceCount: result.slices.length,
        },
      }),
    );
    return { commands, sketchIds };
  }
  for (const slice of result.slices) {
    if (slice.loops2D.length === 0) continue;
    const { sketchId } = appendPlaneSketchCommands(
      commands,
      doc,
      slice.frame,
      slice.label,
      slice.loops2D,
      nextId,
    );
    sketchIds.push(sketchId);
  }
  commands.push(
    upsertScanReFeatureCommand({
      id: nextId(),
      kind: 'scan-multi-section',
      name: `${result.mode === 'radial' ? 'Radial' : 'Parallel'} Sections (${String(sketchIds.length)})`,
      scanId,
      suppressed: false,
      params: {
        mode: result.mode,
        sliceCount: result.slices.length,
        sketchIds,
        spacingMm: result.spacingMm,
      },
    }),
  );
  return { commands, sketchIds };
}
