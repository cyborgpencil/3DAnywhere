import {
  isFaceOutlineReference,
  type NodeId,
  type SketchNode,
  type SnapQueryOptions,
  type SnapResult,
  type Vec2Mm,
} from '@3da/core';
import {
  buildCircleCrossSection2D,
  buildEllipseCrossSection2D,
  collectQuadrantCandidates,
} from './quadrantSnap';
import { collectRectCrossSectionCandidates } from './rectSnap';
import { collectSketchGeom, getSnapPointPos, type SketchSnapGeom } from './sketchSnapGeom';
import { nearestPointOnEllipse } from '../geometry/ellipseMath';
import { distanceMm, midpointMm, roundCoordMm } from '../geometry/primitives';
import {
  circleCircleIntersections,
  nearestPointOnArc,
  nearestPointOnCircle,
  nearestPointOnSegment,
  perpendicularFootOnSegment,
  segmentCircleIntersections,
  segmentSegmentIntersection,
  tangentPointsToCircle,
} from './intersections';
import type { SnapSettings } from './types';

export type SnapInput = {
  readonly pointMm: Vec2Mm;
  readonly sketch: SketchNode | null;
  readonly settings: SnapSettings;
  readonly viewScalePxPerMm: number;
  readonly options?: SnapQueryOptions | undefined;
};

function toExcludeSet(
  exclude: ReadonlySet<NodeId> | readonly NodeId[] | undefined,
): ReadonlySet<NodeId> {
  if (!exclude) {
    return new Set();
  }
  return exclude instanceof Set ? exclude : new Set(exclude);
}

