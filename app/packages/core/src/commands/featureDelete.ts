import type { NodeId } from '../document/ids';
import type { Feature, ProjectDocument } from '../document/types';
import { createCommand } from './createCommand';
import { removeFeatureCommand, setRollbackCommand } from './featureCommands';
import { castDraft } from './immer';
import { removeNodeCommand } from './treeCommands';
import type { Command } from './types';

export type DependentFeatureRef = {
  readonly id: NodeId;
  readonly name: string;
  readonly kind: Feature['kind'];
};

function matchesAffectedId(
  candidate: NodeId | null | undefined,
  affectedIds: ReadonlySet<NodeId>,
): boolean {
  if (!candidate) return false;
  if (affectedIds.has(candidate)) return true;
  const dot = candidate.lastIndexOf('.');
  if (dot > 0) {
    return affectedIds.has(candidate.slice(0, dot));
  }
  return false;
}

function anyMatches(
  candidates: readonly NodeId[] | undefined,
  affectedIds: ReadonlySet<NodeId>,
): boolean {
  if (!candidates || candidates.length === 0) return false;
  return candidates.some((id) => matchesAffectedId(id, affectedIds));
}

function secondaryFeatureDependsOnFrontiers(
  feature: Feature,
  affectedFeatureOrBodyIds: ReadonlySet<NodeId>,
  affectedSketchIds: ReadonlySet<NodeId>,
): boolean {
  switch (feature.kind) {
    case 'sweep':
      return (
        affectedSketchIds.has(feature.profileSketchId) ||
        affectedSketchIds.has(feature.pathSketchId) ||
        anyMatches(feature.targetBodyIds, affectedFeatureOrBodyIds)
      );
    case 'loft':
      return (
        feature.profileSketchIds.some((sketchId) => affectedSketchIds.has(sketchId)) ||
        anyMatches(feature.targetBodyIds, affectedFeatureOrBodyIds)
      );
    case 'move':
      return (
        (feature.targetKind === 'solid' &&
          anyMatches(feature.targetIds, affectedFeatureOrBodyIds)) ||
        (feature.targetKind === 'sketch' &&
          feature.targetIds.some((id) => affectedSketchIds.has(id)))
      );
    case 'direct-edit':
      return (
        matchesAffectedId(feature.bodyId, affectedFeatureOrBodyIds) ||
        matchesAffectedId(feature.face.featureId, affectedFeatureOrBodyIds)
      );
    case 'bridge':
      return (
        affectedSketchIds.has(feature.nodeA.sketchId) ||
        (feature.nodeB ? affectedSketchIds.has(feature.nodeB.sketchId) : false) ||
        (feature.profile.kind === 'sketch' && affectedSketchIds.has(feature.profile.sketchId)) ||
        anyMatches(feature.targetBodyIds, affectedFeatureOrBodyIds)
      );
    default:
      return false;
  }
}

function featureDependsOnFrontiers(
  feature: Feature,
  affectedFeatureOrBodyIds: ReadonlySet<NodeId>,
  affectedSketchIds: ReadonlySet<NodeId>,
): boolean {
  switch (feature.kind) {
    case 'extrude':
    case 'cut':
    case 'revolve':
      return (
        affectedSketchIds.has(feature.sketchId) ||
        anyMatches(feature.targetBodyIds, affectedFeatureOrBodyIds)
      );
    case 'hole':
      return (
        matchesAffectedId(feature.face.featureId, affectedFeatureOrBodyIds) ||
        matchesAffectedId(feature.targetBodyId, affectedFeatureOrBodyIds)
      );
    case 'fillet':
      return feature.edges.some((edge) =>
        matchesAffectedId(edge.featureId, affectedFeatureOrBodyIds),
      );
    case 'boolean':
      return (
        matchesAffectedId(feature.targetBodyId, affectedFeatureOrBodyIds) ||
        anyMatches(feature.toolBodyIds, affectedFeatureOrBodyIds)
      );
    case 'split':
      if (matchesAffectedId(feature.bodyId, affectedFeatureOrBodyIds)) return true;
      if (feature.tool.kind === 'face') {
        return matchesAffectedId(feature.tool.face.featureId, affectedFeatureOrBodyIds);
      }
      if (feature.tool.kind === 'body') {
        return matchesAffectedId(feature.tool.toolBodyId, affectedFeatureOrBodyIds);
      }
      return feature.tool.kind === 'sketch' && affectedSketchIds.has(feature.tool.sketchId);
    case 'linear-pattern':
      return (
        matchesAffectedId(feature.bodyId, affectedFeatureOrBodyIds) ||
        anyMatches(feature.featureIds, affectedFeatureOrBodyIds)
      );
    case 'circular-pattern':
    case 'mirror-body':
      return matchesAffectedId(feature.bodyId, affectedFeatureOrBodyIds);
    case 'shell':
      return (
        matchesAffectedId(feature.bodyId, affectedFeatureOrBodyIds) ||
        feature.openFaces.some((face) =>
          matchesAffectedId(face.featureId, affectedFeatureOrBodyIds),
        )
      );
    case 'draft':
      return (
        matchesAffectedId(feature.bodyId, affectedFeatureOrBodyIds) ||
        feature.faces.some((face) => matchesAffectedId(face.featureId, affectedFeatureOrBodyIds))
      );
    default:
      return secondaryFeatureDependsOnFrontiers(
        feature,
        affectedFeatureOrBodyIds,
        affectedSketchIds,
      );
  }
}

