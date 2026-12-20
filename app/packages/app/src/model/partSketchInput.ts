import {
  getMeshBodies,
  type Feature,
  type NodeId,
  type ProjectDocument,
  type Vec2Mm,
  type Vec3Mm,
} from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import {
  findBodyIdByFeatureLineage,
  findParametricSlotForFeature,
  isNodeShown,
} from '../../../features/3d-view/src/outliner';
import { importedBodyToSolid, type getImportedBodies } from '../files/importRegistry';
import { getMeshStore } from '../meshMode/meshRegistry';
import { meshBodyToWorldSolid } from '../meshMode/meshToWorldSolid';
import {
  applySolidMovesToMeshData,
  collectActiveSolidMovesForBody,
} from './importedBodyTransforms';
import type { BodyMeshView } from './rebuildController';
import { worldToFace2D } from '../hole/holeSessionHelpers';
import { resolvePlaneNodeFrame } from '../sketchProjection';
import type { HoleFacePlane } from '../../../features/hole/src/index';

function findOwningComponentIdForFeature(doc: ProjectDocument, featureId: NodeId): NodeId | null {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'component' && node.features.some((f) => f.id === featureId)) {
      return node.id;
    }
  }
  return null;
}

export function resolveBodyNodeForFeature(doc: ProjectDocument, featureId: NodeId): NodeId | null {
  const direct = Object.values(doc.nodes).find(
    (node) => node.kind === 'body' && node.sourceFeatureId === featureId,
  );
  if (direct) return direct.id;
  const lineageBodyId = findBodyIdByFeatureLineage(doc, featureId);
  if (lineageBodyId) return lineageBodyId;
  const slot = findParametricSlotForFeature(doc, featureId);
  if (slot?.bodyNodeId && doc.nodes[slot.bodyNodeId]?.kind === 'body') {
    return slot.bodyNodeId;
  }
  return null;
}

/** True when a `ModelSelectionRef` refers to a currently visible document node or feature body. */
export function isSelectionRefShown(
  doc: ProjectDocument,
  ref: ModelSelectionRef,
  views?: readonly BodyMeshView[],
): boolean {
  if (ref.kind === 'sketch') {
    return ref.sketchId ? isNodeShown(doc, ref.sketchId) : true;
  }
  if (ref.handleId.startsWith('mesh:') || ref.handleId.startsWith('import:')) {
    const id = ref.handleId.slice(ref.handleId.indexOf(':') + 1);
    return doc.nodes[id] ? isNodeShown(doc, id) : true;
  }
  if (doc.nodes[ref.handleId]) {
    return isNodeShown(doc, ref.handleId);
  }
  const view = views?.find((item) => item.handleId === ref.handleId);
  if (views && views.length > 0 && !view) {
    return false;
  }
  if (view?.featureId) {
    const bodyId = resolveBodyNodeForFeature(doc, view.featureId);
    if (bodyId) return isNodeShown(doc, bodyId);
    const compId = findOwningComponentIdForFeature(doc, view.featureId);
    if (compId) return isNodeShown(doc, compId);
  }
  return true;
}

function mapImportedWorldSolids(
  doc: ProjectDocument,
  imported: ReturnType<typeof getImportedBodies>,
  includeHidden: boolean,
  overrideFeatures: readonly Feature[] | undefined,
): WorldSolidMesh[] {
  const styles = doc.bodyStyles;
  return imported
    .filter(
      (record) =>
        doc.nodes[record.bodyId]?.kind === 'body' &&
        (includeHidden || isNodeShown(doc, record.bodyId)),
    )
    .map((record) => {
      const style = styles?.[record.bodyId];
      const base = importedBodyToSolid(record);
      const moves = collectActiveSolidMovesForBody(
        doc,
        record.bodyId,
        base.handleId,
        overrideFeatures,
      );
      const mesh = applySolidMovesToMeshData(
        base.mesh,
        moves,
        base.mesh.meshVersion ?? `import:${record.bodyId}`,
      );
      return { ...base, mesh, bodyId: record.bodyId, ...(style ? { style } : {}) };
    });
}

function mapMeshWorldSolids(
  doc: ProjectDocument,
  meshRevision: number,
  preview: boolean,
  includeHidden: boolean,
  overrideFeatures: readonly Feature[] | undefined,
): WorldSolidMesh[] {
  const styles = doc.bodyStyles;
  const meshStore = getMeshStore(meshRevision);
  return getMeshBodies(doc).flatMap((body) => {
    if ((!includeHidden && !isNodeShown(doc, body.id)) || !body.meshRef) return [];
    const poly = meshStore.get(body.meshRef);
    if (!poly) return [];
    const base = meshBodyToWorldSolid(
      body.id,
      poly,
      body.meshRef.version,
      styles?.[body.id],
      preview,
    );
    const moves = collectActiveSolidMovesForBody(doc, body.id, base.handleId, overrideFeatures);
    const mesh = applySolidMovesToMeshData(
      base.mesh,
      moves,
      base.mesh.meshVersion ?? `${body.id}:${String(body.meshRef.version)}`,
    );
    return [{ ...base, mesh }];
  });
}

