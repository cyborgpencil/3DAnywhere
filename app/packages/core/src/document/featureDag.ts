import type { NodeId } from './ids';
import type {
  AxisNode,
  BodyNode,
  ComponentNode,
  Feature,
  PlaneNode,
  PlaneSource,
  ProjectDocument,
  SketchNode,
} from './types';

/** Dependency node for one timeline feature in a component's parametric DAG. */
export type FeatureDagNode = {
  readonly id: NodeId;
  readonly kind: Feature['kind'];
  readonly index: number;
  readonly parentFeatureIds: readonly NodeId[];
  readonly parentNodeIds: readonly NodeId[];
  readonly childFeatureIds: readonly NodeId[];
  readonly missingParentIds: readonly NodeId[];
};

/** Acyclic/dependency view over a component's ordered feature list. */
export type FeatureDag = {
  readonly componentId: NodeId;
  readonly order: readonly NodeId[];
  readonly nodes: Readonly<Record<NodeId, FeatureDagNode>>;
  readonly cycles: readonly (readonly NodeId[])[];
};

/** Result of checking whether moving a feature to `targetIndex` keeps DAG ordering valid. */
export type DagReorderCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string; readonly blockingFeatureId: NodeId };

type DepCollector = {
  readonly doc: ProjectDocument;
  readonly knownFeatures: ReadonlySet<NodeId>;
  readonly parentFeatures: Set<NodeId>;
  readonly parentNodes: Set<NodeId>;
  readonly missingParents: Set<NodeId>;
  readonly visitedNodes: Set<NodeId>;
};

function resolveKnownFeatureId(knownFeatures: ReadonlySet<NodeId>, rawId: NodeId): NodeId | null {
  if (knownFeatures.has(rawId)) return rawId;
  const dot = rawId.indexOf('.');
  if (dot > 0) {
    const base = rawId.slice(0, dot);
    if (knownFeatures.has(base)) return base;
  }
  return null;
}

function addFeatureRef(ctx: DepCollector, rawId: NodeId | undefined): void {
  if (!rawId) return;
  const node = ctx.doc.nodes[rawId];
  if (node?.kind === 'body') {
    ctx.parentNodes.add(node.id);
    if (node.sourceFeatureId) addFeatureRef(ctx, node.sourceFeatureId);
    return;
  }
  const fid = resolveKnownFeatureId(ctx.knownFeatures, rawId);
  if (fid !== null) ctx.parentFeatures.add(fid);
  else ctx.missingParents.add(rawId);
}

function collectPlaneSourceDeps(ctx: DepCollector, source: PlaneSource): void {
  if (source.kind === 'face') {
    addFeatureRef(ctx, source.featureId);
    return;
  }
  if (source.kind === 'offset' || source.kind === 'angle') {
    if (source.face) addFeatureRef(ctx, source.face.featureId);
    if (source.referencePlaneId) collectPlaneDeps(ctx, source.referencePlaneId);
    if (source.kind === 'angle') {
      if (source.hinge.kind === 'edge') addFeatureRef(ctx, source.hinge.edge.featureId);
      if (source.hinge.kind === 'axis-node') collectAxisDeps(ctx, source.hinge.axisId);
      if (source.hinge.kind === 'line') collectSketchDeps(ctx, source.hinge.sketchId);
    }
  }
}

function collectPlaneDeps(ctx: DepCollector, planeId: NodeId | undefined): void {
  if (!planeId || ctx.visitedNodes.has(planeId)) return;
  ctx.visitedNodes.add(planeId);
  ctx.parentNodes.add(planeId);
  const node = ctx.doc.nodes[planeId] as PlaneNode | undefined;
  if (node?.kind !== 'plane') return;
  collectPlaneSourceDeps(ctx, node.source);
}

function collectAxisDeps(ctx: DepCollector, axisId: NodeId | undefined): void {
  if (!axisId || ctx.visitedNodes.has(axisId)) return;
  ctx.visitedNodes.add(axisId);
  ctx.parentNodes.add(axisId);
  const node = ctx.doc.nodes[axisId] as AxisNode | undefined;
  if (node?.kind !== 'axis' || !node.source) return;
  if (node.source.kind === 'line') collectSketchDeps(ctx, node.source.sketchId);
  if (node.source.kind === 'edge') addFeatureRef(ctx, node.source.edge.featureId);
  if (node.source.kind === 'cylinder') addFeatureRef(ctx, node.source.featureId);
  if (node.source.kind === 'plane-intersection') {
    collectPlaneDeps(ctx, node.source.planeAId);
    collectPlaneDeps(ctx, node.source.planeBId);
  }
}

