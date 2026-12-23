import {
  getMeshBodies,
  type ElectronicsProjectData,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import { downloadFile, fileNameWithExtension, writeBinaryStl } from '@3da/io';
import { polygonMeshFromTessellation, triangulate } from '@3da/mesh';
import type { EnclosureBodyInput } from '../../../features/electronics-mode/src/model/pcb3dClearance';
import {
  buildEnclosureShellMesh,
  buildPopulatedPcbStepRequests,
  buildPopulatedPcbStlMeshes,
} from '../../../features/electronics-mode/src/model/pcb3dExport';
import { getImportedBodies } from '../files/importRegistry';
import { getMeshStore } from '../meshMode/meshRegistry';
import { createAndCommitMeshBody } from '../meshMode/meshSessionHelpers';
import type { AppRuntime } from '../runtime';

type ToastFn = (text: string, tone?: 'success' | 'warn') => void;

/** Collects all visible solid, imported, and mesh bodies as `EnclosureBodyInput[]` for clearance checks. */
export function collectEnclosureBodies(
  runtime: AppRuntime,
  doc: ProjectDocument,
): readonly EnclosureBodyInput[] {
  const out: EnclosureBodyInput[] = [];
  for (const view of runtime.model.rebuild.getMeshes()) {
    const id = view.featureId ?? view.handleId;
    const node = view.featureId ? doc.nodes[view.featureId] : undefined;
    if (node?.kind === 'body' && !node.visible) continue;
    out.push({
      id,
      name: node?.name ?? view.handleId,
      positionsMm: view.mesh.positionsMm,
      indices: view.mesh.indices,
    });
  }
  for (const record of getImportedBodies()) {
    const node = doc.nodes[record.bodyId];
    if (node?.kind === 'body' && !node.visible) continue;
    out.push({
      id: record.bodyId,
      name: node?.name ?? record.fileName,
      positionsMm: record.mesh.positionsMm,
      indices: record.mesh.indices,
    });
  }
  const meshStore = getMeshStore();
  for (const body of getMeshBodies(doc)) {
    if (!body.visible || !body.meshRef) continue;
    const poly = meshStore.get(body.meshRef);
    if (!poly) continue;
    const tri = triangulate(poly);
    out.push({
      id: body.id,
      name: body.name,
      positionsMm: poly.positionsMm,
      indices: tri.indices,
    });
  }
  return out;
}

/** Creates a watertight enclosure shell around the PCB and returns its `NodeId` to link into `pcb3d`. */
export function createLinkedEnclosureShellBody(
  runtime: AppRuntime,
  data: ElectronicsProjectData,
  lidHeightAboveBoardMm: number,
  showToast: ToastFn,
): NodeId {
  const raw = buildEnclosureShellMesh(data, { lidHeightAboveBoardMm });
  const poly = polygonMeshFromTessellation(raw.positionsMm, raw.indices);
  const bodyId = createAndCommitMeshBody(
    runtime,
    `Enclosure Shell (${lidHeightAboveBoardMm.toFixed(1)}mm)`,
    poly,
    'primitive',
  );
  showToast(`Created enclosure shell (lid +${lidHeightAboveBoardMm.toFixed(1)} mm)`, 'success');
  return bodyId;
}

/** Exports the populated 3D FR-4 PCB & components as a binary STL file. */
export function exportPcb3dStlFile(
  data: ElectronicsProjectData,
  projectName: string,
  showToast: ToastFn,
): { readonly bytes: Uint8Array; readonly triangleCount: number } {
  const meshes = buildPopulatedPcbStlMeshes(data);
  const bytes = writeBinaryStl(meshes, `${projectName}-pcb3d`);
  const triangleCount = meshes.reduce((sum, m) => sum + m.triangleCount, 0);
  const fileName = fileNameWithExtension(`${projectName}-pcb3d`, '.stl');
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  downloadFile(new File([copy], fileName, { type: 'model/stl' }));
  showToast(`Exported ${fileName} (${String(triangleCount)} tris)`, 'success');
  return { bytes, triangleCount };
}

/** Exports the populated 3D FR-4 PCB & components as an OCCT STEP (`ISO-10303-21`) file. */
export async function exportPcb3dStepFile(
  runtime: AppRuntime,
  data: ElectronicsProjectData,
  projectName: string,
  showToast: ToastFn,
): Promise<{ readonly bytes: Uint8Array; readonly solidCount: number } | null> {
  const handle = runtime.model.kernelHandle;
  await handle.init();
  if (handle.getStatus() !== 'ready') {
    showToast('STEP export needs the CAD kernel to finish starting.', 'warn');
    return null;
  }
  const requests = buildPopulatedPcbStepRequests(data);
  const handleIds: string[] = [];
  for (const req of requests) {
    const res = await handle.kernel.extrude(req, { lane: 'job' });
    handleIds.push(res.shape.handleId);
  }
  const exported = await handle.kernel.exportStep({ handleIds }, { lane: 'job' });
  const copy = new Uint8Array(exported.bytes.byteLength);
  copy.set(exported.bytes);
  const fileName = fileNameWithExtension(`${projectName}-pcb3d`, '.step');
  downloadFile(new File([copy], fileName, { type: 'model/step' }));
  showToast(`Exported ${fileName} (${String(handleIds.length)} solids)`, 'success');
  return { bytes: copy, solidCount: handleIds.length };
}
