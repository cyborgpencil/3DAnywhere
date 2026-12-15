import type { NodeId } from '../document/ids';
import { buildFeatureDag, canReorderFeature } from '../document/featureDag';
import { isFeatureEnabled } from '../featureFlags';
import type { BridgeFeature } from '../document/bridgeTypes';
import type {
  BooleanFeature,
  CircularPatternFeature,
  ComponentNode,
  CutFeature,
  DirectEditFeature,
  DraftFeature,
  ExtrudeFeature,
  Feature,
  FilletFeature,
  HoleFeature,
  LinearPatternFeature,
  LoftFeature,
  MirrorBodyFeature,
  ProjectDocument,
  RevolveFeature,
  RollbackTarget,
  ShellFeature,
  SplitFeature,
  SplitKeep,
  SweepFeature,
  Vec3,
  Vec3Mm,
} from '../document/types';
import { isZeroVec3Deg } from '../math/vec3Euler';
import { createCommand } from './createCommand';
import { castDraft, type Draft } from './immer';
import type { Command } from './types';

function requireComponent(
  draft: Draft<ProjectDocument>,
  componentId: NodeId,
): Draft<ComponentNode> {
  const node = draft.nodes[componentId];
  if (node?.kind !== 'component') {
    throw new Error(`Node "${componentId}" is not a component.`);
  }
  return node;
}

function featureIndex(component: Draft<ComponentNode>, featureId: NodeId): number {
  const index = component.features.findIndex((feature) => feature.id === featureId);
  if (index === -1) {
    throw new Error(`Feature "${featureId}" is not in the component.`);
  }
  return index;
}

/** Appends a feature to a component's timeline. */
export function addFeatureCommand(componentId: NodeId, feature: Feature): Command {
  return createCommand('feature.add', `Add ${feature.name}`, (draft) => {
    const component = requireComponent(draft, componentId);
    if (component.features.some((existing) => existing.id === feature.id)) {
      throw new Error(`Feature "${feature.id}" already exists.`);
    }
    component.features.push(castDraft(feature));
  });
}

export type GeometryFeaturePatch =
  | Partial<Omit<ExtrudeFeature, 'id' | 'kind'>>
  | Partial<Omit<CutFeature, 'id' | 'kind'>>
  | Partial<Omit<RevolveFeature, 'id' | 'kind'>>;

export type SolidPartExtraFeature =
  | ShellFeature
  | DraftFeature
  | SweepFeature
  | LoftFeature
  | CircularPatternFeature
  | MirrorBodyFeature
  | DirectEditFeature
  | BridgeFeature;

type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;

export type FeatureUpdatePatch =
  | (GeometryFeaturePatch & {
      readonly targetBodyIds?: readonly NodeId[] | undefined;
    })
  | Partial<Omit<HoleFeature, 'id' | 'kind'>>
  | Partial<Omit<FilletFeature, 'id' | 'kind'>>
  | Partial<DistributiveOmit<SolidPartExtraFeature, 'id' | 'kind'>>;

function applyHolePatch(
  current: HoleFeature,
  patch: Partial<Omit<HoleFeature, 'id' | 'kind'>>,
): HoleFeature {
  return {
    ...current,
    ...patch,
    id: current.id,
    kind: 'hole',
    pointsMm: patch.pointsMm ? patch.pointsMm.map((pt) => ({ ...pt })) : current.pointsMm,
  };
}

function applyFilletPatch(
  current: FilletFeature,
  patch: Partial<Omit<FilletFeature, 'id' | 'kind'>>,
): FilletFeature {
  const edges = patch.edges ?? current.edges;
  return {
    ...current,
    ...patch,
    id: current.id,
    kind: 'fillet',
    edges: edges.map((e) => ({ ...e })),
  };
}

function optionalStringListPatch(
  patch: { readonly [key: string]: unknown },
  current: readonly NodeId[] | undefined,
  key: string,
): readonly NodeId[] | undefined {
  if (!(key in patch)) return current;
  const val = patch[key];
  return Array.isArray(val) ? [...(val as readonly NodeId[])] : undefined;
}

