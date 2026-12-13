import {
  isContainerNode,
  type BodyNode,
  type Feature,
  type NodeId,
  type ProjectDocument,
  type RollbackTarget,
} from '@3da/core';

export const FEATURE_BODY_PREFIX = 'feat-body:';
export const SOLID_BODY_PREFIX = 'solid-body:';

export type UnrepresentedSolidRef = {
  readonly handleId: string;
  readonly featureId: NodeId | null;
  readonly bodyId?: NodeId | undefined;
};

export type UnrepresentedBodySpec = {
  readonly rowId: NodeId;
  readonly componentId: NodeId;
  readonly name: string;
  readonly featureId: NodeId | null;
  readonly handleId: string | null;
  readonly existingBodyId?: NodeId | undefined;
};

export function featureBodyRowId(featureId: NodeId): NodeId {
  return `${FEATURE_BODY_PREFIX}${featureId}`;
}

export function parseFeatureBodyRowId(rowId: NodeId): NodeId | null {
  return rowId.startsWith(FEATURE_BODY_PREFIX) ? rowId.slice(FEATURE_BODY_PREFIX.length) : null;
}

export function solidBodyRowId(handleId: string): NodeId {
  return `${SOLID_BODY_PREFIX}${handleId}`;
}

export function parseSolidBodyRowId(rowId: NodeId): string | null {
  return rowId.startsWith(SOLID_BODY_PREFIX) ? rowId.slice(SOLID_BODY_PREFIX.length) : null;
}

/** Slices a component's feature list up to its active rollback target. */
export function activeFeaturesForComponent(
  features: readonly Feature[],
  rollback?: RollbackTarget,
): readonly Feature[] {
  if (!rollback || rollback.mode === 'end') return features;
  if (rollback.mode === 'start') return [];
  const idx = features.findIndex((f) => f.id === rollback.featureId);
  return idx >= 0 ? features.slice(0, idx + 1) : features;
}

export function indexBodiesBySourceFeature(doc: ProjectDocument): Map<NodeId, BodyNode> {
  const bySource = new Map<NodeId, BodyNode>();
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId) {
      bySource.set(node.sourceFeatureId, node);
    }
  }
  return bySource;
}

function nextTargetFeatureOrBodyId(feat: Feature): NodeId | null {
  if (feat.kind === 'boolean') return feat.targetBodyId;
  if (feat.kind === 'cut') return feat.targetBodyIds[0] ?? null;
  if (
    feat.kind === 'extrude' ||
    feat.kind === 'revolve' ||
    feat.kind === 'sweep' ||
    feat.kind === 'loft'
  ) {
    return feat.targetBodyIds?.[0] ?? null;
  }
  if (feat.kind === 'hole') return feat.targetBodyId ?? feat.face.featureId;
  if (feat.kind === 'fillet') return feat.edges[0]?.featureId ?? null;
  if (feat.kind === 'move') return feat.targetIds[0] ?? null;
  if (
    feat.kind === 'split' ||
    feat.kind === 'linear-pattern' ||
    feat.kind === 'shell' ||
    feat.kind === 'draft' ||
    feat.kind === 'direct-edit' ||
    feat.kind === 'circular-pattern' ||
    feat.kind === 'mirror-body'
  ) {
    return feat.bodyId;
  }
  return null;
}

/** Finds the modifying feature's root target `BodyNode` ID via component feature lineage. */
export function findBodyIdByFeatureLineage(doc: ProjectDocument, featureId: NodeId): NodeId | null {
  const directNode = doc.nodes[featureId];
  if (directNode?.kind === 'body') return directNode.id;

  const bySource = indexBodiesBySourceFeature(doc);
  const direct = bySource.get(featureId);
  if (direct) return direct.id;

  const visited = new Set<NodeId>();
  let cur: NodeId | null = featureId;
  while (cur && !visited.has(cur)) {
    visited.add(cur);
    const nodeById = doc.nodes[cur];
    if (nodeById?.kind === 'body') return nodeById.id;
    const body = bySource.get(cur);
    if (body) return body.id;

    let nextTarget: NodeId | null = null;
    for (const node of Object.values(doc.nodes)) {
      if (node.kind !== 'component') continue;
      const feat = node.features.find((f) => f.id === cur);
      if (!feat) continue;
      nextTarget = nextTargetFeatureOrBodyId(feat);
      break;
    }
    cur = nextTarget;
  }
  return null;
}

function isBodyProducingFeature(feature: Feature): boolean {
  if (feature.suppressed) return false;
  if (
    feature.kind === 'extrude' ||
    feature.kind === 'revolve' ||
    feature.kind === 'sweep' ||
    feature.kind === 'loft'
  ) {
    return feature.operation === 'new-body';
  }
  if (feature.kind === 'circular-pattern') {
    return feature.result === 'new-bodies';
  }
  if (feature.kind === 'mirror-body') {
    return feature.result === 'new-body';
  }
  return false;
}

function collectConsumedFeatureIds(
  doc: ProjectDocument,
  activeFeatures: readonly Feature[],
): Set<NodeId> {
  const consumed = new Set<NodeId>();
  const markConsumed = (id: NodeId | null | undefined): void => {
    if (!id) return;
    consumed.add(id);
    const node = doc.nodes[id];
    if (node?.kind === 'body' && node.sourceFeatureId) {
      consumed.add(node.sourceFeatureId);
    }
  };
  for (const feat of activeFeatures) {
    if (feat.suppressed) continue;
    if (feat.kind === 'split') {
      markConsumed(feat.bodyId);
    } else if (feat.kind === 'boolean' && !feat.keepTools) {
      for (const toolId of feat.toolBodyIds) {
        markConsumed(toolId);
      }
    }
  }
  return consumed;
}