function planeDependsOnFeatures(
  planeNode: ProjectDocument['nodes'][string] | undefined,
  affectedIds: ReadonlySet<NodeId>,
): boolean {
  if (planeNode?.kind !== 'plane') return false;
  const { source } = planeNode;
  if (source.kind === 'face') return matchesAffectedId(source.featureId, affectedIds);
  if (source.kind === 'offset' || source.kind === 'angle') {
    if (source.face && matchesAffectedId(source.face.featureId, affectedIds)) return true;
  }
  return false;
}

function addOwnedBodyAndHostedSketches(
  doc: ProjectDocument,
  featureId: NodeId,
  affectedIds: Set<NodeId>,
  affectedSketches: Set<NodeId>,
): void {
  affectedIds.add(featureId);
  affectedIds.add(`${featureId}.A`);
  affectedIds.add(`${featureId}.B`);
  for (const node of Object.values(doc.nodes)) {
    if (
      node.kind === 'body' &&
      node.sourceFeatureId !== null &&
      (node.sourceFeatureId === featureId ||
        node.sourceFeatureId === `${featureId}.A` ||
        node.sourceFeatureId === `${featureId}.B`)
    ) {
      affectedIds.add(node.id);
    }
    if (node.kind === 'sketch' && planeDependsOnFeatures(doc.nodes[node.planeId], affectedIds)) {
      affectedSketches.add(node.id);
    }
  }
}

/**
 * Finds chronological downstream features in `componentId` that depend directly or transitively
 * on any feature in `targetFeatureIds` (excluding `targetFeatureIds` themselves).
 */
export function findDependentFeatures(
  doc: ProjectDocument,
  componentId: NodeId,
  targetFeatureIds: readonly NodeId[],
): readonly DependentFeatureRef[] {
  const component = doc.nodes[componentId];
  if (component?.kind !== 'component' || targetFeatureIds.length === 0) return [];
  const targetSet = new Set(targetFeatureIds);
  let earliestIndex = Number.POSITIVE_INFINITY;
  for (let i = 0; i < component.features.length; i += 1) {
    const feat = component.features[i];
    if (feat && targetSet.has(feat.id)) {
      earliestIndex = i;
      break;
    }
  }
  if (!Number.isFinite(earliestIndex)) return [];

  const affectedIds = new Set<NodeId>();
  const affectedSketches = new Set<NodeId>();
  for (const targetId of targetSet) {
    addOwnedBodyAndHostedSketches(doc, targetId, affectedIds, affectedSketches);
  }

  const dependents: DependentFeatureRef[] = [];
  for (let i = earliestIndex + 1; i < component.features.length; i += 1) {
    const feature = component.features[i];
    if (!feature || targetSet.has(feature.id)) continue;
    if (featureDependsOnFrontiers(feature, affectedIds, affectedSketches)) {
      dependents.push({ id: feature.id, name: feature.name, kind: feature.kind });
      addOwnedBodyAndHostedSketches(doc, feature.id, affectedIds, affectedSketches);
    }
  }
  return dependents;
}

function pruneParametricFeatureRefCommand(featureId: NodeId): Command {
  return createCommand('parametric.pruneFeature', 'Prune parametric feature', (draft) => {
    const list = draft.parametricObjects ?? [];
    if (!list.some((inst) => inst.ownedFeatureIds.includes(featureId))) return;
    const nextList = list
      .map((inst) =>
        inst.ownedFeatureIds.includes(featureId)
          ? {
              ...inst,
              ownedFeatureIds: inst.ownedFeatureIds.filter((id) => id !== featureId),
            }
          : inst,
      )
      .filter((inst) => inst.ownedFeatureIds.length > 0);
    draft.parametricObjects = castDraft(nextList);
  });
}

/**
 * Builds the atomic command batch to delete `featureId` from `componentId`, cleaning up any owned
 * BodyNodes, adjusting the rollback target if needed, and pruning any parametric instance ownership.
 */
export function buildDeleteFeatureCommands(
  doc: ProjectDocument,
  componentId: NodeId,
  featureId: NodeId,
): Command[] {
  const component = doc.nodes[componentId];
  if (component?.kind !== 'component') return [];
  const index = component.features.findIndex((item) => item.id === featureId);
  if (index === -1) return [];

  const commands: Command[] = [];
  if (component.rollback.mode === 'after' && component.rollback.featureId === featureId) {
    const prev = index > 0 ? component.features[index - 1] : undefined;
    commands.push(
      setRollbackCommand(
        componentId,
        prev ? { mode: 'after', featureId: prev.id } : { mode: 'start' },
      ),
    );
  }
  commands.push(removeFeatureCommand(componentId, featureId));
  for (const node of Object.values(doc.nodes)) {
    if (
      node.kind === 'body' &&
      node.sourceFeatureId !== null &&
      (node.sourceFeatureId === featureId || node.sourceFeatureId.startsWith(`${featureId}.`))
    ) {
      commands.push(removeNodeCommand(node.id));
    }
  }
  if ((doc.parametricObjects ?? []).some((inst) => inst.ownedFeatureIds.includes(featureId))) {
    commands.push(pruneParametricFeatureRefCommand(featureId));
  }
  return commands;
}
