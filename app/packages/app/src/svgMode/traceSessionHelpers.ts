import {
  getSketchNode,
  type CameraState,
  type NodeId,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import type { ComputeWorkerLike } from '@3da/compute';
import {
  buildProfileRegions,
  detectSketchProfiles,
  findProfileRegionAtPoint,
  type ProfileRegion,
} from '@3da/sketch';
import type { AppRuntime } from '../runtime';
import type { TraceBoundarySource, TraceParams } from './svgModeFeature';

export const TRACE_IMAGE_JOB_KIND = 'svg-mode.trace-image';

export const INITIAL_TRACE_PARAMS: TraceParams = {
  preset: 'logo',
  mode: 'outline',
  thresholdPct: 55,
  blurPx: 0,
  ignoreSpecksPx: 6,
  smoothingPct: 70,
  cornerAngleDeg: 60,
  simplifyMm: 0.05,
  fitTo: 'free-curves',
  invert: false,
  autoStraighten: false,
  skipText: false,
  putOn: 'same',
};

export type TraceTapState = {
  readonly sketchId: NodeId | null;
  readonly drawingExclude: boolean;
  readonly boundaryClosed: boolean;
  readonly boundarySource: TraceBoundarySource;
  readonly activeExcludeMm: readonly Vec2Mm[];
  readonly boundaryMm: readonly Vec2Mm[];
  readonly setExcludePolysMm: (fn: (prev: Vec2Mm[][]) => Vec2Mm[][]) => void;
  readonly setActiveExcludeMm: (v: Vec2Mm[] | ((prev: Vec2Mm[]) => Vec2Mm[])) => void;
  readonly setDrawingExclude: (v: boolean) => void;
  readonly setBoundaryMm: (v: Vec2Mm[] | ((prev: Vec2Mm[]) => Vec2Mm[])) => void;
  readonly setBoundaryClosed: (v: boolean) => void;
};

/** Handles a canvas tap while Image Trace boundary or exclude drawing is active. */
export function handleTraceCanvasTap(
  runtime: AppRuntime,
  camera: CameraState,
  state: TraceTapState,
  ptMm: Vec2Mm,
): boolean {
  const closeTolMm = Math.max(2, 12 / (Math.max(0.25, camera.zoom) * 4));
  if (state.drawingExclude) {
    const firstExclude = state.activeExcludeMm[0];
    if (
      state.activeExcludeMm.length >= 3 &&
      firstExclude &&
      Math.hypot(ptMm.x - firstExclude.x, ptMm.y - firstExclude.y) <= closeTolMm
    ) {
      state.setExcludePolysMm((prev) => [...prev, [...state.activeExcludeMm]]);
      state.setActiveExcludeMm([]);
      state.setDrawingExclude(false);
      return true;
    }
    state.setActiveExcludeMm((prev) => [...prev, ptMm]);
    return true;
  }
  if (!state.boundaryClosed && state.sketchId) {
    if (state.boundarySource === 'pick') {
      const sketch = getSketchNode(runtime.store.getDocument(), state.sketchId);
      if (!sketch) return true;
      const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
      const hit = findProfileRegionAtPoint(ptMm, regions);
      if (hit) {
        const verts = flattenLoopVerticesMm(sketch, hit.outer);
        if (verts.length >= 3) {
          state.setBoundaryMm(verts);
          state.setBoundaryClosed(true);
        }
      }
      return true;
    }
    const firstBoundary = state.boundaryMm[0];
    if (
      state.boundaryMm.length >= 3 &&
      firstBoundary &&
      Math.hypot(ptMm.x - firstBoundary.x, ptMm.y - firstBoundary.y) <= closeTolMm
    ) {
      state.setBoundaryClosed(true);
      return true;
    }
    state.setBoundaryMm((prev) => [...prev, ptMm]);
    return true;
  }
  return false;
}

/** Flattens a closed sketch profile outer loop into polygon vertices (mm). */
export function flattenLoopVerticesMm(sketch: SketchNode, loop: ProfileRegion['outer']): Vec2Mm[] {
  const pts: Vec2Mm[] = [];
  for (const id of loop.entityIds) {
    const ent = sketch.entities[id];
    if (!ent) continue;
    if (ent.kind === 'line') {
      const p1 = sketch.entities[ent.startPointId];
      if (p1?.kind === 'point') pts.push({ x: p1.xMm, y: p1.yMm });
    } else if (ent.kind === 'circle') {
      const c = sketch.entities[ent.centerPointId];
      if (c?.kind === 'point') {
        const r = ent.diameterMm / 2;
        for (let i = 0; i < 24; i += 1) {
          const a = (i / 24) * Math.PI * 2;
          pts.push({ x: c.xMm + r * Math.cos(a), y: c.yMm + r * Math.sin(a) });
        }
      }
    } else if (ent.kind === 'arc') {
      const p1 = sketch.entities[ent.startPointId];
      const pm = sketch.entities[ent.midPointId];
      if (p1?.kind === 'point') pts.push({ x: p1.xMm, y: p1.yMm });
      if (pm?.kind === 'point') pts.push({ x: pm.xMm, y: pm.yMm });
    }
  }
  return pts;
}

/** Registers the lazy Image Trace Web Worker on first use. */
export function ensureTraceWorkerRegistered(runtime: AppRuntime): void {
  if (runtime.compute.hasWorker(TRACE_IMAGE_JOB_KIND)) return;
  runtime.compute.registerWorker(
    TRACE_IMAGE_JOB_KIND,
    () =>
      new Worker(
        new URL('../../../features/svg-mode/src/trace/traceImage.worker.ts', import.meta.url),
        { type: 'module' },
      ) as unknown as ComputeWorkerLike,
  );
}
