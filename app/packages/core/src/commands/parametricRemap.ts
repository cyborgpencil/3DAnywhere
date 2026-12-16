import type { NodeId } from '../document/ids';
import type {
  ComponentNode,
  EdgeRef,
  FacePlaneSource,
  Feature,
  PlaneNode,
  ProjectDocument,
} from '../document/types';
import { castDraft, type Draft } from './immer';

export type ParametricFeatureRemap = {
  /** Maps any old owned feature id (body reference) -> new live body tip feature id. */
  readonly bodyMap: ReadonlyMap<NodeId, NodeId>;
  /** Maps any old owned feature id (face/edge reference) -> closest new owned feature id. */
  readonly featureMap: ReadonlyMap<NodeId, NodeId>;
  /** Optional old sketch id -> new sketch id map (matched by sketch name, then position). */
  readonly sketchMap?: ReadonlyMap<NodeId, NodeId> | undefined;
};

type BodyChain = {
  readonly keyName: string;
  readonly featureIds: NodeId[];
  readonly featureNames: string[];
  tipId: NodeId;
};

function traceBodyChains(features: readonly Feature[]): BodyChain[] {
  const chains: BodyChain[] = [];
  const tipByFeatureId = new Map<NodeId, BodyChain>();
  for (const f of features) {
    if (f.kind === 'hole') {
      const targetId = f.targetBodyId ?? f.face.featureId;
      const chain = tipByFeatureId.get(targetId) ?? chains[chains.length - 1];
      if (chain) {
        chain.featureIds.push(f.id);
        chain.featureNames.push(f.name);
        tipByFeatureId.set(f.id, chain);
        continue;
      }
    }
    if (f.kind === 'cut') {
      const targetId = f.targetBodyIds[0];
      const chain =
        (targetId ? tipByFeatureId.get(targetId) : undefined) ?? chains[chains.length - 1];
      if (chain) {
        chain.featureIds.push(f.id);
        chain.featureNames.push(f.name);
        chain.tipId = f.id;
        tipByFeatureId.set(f.id, chain);
        continue;
      }
    }
    const targetIds =
      (f.kind === 'extrude' || f.kind === 'loft' || f.kind === 'sweep') &&
      f.operation !== 'new-body'
        ? (f.targetBodyIds ?? [])
        : [];
    if (targetIds.length > 0) {
      const firstTarget = targetIds[0];
      const chain = firstTarget ? tipByFeatureId.get(firstTarget) : undefined;
      if (chain) {
        chain.featureIds.push(f.id);
        chain.featureNames.push(f.name);
        tipByFeatureId.set(f.id, chain);
        continue;
      }
    }
    const nextChain: BodyChain = {
      keyName: f.name,
      featureIds: [f.id],
      featureNames: [f.name],
      tipId: f.id,
    };
    chains.push(nextChain);
    tipByFeatureId.set(f.id, nextChain);
  }
  return chains;
}

