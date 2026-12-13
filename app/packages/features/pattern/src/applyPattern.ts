import {
  addFeatureCommand,
  addNodeCommand,
  removeNodeCommand,
  updateLinearPatternFeatureCommand,
  type BodyNode,
  type Command,
  type DocumentStore,
  type IdGenerator,
  type LinearPatternFeature,
  type NodeId,
  type PatternCircularAxis,
  type PatternDirection,
  type ProjectDocument,
} from '@3da/core';
import { MAX_LINEAR_PATTERN_COUNT, type PatternDraft } from './manifest';

export type { PatternDraft };

/** Default draft for a new Linear body pattern matching `solid-08-linear-pattern`. */
export function defaultPatternDraft(bodyId: NodeId): PatternDraft {
  return {
    targetKind: 'bodies',
    bodyId,
    featureIds: [],
    arrangement: 'linear',
    axis: 'x',
    flip: false,
    customDir: null,
    count: 4,
    distanceMode: 'spacing',
    distanceMm: 20,
    axis2: 'y',
    flip2: false,
    customDir2: null,
    count2: 2,
    distanceMode2: 'spacing',
    distance2Mm: 15,
    activeDirSlot: 1,
    circularAxisKind: 'base',
    circularBaseAxis: 'z',
    circularAxisId: '',
    circularPointNormal: null,
    circularCenterMode: 'body-center',
    circularFlip: false,
    angleMode: 'total',
    totalAngleDeg: 360,
    result: 'join',
  };
}

/** Default draft for patterning one or more upstream Part features (e.g. Holes). */
export function defaultFeaturePatternDraft(
  bodyId: NodeId,
  featureIds: readonly NodeId[],
): PatternDraft {
  return {
    ...defaultPatternDraft(bodyId),
    targetKind: 'features',
    featureIds: [...featureIds],
    count: 3,
    distanceMm: 15,
    result: 'join',
  };
}

function directionFromAxisOrVector(
  axis: PatternDraft['axis'],
  flip: boolean,
  customDir: PatternDraft['customDir'],
): PatternDirection {
  if (customDir !== null) {
    const sign = flip ? -1 : 1;
    const { x, y, z } = customDir.dir;
    return {
      kind: 'vector',
      dir: { x: x * sign, y: y * sign, z: z * sign },
      label: customDir.label,
    };
  }
  return flip ? { kind: 'base', axis, flip: true } : { kind: 'base', axis };
}

/** Converts the UI draft's Dir 1 axis / picked vector + flip state into a core PatternDirection. */
export function patternDirectionFromDraft(draft: PatternDraft): PatternDirection {
  if (draft.arrangement === 'circular') {
    return draft.circularFlip
      ? { kind: 'base', axis: draft.circularBaseAxis, flip: true }
      : { kind: 'base', axis: draft.circularBaseAxis };
  }
  return directionFromAxisOrVector(draft.axis, draft.flip, draft.customDir);
}

/** Converts Dir 2 settings into a core PatternDirection. */
export function patternDirection2FromDraft(draft: PatternDraft): PatternDirection {
  return directionFromAxisOrVector(draft.axis2, draft.flip2, draft.customDir2);
}

/** Total instances including the seed instance. */
export function patternInstanceCount(draft: PatternDraft): number {
  if (draft.arrangement === 'grid') return Math.max(1, draft.count * draft.count2);
  return Math.max(1, draft.count);
}

/** Spacing between consecutive copies (mm) along Dir 1. */
export function patternStepMm(draft: PatternDraft): number {
  if (draft.count < 2) return draft.distanceMm;
  return draft.distanceMode === 'total' ? draft.distanceMm / (draft.count - 1) : draft.distanceMm;
}

/** Total distance from the seed to the last copy (mm) along Dir 1. */
export function patternTotalSpanMm(draft: PatternDraft): number {
  if (draft.count < 2) return 0;
  return draft.distanceMode === 'total' ? draft.distanceMm : draft.distanceMm * (draft.count - 1);
}

/** Total distance from the seed to the last copy (mm) along Dir 2. */
export function patternTotalSpan2Mm(draft: PatternDraft): number {
  if (draft.count2 < 2) return 0;
  return draft.distanceMode2 === 'total'
    ? draft.distance2Mm
    : draft.distance2Mm * (draft.count2 - 1);
}

function validateLinearDir(
  count: number,
  distanceMm: number,
  customDir: PatternDraft['customDir'],
  label: string,
): string | null {
  if (!Number.isInteger(count) || count < 2 || count > MAX_LINEAR_PATTERN_COUNT) {
    return `${label} count must be an integer from 2 to ${String(MAX_LINEAR_PATTERN_COUNT)}.`;
  }
  if (!Number.isFinite(distanceMm) || distanceMm <= 0) {
    return `${label} distance must be greater than 0.`;
  }
  if (customDir !== null) {
    const { x, y, z } = customDir.dir;
    if (!Number.isFinite(x + y + z) || Math.hypot(x, y, z) <= 1e-9) {
      return `${label} direction vector cannot be zero.`;
    }
  }
  return null;
}