function applyGeometryPatch(
  current: ExtrudeFeature | CutFeature | RevolveFeature,
  patch: GeometryFeaturePatch & { readonly targetBodyIds?: readonly NodeId[] | undefined },
): ExtrudeFeature | CutFeature | RevolveFeature {
  if (current.kind === 'cut') {
    const cutPatch = patch as Partial<Omit<CutFeature, 'id' | 'kind'>>;
    const targets = cutPatch.targetBodyIds ?? current.targetBodyIds;
    const profileIds = optionalStringListPatch(cutPatch, current.profileIds, 'profileIds');
    const curveIds = optionalStringListPatch(cutPatch, current.curveIds, 'curveIds');
    return {
      ...current,
      ...cutPatch,
      id: current.id,
      kind: 'cut',
      targetBodyIds: [...targets],
      profileIds,
      curveIds,
    };
  }
  if (current.kind === 'revolve') {
    const revPatch = patch as Partial<Omit<RevolveFeature, 'id' | 'kind'>>;
    const targets = revPatch.targetBodyIds ?? current.targetBodyIds;
    const profileIds = optionalStringListPatch(revPatch, current.profileIds, 'profileIds');
    return {
      ...current,
      ...revPatch,
      id: current.id,
      kind: 'revolve',
      profileIds,
      ...(targets !== undefined ? { targetBodyIds: [...targets] } : {}),
    };
  }
  const extPatch = patch as Partial<Omit<ExtrudeFeature, 'id' | 'kind'>>;
  const profileIds = optionalStringListPatch(extPatch, current.profileIds, 'profileIds');
  const curveIds = optionalStringListPatch(extPatch, current.curveIds, 'curveIds');
  return { ...current, ...extPatch, id: current.id, kind: 'extrude', profileIds, curveIds };
}

/** Replaces parameters of an existing timeline feature, keeping its id and kind. */
export function updateFeatureCommand(
  componentId: NodeId,
  featureId: NodeId,
  patch: FeatureUpdatePatch,
): Command {
  return createCommand('feature.update', 'Update feature', (draft) => {
    const component = requireComponent(draft, componentId);
    const index = featureIndex(component, featureId);
    const current = component.features[index];
    if (!current) {
      throw new Error(`Feature "${featureId}" is missing.`);
    }
    if (
      current.kind === 'move' ||
      current.kind === 'boolean' ||
      current.kind === 'linear-pattern'
    ) {
      throw new Error('Use the dedicated updater for Move, Boolean, or Linear pattern features.');
    }
    if (current.kind === 'split') {
      throw new Error('A Split feature has no parameters to update.');
    }
    if (current.kind === 'hole') {
      component.features[index] = castDraft(
        applyHolePatch(current, patch as Partial<Omit<HoleFeature, 'id' | 'kind'>>),
      );
      return;
    }
    if (current.kind === 'fillet') {
      component.features[index] = castDraft(
        applyFilletPatch(current, patch as Partial<Omit<FilletFeature, 'id' | 'kind'>>),
      );
      return;
    }
    if (
      current.kind === 'shell' ||
      current.kind === 'draft' ||
      current.kind === 'sweep' ||
      current.kind === 'loft' ||
      current.kind === 'circular-pattern' ||
      current.kind === 'mirror-body' ||
      current.kind === 'direct-edit' ||
      current.kind === 'bridge'
    ) {
      component.features[index] = castDraft({
        ...current,
        ...patch,
        id: current.id,
        kind: current.kind,
      } as SolidPartExtraFeature);
      return;
    }
    component.features[index] = castDraft(
      applyGeometryPatch(
        current,
        patch as GeometryFeaturePatch & { readonly targetBodyIds?: readonly NodeId[] | undefined },
      ),
    );
  });
}

/** Replaces parameters of an existing Boolean timeline feature, keeping its id and kind. */
export function updateBooleanFeatureCommand(
  componentId: NodeId,
  featureId: NodeId,
  patch: Partial<Omit<BooleanFeature, 'id' | 'kind'>>,
): Command {
  return createCommand('feature.updateBoolean', 'Update Boolean', (draft) => {
    const component = requireComponent(draft, componentId);
    const index = featureIndex(component, featureId);
    const current = component.features[index];
    if (current?.kind !== 'boolean') {
      throw new Error(`Feature "${featureId}" is not a Boolean feature.`);
    }
    const tools = patch.toolBodyIds ?? current.toolBodyIds;
    component.features[index] = {
      ...current,
      ...patch,
      id: current.id,
      kind: 'boolean',
      toolBodyIds: [...tools],
    };
  });
}