function collectSketchDeps(ctx: DepCollector, sketchId: NodeId | undefined): void {
  if (!sketchId || ctx.visitedNodes.has(sketchId)) return;
  ctx.visitedNodes.add(sketchId);
  ctx.parentNodes.add(sketchId);
  const sketch = ctx.doc.nodes[sketchId] as SketchNode | undefined;
  if (sketch?.kind !== 'sketch') return;
  collectPlaneDeps(ctx, sketch.planeId);
  for (const entity of Object.values(sketch.entities)) {
    if ('projectedFrom' in entity && entity.projectedFrom?.ref.featureId) {
      addFeatureRef(ctx, entity.projectedFrom.ref.featureId);
    }
  }
}

function collectExtraFeatureDeps(ctx: DepCollector, feature: Feature): void {
  switch (feature.kind) {
    case 'shell':
      addFeatureRef(ctx, feature.bodyId);
      for (const f of feature.openFaces) addFeatureRef(ctx, f.featureId);
      return;
    case 'draft':
      addFeatureRef(ctx, feature.bodyId);
      collectPlaneDeps(ctx, feature.neutralPlane);
      for (const f of feature.faces) addFeatureRef(ctx, f.featureId);
      return;
    case 'sweep':
      collectSketchDeps(ctx, feature.profileSketchId);
      collectSketchDeps(ctx, feature.pathSketchId);
      for (const t of feature.targetBodyIds ?? []) addFeatureRef(ctx, t);
      return;
    case 'loft':
      for (const skId of feature.profileSketchIds) collectSketchDeps(ctx, skId);
      for (const t of feature.targetBodyIds ?? []) addFeatureRef(ctx, t);
      return;
    case 'circular-pattern':
      addFeatureRef(ctx, feature.bodyId);
      if (feature.axis.kind === 'axis-node') collectAxisDeps(ctx, feature.axis.axisId);
      return;
    case 'mirror-body':
      addFeatureRef(ctx, feature.bodyId);
      if (feature.plane.kind === 'plane-node') collectPlaneDeps(ctx, feature.plane.planeId);
      return;
    case 'direct-edit':
      addFeatureRef(ctx, feature.bodyId);
      addFeatureRef(ctx, feature.face.featureId);
      return;
    case 'bridge':
      collectSketchDeps(ctx, feature.nodeA.sketchId);
      if (feature.nodeB) collectSketchDeps(ctx, feature.nodeB.sketchId);
      if (feature.profile.kind === 'sketch') collectSketchDeps(ctx, feature.profile.sketchId);
      for (const t of feature.targetBodyIds ?? []) addFeatureRef(ctx, t);
      return;
    default:
      return;
  }
}

function collectDirectFeatureDeps(ctx: DepCollector, feature: Feature): void {
  switch (feature.kind) {
    case 'extrude':
    case 'cut':
      collectSketchDeps(ctx, feature.sketchId);
      for (const t of feature.targetBodyIds ?? []) addFeatureRef(ctx, t);
      return;
    case 'revolve':
      collectSketchDeps(ctx, feature.sketchId);
      if (feature.axis.kind === 'axis-node') collectAxisDeps(ctx, feature.axis.axisId);
      if (feature.axis.kind === 'line' && feature.axis.sketchId) {
        collectSketchDeps(ctx, feature.axis.sketchId);
      }
      for (const t of feature.targetBodyIds ?? []) addFeatureRef(ctx, t);
      return;
    case 'move':
      if (feature.targetKind === 'solid') {
        for (const t of feature.targetIds) addFeatureRef(ctx, t);
      } else {
        for (const t of feature.targetIds) ctx.parentNodes.add(t);
        if (feature.sketchId) collectSketchDeps(ctx, feature.sketchId);
      }
      return;
    case 'boolean':
      addFeatureRef(ctx, feature.targetBodyId);
      for (const t of feature.toolBodyIds) addFeatureRef(ctx, t);
      return;
    case 'split':
      addFeatureRef(ctx, feature.bodyId);
      if (feature.tool.kind === 'face') addFeatureRef(ctx, feature.tool.face.featureId);
      if (feature.tool.kind === 'body') addFeatureRef(ctx, feature.tool.toolBodyId);
      if (feature.tool.kind === 'sketch') collectSketchDeps(ctx, feature.tool.sketchId);
      return;
    case 'hole':
      addFeatureRef(ctx, feature.face.featureId);
      if (feature.targetBodyId) addFeatureRef(ctx, feature.targetBodyId);
      return;
    case 'fillet':
      for (const edge of feature.edges) addFeatureRef(ctx, edge.featureId);
      return;
    case 'linear-pattern':
      addFeatureRef(ctx, feature.bodyId);
      for (const fId of feature.featureIds ?? []) addFeatureRef(ctx, fId);
      return;
    default:
      collectExtraFeatureDeps(ctx, feature);
  }
}

