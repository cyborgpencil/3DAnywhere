import {
  addMeshBodyCommand,
  createId,
  getMeshBodies,
  removeMeshBodyCommand,
  setMeshRefCommand,
  type BodyNode,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { ComputeWorkerLike } from '@3da/compute';
import {
  createCubeMesh,
  createCylinderMesh,
  createPlaneMesh,
  createSphereMesh,
  polygonMeshFromTessellation,
  type PolygonMesh,
} from '@3da/mesh';
import type { BodyMeshView } from '../model/rebuildController';
import type { ImportedBodyRecord } from '../files/importRegistry';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import type { MeshAddParams, MeshConvertCandidate } from './meshModeFeature';
import { getMeshStore, persistMeshVersion } from './meshRegistry';

export function nextMeshBodyName(doc: ProjectDocument, prefix = 'Mesh'): string {
  const count = getMeshBodies(doc).length;
  return `${prefix} ${String(count + 1)}`;
}

export function buildPrimitivePolygonMesh(params: MeshAddParams): PolygonMesh {
  if (params.kind === 'cube') {
    return createCubeMesh(params.sizeMm, params.sizeMm, params.sizeMm, params.subdivisions);
  }
  if (params.kind === 'sphere') {
    return createSphereMesh(params.sizeMm, params.rings, params.segments);
  }
  if (params.kind === 'cylinder') {
    return createCylinderMesh(params.sizeMm, params.heightMm, params.segments);
  }
  return createPlaneMesh(params.sizeMm, params.subdivisions);
}

export function ensureMeshBooleanWorkerRegistered(runtime: AppRuntime, jobKind: string): void {
  if (runtime.compute.hasWorker(jobKind)) return;
  runtime.compute.registerWorker(
    jobKind,
    () =>
      new Worker(
        new URL('../../../features/mesh-mode/src/meshBoolean.worker.ts', import.meta.url),
        {
          type: 'module',
        },
      ) as unknown as ComputeWorkerLike,
  );
}

export function createAndCommitMeshBody(
  runtime: AppRuntime,
  name: string,
  mesh: PolygonMesh,
  sourceKind: 'primitive' | 'import' | 'converted',
): NodeId {
  const doc = runtime.store.getDocument();
  const bodyId = runtime.nextId();
  const meshId = createId();
  const meshRef = { id: meshId, version: 1 };
  const node: BodyNode = {
    id: bodyId,
    kind: 'body',
    name,
    parentId: doc.activeComponentId,
    visible: true,
    locked: false,
    sourceFeatureId: null,
    geometry: 'mesh',
    meshRef,
    sourceKind,
  };
  void persistMeshVersion(runtime.storage, doc.id, meshRef, mesh);
  runtime.store.dispatch(addMeshBodyCommand(node));
  return bodyId;
}

export function commitMeshEditVersion(
  runtime: AppRuntime,
  body: BodyNode,
  nextMesh: PolygonMesh,
  label: string,
): number {
  const currentRef = body.meshRef;
  if (!currentRef) return 1;
  const nextVersion = currentRef.version + 1;
  const nextRef = { id: currentRef.id, version: nextVersion };
  const docId = runtime.store.getDocument().id;
  void persistMeshVersion(runtime.storage, docId, nextRef, nextMesh);
  runtime.store.dispatch(setMeshRefCommand(body.id, nextRef, label));
  return nextVersion;
}

export function findFirstConvertCandidate(
  doc: ProjectDocument,
  builtMeshes: readonly BodyMeshView[],
  imported: readonly ImportedBodyRecord[],
): MeshConvertCandidate | null {
  for (const view of builtMeshes) {
    const body = Object.values(doc.nodes).find(
      (n) => n.kind === 'body' && n.sourceFeatureId === view.featureId,
    );
    if (body) return { id: body.id, label: body.name };
  }
  const firstImport = imported[0];
  if (firstImport) {
    const body = doc.nodes[firstImport.bodyId];
    return { id: firstImport.bodyId, label: body?.name ?? firstImport.fileName };
  }
  return null;
}

export function convertBodyCandidateToMesh(
  runtime: AppRuntime,
  candidateId: string,
  builtMeshes: readonly BodyMeshView[],
  imported: readonly ImportedBodyRecord[],
  showToast: ShowToast,
): NodeId | null {
  const doc = runtime.store.getDocument();
  const node = doc.nodes[candidateId];
  if (node?.kind !== 'body') return null;
  const brep = builtMeshes.find((m) => m.featureId === node.sourceFeatureId);
  if (brep) {
    const poly = polygonMeshFromTessellation(brep.mesh.positionsMm, brep.mesh.indices);
    const id = createAndCommitMeshBody(runtime, `${node.name} Mesh`, poly, 'converted');
    showToast(`Converted ${node.name} to editable mesh`);
    return id;
  }
  const imp = imported.find((r) => r.bodyId === candidateId);
  if (imp) {
    const poly = polygonMeshFromTessellation(imp.mesh.positionsMm, imp.mesh.indices);
    const id = createAndCommitMeshBody(runtime, `${node.name} Mesh`, poly, 'converted');
    showToast(`Converted ${node.name} to editable mesh`);
    return id;
  }
  return null;
}

export function commitBooleanMeshResult(args: {
  readonly runtime: AppRuntime;
  readonly target: BodyNode;
  readonly tool: BodyNode;
  readonly keepTool: boolean;
  readonly positionsMm: Float32Array;
  readonly indices: Uint32Array;
  readonly showToast: ShowToast;
  readonly opLabel: string;
}): void {
  const poly = polygonMeshFromTessellation(args.positionsMm, args.indices);
  const currentRef = args.target.meshRef;
  if (!currentRef) return;
  const nextRef = { id: currentRef.id, version: currentRef.version + 1 };
  const docId = args.runtime.store.getDocument().id;
  void persistMeshVersion(args.runtime.storage, docId, nextRef, poly);
  const cmds = [setMeshRefCommand(args.target.id, nextRef, `Mesh Boolean (${args.opLabel})`)];
  if (!args.keepTool) cmds.push(removeMeshBodyCommand(args.tool.id));
  args.runtime.store.dispatchBatch(`Mesh Boolean (${args.opLabel})`, cmds);
  args.showToast(`Applied Mesh ${args.opLabel}`);
}

export function getBodyMeshPolygon(body: BodyNode | null, meshRevision = 0): PolygonMesh | null {
  if (!body?.meshRef) return null;
  return getMeshStore(meshRevision).get(body.meshRef) ?? null;
}