/** Returns a human validation error when a Pattern draft cannot run, else null. */
export function validatePatternDraft(draft: PatternDraft): string | null {
  if (draft.bodyId.length === 0) {
    return draft.targetKind === 'features'
      ? 'Pick a feature with a valid host body.'
      : 'Pick a body to pattern.';
  }
  if (draft.targetKind === 'features' && draft.featureIds.length === 0) {
    return 'Pick at least one feature to pattern.';
  }
  if (draft.arrangement === 'circular') {
    if (
      !Number.isInteger(draft.count) ||
      draft.count < 2 ||
      draft.count > MAX_LINEAR_PATTERN_COUNT
    ) {
      return `Count must be an integer from 2 to ${String(MAX_LINEAR_PATTERN_COUNT)}.`;
    }
    if (
      !Number.isFinite(draft.totalAngleDeg) ||
      draft.totalAngleDeg <= 0 ||
      draft.totalAngleDeg > 360
    ) {
      return 'Angle must be between 0° and 360°.';
    }
    if (draft.angleMode === 'spacing' && draft.totalAngleDeg * (draft.count - 1) > 360 + 1e-3) {
      return 'Total angle span cannot exceed 360°.';
    }
    if (draft.circularAxisKind === 'axis-node' && !draft.circularAxisId) {
      return 'Select a construction axis.';
    }
    return null;
  }
  const err1 = validateLinearDir(
    draft.count,
    draft.distanceMm,
    draft.customDir,
    draft.arrangement === 'grid' ? 'Dir 1' : 'Pattern',
  );
  if (err1 !== null) return err1;
  if (draft.arrangement === 'grid') {
    const err2 = validateLinearDir(draft.count2, draft.distance2Mm, draft.customDir2, 'Dir 2');
    if (err2 !== null) return err2;
    if (draft.count * draft.count2 > MAX_LINEAR_PATTERN_COUNT) {
      return `Total grid instances (${String(draft.count * draft.count2)}) cannot exceed ${String(MAX_LINEAR_PATTERN_COUNT)}.`;
    }
  }
  return null;
}

function nextPatternFeatureName(doc: ProjectDocument): string {
  const component = doc.nodes[doc.activeComponentId];
  const count =
    component?.kind === 'component'
      ? component.features.filter((f) => f.kind === 'linear-pattern').length + 1
      : 1;
  return `Pattern ${String(count)}`;
}

function findBodyBySourceFeature(doc: ProjectDocument, sourceId: NodeId): BodyNode | null {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId === sourceId) {
      return node;
    }
  }
  return null;
}

function buildCircularAxisFromDraft(draft: PatternDraft): PatternCircularAxis {
  if (draft.circularAxisKind === 'point-normal' && draft.circularPointNormal) {
    return {
      kind: 'point-normal',
      originMm: { ...draft.circularPointNormal.originMm },
      dir: { ...draft.circularPointNormal.dir },
      label: draft.circularPointNormal.label,
    };
  }
  if (draft.circularAxisKind === 'axis-node' && draft.circularAxisId) {
    return { kind: 'axis-node', axisId: draft.circularAxisId };
  }
  return { kind: 'base', axis: draft.circularBaseAxis };
}

/** Builds a LinearPatternFeature record from a validated draft (Linear, Grid, or Circular; Bodies or Features). */
export function buildLinearPatternFeature(
  id: NodeId,
  name: string,
  draft: PatternDraft,
): LinearPatternFeature {
  const resultMode: LinearPatternFeature['result'] =
    draft.targetKind === 'features' ? 'join' : draft.result;
  return {
    id,
    name,
    suppressed: false,
    kind: 'linear-pattern',
    bodyId: draft.bodyId,
    direction: patternDirectionFromDraft(draft),
    count: draft.count,
    distanceMode: draft.distanceMode,
    distanceMm: draft.distanceMm,
    result: resultMode,
    ...(draft.targetKind === 'features'
      ? { targetKind: 'features', featureIds: [...draft.featureIds] }
      : {}),
    ...(draft.arrangement !== 'linear' ? { arrangement: draft.arrangement } : {}),
    ...(draft.arrangement === 'grid'
      ? {
          direction2: patternDirection2FromDraft(draft),
          count2: draft.count2,
          distanceMode2: draft.distanceMode2,
          distance2Mm: draft.distance2Mm,
        }
      : {}),
    ...(draft.arrangement === 'circular'
      ? {
          circularAxis: buildCircularAxisFromDraft(draft),
          totalAngleDeg: draft.totalAngleDeg,
          angleMode: draft.angleMode,
          centerMode: draft.circularCenterMode,
          ...(draft.circularAxisKind === 'point-normal' && draft.circularPointNormal
            ? { centerMm: { ...draft.circularPointNormal.originMm } }
            : {}),
        }
      : {}),
  };
}

export type AppliedPattern = {
  readonly featureId: NodeId;
  readonly copyBodyNodeIds: readonly NodeId[];
};

