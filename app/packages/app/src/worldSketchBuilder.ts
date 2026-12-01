import type { ProjectDocument, SketchNode, Vec2Mm, Vec3 } from '@3da/core';
import { computeThreePointArc } from '@3da/sketch';
import type { WorldLineSeg, WorldPointMark, WorldPolyline, RenderPlaneFrame } from '@3da/render';
import type { IdleNodeSnapshot } from '../../features/close-gap/src/index';
import { sketchToWorld, type PlaneFrame } from '../../features/view-cube/src/index';
import { buildIdleDragPreviewSketch, getActiveSketchFromDoc } from './sketchOverlayBuilders';
import { getActivePlaneFrame } from './sketchProjection';

const CIRCLE_SEGS = 64;

function pointMap(sketch: SketchNode): Map<string, Vec2Mm> {
  const map = new Map<string, Vec2Mm>();
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind === 'point') {
      map.set(entity.id, { x: entity.xMm, y: entity.yMm });
    }
  }
  return map;
}

function sampleCircle(center: Vec2Mm, radius: number, frame: PlaneFrame): Vec3[] {
  const pts: Vec3[] = [];
  for (let i = 0; i < CIRCLE_SEGS; i += 1) {
    const a = (Math.PI * 2 * i) / CIRCLE_SEGS;
    pts.push(
      sketchToWorld(
        { x: center.x + Math.cos(a) * radius, y: center.y + Math.sin(a) * radius },
        frame,
      ),
    );
  }
  return pts;
}

function sampleArc(start: Vec2Mm, end: Vec2Mm, mid: Vec2Mm, frame: PlaneFrame): Vec3[] {
  const geom = computeThreePointArc(start, end, mid);
  if (geom.isCollinear || geom.radiusMm <= 0) {
    return [sketchToWorld(start, frame), sketchToWorld(end, frame)];
  }
  const startRad = (geom.startAngleDeg * Math.PI) / 180;
  const sweepRad = ((geom.ccw ? geom.sweepDeg : -geom.sweepDeg) * Math.PI) / 180;
  const steps = Math.max(8, Math.ceil((Math.abs(geom.sweepDeg) / 360) * CIRCLE_SEGS));
  const pts: Vec3[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const a = startRad + (sweepRad * i) / steps;
    pts.push(
      sketchToWorld(
        {
          x: geom.centerMm.x + Math.cos(a) * geom.radiusMm,
          y: geom.centerMm.y + Math.sin(a) * geom.radiusMm,
        },
        frame,
      ),
    );
  }
  return pts;
}

export type WorldSketchModel = {
  readonly frame: PlaneFrame;
  readonly renderFrame: RenderPlaneFrame;
  readonly lines: readonly WorldLineSeg[];
  readonly polylines: readonly WorldPolyline[];
  readonly points: readonly WorldPointMark[];
  readonly sketchPointsMm: readonly Vec2Mm[];
};

function toRenderFrame(frame: PlaneFrame): RenderPlaneFrame {
  return { origin: frame.origin, normal: frame.normal, xAxis: frame.xAxis, yAxis: frame.yAxis };
}

/** Converts the active sketch (and optional idle drag preview) into world-space linework. */
export function buildWorldSketchModel(
  doc: ProjectDocument,
  idleDrag?: IdleNodeSnapshot['dragState'],
): WorldSketchModel {
  const frame = getActivePlaneFrame(doc);
  const sketch = buildIdleDragPreviewSketch(getActiveSketchFromDoc(doc), idleDrag ?? null);
  const lines: WorldLineSeg[] = [];
  const polylines: WorldPolyline[] = [];
  const points: WorldPointMark[] = [];
  const sketchPointsMm: Vec2Mm[] = [];
  if (!sketch) {
    return { frame, renderFrame: toRenderFrame(frame), lines, polylines, points, sketchPointsMm };
  }
  const pts = pointMap(sketch);
  for (const p of pts.values()) {
    sketchPointsMm.push(p);
    points.push({ position: sketchToWorld(p, frame) });
  }
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind === 'line') {
      const a = pts.get(entity.startPointId);
      const b = pts.get(entity.endPointId);
      if (a && b) {
        lines.push({ start: sketchToWorld(a, frame), end: sketchToWorld(b, frame) });
      }
    } else if (entity.kind === 'circle') {
      const c = pts.get(entity.centerPointId);
      if (c) {
        polylines.push({ points: sampleCircle(c, entity.diameterMm / 2, frame), closed: true });
      }
    } else if (entity.kind === 'arc') {
      const a = pts.get(entity.startPointId);
      const b = pts.get(entity.endPointId);
      const m = pts.get(entity.midPointId);
      if (a && b && m) {
        polylines.push({ points: sampleArc(a, b, m, frame), closed: false });
      }
    } else if (entity.kind === 'spline') {
      const control: Vec3[] = [];
      for (const id of entity.controlPointIds) {
        const p = pts.get(id);
        if (p) control.push(sketchToWorld(p, frame));
      }
      if (control.length >= 2) {
        polylines.push({ points: control, closed: false });
      }
    }
  }
  return { frame, renderFrame: toRenderFrame(frame), lines, polylines, points, sketchPointsMm };
}