/** Builds old -> new id maps across a parametric object regeneration, preserving body chains. */
export function buildParametricFeatureRemap(
  prevFeatures: readonly Feature[],
  nextFeatures: readonly Feature[],
  prevSketches: readonly { readonly id: NodeId; readonly name: string }[] = [],
  nextSketches: readonly { readonly id: NodeId; readonly name: string }[] = [],
): ParametricFeatureRemap {
  const bodyMap = new Map<NodeId, NodeId>();
  const featureMap = new Map<NodeId, NodeId>();
  const oldChains = traceBodyChains(prevFeatures);
  const newChains = traceBodyChains(nextFeatures);
  const usedNew = new Set<number>();

  oldChains.forEach((oldChain, idx) => {
    let matchIdx = newChains.findIndex(
      (c, ci) => !usedNew.has(ci) && c.keyName === oldChain.keyName,
    );
    if (matchIdx < 0 && idx < newChains.length && !usedNew.has(idx)) {
      matchIdx = idx;
    }
    if (matchIdx < 0) return;
    usedNew.add(matchIdx);
    const nextChain = newChains[matchIdx];
    if (!nextChain) return;
    for (let i = 0; i < oldChain.featureIds.length; i += 1) {
      const oldId = oldChain.featureIds[i];
      if (!oldId) continue;
      bodyMap.set(oldId, nextChain.tipId);
      const oldName = oldChain.featureNames[i];
      const namedIdx = oldName ? nextChain.featureNames.indexOf(oldName) : -1;
      const mapped =
        namedIdx >= 0
          ? (nextChain.featureIds[namedIdx] ?? nextChain.tipId)
          : (nextChain.featureIds[i] ?? nextChain.tipId);
      featureMap.set(oldId, mapped);
    }
  });

  const sketchMap = new Map<NodeId, NodeId>();
  const usedSk = new Set<number>();
  prevSketches.forEach((prevSk, idx) => {
    let matchIdx = nextSketches.findIndex((s, si) => !usedSk.has(si) && s.name === prevSk.name);
    if (matchIdx < 0 && idx < nextSketches.length && !usedSk.has(idx)) {
      matchIdx = idx;
    }
    const nextSk = matchIdx >= 0 ? nextSketches[matchIdx] : undefined;
    if (nextSk) {
      usedSk.add(matchIdx);
      sketchMap.set(prevSk.id, nextSk.id);
    }
  });

  return { bodyMap, featureMap, sketchMap };
}

function remapId(map: ReadonlyMap<NodeId, NodeId>, id: NodeId): NodeId {
  return map.get(id) ?? id;
}

function remapSketchSideRole(role: string, sketchMap?: ReadonlyMap<NodeId, NodeId>): string {
  if (!sketchMap || !role.startsWith('side:')) return role;
  const rawEnt = role.slice(5);
  for (const [oldSk, newSk] of sketchMap) {
    if (rawEnt.startsWith(`${oldSk}-`)) {
      return `side:${newSk}${rawEnt.slice(oldSk.length)}`;
    }
  }
  return role;
}

function remapFaceRole(
  featureId: NodeId,
  role: string,
  remap: ParametricFeatureRemap,
): { readonly featureId: NodeId; readonly role: string } {
  const nextId = remap.featureMap.get(featureId) ?? remap.bodyMap.get(featureId) ?? featureId;
  const nextRole = remapSketchSideRole(role, remap.sketchMap);
  return { featureId: nextId, role: nextRole };
}

function remapFaceSource(source: FacePlaneSource, remap: ParametricFeatureRemap): FacePlaneSource {
  const mapped = remapFaceRole(source.featureId, source.role, remap);
  return mapped.featureId === source.featureId && mapped.role === source.role
    ? source
    : { ...source, featureId: mapped.featureId, role: mapped.role };
}

function remapRoleString(role: string, remap: ParametricFeatureRemap): string {
  const colon = role.indexOf(':');
  if (colon > 0) {
    const prefix = role.slice(0, colon);
    const mappedPrefix = remap.featureMap.get(prefix) ?? remap.bodyMap.get(prefix);
    if (mappedPrefix) {
      const inner = remapSketchSideRole(role.slice(colon + 1), remap.sketchMap);
      return `${mappedPrefix}:${inner}`;
    }
  }
  return remapSketchSideRole(role, remap.sketchMap);
}

function remapEdgeRef(edge: EdgeRef, remap: ParametricFeatureRemap): EdgeRef {
  const nextId =
    remap.featureMap.get(edge.featureId) ?? remap.bodyMap.get(edge.featureId) ?? edge.featureId;
  return {
    featureId: nextId,
    roleA: remapRoleString(edge.roleA, remap),
    roleB: remapRoleString(edge.roleB, remap),
  };
}

function remapIdList(ids: readonly NodeId[], map: ReadonlyMap<NodeId, NodeId>): NodeId[] {
  return ids.map((id) => remapId(map, id));
}

function remapTargetBodyIds<T extends { readonly targetBodyIds?: readonly NodeId[] | undefined }>(
  feature: T,
  map: ReadonlyMap<NodeId, NodeId>,
): T {
  return feature.targetBodyIds
    ? { ...feature, targetBodyIds: remapIdList(feature.targetBodyIds, map) }
    : feature;
}