/** Commits a new Linear / Grid / Circular pattern (and copy BodyNodes for `new-bodies`) in one undo step. */
export function applyPatternDraft(
  store: DocumentStore,
  draft: PatternDraft,
  nextId: IdGenerator,
): AppliedPattern | null {
  if (validatePatternDraft(draft) !== null) return null;
  const doc = store.getDocument();
  const component = doc.nodes[doc.activeComponentId];
  if (component?.kind !== 'component') return null;

  const featureId = nextId();
  const name = nextPatternFeatureName(doc);
  const feature = buildLinearPatternFeature(featureId, name, draft);
  const commands: Command[] = [addFeatureCommand(component.id, feature)];
  const copyBodyNodeIds: NodeId[] = [];
  const totalInstances = patternInstanceCount(draft);

  if (feature.result === 'new-bodies') {
    const seedBody = findBodyBySourceFeature(doc, draft.bodyId);
    const parentId = seedBody?.parentId ?? component.id;
    const baseName = seedBody?.name ?? 'Body';
    const visible = seedBody?.visible ?? true;
    for (let i = 1; i < totalInstances; i += 1) {
      const nodeId = nextId();
      copyBodyNodeIds.push(nodeId);
      const copyBody: BodyNode = {
        id: nodeId,
        kind: 'body',
        name: `${baseName} (${String(i + 1)})`,
        parentId,
        visible,
        locked: false,
        sourceFeatureId: `${featureId}.${String(i)}`,
      };
      commands.push(addNodeCommand(copyBody));
    }
  }

  const ok = store.dispatchBatch(`Add ${name}`, commands);
  return ok ? { featureId, copyBodyNodeIds } : null;
}

function copyIndexFromSourceId(sourceFeatureId: string | null, patternId: NodeId): number | null {
  if (!sourceFeatureId) return null;
  const prefix = `${patternId}.`;
  if (!sourceFeatureId.startsWith(prefix)) return null;
  const num = Number(sourceFeatureId.slice(prefix.length));
  return Number.isInteger(num) && num >= 1 ? num : null;
}

/** Updates an existing Linear / Grid / Circular pattern feature in one undo step. */
export function applyPatternEdit(
  store: DocumentStore,
  featureId: NodeId,
  draft: PatternDraft,
  nextId: IdGenerator,
): boolean {
  if (validatePatternDraft(draft) !== null) return false;
  const doc = store.getDocument();
  const component = doc.nodes[doc.activeComponentId];
  if (component?.kind !== 'component') return false;
  const stored = component.features.find((f) => f.id === featureId);
  if (stored?.kind !== 'linear-pattern') return false;

  const totalInstances = patternInstanceCount(draft);
  const nextBuilt = buildLinearPatternFeature(featureId, stored.name, draft);
  const commands: Command[] = [
    updateLinearPatternFeatureCommand(component.id, featureId, {
      bodyId: nextBuilt.bodyId,
      direction: nextBuilt.direction,
      count: nextBuilt.count,
      distanceMode: nextBuilt.distanceMode,
      distanceMm: nextBuilt.distanceMm,
      targetKind: nextBuilt.targetKind,
      featureIds: nextBuilt.featureIds,
      arrangement: nextBuilt.arrangement,
      direction2: nextBuilt.direction2,
      count2: nextBuilt.count2,
      distanceMode2: nextBuilt.distanceMode2,
      distance2Mm: nextBuilt.distance2Mm,
      circularAxis: nextBuilt.circularAxis,
      totalAngleDeg: nextBuilt.totalAngleDeg,
      angleMode: nextBuilt.angleMode,
      centerMm: nextBuilt.centerMm,
      centerMode: nextBuilt.centerMode,
    }),
  ];

  if (stored.result === 'new-bodies' && draft.targetKind !== 'features') {
    const existing = Object.values(doc.nodes).filter(
      (n): n is BodyNode =>
        n.kind === 'body' && copyIndexFromSourceId(n.sourceFeatureId, featureId) !== null,
    );
    const seedBody = findBodyBySourceFeature(doc, draft.bodyId);
    const parentId = seedBody?.parentId ?? component.id;
    const baseName = seedBody?.name ?? 'Body';
    const visible = seedBody?.visible ?? true;
    const existingIndexes = new Set<number>();
    for (const node of existing) {
      const idx = copyIndexFromSourceId(node.sourceFeatureId, featureId);
      if (idx === null) continue;
      if (idx >= totalInstances) {
        commands.push(removeNodeCommand(node.id));
      } else {
        existingIndexes.add(idx);
      }
    }
    for (let i = 1; i < totalInstances; i += 1) {
      if (existingIndexes.has(i)) continue;
      commands.push(
        addNodeCommand({
          id: nextId(),
          kind: 'body',
          name: `${baseName} (${String(i + 1)})`,
          parentId,
          visible,
          locked: false,
          sourceFeatureId: `${featureId}.${String(i)}`,
        }),
      );
    }
  }

  return store.dispatchBatch(`Update ${stored.name}`, commands);
}
