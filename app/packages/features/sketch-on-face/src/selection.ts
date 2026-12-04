import type { NodeId, ProjectDocument } from '@3da/core';
import { formatFaceRoleLabel } from './planeMath';
import { collectHistoryTaggedFaces, matchPickedFace } from './resolve';
import type {
  BuiltFaceResults,
  PickedSolidMesh,
  PickedSolidRef,
  SelectedFaceEvaluation,
} from './types';

function findFeatureName(doc: ProjectDocument, featureId: NodeId): string {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'component') continue;
    const found = node.features.find((f) => f.id === featureId);
    if (found) return found.name;
  }
  return 'Feature';
}

/** Evaluates whether the current Part selection allows `New sketch on selected face`. */
export function evaluateSelectedFaceForSketch(input: {
  readonly doc: ProjectDocument;
  readonly built: BuiltFaceResults | null;
  readonly solids: readonly PickedSolidMesh[];
  readonly selectedSolids: readonly PickedSolidRef[];
}): SelectedFaceEvaluation {
  const { doc, built, solids, selectedSolids } = input;
  if (selectedSolids.length === 0) {
    return { ok: false, reason: 'pick a planar face' };
  }
  if (selectedSolids.length > 1) {
    return { ok: false, reason: 'pick one planar face' };
  }
  const sel = selectedSolids[0];
  if (!sel || sel.kind !== 'face' || sel.faceId === undefined) {
    return { ok: false, reason: 'pick a planar face' };
  }
  const solid = solids.find((s) => s.handleId === sel.handleId);
  const group = solid?.mesh.faceGroups?.find((g) => g.faceId === sel.faceId);
  if (!solid || !group || group.planar !== true || !group.plane) {
    return { ok: false, reason: 'pick a planar face' };
  }
  const history = collectHistoryTaggedFaces(doc, built, solid.featureId);
  const match = matchPickedFace(group.plane, history);
  if (!match) {
    return { ok: false, reason: 'face has no stable reference yet' };
  }
  const featureName = findFeatureName(doc, match.featureId);
  return {
    ok: true,
    label: formatFaceRoleLabel(match.role, featureName, match.plane),
    featureId: match.featureId,
    role: match.role,
    plane: match.plane,
  };
}
