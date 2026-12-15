import {
  getSketchNode,
  isFaceOutlineReference,
  syncSketchReferencesCommand,
  type Command,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type SketchCircleEntity,
  type SketchEntity,
  type SketchLineEntity,
  type SketchNode,
  type SketchPointEntity,
} from '@3da/core';
import { buildApplySolveCommands, type SketchSolver } from '@3da/sketch';
import { extractFaceBoundarySegments, findFaceIdForPlane } from './outline';
import { matchReferenceEntitiesInPlace, buildCanonicalFaceOutline2D } from './outlineReferences';
import { formatFaceRoleLabel } from './planeMath';
import { resolveFacePlaneStatus } from './resolve';
import type { BuiltFaceResults, PickedSolidMesh } from './types';

export type FaceReferenceStatus = 'linked' | 'fixed-copy' | 'pending';

export type SyncFaceReferencesPlan = {
  readonly status: FaceReferenceStatus;
  readonly commands: readonly Command[];
  readonly changed: boolean;
  readonly sourceLabel: string | null;
  readonly featureName: string | null;
  readonly errorMessage: string | null;
};

function findFeatureName(doc: ProjectDocument, featureId: NodeId): string {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'component') continue;
    const found = node.features.find((f) => f.id === featureId);
    if (found) return found.name;
  }
  return featureId;
}

/** Applies `syncSketchReferencesCommand` semantics to a trial `SketchNode` in memory. */
export function applySyncToTrialSketch(
  sketch: SketchNode,
  points: readonly SketchPointEntity[],
  lines: readonly SketchLineEntity[],
  circles: readonly SketchCircleEntity[] = [],
): SketchNode {
  const nextIds = new Set<NodeId>([
    ...points.map((p) => p.id),
    ...lines.map((l) => l.id),
    ...circles.map((c) => c.id),
  ]);
  const removedIds = new Set<NodeId>();
  const entities: Record<NodeId, SketchEntity> = {};
  for (const [id, ent] of Object.entries(sketch.entities)) {
    if (isFaceOutlineReference(ent) && !nextIds.has(id)) {
      removedIds.add(id);
      continue;
    }
    entities[id] = ent;
  }
  for (const pt of points) {
    entities[pt.id] = { ...pt, construction: false, reference: true };
  }
  for (const ln of lines) {
    entities[ln.id] = { ...ln, construction: false, reference: true };
  }
  for (const cir of circles) {
    entities[cir.id] = { ...cir, construction: false, reference: true };
  }
  if (removedIds.size === 0) {
    return { ...sketch, entities };
  }
  const dimensions: SketchNode['dimensions'] = {};
  for (const [id, dim] of Object.entries(sketch.dimensions)) {
    if (!dim.entityIds.some((eid) => removedIds.has(eid))) {
      (dimensions as Record<NodeId, unknown>)[id] = dim;
    }
  }
  const constraints: SketchNode['constraints'] = {};
  for (const [id, con] of Object.entries(sketch.constraints)) {
    if (!con.entityIds.some((eid) => removedIds.has(eid))) {
      (constraints as Record<NodeId, unknown>)[id] = con;
    }
  }
  return { ...sketch, entities, dimensions, constraints };
}

export function hasNonReferenceConstraints(sketch: SketchNode): boolean {
  const hasUserEntity = Object.values(sketch.entities).some((ent) => ent.reference !== true);
  if (!hasUserEntity) return false;
  return Object.keys(sketch.constraints).length > 0 || Object.keys(sketch.dimensions).length > 0;
}

function buildSyncCommands(
  sketch: SketchNode,
  points: readonly SketchPointEntity[],
  lines: readonly SketchLineEntity[],
  circles: readonly SketchCircleEntity[],
  solver?: SketchSolver,
): Command[] {
  const commands: Command[] = [syncSketchReferencesCommand(sketch.id, points, lines, circles)];
  if (solver && hasNonReferenceConstraints(sketch)) {
    const trialSketch = applySyncToTrialSketch(sketch, points, lines, circles);
    const solved = solver.solve(trialSketch);
    if (solved.ok) {
      commands.push(...buildApplySolveCommands(trialSketch, solved));
    }
  }
  return commands;
}

/** Plans in-place reference entity regeneration (and solver re-solve) for a face-based sketch. */
export function planSyncSketchFaceReferences(input: {
  readonly doc: ProjectDocument;
  readonly sketchId: NodeId;
  readonly built: BuiltFaceResults | null;
  readonly solids: readonly PickedSolidMesh[];
  readonly nextId: IdGenerator;
  readonly solver?: SketchSolver | undefined;
}): SyncFaceReferencesPlan | null {
  const { doc, sketchId, built, solids, nextId, solver } = input;
  const sketch = getSketchNode(doc, sketchId);
  if (!sketch) return null;
  const plane = doc.nodes[sketch.planeId];
  if (plane?.kind !== 'plane' || plane.source.kind !== 'face') return null;

  const featureName = findFeatureName(doc, plane.source.featureId);
  const status = resolveFacePlaneStatus(doc, built, plane.source);
  if (!status.ok) {
    return {
      status: status.reason === 'not-built' ? 'pending' : 'fixed-copy',
      commands: [],
      changed: false,
      sourceLabel: null,
      featureName,
      errorMessage: status.message,
    };
  }

  const sourceLabel = formatFaceRoleLabel(plane.source.role, featureName, status.plane);
  const found = findFaceIdForPlane(solids, plane.source.featureId, status.plane);
  if (!found) {
    const waitingForMeshes =
      solids.length === 0 && Boolean(built?.featureReports.some((r) => !r.skipped));
    return {
      status: waitingForMeshes ? 'pending' : 'fixed-copy',
      commands: [],
      changed: false,
      sourceLabel,
      featureName,
      errorMessage: waitingForMeshes ? null : 'Source face is not found or no longer planar.',
    };
  }

  const worldSegs = extractFaceBoundarySegments(found.solid, found.faceId);
  if (worldSegs.length === 0) {
    return {
      status: 'fixed-copy',
      commands: [],
      changed: false,
      sourceLabel,
      featureName,
      errorMessage: 'Source face outline is unavailable.',
    };
  }

  const outline = buildCanonicalFaceOutline2D(worldSegs, status.plane);
  const matched = matchReferenceEntitiesInPlace(sketch, outline, nextId);
  if (!matched.changed) {
    return {
      status: 'linked',
      commands: [],
      changed: false,
      sourceLabel,
      featureName,
      errorMessage: null,
    };
  }

  const commands = buildSyncCommands(
    sketch,
    matched.points,
    matched.lines,
    matched.circles,
    solver,
  );
  return {
    status: 'linked',
    commands,
    changed: true,
    sourceLabel,
    featureName,
    errorMessage: null,
  };
}
