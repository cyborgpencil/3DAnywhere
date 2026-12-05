import type { CameraState, NodeId, ProjectDocument, Vec2Mm } from '@3da/core';
import type { PlaneFrame } from '../../../features/view-cube/src/index';
import { projectSketchToCanvas } from '../sketchProjection';
import { collectAxisLinesMm, frameForSketch } from './buildKernelProfiles';

type BuiltFaceResults = Parameters<typeof frameForSketch>[2];

/**
 * Part mode, Revolve open: the straight lines of the sketches whose Outliner eye is on (drawn
 * ghosted) are pickable as the revolve axis (frame `mt-15`). Only lines lying in the profile
 * sketch's plane qualify, since the axis has to be coplanar with the profile.
 */
export type GhostAxisLine = {
  readonly entityId: NodeId;
  readonly startMm: Vec2Mm;
  readonly endMm: Vec2Mm;
};

export type GhostAxisSource = {
  readonly sketchId: NodeId;
  readonly frame: PlaneFrame;
  readonly lines: readonly GhostAxisLine[];
};

export type GhostAxisHit = { readonly sketchId: NodeId; readonly entityId: NodeId };

export type GhostAxisPickBinding = {
  readonly sources: readonly GhostAxisSource[];
  readonly hovered: GhostAxisHit | null;
  /** The ghost line currently used as the axis, drawn orange and dashed. */
  readonly picked: GhostAxisHit | null;
  readonly onHover: (hit: GhostAxisHit | null) => void;
  readonly onPick: (hit: GhostAxisHit) => void;
};

/** How close (screen px) the pointer has to be to a ghost line to hover it. */
export const GHOST_AXIS_HIT_PX = 6;

const KEY_SEP = '|';

/** The shared hover state stores a ghost axis hit as one string next to region ids. */
export function ghostAxisHoverKey(hit: GhostAxisHit): string {
  return `axis${KEY_SEP}${hit.sketchId}${KEY_SEP}${hit.entityId}`;
}

export function parseGhostAxisHoverKey(key: string | null): GhostAxisHit | null {
  if (key === null) return null;
  const parts = key.split(KEY_SEP);
  if (parts.length !== 3 || parts[0] !== 'axis' || !parts[1] || !parts[2]) return null;
  return { sketchId: parts[1], entityId: parts[2] };
}

const dot = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
  a.x * b.x + a.y * b.y + a.z * b.z;

function pointInPlane(pt: Vec2Mm, from: PlaneFrame, to: PlaneFrame): boolean {
  const wx = from.origin.x + from.xAxis.x * pt.x + from.yAxis.x * pt.y;
  const wy = from.origin.y + from.xAxis.y * pt.x + from.yAxis.y * pt.y;
  const wz = from.origin.z + from.xAxis.z * pt.x + from.yAxis.z * pt.y;
  const d = { x: wx - to.origin.x, y: wy - to.origin.y, z: wz - to.origin.z };
  return Math.abs(dot(d, to.normal)) <= 1e-4;
}

/**
 * Axis candidates: every eye-on sketch's straight lines (reference outlines left out) that lie in
 * the plane of `profileSketchId`'s sketch. With no profile sketch yet, every line qualifies.
 */
export function ghostAxisSources(args: {
  readonly doc: ProjectDocument;
  readonly ghostSketchIds: readonly NodeId[];
  readonly profileSketchId: NodeId | null;
  readonly built: BuiltFaceResults;
}): GhostAxisSource[] {
  const { doc, ghostSketchIds, profileSketchId, built } = args;
  const profileSketch = profileSketchId ? doc.nodes[profileSketchId] : undefined;
  const target =
    profileSketch?.kind === 'sketch' ? frameForSketch(doc, profileSketch, built) : null;
  const out: GhostAxisSource[] = [];
  for (const sketchId of ghostSketchIds) {
    const sketch = doc.nodes[sketchId];
    if (sketch?.kind !== 'sketch') continue;
    const frame = frameForSketch(doc, sketch, built);
    const lines = Object.entries(collectAxisLinesMm(sketch))
      .map(([entityId, line]) => ({ entityId, ...line }))
      .filter(
        (line) =>
          target === null ||
          (pointInPlane(line.startMm, frame, target) && pointInPlane(line.endMm, frame, target)),
      );
    if (lines.length > 0) out.push({ sketchId, frame, lines });
  }
  return out;
}

function distanceToSegment(
  p: { readonly x: number; readonly y: number },
  a: { readonly x: number; readonly y: number },
  b: { readonly x: number; readonly y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t =
    len2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** The ghost axis line within `GHOST_AXIS_HIT_PX` of a canvas point (the nearest one), or null. */
export function pickGhostAxisAt(
  sources: readonly GhostAxisSource[],
  point: { readonly x: number; readonly y: number },
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
): GhostAxisHit | null {
  let best: GhostAxisHit | null = null;
  let bestDist = GHOST_AXIS_HIT_PX;
  for (const source of sources) {
    for (const line of source.lines) {
      const a = projectSketchToCanvas(line.startMm, viewport, camera, source.frame);
      const b = projectSketchToCanvas(line.endMm, viewport, camera, source.frame);
      const d = distanceToSegment(point, a, b);
      if (d <= bestDist) {
        bestDist = d;
        best = { sketchId: source.sketchId, entityId: line.entityId };
      }
    }
  }
  return best;
}