/** Updates delta, rotation, scale, and/or custom pivot of an existing Move feature, keeping its id, kind, and targets. */
export function updateMoveFeatureCommand(
  componentId: NodeId,
  featureId: NodeId,
  patch: {
    readonly deltaMm?: Vec3Mm | undefined;
    readonly rotationDeg?: Vec3 | undefined;
    readonly scale?: Vec3 | undefined;
    readonly pivotMm?: Vec3Mm | null | undefined;
  },
): Command {
  return createCommand('feature.updateMove', 'Update Move', (draft) => {
    const component = requireComponent(draft, componentId);
    const index = featureIndex(component, featureId);
    const current = component.features[index];
    if (current?.kind !== 'move') {
      throw new Error(`Feature "${featureId}" is not a Move feature.`);
    }
    const nextDelta: Vec3Mm = patch.deltaMm ? { ...patch.deltaMm } : { ...current.deltaMm };
    let nextRot: Vec3 | undefined;
    if ('rotationDeg' in patch) {
      nextRot =
        patch.rotationDeg && !isZeroVec3Deg(patch.rotationDeg)
          ? { ...patch.rotationDeg }
          : undefined;
    } else if (current.rotationDeg && !isZeroVec3Deg(current.rotationDeg)) {
      nextRot = { ...current.rotationDeg };
    }
    let nextScale: Vec3 | undefined;
    if ('scale' in patch) {
      nextScale =
        patch.scale &&
        (Math.abs(patch.scale.x - 1) > 1e-6 ||
          Math.abs(patch.scale.y - 1) > 1e-6 ||
          Math.abs(patch.scale.z - 1) > 1e-6)
          ? { ...patch.scale }
          : undefined;
    } else if (
      current.scale &&
      (Math.abs(current.scale.x - 1) > 1e-6 ||
        Math.abs(current.scale.y - 1) > 1e-6 ||
        Math.abs(current.scale.z - 1) > 1e-6)
    ) {
      nextScale = { ...current.scale };
    }
    let nextPivot: Vec3Mm | undefined;
    if ('pivotMm' in patch) {
      nextPivot = patch.pivotMm ? { ...patch.pivotMm } : undefined;
    } else if (current.pivotMm) {
      nextPivot = { ...current.pivotMm };
    }
    const { id, name, suppressed, targetKind, targetIds, sketchId } = current;
    component.features[index] = {
      id,
      kind: 'move',
      name,
      suppressed,
      targetKind,
      targetIds,
      ...(sketchId ? { sketchId } : {}),
      deltaMm: nextDelta,
      ...(nextRot ? { rotationDeg: nextRot } : {}),
      ...(nextScale ? { scale: nextScale } : {}),
      ...(nextPivot ? { pivotMm: nextPivot } : {}),
    };
  });
}

/** Updates target body, tool, and/or Keep of an existing Split feature, keeping its id and kind. */
export function updateSplitFeatureCommand(
  componentId: NodeId,
  featureId: NodeId,
  patch: {
    readonly bodyId?: NodeId | undefined;
    readonly tool?: SplitFeature['tool'] | undefined;
    readonly keep?: SplitKeep | undefined;
  },
): Command {
  return createCommand('feature.updateSplit', 'Update Split', (draft) => {
    const component = requireComponent(draft, componentId);
    const index = featureIndex(component, featureId);
    const current = component.features[index];
    if (current?.kind !== 'split') {
      throw new Error(`Feature "${featureId}" is not a Split feature.`);
    }
    const nextTool = patch.tool
      ? patch.tool.kind === 'sketch'
        ? {
            kind: 'sketch' as const,
            sketchId: patch.tool.sketchId,
            ...(patch.tool.profileIds ? { profileIds: [...patch.tool.profileIds] } : {}),
          }
        : { ...patch.tool }
      : current.tool;
    component.features[index] = {
      ...current,
      bodyId: patch.bodyId ?? current.bodyId,
      tool: castDraft(nextTool),
      keep: patch.keep ?? current.keep,
    };
  });
}