/** Converts kernel/imported body meshes into renderable solids with optional schema-9 materials. */
export function toWorldSolids(
  doc: ProjectDocument,
  views: readonly BodyMeshView[],
  preview: boolean,
  imported: ReturnType<typeof getImportedBodies>,
  meshRevision = 0,
  options?: {
    readonly includeHidden?: boolean | undefined;
    readonly overrideFeatures?: readonly Feature[] | undefined;
  },
): WorldSolidMesh[] {
  const includeHidden = options?.includeHidden === true;
  const styles = doc.bodyStyles;
  const fromFeatures = views.flatMap((view) => {
    const resolvedBodyId = view.featureId ? resolveBodyNodeForFeature(doc, view.featureId) : null;
    if (!includeHidden) {
      if (resolvedBodyId !== null) {
        if (!isNodeShown(doc, resolvedBodyId)) return [];
      } else if (view.featureId) {
        const compId = findOwningComponentIdForFeature(doc, view.featureId);
        if (compId && !isNodeShown(doc, compId)) return [];
      }
    }
    const style =
      (view.featureId ? styles?.[view.featureId] : undefined) ??
      (resolvedBodyId ? styles?.[resolvedBodyId] : undefined) ??
      styles?.[view.handleId];
    return [
      {
        handleId: view.handleId,
        featureId: view.featureId,
        mesh: view.mesh,
        preview,
        bodyId: resolvedBodyId ?? undefined,
        ...(style ? { style } : {}),
      },
    ];
  });
  return [
    ...fromFeatures,
    ...mapImportedWorldSolids(doc, imported, includeHidden, options?.overrideFeatures),
    ...mapMeshWorldSolids(doc, meshRevision, preview, includeHidden, options?.overrideFeatures),
  ];
}

/** Builds the canonical `ModelSelectionRef` for a picked sketch in Part mode. */
export function sketchSelectionRef(sketchId: NodeId): ModelSelectionRef {
  return {
    kind: 'sketch',
    handleId: `sketch:${sketchId}`,
    sketchId,
  };
}

/**
 * Resolves the active selected sketch in Part mode (Item 11).
 * Checks `selectedSolids` (`kind: 'sketch'`) first, then `pickedSketchIds`, then Outliner selection.
 */
export function resolveSelectedPartSketchId(args: {
  readonly doc: ProjectDocument;
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly pickedSketchIds?: ReadonlySet<string> | undefined;
  readonly outlinerNodeId?: NodeId | null | undefined;
}): NodeId | null {
  const { doc, selectedSolids, pickedSketchIds, outlinerNodeId } = args;
  for (let i = selectedSolids.length - 1; i >= 0; i -= 1) {
    const ref = selectedSolids[i];
    if (ref?.kind === 'sketch' && ref.sketchId && doc.nodes[ref.sketchId]?.kind === 'sketch') {
      return ref.sketchId;
    }
  }
  if (pickedSketchIds) {
    for (const id of pickedSketchIds) {
      if (doc.nodes[id]?.kind === 'sketch') return id;
    }
  }
  if (outlinerNodeId && doc.nodes[outlinerNodeId]?.kind === 'sketch') {
    return outlinerNodeId;
  }
  return null;
}

/** Extracts standalone sketch points and circle centers projected onto `facePlane` for Hole placement. */
export function extractHoleSketchPoints(
  doc: ProjectDocument,
  sketchId: NodeId,
  facePlane: HoleFacePlane,
): Vec2Mm[] {
  const sketch = doc.nodes[sketchId];
  if (sketch?.kind !== 'sketch') return [];
  const referencedByLinesOrArcs = new Set<NodeId>();
  const circleCenterIds = new Set<NodeId>();
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind === 'line') {
      referencedByLinesOrArcs.add(entity.startPointId);
      referencedByLinesOrArcs.add(entity.endPointId);
    } else if (entity.kind === 'arc') {
      referencedByLinesOrArcs.add(entity.startPointId);
      referencedByLinesOrArcs.add(entity.endPointId);
      referencedByLinesOrArcs.add(entity.midPointId);
    } else if (entity.kind === 'spline') {
      for (const pid of entity.controlPointIds) referencedByLinesOrArcs.add(pid);
    } else if (entity.kind === 'circle' || entity.kind === 'ellipse') {
      circleCenterIds.add(entity.centerPointId);
    }
  }
  const frame = resolvePlaneNodeFrame(doc, sketch.planeId);
  const points2d: Vec2Mm[] = [];
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind !== 'point' || entity.reference) continue;
    if (referencedByLinesOrArcs.has(entity.id) && !circleCenterIds.has(entity.id)) continue;
    const worldMm: Vec3Mm = {
      x: frame.origin.x + frame.xAxis.x * entity.xMm + frame.yAxis.x * entity.yMm,
      y: frame.origin.y + frame.xAxis.y * entity.xMm + frame.yAxis.y * entity.yMm,
      z: frame.origin.z + frame.xAxis.z * entity.xMm + frame.yAxis.z * entity.yMm,
    };
    points2d.push(worldToFace2D(facePlane, worldMm));
  }
  return points2d;
}