function resolveMutatedBodyRoots(
  doc: ProjectDocument,
  knownFeatures: ReadonlySet<NodeId>,
  feature: Feature,
): readonly NodeId[] {
  const resolveRoot = (id: NodeId | undefined): NodeId | null => {
    if (!id) return null;
    const node = doc.nodes[id] as BodyNode | undefined;
    if (node?.kind === 'body' && node.sourceFeatureId) {
      return resolveKnownFeatureId(knownFeatures, node.sourceFeatureId);
    }
    return resolveKnownFeatureId(knownFeatures, id);
  };
  const roots = new Set<NodeId>();
  const add = (id: NodeId | undefined) => {
    const r = resolveRoot(id);
    if (r !== null && r !== feature.id) roots.add(r);
  };
  if (feature.kind === 'cut') feature.targetBodyIds.forEach(add);
  else if (feature.kind === 'extrude' && feature.operation && feature.operation !== 'new-body') {
    (feature.targetBodyIds ?? []).forEach(add);
  } else if (feature.kind === 'revolve' && feature.operation !== 'new-body') {
    (feature.targetBodyIds ?? []).forEach(add);
  } else if (feature.kind === 'move' && feature.targetKind === 'solid') {
    feature.targetIds.forEach(add);
  } else if (feature.kind === 'boolean') add(feature.targetBodyId);
  else if (feature.kind === 'hole') add(feature.targetBodyId ?? feature.face.featureId);
  else if (
    feature.kind === 'split' ||
    feature.kind === 'shell' ||
    feature.kind === 'draft' ||
    feature.kind === 'direct-edit'
  ) {
    add(feature.bodyId);
  } else if (feature.kind === 'fillet') {
    for (const edge of feature.edges) add(edge.featureId);
  } else if (
    (feature.kind === 'linear-pattern' ||
      feature.kind === 'circular-pattern' ||
      feature.kind === 'mirror-body') &&
    feature.result === 'join'
  ) {
    add(feature.bodyId);
  } else if (
    (feature.kind === 'sweep' || feature.kind === 'loft') &&
    feature.operation !== 'new-body'
  ) {
    (feature.targetBodyIds ?? []).forEach(add);
  } else if (feature.kind === 'bridge' && feature.operation === 'join') {
    (feature.targetBodyIds ?? []).forEach(add);
  }
  return [...roots];
}

function detectDagCycles(
  order: readonly NodeId[],
  parentsById: ReadonlyMap<NodeId, readonly NodeId[]>,
): readonly (readonly NodeId[])[] {
  const state = new Map<NodeId, 1 | 2>();
  const stack: NodeId[] = [];
  const cycles: NodeId[][] = [];

  const dfs = (id: NodeId): void => {
    state.set(id, 1);
    stack.push(id);
    for (const parentId of parentsById.get(id) ?? []) {
      const st = state.get(parentId);
      if (st === 1) {
        const idx = stack.indexOf(parentId);
        if (idx >= 0) cycles.push([...stack.slice(idx), parentId]);
      } else if (st === undefined) {
        dfs(parentId);
      }
    }
    stack.pop();
    state.set(id, 2);
  };

  for (const id of order) {
    if (state.get(id) === undefined) dfs(id);
  }
  return cycles;
}

/**
 * Builds the explicit parametric dependency graph over a component's timeline features,
 * including indirect Sketch -> Plane -> Face/Edge and sequential body-mutation edges.
 */
