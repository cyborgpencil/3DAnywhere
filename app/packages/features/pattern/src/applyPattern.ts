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
  type PatternDirection,
  type ProjectDocument,
} from '@3da/core';
import { MAX_LINEAR_PATTERN_COUNT, type PatternDraft } from './manifest';

export type { PatternDraft };

/** Default draft for a new Linear pattern matching `solid-08-linear-pattern`. */
export function defaultPatternDraft(bodyId: NodeId): PatternDraft {
  return {
    bodyId,
    axis: 'x',
    flip: false,
    customDir: null,
    count: 4,
    distanceMode: 'spacing',
    distanceMm: 20,
    result: 'join',
  };
}

/** Converts the UI draft's axis / picked vector + flip state into a core PatternDirection. */
export function patternDirectionFromDraft(draft: PatternDraft): PatternDirection {
  if (draft.customDir !== null) {
    const sign = draft.flip ? -1 : 1;
    const { x, y, z } = draft.customDir.dir;
    return {
      kind: 'vector',
      dir: { x: x * sign, y: y * sign, z: z * sign },
      label: draft.customDir.label,
    };
  }
  return draft.flip
    ? { kind: 'base', axis: draft.axis, flip: true }
    : { kind: 'base', axis: draft.axis };
}

/** Spacing between consecutive copies (mm). */
export function patternStepMm(draft: PatternDraft): number {
  if (draft.count < 2) return draft.distanceMm;
  return draft.distanceMode === 'total' ? draft.distanceMm / (draft.count - 1) : draft.distanceMm;
}

/** Total distance from the seed to the last copy (mm). */
export function patternTotalSpanMm(draft: PatternDraft): number {
  if (draft.count < 2) return 0;
  return draft.distanceMode === 'total' ? draft.distanceMm : draft.distanceMm * (draft.count - 1);
}

/** Returns a human validation error when a Pattern draft cannot run, else null. */
export function validatePatternDraft(draft: PatternDraft): string | null {
  if (draft.bodyId.length === 0) return 'Pick a body to pattern.';
  if (!Number.isInteger(draft.count) || draft.count < 2 || draft.count > MAX_LINEAR_PATTERN_COUNT) {
    return `Count must be an integer from 2 to ${String(MAX_LINEAR_PATTERN_COUNT)}.`;
  }
  if (!Number.isFinite(draft.distanceMm) || draft.distanceMm <= 0) {
    return 'Distance must be greater than 0.';
  }
  if (draft.customDir !== null) {
    const { x, y, z } = draft.customDir.dir;
    if (!Number.isFinite(x + y + z) || Math.hypot(x, y, z) <= 1e-9) {
      return 'Direction vector cannot be zero.';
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

/** Builds a LinearPatternFeature record from a validated draft. */
export function buildLinearPatternFeature(
  id: NodeId,
  name: string,
  draft: PatternDraft,
): LinearPatternFeature {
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
    result: draft.result,
  };
}

export type AppliedPattern = {
  readonly featureId: NodeId;
  readonly copyBodyNodeIds: readonly NodeId[];
};

/** Commits a new Linear pattern (and copy BodyNodes for `new-bodies`) in one undo step. */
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

  if (draft.result === 'new-bodies') {
    const seedBody = findBodyBySourceFeature(doc, draft.bodyId);
    const parentId = seedBody?.parentId ?? component.id;
    const baseName = seedBody?.name ?? 'Body';
    const visible = seedBody?.visible ?? true;
    for (let i = 1; i < draft.count; i += 1) {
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

/** Updates an existing Linear pattern's direction, count, and distance in one undo step. */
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

  const commands: Command[] = [
    updateLinearPatternFeatureCommand(component.id, featureId, {
      direction: patternDirectionFromDraft(draft),
      count: draft.count,
      distanceMode: draft.distanceMode,
      distanceMm: draft.distanceMm,
    }),
  ];

  if (stored.result === 'new-bodies') {
    const existing = Object.values(doc.nodes).filter(
      (n): n is BodyNode =>
        n.kind === 'body' && copyIndexFromSourceId(n.sourceFeatureId, featureId) !== null,
    );
    const seedBody = findBodyBySourceFeature(doc, stored.bodyId);
    const parentId = seedBody?.parentId ?? component.id;
    const baseName = seedBody?.name ?? 'Body';
    const visible = seedBody?.visible ?? true;
    const existingIndexes = new Set<number>();
    for (const node of existing) {
      const idx = copyIndexFromSourceId(node.sourceFeatureId, featureId);
      if (idx === null) continue;
      if (idx >= draft.count) {
        commands.push(removeNodeCommand(node.id));
      } else {
        existingIndexes.add(idx);
      }
    }
    for (let i = 1; i < draft.count; i += 1) {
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
