import { getComponentNode, type Feature, type ProjectDocument } from '@3da/core';

type ModifierFeature = Extract<
  Feature,
  {
    readonly kind:
      | 'boolean'
      | 'split'
      | 'hole'
      | 'fillet'
      | 'linear-pattern'
      | 'shell'
      | 'draft'
      | 'sweep'
      | 'loft'
      | 'circular-pattern'
      | 'mirror-body'
      | 'direct-edit'
      | 'bridge';
  }
>;

function shellDraftSignature(feature: ModifierFeature) {
  if (feature.kind === 'shell') {
    const { id, kind, suppressed, bodyId, openFaces, thicknessMm, direction } = feature;
    return { id, kind, suppressed, bodyId, openFaces, thicknessMm, direction };
  }
  if (feature.kind === 'draft') {
    const { id, kind, suppressed, bodyId, faces, neutralPlane, angleDeg, pullSign } = feature;
    return { id, kind, suppressed, bodyId, faces, neutralPlane, angleDeg, pullSign: pullSign ?? 1 };
  }
  if (feature.kind === 'sweep') {
    const { id, kind, suppressed, profileSketchId, pathSketchId, operation } = feature;
    return {
      id,
      kind,
      suppressed,
      profileSketchId,
      pathSketchId,
      helix: feature.helix ?? null,
      operation,
      targetBodyIds: feature.targetBodyIds ?? [],
    };
  }
  if (feature.kind === 'loft') {
    const { id, kind, suppressed, profileSketchIds, ruled, operation } = feature;
    return {
      id,
      kind,
      suppressed,
      profileSketchIds,
      ruled,
      operation,
      targetBodyIds: feature.targetBodyIds ?? [],
    };
  }
  return null;
}

function extraSolidSignature(feature: ModifierFeature) {
  const first = shellDraftSignature(feature);
  if (first) return first;
  if (feature.kind === 'circular-pattern') {
    const { id, kind, suppressed, bodyId, axis, count, totalAngleDeg, result } = feature;
    return { id, kind, suppressed, bodyId, axis, count, totalAngleDeg, result };
  }
  if (feature.kind === 'mirror-body') {
    const { id, kind, suppressed, bodyId, plane, result } = feature;
    return { id, kind, suppressed, bodyId, plane, result };
  }
  if (feature.kind === 'direct-edit') {
    const { id, kind, suppressed, mode, bodyId, face, distanceMm, deltaMm } = feature;
    return { id, kind, suppressed, mode, bodyId, face, distanceMm, deltaMm: deltaMm ?? null };
  }
  if (feature.kind === 'bridge') {
    const {
      id,
      kind,
      suppressed,
      mode,
      nodeA,
      nodeB,
      direction,
      breakawayGapMm,
      contactEnd,
      profile,
      rotationDeg,
      operation,
      targetBodyIds,
    } = feature;
    return {
      id,
      kind,
      suppressed,
      mode: mode ?? 'two-nodes',
      nodeA,
      nodeB: nodeB ?? null,
      direction: direction ?? null,
      breakawayGapMm: breakawayGapMm ?? 0,
      contactEnd: contactEnd ?? 'none',
      profile,
      rotationDeg,
      operation,
      targetBodyIds: targetBodyIds ?? [],
    };
  }
  return null;
}

function linearPatternSignature(
  feature: Extract<ModifierFeature, { readonly kind: 'linear-pattern' }>,
) {
  return {
    id: feature.id,
    kind: feature.kind,
    suppressed: feature.suppressed,
    bodyId: feature.bodyId,
    direction: feature.direction,
    count: feature.count,
    distanceMode: feature.distanceMode,
    distanceMm: feature.distanceMm,
    result: feature.result,
    targetKind: feature.targetKind ?? 'bodies',
    featureIds: feature.featureIds ?? [],
    arrangement: feature.arrangement ?? 'linear',
    direction2: feature.direction2 ?? null,
    count2: feature.count2 ?? null,
    distanceMode2: feature.distanceMode2 ?? null,
    distance2Mm: feature.distance2Mm ?? null,
    circularAxis: feature.circularAxis ?? null,
    totalAngleDeg: feature.totalAngleDeg ?? null,
    angleMode: feature.angleMode ?? null,
    centerMm: feature.centerMm ?? null,
    centerMode: feature.centerMode ?? null,
  };
}

function modifierFeatureSignature(feature: ModifierFeature) {
  if (feature.kind === 'fillet') {
    return {
      id: feature.id,
      kind: feature.kind,
      suppressed: feature.suppressed,
      mode: feature.mode,
      edges: feature.edges,
      radiusMm: feature.radiusMm,
      chamferType: feature.chamferType ?? 'equal',
      distanceMm: feature.distanceMm ?? feature.radiusMm,
      distance2Mm: feature.distance2Mm ?? null,
      angleDeg: feature.angleDeg ?? null,
      tangentChain: feature.tangentChain,
    };
  }
  const extra = extraSolidSignature(feature);
  if (extra) return extra;
  if (feature.kind === 'boolean') {
    return {
      id: feature.id,
      kind: feature.kind,
      suppressed: feature.suppressed,
      operation: feature.operation,
      targetBodyId: feature.targetBodyId,
      toolBodyIds: feature.toolBodyIds,
      keepTools: feature.keepTools,
    };
  }
  if (feature.kind === 'split') {
    return {
      id: feature.id,
      kind: feature.kind,
      suppressed: feature.suppressed,
      bodyId: feature.bodyId,
      tool: feature.tool,
      keep: feature.keep,
    };
  }
  if (feature.kind === 'hole') {
    return {
      id: feature.id,
      kind: feature.kind,
      suppressed: feature.suppressed,
      face: feature.face,
      targetBodyId: feature.targetBodyId ?? null,
      facePlane: feature.facePlane ?? null,
      pointsMm: feature.pointsMm,
      holeType: feature.holeType,
      diameterMm: feature.diameterMm,
      depth: feature.depth,
      counterboreDiameterMm: feature.counterboreDiameterMm ?? null,
      counterboreDepthMm: feature.counterboreDepthMm ?? null,
      countersinkDiameterMm: feature.countersinkDiameterMm ?? null,
      countersinkAngleDeg: feature.countersinkAngleDeg ?? null,
      threadSpec: feature.threadSpec ?? null,
    };
  }
  if (feature.kind === 'linear-pattern') {
    return linearPatternSignature(feature);
  }
  return null;
}