function collectCoveredBodySets(
  doc: ProjectDocument,
  activeFeatures: readonly Feature[] = [],
): {
  readonly paramOwnedFeatures: Set<NodeId>;
  readonly representedBodyIds: Set<NodeId>;
  readonly representedFeatureIds: Set<NodeId>;
  readonly linkedInContainerIds: Set<NodeId>;
  readonly consumedFeatureIds: Set<NodeId>;
} {
  const paramOwnedFeatures = new Set<NodeId>();
  for (const inst of doc.parametricObjects ?? []) {
    for (const fid of inst.ownedFeatureIds) paramOwnedFeatures.add(fid);
  }
  const representedBodyIds = new Set<NodeId>();
  const representedFeatureIds = new Set<NodeId>();
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'body') continue;
    representedBodyIds.add(node.id);
    if (node.sourceFeatureId) representedFeatureIds.add(node.sourceFeatureId);
  }
  const linkedInContainerIds = new Set<NodeId>();
  for (const node of Object.values(doc.nodes)) {
    if (isContainerNode(node)) {
      for (const cid of node.childIds) linkedInContainerIds.add(cid);
    }
  }
  const consumedFeatureIds = collectConsumedFeatureIds(doc, activeFeatures);
  return {
    paramOwnedFeatures,
    representedBodyIds,
    representedFeatureIds,
    linkedInContainerIds,
    consumedFeatureIds,
  };
}

function appendFallbackSolidRows(args: {
  readonly doc: ProjectDocument;
  readonly componentId: NodeId;
  readonly solids: readonly UnrepresentedSolidRef[] | undefined;
  readonly covered: ReturnType<typeof collectCoveredBodySets>;
  readonly emittedFeatures: ReadonlySet<NodeId>;
  readonly out: UnrepresentedBodySpec[];
}): void {
  const { doc, componentId, solids, covered, emittedFeatures, out } = args;
  const comp = doc.nodes[componentId];
  if (comp?.kind !== 'component' || componentId !== doc.activeComponentId || !solids) return;
  let fallbackIndex = 1;
  for (const solid of solids) {
    if (solid.bodyId && covered.representedBodyIds.has(solid.bodyId)) continue;
    if (solid.featureId) {
      if (
        covered.paramOwnedFeatures.has(solid.featureId) ||
        covered.representedFeatureIds.has(solid.featureId) ||
        covered.consumedFeatureIds.has(solid.featureId) ||
        emittedFeatures.has(solid.featureId) ||
        findBodyIdByFeatureLineage(doc, solid.featureId) !== null
      ) {
        continue;
      }
      const feat = comp.features.find((f) => f.id === solid.featureId);
      out.push({
        rowId: featureBodyRowId(solid.featureId),
        componentId,
        name: feat?.name ?? `Body ${String(fallbackIndex)}`,
        featureId: solid.featureId,
        handleId: solid.handleId,
      });
      fallbackIndex += 1;
      continue;
    }
    out.push({
      rowId: solidBodyRowId(solid.handleId),
      componentId,
      name: `Body ${String(fallbackIndex)}`,
      featureId: null,
      handleId: solid.handleId,
    });
    fallbackIndex += 1;
  }
}

/**
 * Reconciles every body-producing feature, orphaned `BodyNode`, and live viewport solid in
 * `componentId` that lacks a regular `childIds`, `parametricObjects`, or boolean Outliner row, so
 * every visible viewport body always has a selectable Outliner entry under `All` and `Bodies`.
 */
export function resolveUnrepresentedComponentBodies(
  doc: ProjectDocument,
  componentId: NodeId,
  solids?: readonly UnrepresentedSolidRef[],
): readonly UnrepresentedBodySpec[] {
  const comp = doc.nodes[componentId];
  if (comp?.kind !== 'component') return [];
  const active = activeFeaturesForComponent(comp.features, comp.rollback);
  const covered = collectCoveredBodySets(doc, active);
  const out: UnrepresentedBodySpec[] = [];
  const emittedFeatures = new Set<NodeId>();

  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'body' || node.parentId !== componentId) continue;
    if (covered.linkedInContainerIds.has(node.id)) continue;
    if (node.sourceFeatureId && covered.paramOwnedFeatures.has(node.sourceFeatureId)) continue;
    out.push({
      rowId: node.id,
      componentId,
      name: node.name,
      featureId: node.sourceFeatureId,
      handleId: null,
      existingBodyId: node.id,
    });
    if (node.sourceFeatureId) emittedFeatures.add(node.sourceFeatureId);
  }

  for (const feat of active) {
    if (!isBodyProducingFeature(feat)) continue;
    if (
      covered.paramOwnedFeatures.has(feat.id) ||
      covered.representedFeatureIds.has(feat.id) ||
      covered.consumedFeatureIds.has(feat.id)
    ) {
      continue;
    }
    if (findBodyIdByFeatureLineage(doc, feat.id) !== null) continue;
    emittedFeatures.add(feat.id);
    out.push({
      rowId: featureBodyRowId(feat.id),
      componentId,
      name: feat.name,
      featureId: feat.id,
      handleId: null,
    });
  }

  appendFallbackSolidRows({ doc, componentId, solids, covered, emittedFeatures, out });
  return out;
}
