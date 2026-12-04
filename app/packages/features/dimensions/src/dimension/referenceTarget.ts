import type { NodeId, ParamFieldState, PreviewSegment, SketchEntity, SketchNode } from '@3da/core';
import { getEntityDisplayName, type OverConstraintEvaluation } from '@3da/sketch';

/** True when a two-entity pair can form a dimension targeting a reference entity. */
export function isReferenceDimensionPair(e1: SketchEntity, e2: SketchEntity): boolean {
  if (e1.reference === true && e2.reference === true) return false;
  if (e1.reference !== true && e2.reference !== true) return false;
  const ref = e1.reference === true ? e1 : e2;
  const sketchEnt = ref === e1 ? e2 : e1;
  return sketchEnt.kind === 'line' && (ref.kind === 'line' || ref.kind === 'point');
}

/** Normalizes pick order for a reference dimension (sketch line first, reference second). */
export function normalizeReferencePickOrder(
  e1: SketchEntity,
  e2: SketchEntity,
): readonly [NodeId, NodeId] {
  return e1.reference === true ? [e2.id, e1.id] : [e1.id, e2.id];
}

/** Builds reference-dialog param metadata (From, To, isReferenceTarget, refPairKey). */
export function buildReferenceParamFields(
  sketch: SketchNode | null,
  pick1Id: NodeId | null,
  pick2Id: NodeId | null,
  targetEntityIds: readonly NodeId[] | null,
): Readonly<Record<string, ParamFieldState>> {
  const p1 = sketch && pick1Id ? sketch.entities[pick1Id] : undefined;
  const p2 = sketch && pick2Id ? sketch.entities[pick2Id] : undefined;
  const refEnt = p1?.reference === true ? p1 : p2?.reference === true ? p2 : undefined;
  const sketchEnt = refEnt === p1 ? p2 : p1;
  const hasRef = refEnt !== undefined;
  return {
    isReferenceTarget: { value: hasRef ? 'true' : 'false', locked: false },
    fromPick: {
      value: sketchEnt ? getEntityDisplayName(sketch, sketchEnt.id) : '—',
      locked: false,
    },
    toPick: {
      value: refEnt ? `🔒 ${getEntityDisplayName(sketch, refEnt.id)}` : '—',
      locked: false,
    },
    refPairKey: {
      value: hasRef && targetEntityIds ? targetEntityIds.join('|') : '',
      locked: false,
    },
  };
}

/** Builds a live-solved preview segment for the sketch line when typing a reference offset. */
export function buildReferencePreviewSegments(
  sketch: SketchNode | null,
  targetEntityIds: readonly NodeId[] | null,
  evalResult: OverConstraintEvaluation | null,
): PreviewSegment[] {
  if (!sketch || !targetEntityIds || !evalResult?.ok) return [];
  const hasRef = targetEntityIds.some((id) => sketch.entities[id]?.reference === true);
  if (!hasRef) return [];
  const sketchLine = targetEntityIds
    .map((id) => sketch.entities[id])
    .find((ent): ent is SketchEntity & { readonly kind: 'line' } =>
      Boolean(ent && ent.kind === 'line' && ent.reference !== true),
    );
  if (!sketchLine) return [];
  const startMm = evalResult.solveResult.positions[sketchLine.startPointId];
  const endMm = evalResult.solveResult.positions[sketchLine.endPointId];
  if (!startMm || !endMm) return [];
  return [{ startMm, endMm, dashed: false }];
}