function featureSignature(feature: Feature) {
  if (feature.kind === 'move') {
    return {
      id: feature.id,
      kind: feature.kind,
      suppressed: feature.suppressed,
      targetKind: feature.targetKind,
      targets: feature.targetIds,
      sketchId: feature.sketchId ?? null,
      deltaMm: feature.deltaMm,
      rotationDeg: feature.rotationDeg ?? null,
      scale: feature.scale ?? null,
      pivotMm: feature.pivotMm ?? null,
    };
  }
  if (
    feature.kind === 'boolean' ||
    feature.kind === 'split' ||
    feature.kind === 'hole' ||
    feature.kind === 'fillet' ||
    feature.kind === 'linear-pattern' ||
    feature.kind === 'shell' ||
    feature.kind === 'draft' ||
    feature.kind === 'sweep' ||
    feature.kind === 'loft' ||
    feature.kind === 'circular-pattern' ||
    feature.kind === 'mirror-body' ||
    feature.kind === 'direct-edit' ||
    feature.kind === 'bridge'
  ) {
    return modifierFeatureSignature(feature);
  }
  if (feature.kind === 'revolve') {
    return {
      id: feature.id,
      kind: feature.kind,
      suppressed: feature.suppressed,
      sketchId: feature.sketchId,
      profileId: feature.profileId,
      ...(feature.profileIds ? { profileIds: feature.profileIds } : {}),
      axis: feature.axis,
      angleMode: feature.angleMode,
      angleDeg: feature.angleDeg,
      angle2Deg: feature.angle2Deg ?? 0,
      flip: feature.flip,
      operation: feature.operation,
      targets: feature.targetBodyIds ?? [],
    };
  }
  return {
    id: feature.id,
    kind: feature.kind,
    suppressed: feature.suppressed,
    distanceMm: feature.distanceMm,
    direction: feature.direction,
    thicknessMm: feature.thicknessMm ?? 0,
    sketchId: feature.sketchId,
    profileId: feature.profileId,
    ...(feature.profileIds ? { profileIds: feature.profileIds } : {}),
    ...(feature.curveIds ? { curveIds: feature.curveIds } : {}),
    operation: feature.kind === 'extrude' ? feature.operation : undefined,
    targets: feature.targetBodyIds ?? [],
  };
}

/** Stable signature of feature and sketch geometry that should trigger a committed rebuild. */
export function rebuildSignature(doc: ProjectDocument): string {
  const component = getComponentNode(doc, doc.activeComponentId);
  const features = (component?.features ?? []).map(featureSignature);
  const sketches = Object.values(doc.nodes)
    .filter((node) => node.kind === 'sketch')
    .map((node) => ({
      id: node.id,
      planeId: node.planeId,
      // Full non-reference entity records, so point moves (node drag, solver moves) and circle or arc edits
      // rebuild the solid; reference outlines are excluded so syncing them never loops rebuilds.
      entities: Object.entries(node.entities)
        .filter(([, entity]) => entity.reference !== true)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      dimensions: Object.entries(node.dimensions).map(([id, dim]) => [id, dim.value]),
    }));
  // Plane frames feed every profile, so moving a sketch plane rebuilds the extrudes built on it.
  const planes = Object.values(doc.nodes)
    .filter((node) => node.kind === 'plane')
    .map((node) => [node.id, node.originMm, node.normal, node.xAxis, node.source]);
  const axes = Object.values(doc.nodes)
    .filter((node) => node.kind === 'axis')
    .map((node) => [node.id, node.originMm, node.direction, node.source]);
  const points = Object.values(doc.nodes)
    .filter((node) => node.kind === 'point')
    .map((node) => [node.id, node.positionMm, node.source]);
  return JSON.stringify({
    active: doc.activeComponentId,
    rollback: component?.rollback ?? null,
    features,
    sketches,
    planes,
    axes,
    points,
  });
}

export type RebuildTrigger = { readonly signature: string; readonly featureCount: number };

/**
 * True when a committed rebuild should run: the signature changed and there are features now
 * or there were features before. Going down to 0 features (undoing the last Extrude, New project)
 * must still rebuild so the old solid is cleared; an empty project never starts the kernel.
 */
export function shouldAutoRebuild(prev: RebuildTrigger, next: RebuildTrigger): boolean {
  if (next.signature === prev.signature) return false;
  return next.featureCount > 0 || prev.featureCount > 0;
}