/** Updates parameters of an existing Linear pattern feature, keeping its id and kind. */
export function updateLinearPatternFeatureCommand(
  componentId: NodeId,
  featureId: NodeId,
  patch: Partial<Omit<LinearPatternFeature, 'id' | 'kind'>>,
): Command {
  return createCommand('feature.updateLinearPattern', 'Update Linear pattern', (draft) => {
    const component = requireComponent(draft, componentId);
    const index = featureIndex(component, featureId);
    const current = component.features[index];
    if (current?.kind !== 'linear-pattern') {
      throw new Error(`Feature "${featureId}" is not a Linear pattern feature.`);
    }
    const updated: LinearPatternFeature = {
      ...current,
      ...patch,
      id: current.id,
      kind: 'linear-pattern',
      direction: patch.direction ? { ...patch.direction } : { ...current.direction },
      ...(patch.featureIds !== undefined ? { featureIds: [...patch.featureIds] } : {}),
      ...(patch.direction2 !== undefined ? { direction2: { ...patch.direction2 } } : {}),
      ...(patch.circularAxis !== undefined ? { circularAxis: { ...patch.circularAxis } } : {}),
      ...(patch.centerMm !== undefined ? { centerMm: { ...patch.centerMm } } : {}),
    };
    component.features[index] = castDraft(updated);
  });
}

/** Replaces an existing feature in place while preserving its id and timeline position (cross-kind conversion). */
export function replaceFeatureCommand(
  componentId: NodeId,
  featureId: NodeId,
  nextFeature: Feature,
): Command {
  return createCommand('feature.replace', `Replace ${nextFeature.name}`, (draft) => {
    const component = requireComponent(draft, componentId);
    const index = featureIndex(component, featureId);
    if (nextFeature.id !== featureId) {
      throw new Error(`Replacement feature id "${nextFeature.id}" must match "${featureId}".`);
    }
    component.features[index] = castDraft(nextFeature);
  });
}

/** Removes a feature from a component timeline. */
export function removeFeatureCommand(componentId: NodeId, featureId: NodeId): Command {
  return createCommand('feature.remove', 'Remove feature', (draft) => {
    const component = requireComponent(draft, componentId);
    const index = featureIndex(component, featureId);
    component.features.splice(index, 1);
  });
}

/** Marks a feature suppressed or active for rebuild. */
export function suppressFeatureCommand(
  componentId: NodeId,
  featureId: NodeId,
  suppressed: boolean,
): Command {
  const label = suppressed ? 'Suppress feature' : 'Unsuppress feature';
  return createCommand('feature.suppress', label, (draft) => {
    const component = requireComponent(draft, componentId);
    const index = featureIndex(component, featureId);
    const current = component.features[index];
    if (!current) {
      throw new Error(`Feature "${featureId}" is missing.`);
    }
    component.features[index] = { ...current, suppressed };
  });
}

/** Moves a feature to a new index in the component timeline. */
export function reorderFeatureCommand(
  componentId: NodeId,
  featureId: NodeId,
  toIndex: number,
): Command {
  return createCommand('feature.reorder', 'Reorder feature', (draft) => {
    const component = requireComponent(draft, componentId);
    const fromIndex = featureIndex(component, featureId);
    if (isFeatureEnabled('parametricDagTopo')) {
      const dag = buildFeatureDag(draft, componentId);
      const check = canReorderFeature(dag, featureId, toIndex);
      if (!check.ok) {
        throw new Error(check.reason);
      }
    }
    const [moved] = component.features.splice(fromIndex, 1);
    if (!moved) {
      throw new Error(`Feature "${featureId}" is missing.`);
    }
    const clamped = Math.max(0, Math.min(toIndex, component.features.length));
    component.features.splice(clamped, 0, moved);
  });
}

/** Renames a feature in the component timeline and updates any matching owned BodyNode name. */
export function renameFeatureCommand(
  componentId: NodeId,
  featureId: NodeId,
  name: string,
): Command {
  const trimmed = name.trim();
  return createCommand('feature.rename', `Rename to ${trimmed}`, (draft) => {
    if (trimmed.length === 0) {
      throw new Error('Feature name cannot be empty.');
    }
    const component = requireComponent(draft, componentId);
    const index = featureIndex(component, featureId);
    const current = component.features[index];
    if (!current) {
      throw new Error(`Feature "${featureId}" is missing.`);
    }
    const prevName = current.name;
    if (prevName === trimmed) return;
    component.features[index] = { ...current, name: trimmed };
    for (const node of Object.values(draft.nodes)) {
      if (node.kind === 'body' && node.sourceFeatureId === featureId && node.name === prevName) {
        node.name = trimmed;
      }
    }
  });
}

/** Sets the component rollback marker used by rebuild. */
export function setRollbackCommand(componentId: NodeId, rollback: RollbackTarget): Command {
  return createCommand('feature.rollback', 'Set rollback', (draft) => {
    const component = requireComponent(draft, componentId);
    component.rollback = rollback;
  });
}
