import type { NodeId, PlaneSource, ProjectDocument } from '@3da/core';
import {
  evaluateSelectedFaceForSketch,
  findFaceIdForPlane,
  formatFaceRoleLabel,
  resolveFacePlaneStatus,
  type BuiltFaceResults,
  type FacePlane,
  type PickedSolidMesh,
  type PickedSolidRef,
} from '../../../features/sketch-on-face/src/index';
import {
  fitCameraToSketchPoints,
  lookAtPlaneFrame,
  projectPlaneToScreen,
  projectScreenToPlane,
} from '../../../features/view-cube/src/index';
import type { ImageHostAdapters } from '../../../features/project-images/src/index';

function toFacePlane(plane: {
  readonly originMm: FacePlane['originMm'];
  readonly normal: FacePlane['normal'];
  readonly xAxis: FacePlane['xAxis'];
}): FacePlane {
  return { originMm: plane.originMm, normal: plane.normal, xAxis: plane.xAxis };
}

/** Concrete `ImageHostAdapters` bridging `sketch-on-face` and `view-cube` into `@3da/app`. */
export const IMAGE_HOST_ADAPTERS: ImageHostAdapters = {
  resolveFacePlaneStatus: (
    doc: ProjectDocument,
    built: unknown,
    source: Extract<PlaneSource, { readonly kind: 'face' }>,
  ) => resolveFacePlaneStatus(doc, built as BuiltFaceResults | null, source),
  isFaceStillPlanar: (solids: readonly unknown[], featureId: NodeId, plane) => {
    const meshes = solids as readonly PickedSolidMesh[];
    const found = findFaceIdForPlane(meshes, featureId, toFacePlane(plane));
    if (!found) return false;
    const solid = meshes.find((s) => s.handleId === found.solid.handleId);
    const group = solid?.mesh.faceGroups?.find((g) => g.faceId === found.faceId);
    return !group || group.planar === true;
  },
  evaluateSelectedFace: (input) =>
    evaluateSelectedFaceForSketch({
      doc: input.doc,
      built: input.built as BuiltFaceResults | null,
      solids: input.solids as readonly PickedSolidMesh[],
      selectedSolids: input.selectedSolids as readonly PickedSolidRef[],
    }),
  formatFaceRoleLabel: (role, featureName, plane) =>
    formatFaceRoleLabel(role, featureName, plane ? toFacePlane(plane) : undefined),
  lookAtPlaneFrame,
  fitCameraToSketchPoints,
};

export { projectPlaneToScreen, projectScreenToPlane };