function pickClosest(
  pointMm: Vec2Mm,
  radiusMm: number,
  candidates: readonly SnapResult[],
): SnapResult | null {
  let best: SnapResult | null = null;
  let bestDist = radiusMm;
  for (const candidate of candidates) {
    const dist = distanceMm(pointMm, candidate.positionMm);
    if (dist <= bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best;
}

function collectNodeCandidates(
  geom: SketchSnapGeom,
  options: SnapQueryOptions | undefined,
): SnapResult[] {
  const candidates: SnapResult[] = [];
  for (const extra of options?.extraPoints ?? []) {
    candidates.push({
      positionMm: extra.positionMm,
      kind: 'point',
      targetId: extra.targetId,
      label: extra.label ?? 'Snap · first node',
      closesLoop: extra.closesLoop,
    });
  }
  for (const pt of geom.points) {
    const closes = options?.closingTargetIds?.has(pt.id) ?? false;
    const isOpenEnd = options?.openEndIds?.has(pt.id) ?? false;
    const label = closes
      ? (options?.closingBadge ?? 'Snap · node · closes')
      : isOpenEnd
        ? 'Snap · open end'
        : 'Snap · node';
    candidates.push({
      positionMm: { x: pt.xMm, y: pt.yMm },
      kind: 'point',
      targetId: pt.id,
      label,
      closesLoop: closes || undefined,
    });
  }
  return candidates;
}

function collectMidpointCandidates(geom: SketchSnapGeom): SnapResult[] {
  const candidates: SnapResult[] = [];
  for (const line of geom.lines) {
    candidates.push({
      positionMm: midpointMm(line.start, line.end),
      kind: 'midpoint',
      targetId: line.id,
      label: 'Snap · midpoint',
    });
  }
  for (const arc of geom.arcs) {
    candidates.push({
      positionMm: arc.mid,
      kind: 'midpoint',
      targetId: arc.id,
      label: 'Snap · midpoint',
    });
  }
  return candidates;
}

function collectCenterCandidates(geom: SketchSnapGeom): SnapResult[] {
  const candidates: SnapResult[] = [];
  for (const circle of geom.circles) {
    candidates.push({
      positionMm: circle.center,
      kind: 'center',
      targetId: circle.id,
      label: 'Snap · center',
      crossSection: buildCircleCrossSection2D(circle.center, circle.radius),
    });
  }
  for (const arc of geom.arcs) {
    candidates.push({
      positionMm: arc.geom.centerMm,
      kind: 'center',
      targetId: arc.id,
      label: 'Snap · center',
      crossSection: buildCircleCrossSection2D(arc.geom.centerMm, arc.geom.radiusMm),
    });
  }
  for (const ellipse of geom.ellipses) {
    candidates.push({
      positionMm: ellipse.center,
      kind: 'center',
      targetId: ellipse.id,
      label: 'Snap · center',
      crossSection: buildEllipseCrossSection2D(
        ellipse.center,
        ellipse.majorRadiusMm,
        ellipse.minorRadiusMm,
        ellipse.angleDeg,
      ),
    });
  }
  return candidates;
}

function collectFaceCenterCandidates(
  sketch: SketchNode | null,
  excluded: ReadonlySet<NodeId>,
): SnapResult[] {
  if (!sketch) return [];
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity,
    count = 0;
  const expand = (pt: { readonly x: number; readonly y: number } | null): void => {
    if (!pt) return;
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
    count += 1;
  };
  for (const e of Object.values(sketch.entities)) {
    if (excluded.has(e.id) || !isFaceOutlineReference(e)) continue;
    if (e.kind === 'point') expand({ x: e.xMm, y: e.yMm });
    else if (e.kind === 'circle') {
      const c = getSnapPointPos(sketch.entities, e.centerPointId);
      const r = e.diameterMm / 2;
      if (c && r > 0) {
        expand({ x: c.x - r, y: c.y - r });
        expand({ x: c.x + r, y: c.y + r });
      }
    } else if (e.kind === 'line') {
      expand(getSnapPointPos(sketch.entities, e.startPointId));
      expand(getSnapPointPos(sketch.entities, e.endPointId));
    } else if (e.kind === 'arc') {
      expand(getSnapPointPos(sketch.entities, e.startPointId));
      expand(getSnapPointPos(sketch.entities, e.endPointId));
      expand(getSnapPointPos(sketch.entities, e.midPointId));
    }
  }
  return count === 0
    ? []
    : [
        {
          positionMm: { x: roundCoordMm((minX + maxX) / 2), y: roundCoordMm((minY + maxY) / 2) },
          kind: 'face-center',
          label: 'Snap · face center',
        },
      ];
}

function collectIntersectionCandidates(geom: SketchSnapGeom): SnapResult[] {
  const candidates: SnapResult[] = [];
  for (let i = 0; i < geom.lines.length; i += 1) {
    const a = geom.lines[i];
    if (!a) {
      continue;
    }
    for (let j = i + 1; j < geom.lines.length; j += 1) {
      const b = geom.lines[j];
      if (!b) {
        continue;
      }
      const hit = segmentSegmentIntersection(a.start, a.end, b.start, b.end);
      if (hit) {
        candidates.push({ positionMm: hit, kind: 'intersection', label: 'Snap · intersection' });
      }
    }
    for (const circle of geom.circles) {
      for (const hit of segmentCircleIntersections(a.start, a.end, circle.center, circle.radius)) {
        candidates.push({ positionMm: hit, kind: 'intersection', label: 'Snap · intersection' });
      }
    }
  }
  for (let i = 0; i < geom.circles.length; i += 1) {
    const c1 = geom.circles[i];
    if (!c1) {
      continue;
    }
    for (let j = i + 1; j < geom.circles.length; j += 1) {
      const c2 = geom.circles[j];
      if (!c2) {
        continue;
      }
      for (const hit of circleCircleIntersections(c1.center, c1.radius, c2.center, c2.radius)) {
        candidates.push({ positionMm: hit, kind: 'intersection', label: 'Snap · intersection' });
      }
    }
  }
  return candidates;
}

function collectPerpTangentCandidates(
  geom: SketchSnapGeom,
  ref: Vec2Mm | undefined,
  allowPerp: boolean,
  allowTangent: boolean,
): SnapResult[] {
  if (!ref) {
    return [];
  }
  const candidates: SnapResult[] = [];
  if (allowPerp) {
    for (const line of geom.lines) {
      const foot = perpendicularFootOnSegment(ref, line.start, line.end);
      if (foot) {
        candidates.push({
          positionMm: foot,
          kind: 'perpendicular',
          targetId: line.id,
          label: 'Snap · perpendicular',
        });
      }
    }
  }
  if (allowTangent) {
    for (const circle of geom.circles) {
      for (const pt of tangentPointsToCircle(ref, circle.center, circle.radius)) {
        candidates.push({
          positionMm: pt,
          kind: 'tangent',
          targetId: circle.id,
          label: 'Snap · tangent',
        });
      }
    }
  }
  return candidates;
}

function collectOnCurveCandidates(pointMm: Vec2Mm, geom: SketchSnapGeom): SnapResult[] {
  const candidates: SnapResult[] = [];
  for (const line of geom.lines) {
    candidates.push({
      positionMm: nearestPointOnSegment(pointMm, line.start, line.end),
      kind: 'on-curve',
      targetId: line.id,
      label: 'Snap · on curve',
    });
  }
  for (const circle of geom.circles) {
    candidates.push({
      positionMm: nearestPointOnCircle(pointMm, circle.center, circle.radius),
      kind: 'on-curve',
      targetId: circle.id,
      label: 'Snap · on curve',
    });
  }
  for (const arc of geom.arcs) {
    const pt = nearestPointOnArc(pointMm, arc.geom, arc.start, arc.end);
    if (pt) {
      candidates.push({
        positionMm: pt,
        kind: 'on-curve',
        targetId: arc.id,
        label: 'Snap · on curve',
      });
    }
  }
  for (const ellipse of geom.ellipses) {
    const hit = nearestPointOnEllipse(
      pointMm,
      ellipse.center,
      ellipse.majorRadiusMm,
      ellipse.minorRadiusMm,
      ellipse.angleDeg,
    );
    candidates.push({
      positionMm: hit.pointMm,
      kind: 'on-curve',
      targetId: ellipse.id,
      label: 'Snap · on curve',
    });
  }
  return candidates;
}

function collectAlignmentCandidates(
  pointMm: Vec2Mm,
  geom: SketchSnapGeom,
  ref: Vec2Mm | undefined,
): SnapResult[] {
  const candidates: SnapResult[] = [];
  if (ref) {
    candidates.push({
      positionMm: { x: ref.x, y: pointMm.y },
      kind: 'alignment',
      label: 'Snap · vertical',
      alignmentAxis: 'vertical',
      alignmentFromRef: true,
    });
    candidates.push({
      positionMm: { x: pointMm.x, y: ref.y },
      kind: 'alignment',
      label: 'Snap · horizontal',
      alignmentAxis: 'horizontal',
      alignmentFromRef: true,
    });
  }
  for (const pt of geom.points) {
    candidates.push({
      positionMm: { x: pt.xMm, y: pointMm.y },
      kind: 'alignment',
      targetId: pt.id,
      label: 'Snap · H/V align',
      alignmentAxis: 'vertical',
      alignmentFromRef: false,
    });
    candidates.push({
      positionMm: { x: pointMm.x, y: pt.yMm },
      kind: 'alignment',
      targetId: pt.id,
      label: 'Snap · H/V align',
      alignmentAxis: 'horizontal',
      alignmentFromRef: false,
    });
  }
  return candidates;
}

function formatGridSize(gridSizeMm: number): string {
  return Number.isInteger(gridSizeMm) ? String(gridSizeMm) : String(roundCoordMm(gridSizeMm));
}

function tryGridSnap(pointMm: Vec2Mm, gridSizeMm: number, radiusMm: number): SnapResult | null {
  if (gridSizeMm <= 0) {
    return null;
  }
  const gx = roundCoordMm(Math.round(pointMm.x / gridSizeMm) * gridSizeMm);
  const gy = roundCoordMm(Math.round(pointMm.y / gridSizeMm) * gridSizeMm);
  const candidate = { x: gx, y: gy };
  if (distanceMm(pointMm, candidate) > radiusMm) return null;
  return {
    positionMm: candidate,
    kind: 'grid',
    label: `Snap · grid ${formatGridSize(gridSizeMm)} mm`,
  };
}

/** Computes the snapped sketch target and badge label for a point in millimetres. */
export function snapPoint(input: SnapInput): SnapResult {
  const { pointMm, sketch, settings, viewScalePxPerMm, options } = input;
  if (!settings.enabled) return { positionMm: pointMm, kind: 'none' };
  const radiusMm = settings.snapRadiusPx / Math.max(viewScalePxPerMm, 1e-6);
  const excluded = toExcludeSet(options?.excludeEntityIds);
  const geom = collectSketchGeom(sketch, excluded);
  const { types } = settings;

  const rectCross =
    types.center || types.faceCenter || types.midpoint
      ? collectRectCrossSectionCandidates(geom.lines)
      : { centers: [], midpoints: [] };
  const perpOrTangent =
    types.perpendicular || types.tangent
      ? collectPerpTangentCandidates(
          geom,
          options?.referencePointMm,
          types.perpendicular,
          types.tangent,
        )
      : [];
  const rectMidIds = new Set(
    rectCross.midpoints.map((m) => m.targetId).filter((id): id is NodeId => Boolean(id)),
  );
  const plainMidpoints = types.midpoint
    ? collectMidpointCandidates(geom).filter((m) => !m.targetId || !rectMidIds.has(m.targetId))
    : [];
  const tiers: readonly (readonly SnapResult[])[] = [
    types.node ? collectNodeCandidates(geom, options) : [],
    [
      ...(types.center ? collectCenterCandidates(geom) : []),
      ...(types.center || types.faceCenter ? rectCross.centers : []),
    ],
    perpOrTangent,
    types.center ? collectQuadrantCandidates(geom) : [],
    types.midpoint ? [...rectCross.midpoints, ...plainMidpoints] : [],
    types.faceCenter ? collectFaceCenterCandidates(sketch, excluded) : [],
    types.intersection ? collectIntersectionCandidates(geom) : [],
    types.onCurve ? collectOnCurveCandidates(pointMm, geom) : [],
    types.alignment ? collectAlignmentCandidates(pointMm, geom, options?.referencePointMm) : [],
  ];

  for (const tier of tiers) {
    const hit = pickClosest(pointMm, radiusMm, tier);
    if (hit) return hit;
  }

  if (types.grid) {
    const gridHit = tryGridSnap(pointMm, settings.gridSizeMm, radiusMm);
    if (gridHit) return gridHit;
  }

  return { positionMm: pointMm, kind: 'none' };
}
