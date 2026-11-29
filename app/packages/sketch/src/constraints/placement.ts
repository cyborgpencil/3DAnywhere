import type {
  NodeId,
  SketchConstraint,
  SketchConstraintKind,
  SketchEntity,
  SketchNode,
  Vec2Mm,
} from '@3da/core';
import { computeThreePointArc } from '../geometry/arcMath';
import { projectPointOntoInfiniteLine } from '../geometry/picking';
import { midpointMm } from '../geometry/primitives';
import { CONSTRAINT_GLYPH_BY_KIND, formatConstraintDescription } from './rules';

export type ConstraintIconPlacement = {
  readonly id: NodeId;
  readonly kind: SketchConstraintKind;
  readonly glyph: string;
  readonly description: string;
  readonly anchorMm: Vec2Mm;
  readonly offsetPx: { readonly x: number; readonly y: number };
};

function getPointPos(entities: Readonly<Record<NodeId, SketchEntity>>, id: NodeId): Vec2Mm | null {
  const ent = entities[id];
  return ent?.kind === 'point' ? { x: ent.xMm, y: ent.yMm } : null;
}

function getEntityAnchor(
  entities: Readonly<Record<NodeId, SketchEntity>>,
  entity: SketchEntity,
): Vec2Mm | null {
  if (entity.kind === 'point') {
    return { x: entity.xMm, y: entity.yMm };
  }
  if (entity.kind === 'line') {
    const a = getPointPos(entities, entity.startPointId);
    const b = getPointPos(entities, entity.endPointId);
    return a && b ? midpointMm(a, b) : null;
  }
  if (entity.kind === 'circle') {
    return getPointPos(entities, entity.centerPointId);
  }
  if (entity.kind === 'arc') {
    const s = getPointPos(entities, entity.startPointId);
    const e = getPointPos(entities, entity.endPointId);
    const m = getPointPos(entities, entity.midPointId);
    if (!s || !e || !m) {
      return null;
    }
    const g = computeThreePointArc(s, e, m);
    return g.isCollinear ? m : g.centerMm;
  }
  return null;
}

function computeTangentAnchor(
  entities: Readonly<Record<NodeId, SketchEntity>>,
  a: SketchEntity,
  b: SketchEntity,
): Vec2Mm | null {
  const line = a.kind === 'line' ? a : b.kind === 'line' ? b : null;
  const circle = a.kind === 'circle' ? a : b.kind === 'circle' ? b : null;
  if (line && circle) {
    const la = getPointPos(entities, line.startPointId);
    const lb = getPointPos(entities, line.endPointId);
    const c = getPointPos(entities, circle.centerPointId);
    if (la && lb && c) {
      return projectPointOntoInfiniteLine(c, la, lb);
    }
  }
  const pa = getEntityAnchor(entities, a);
  const pb = getEntityAnchor(entities, b);
  return pa && pb ? midpointMm(pa, pb) : (pa ?? pb);
}

function computeBaseAnchorAndOffset(
  sketch: SketchNode,
  constraint: SketchConstraint,
): {
  readonly anchorMm: Vec2Mm;
  readonly offsetPx: { readonly x: number; readonly y: number };
} | null {
  const ents = constraint.entityIds
    .map((id) => sketch.entities[id])
    .filter((e): e is SketchEntity => e !== undefined);
  const [e0, e1, e2] = ents;
  if (!e0) {
    return null;
  }

  if (constraint.kind === 'coincident' || constraint.kind === 'midpoint') {
    const pt = e0.kind === 'point' ? e0 : e1?.kind === 'point' ? e1 : null;
    const anchor = pt ? { x: pt.xMm, y: pt.yMm } : getEntityAnchor(sketch.entities, e0);
    return anchor ? { anchorMm: anchor, offsetPx: { x: -14, y: -14 } } : null;
  }
  if (constraint.kind === 'fix') {
    const anchor = getEntityAnchor(sketch.entities, e0);
    return anchor ? { anchorMm: anchor, offsetPx: { x: -16, y: 16 } } : null;
  }
  if (constraint.kind === 'concentric') {
    const anchor = getEntityAnchor(sketch.entities, e0);
    return anchor ? { anchorMm: anchor, offsetPx: { x: 16, y: 16 } } : null;
  }
  if (constraint.kind === 'tangent' && e1) {
    const anchor = computeTangentAnchor(sketch.entities, e0, e1);
    return anchor ? { anchorMm: anchor, offsetPx: { x: 0, y: -14 } } : null;
  }
  if (constraint.kind === 'symmetric' && e2) {
    const anchor = getEntityAnchor(sketch.entities, e2);
    return anchor ? { anchorMm: anchor, offsetPx: { x: 0, y: -14 } } : null;
  }
  if (constraint.kind === 'horizontal' && e0.kind === 'line') {
    const anchor = getEntityAnchor(sketch.entities, e0);
    return anchor ? { anchorMm: anchor, offsetPx: { x: 0, y: -14 } } : null;
  }
  if (constraint.kind === 'vertical' && e0.kind === 'line') {
    const anchor = getEntityAnchor(sketch.entities, e0);
    return anchor ? { anchorMm: anchor, offsetPx: { x: -16, y: 0 } } : null;
  }
  if (e1) {
    const pa = getEntityAnchor(sketch.entities, e0);
    const pb = getEntityAnchor(sketch.entities, e1);
    if (pa && pb) {
      return { anchorMm: midpointMm(pa, pb), offsetPx: { x: 0, y: -14 } };
    }
  }
  const fallback = getEntityAnchor(sketch.entities, e0);
  return fallback ? { anchorMm: fallback, offsetPx: { x: 14, y: -14 } } : null;
}

/** Computes de-overlapped canvas placements for all geometric constraints in a sketch. */
export function computeConstraintIconPlacements(
  sketch: SketchNode | null,
  viewScalePxPerMm: number,
): readonly ConstraintIconPlacement[] {
  if (!sketch) {
    return [];
  }
  const scale = Math.max(viewScalePxPerMm, 1e-6);
  const placedScreen: { readonly x: number; readonly y: number }[] = [];
  const results: ConstraintIconPlacement[] = [];

  for (const constraint of Object.values(sketch.constraints)) {
    const base = computeBaseAnchorAndOffset(sketch, constraint);
    if (!base) {
      continue;
    }
    let offX = base.offsetPx.x;
    const offY = base.offsetPx.y;
    const basePxX = base.anchorMm.x * scale;
    const basePxY = -base.anchorMm.y * scale;

    // Shift colliding icons along a deterministic horizontal step so every icon stays tappable.
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const cx = basePxX + offX;
      const cy = basePxY + offY;
      const overlaps = placedScreen.some((p) => Math.hypot(p.x - cx, p.y - cy) < 22);
      if (!overlaps) {
        break;
      }
      offX += 24;
    }

    placedScreen.push({ x: basePxX + offX, y: basePxY + offY });
    results.push({
      id: constraint.id,
      kind: constraint.kind,
      glyph: CONSTRAINT_GLYPH_BY_KIND[constraint.kind],
      description: formatConstraintDescription(sketch, constraint),
      anchorMm: base.anchorMm,
      offsetPx: { x: offX, y: offY },
    });
  }
  return results;
}
