import type { CameraState, NodeId, ProjectDocument } from '@3da/core';
import { detectSketchEdgePaths } from '@3da/sketch';
import type { PlaneFrame } from '../../../features/view-cube/src/index';
import { projectSketchToCanvas } from '../sketchProjection';
import { frameForSketch } from './buildKernelProfiles';
import type { OpenCurvePickItem } from './extrudeRegionPick';

type BuiltFaceResults = Parameters<typeof frameForSketch>[2];

export type GhostCurveSource = {
  readonly sketchId: NodeId;
  readonly sketchName: string;
  readonly frame: PlaneFrame;
  readonly curves: readonly OpenCurvePickItem[];
};

export type GhostCurveHit = { readonly sketchId: NodeId; readonly curveId: NodeId };

export type GhostCurvePickBinding = {
  readonly sources: readonly GhostCurveSource[];
  readonly hovered: GhostCurveHit | null;
  readonly onHover: (hit: GhostCurveHit | null) => void;
  readonly onPick: (hit: GhostCurveHit) => void;
};

const CURVE_KEY_PREFIX = 'ghost-curve|';

export function ghostCurveHoverKey(hit: GhostCurveHit): string {
  return `${CURVE_KEY_PREFIX}${hit.sketchId}|${hit.curveId}`;
}

export function parseGhostCurveHoverKey(key: string | null): GhostCurveHit | null {
  if (key === null || !key.startsWith(CURVE_KEY_PREFIX)) return null;
  const parts = key.slice(CURVE_KEY_PREFIX.length).split('|');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return { sketchId: parts[0], curveId: parts[1] };
}

function pointToSegDistPx(
  pt: { readonly x: number; readonly y: number },
  a: { readonly x: number; readonly y: number },
  b: { readonly x: number; readonly y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-6) return Math.hypot(pt.x - a.x, pt.y - a.y);
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
  return Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
}

/** Collects pickable edges/open curves across all visible sketches when `All visible sketches` is active. */
export function buildGhostCurveSources(
  doc: ProjectDocument,
  visibleSketchIds: readonly NodeId[],
  built: BuiltFaceResults,
): GhostCurveSource[] {
  const out: GhostCurveSource[] = [];
  for (const sketchId of visibleSketchIds) {
    const sketch = doc.nodes[sketchId];
    if (sketch?.kind !== 'sketch') continue;
    const paths = detectSketchEdgePaths(sketch);
    if (paths.length === 0) continue;
    let openIdx = 0;
    let edgeIdx = 0;
    const curves: OpenCurvePickItem[] = paths.map((chain) => {
      const label = chain.id.startsWith('curve:')
        ? `Curve ${String((openIdx += 1))}`
        : `Edge ${String((edgeIdx += 1))}`;
      return { id: chain.id, label, pointsMm: chain.pointsMm };
    });
    out.push({
      sketchId,
      sketchName: sketch.name,
      frame: frameForSketch(doc, sketch, built),
      curves,
    });
  }
  return out;
}

/** Closest pickable sketch edge/curve across all visible sketches within `tolerancePx`, or null. */
export function pickGhostCurveAt(
  sources: readonly GhostCurveSource[],
  point: { readonly x: number; readonly y: number },
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  tolerancePx = 10,
): GhostCurveHit | null {
  let best: GhostCurveHit | null = null;
  let bestDist = tolerancePx;
  for (const source of sources) {
    for (const curve of source.curves) {
      const pts = curve.pointsMm.map((pt) =>
        projectSketchToCanvas(pt, viewport, camera, source.frame),
      );
      for (let i = 1; i < pts.length; i += 1) {
        const a = pts[i - 1];
        const b = pts[i];
        if (!a || !b) continue;
        const d = pointToSegDistPx(point, a, b);
        if (d <= bestDist) {
          bestDist = d;
          best = { sketchId: source.sketchId, curveId: curve.id };
        }
      }
    }
  }
  return best;
}
