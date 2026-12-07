import type { Point2D, SketchNode, Vec2Mm } from '@3da/core';
import { computeThreePointArc, sampleEllipsePoints, sampleSplinePoints } from '@3da/sketch';
import type { RenderArc, RenderSpline } from '@3da/ui';

export type CurveEntityStyle = {
  readonly reference?: true;
  readonly referenceBroken?: boolean;
  readonly highlighted: boolean;
  readonly blocked: boolean;
  readonly layerColor: string | undefined;
};

/** Converts arc, spline, and ellipse sketch entities into 2D screen renderables. */
export function appendCurveEntityRenderable(
  ent: SketchNode['entities'][string],
  posMap: ReadonlyMap<string, Vec2Mm>,
  style: CurveEntityStyle,
  pxPerMm: number,
  toScreen: (pt: Vec2Mm) => Point2D,
  out: { appliedArcs: RenderArc[]; appliedSplines: RenderSpline[] },
): void {
  if (ent.kind === 'arc') {
    const s = posMap.get(ent.startPointId);
    const e = posMap.get(ent.endPointId);
    const m = posMap.get(ent.midPointId);
    if (!s || !e || !m) return;
    const geom = computeThreePointArc(s, e, m);
    if (geom.isCollinear) return;
    out.appliedArcs.push({
      id: ent.id,
      startPx: toScreen(s),
      endPx: toScreen(e),
      radiusPx: geom.radiusMm * pxPerMm,
      sweepDeg: geom.sweepDeg,
      ccw: geom.ccw,
      construction: ent.construction,
      ...style,
    });
  } else if (ent.kind === 'spline') {
    const rawPts = ent.controlPointIds
      .map((id) => posMap.get(id))
      .filter((pt): pt is Vec2Mm => pt !== undefined);
    const pointsPx = sampleSplinePoints(rawPts, {
      mode: ent.curveMode ?? 'through',
      segmentsPerSpan: 12,
    }).map(toScreen);
    if (pointsPx.length < 2) return;
    out.appliedSplines.push({ id: ent.id, pointsPx, construction: ent.construction, ...style });
  } else if (ent.kind === 'ellipse') {
    const c = posMap.get(ent.centerPointId);
    if (!c) return;
    const pointsPx = sampleEllipsePoints(
      c,
      ent.majorRadiusMm,
      ent.minorRadiusMm,
      ent.angleDeg,
      64,
    ).map(toScreen);
    if (pointsPx.length < 2) return;
    out.appliedSplines.push({ id: ent.id, pointsPx, construction: ent.construction, ...style });
  }
}