export function buildFeatureDag(
  doc: ProjectDocument,
  componentId: NodeId = doc.activeComponentId,
): FeatureDag {
  const component = doc.nodes[componentId] as ComponentNode | undefined;
  const features = component?.kind === 'component' ? component.features : [];
  const knownFeatures = new Set(features.map((f) => f.id));
  const parentMap = new Map<NodeId, Set<NodeId>>();
  const nodeRefMap = new Map<NodeId, Set<NodeId>>();
  const missingMap = new Map<NodeId, Set<NodeId>>();
  const latestBodyMutator = new Map<NodeId, NodeId>();

  for (const feature of features) {
    const ctx: DepCollector = {
      doc,
      knownFeatures,
      parentFeatures: new Set<NodeId>(),
      parentNodes: new Set<NodeId>(),
      missingParents: new Set<NodeId>(),
      visitedNodes: new Set<NodeId>(),
    };
    collectDirectFeatureDeps(ctx, feature);
    for (const rootId of resolveMutatedBodyRoots(doc, knownFeatures, feature)) {
      const prevMutator = latestBodyMutator.get(rootId) ?? rootId;
      if (prevMutator !== feature.id && knownFeatures.has(prevMutator)) {
        ctx.parentFeatures.add(prevMutator);
      }
      latestBodyMutator.set(rootId, feature.id);
    }
    ctx.parentFeatures.delete(feature.id);
    ctx.missingParents.delete(feature.id);
    parentMap.set(feature.id, ctx.parentFeatures);
    nodeRefMap.set(feature.id, ctx.parentNodes);
    missingMap.set(feature.id, ctx.missingParents);
  }

  const childMap = new Map<NodeId, NodeId[]>();
  for (const feature of features) childMap.set(feature.id, []);
  for (const feature of features) {
    for (const pId of parentMap.get(feature.id) ?? []) {
      childMap.get(pId)?.push(feature.id);
    }
  }

  const order = features.map((f) => f.id);
  const parentsArrayMap = new Map<NodeId, readonly NodeId[]>(
    order.map((id) => [id, [...(parentMap.get(id) ?? [])]]),
  );
  const nodes: Record<NodeId, FeatureDagNode> = {};
  for (let index = 0; index < features.length; index += 1) {
    const f = features[index];
    if (!f) continue;
    nodes[f.id] = {
      id: f.id,
      kind: f.kind,
      index,
      parentFeatureIds: parentsArrayMap.get(f.id) ?? [],
      parentNodeIds: [...(nodeRefMap.get(f.id) ?? [])],
      childFeatureIds: childMap.get(f.id) ?? [],
      missingParentIds: [...(missingMap.get(f.id) ?? [])],
    };
  }
  return {
    componentId,
    order,
    nodes,
    cycles: detectDagCycles(order, parentsArrayMap),
  };
}

/** Returns all transitive upstream parent feature ids in topological dependency order. */
export function getUpstreamFeatureIds(dag: FeatureDag, featureId: NodeId): readonly NodeId[] {
  const visited = new Set<NodeId>();
  const out: NodeId[] = [];
  const walk = (id: NodeId): void => {
    const node = dag.nodes[id];
    if (!node) return;
    for (const parentId of node.parentFeatureIds) {
      if (visited.has(parentId)) continue;
      visited.add(parentId);
      walk(parentId);
      out.push(parentId);
    }
  };
  walk(featureId);
  return out;
}

/** Returns all transitive downstream dependent feature ids ordered by timeline index. */
export function getDownstreamFeatureIds(dag: FeatureDag, featureId: NodeId): readonly NodeId[] {
  const visited = new Set<NodeId>();
  const queue = [...(dag.nodes[featureId]?.childFeatureIds ?? [])];
  for (let i = 0; i < queue.length; i += 1) {
    const id = queue[i];
    if (!id || visited.has(id)) continue;
    visited.add(id);
    for (const childId of dag.nodes[id]?.childFeatureIds ?? []) {
      if (!visited.has(childId)) queue.push(childId);
    }
  }
  return [...visited].sort((a, b) => (dag.nodes[a]?.index ?? 0) - (dag.nodes[b]?.index ?? 0));
}

/** Checks whether moving `featureId` to `targetIndex` keeps it after parents and before children. */
export function canReorderFeature(
  dag: FeatureDag,
  featureId: NodeId,
  targetIndex: number,
): DagReorderCheck {
  const node = dag.nodes[featureId];
  if (!node) {
    return {
      ok: false,
      reason: `Feature "${featureId}" is not in the timeline.`,
      blockingFeatureId: featureId,
    };
  }
  const withoutSelf = dag.order.filter((id) => id !== featureId);
  const clamped = Math.max(0, Math.min(targetIndex, withoutSelf.length));
  for (const parentId of node.parentFeatureIds) {
    const parentPos = withoutSelf.indexOf(parentId);
    if (parentPos >= 0 && clamped <= parentPos) {
      return {
        ok: false,
        reason: `Cannot move before upstream dependency "${parentId}".`,
        blockingFeatureId: parentId,
      };
    }
  }
  for (const childId of node.childFeatureIds) {
    const childPos = withoutSelf.indexOf(childId);
    if (childPos >= 0 && clamped > childPos) {
      return {
        ok: false,
        reason: `Cannot move past downstream dependent "${childId}".`,
        blockingFeatureId: childId,
      };
    }
  }
  return { ok: true };
}

/** Extracts direct `featureId -> parentFeatureIds` map for kernel DAG cache scoping. */
export function buildDagParentMap(dag: FeatureDag): Readonly<Record<NodeId, readonly NodeId[]>> {
  const out: Record<NodeId, readonly NodeId[]> = {};
  for (const id of dag.order) {
    out[id] = dag.nodes[id]?.parentFeatureIds ?? [];
  }
  return out;
}

export function collectFeatureParentIds(
  doc: ProjectDocument,
  component: ComponentNode,
  feature: Feature,
): readonly NodeId[] {
  const dag = buildFeatureDag(doc, component.id);
  return dag.nodes[feature.id]?.parentFeatureIds ?? [];
}
