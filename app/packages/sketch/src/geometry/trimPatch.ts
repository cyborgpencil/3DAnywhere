import {
  isReferenceEntity,
  type NodeId,
  type PreviewPoint,
  type SketchConstraint,
  type SketchEntity,
  type SketchNode,
  type SketchTrimPatch,
} from '@3da/core';
import type { CurveCut } from './trimShared';

function collectReferencedPointIds(
  sketch: SketchNode,
  removeSet: ReadonlySet<NodeId>,
  replaceLines: readonly NonNullable<SketchTrimPatch['replaceLines']>[number][],
  replaceArcs: readonly NonNullable<SketchTrimPatch['replaceArcs']>[number][],
  addEntities: readonly SketchEntity[],
): Set<NodeId> {
  const lineOverride = new Map(replaceLines.map((l) => [l.id, l]));
  const arcOverride = new Map(replaceArcs.map((a) => [a.id, a]));
  const used = new Set<NodeId>();

  const scan = (entity: SketchEntity): void => {
    if (entity.kind === 'line') {
      const ov = lineOverride.get(entity.id);
      used.add(ov ? ov.startPointId : entity.startPointId);
      used.add(ov ? ov.endPointId : entity.endPointId);
    } else if (entity.kind === 'arc') {
      const ov = arcOverride.get(entity.id);
      used.add(ov ? ov.startPointId : entity.startPointId);
      used.add(ov ? ov.endPointId : entity.endPointId);
      used.add(ov ? ov.midPointId : entity.midPointId);
    } else if (entity.kind === 'circle') {
      used.add(entity.centerPointId);
    } else if (entity.kind === 'spline') {
      for (const pid of entity.controlPointIds) used.add(pid);
    }
  };

  for (const entity of Object.values(sketch.entities)) {
    if (!removeSet.has(entity.id)) scan(entity);
  }
  for (const entity of addEntities) scan(entity);
  return used;
}

const MUTATED_DROP_CONSTRAINTS: ReadonlySet<SketchConstraint['kind']> = new Set([
  'equal',
  'midpoint',
  'symmetric',
]);

export function finalizeTrimPatch(
  sketch: SketchNode,
  opts: {
    readonly targetId: NodeId;
    readonly targetLengthChanged: boolean;
    readonly candidateDropPointIds: readonly NodeId[];
    readonly addEntities?: readonly SketchEntity[] | undefined;
    readonly addConstraints?: readonly SketchConstraint[] | undefined;
    readonly replaceLines?:
      readonly NonNullable<SketchTrimPatch['replaceLines']>[number][] | undefined;
    readonly replaceArcs?:
      readonly NonNullable<SketchTrimPatch['replaceArcs']>[number][] | undefined;
    readonly removeEntityIds?: readonly NodeId[] | undefined;
  },
): SketchTrimPatch {
  const addEntities = opts.addEntities ?? [];
  const replaceLines = opts.replaceLines ?? [];
  const replaceArcs = opts.replaceArcs ?? [];
  const removeEntities = new Set<NodeId>(opts.removeEntityIds ?? []);
  const usedPoints = collectReferencedPointIds(
    sketch,
    removeEntities,
    replaceLines,
    replaceArcs,
    addEntities,
  );
  for (const ptId of opts.candidateDropPointIds) {
    const pt = sketch.entities[ptId];
    if (pt?.kind === 'point' && !isReferenceEntity(pt) && !usedPoints.has(ptId)) {
      removeEntities.add(ptId);
    }
  }

  const removeConstraintIds: NodeId[] = [];
  for (const con of Object.values(sketch.constraints)) {
    const touchesRemoved = con.entityIds.some((id) => removeEntities.has(id));
    const invalidTargetRule =
      opts.targetLengthChanged &&
      con.entityIds.includes(opts.targetId) &&
      MUTATED_DROP_CONSTRAINTS.has(con.kind);
    if (touchesRemoved || invalidTargetRule) removeConstraintIds.push(con.id);
  }

  const removeDimensionIds: NodeId[] = [];
  for (const dim of Object.values(sketch.dimensions)) {
    const touchesRemoved = dim.entityIds.some((id) => removeEntities.has(id));
    const touchesTarget = opts.targetLengthChanged && dim.entityIds.includes(opts.targetId);
    if (touchesRemoved || touchesTarget) removeDimensionIds.push(dim.id);
  }

  return {
    addEntities,
    addConstraints: opts.addConstraints ?? [],
    replaceLines,
    replaceArcs,
    removeEntityIds: [...removeEntities],
    removeConstraintIds,
    removeDimensionIds,
  };
}

export function splitCutsAroundParam(
  cuts: readonly CurveCut[],
  param: number,
): { readonly loCut: CurveCut | null; readonly hiCut: CurveCut | null } {
  let loCut: CurveCut | null = null;
  let hiCut: CurveCut | null = null;
  for (const cut of cuts) {
    if (cut.param <= param) {
      loCut = cut;
    } else {
      hiCut = cut;
      break;
    }
  }
  return { loCut, hiCut };
}

export function toCutPreviewPoints(cuts: readonly (CurveCut | null)[]): PreviewPoint[] {
  return cuts
    .filter((c): c is CurveCut => c !== null)
    .map((cut) => ({ positionMm: cut.posMm, style: 'snap', tone: 'muted' }));
}