function remapFeatureRefs(feature: Feature, remap: ParametricFeatureRemap): Feature {
  const { bodyMap } = remap;
  switch (feature.kind) {
    case 'move':
      return feature.targetKind === 'solid'
        ? { ...feature, targetIds: remapIdList(feature.targetIds, bodyMap) }
        : feature;
    case 'boolean':
      return {
        ...feature,
        targetBodyId: remapId(bodyMap, feature.targetBodyId),
        toolBodyIds: remapIdList(feature.toolBodyIds, bodyMap),
      };
    case 'split':
      return {
        ...feature,
        bodyId: remapId(bodyMap, feature.bodyId),
        tool:
          feature.tool.kind === 'body'
            ? { ...feature.tool, toolBodyId: remapId(bodyMap, feature.tool.toolBodyId) }
            : feature.tool.kind === 'face'
              ? { ...feature.tool, face: remapFaceSource(feature.tool.face, remap) }
              : feature.tool,
      };
    case 'hole':
      return {
        ...feature,
        face: remapFaceSource(feature.face, remap),
        ...(feature.targetBodyId ? { targetBodyId: remapId(bodyMap, feature.targetBodyId) } : {}),
      };
    case 'fillet':
      return { ...feature, edges: feature.edges.map((e) => remapEdgeRef(e, remap)) };
    case 'linear-pattern':
      return {
        ...feature,
        bodyId: remapId(bodyMap, feature.bodyId),
        ...(feature.featureIds
          ? {
              featureIds: feature.featureIds.map(
                (fid) => remap.featureMap.get(fid) ?? bodyMap.get(fid) ?? fid,
              ),
            }
          : {}),
      };
    case 'circular-pattern':
    case 'mirror-body':
      return { ...feature, bodyId: remapId(bodyMap, feature.bodyId) };
    case 'shell':
      return {
        ...feature,
        bodyId: remapId(bodyMap, feature.bodyId),
        openFaces: feature.openFaces.map((f) => remapFaceSource(f, remap)),
      };
    case 'draft':
      return {
        ...feature,
        bodyId: remapId(bodyMap, feature.bodyId),
        faces: feature.faces.map((f) => remapFaceSource(f, remap)),
      };
    case 'direct-edit':
      return {
        ...feature,
        bodyId: remapId(bodyMap, feature.bodyId),
        face: remapFaceSource(feature.face, remap),
      };
    case 'cut':
      return { ...feature, targetBodyIds: remapIdList(feature.targetBodyIds, bodyMap) };
    case 'extrude':
    case 'revolve':
    case 'sweep':
    case 'loft':
    case 'bridge':
      return remapTargetBodyIds(feature, bodyMap);
  }
}

function remapPlaneSource(plane: Draft<PlaneNode>, remap: ParametricFeatureRemap): void {
  const { source } = plane;
  if (source.kind === 'face') {
    plane.source = castDraft(remapFaceSource(source, remap));
  } else if ((source.kind === 'offset' || source.kind === 'angle') && source.face) {
    plane.source = castDraft({ ...source, face: remapFaceSource(source.face, remap) });
  }
}

/** Updates downstream feature & face-plane references after an in-place parametric regeneration. */
export function remapDownstreamAfterParametricUpdate(
  draft: Draft<ProjectDocument>,
  component: Draft<ComponentNode>,
  startIndex: number,
  remap: ParametricFeatureRemap,
): void {
  if (remap.bodyMap.size === 0 && remap.featureMap.size === 0) return;
  const from = Math.max(0, startIndex);
  for (let i = from; i < component.features.length; i += 1) {
    const feat = component.features[i];
    if (feat) {
      component.features[i] = castDraft(remapFeatureRefs(feat as Feature, remap));
    }
  }
  for (const node of Object.values(draft.nodes)) {
    if (node.kind === 'plane') {
      remapPlaneSource(node, remap);
    }
  }
}
