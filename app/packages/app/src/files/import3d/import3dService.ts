import {
  addNodeCommand,
  setActiveSketchCommand,
  type BodyNode,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import {
  IMPORT_UNIT_TO_MM,
  assertInputSize,
  inspectImport3dHeader,
  meshFromTessellation,
  type Import3dKind,
  type ImportUnit,
  type ImportedMesh,
} from '@3da/io';
import type { WorldSolidMesh } from '@3da/render';
import type { AppRuntime } from '../../runtime';
import { getImportedBodies, upsertImportedBody, type ImportFormat } from '../importRegistry';
import type { ShowToast } from '../projectFileActions';

export type Import3dOptions = {
  readonly units?: ImportUnit | undefined;
  readonly unitsOverridden?: boolean | undefined;
  readonly frameCamera?: boolean | undefined;
};

function bodyNameFromFile(fileName: string, doc: ProjectDocument): string {
  const base = fileName.split(/[/\\]/).pop() ?? fileName;
  const stem = base
    .replace(/\.[^.]+$/, '')
    .replace(/[<>:"/\\|?*]+/g, ' ')
    .trim();
  const label = stem || 'Import';
  const existing = new Set(
    Object.values(doc.nodes)
      .filter((node) => node.kind === 'body')
      .map((node) => node.name),
  );
  if (!existing.has(label)) return label;
  let n = 2;
  while (existing.has(`${label} (${String(n)})`)) n += 1;
  return `${label} (${String(n)})`;
}

function addImportedSolidBody(
  runtime: AppRuntime,
  format: ImportFormat,
  fileName: string,
  mesh: ImportedMesh,
  sourceBytes: Uint8Array,
  kernelHandleId: string,
  kernelMesh: WorldSolidMesh['mesh'],
): NodeId {
  const doc = runtime.store.getDocument();
  const bodyId = runtime.nextId();
  const body: BodyNode = {
    id: bodyId,
    kind: 'body',
    name: bodyNameFromFile(fileName, doc),
    parentId: doc.activeComponentId,
    visible: true,
    locked: false,
    sourceFeatureId: null,
  };
  runtime.store.dispatch(addNodeCommand(body));
  upsertImportedBody({
    bodyId,
    format,
    fileName,
    mesh,
    sourceBytes,
    kernelHandleId,
    kernelMesh,
  });
  void runtime.storage.writeAttachment(doc.id, `${bodyId}.${format}`, sourceBytes);
  return bodyId;
}

async function parseMeshFormatLazy(
  kind: Exclude<Import3dKind, 'step' | 'iges'>,
  bytes: Uint8Array,
  units: ImportUnit,
  unitsOverridden: boolean,
): Promise<ImportedMesh> {
  const scaleMm = IMPORT_UNIT_TO_MM[units];
  switch (kind) {
    case 'stl': {
      const mod = await import('./parsers/stlParser');
      return mod.parseStl(bytes, scaleMm);
    }
    case '3mf': {
      const mod = await import('./parsers/threeMfParser');
      return mod.parseThreeMf(bytes, unitsOverridden ? scaleMm : undefined);
    }
    case 'obj': {
      const mod = await import('./parsers/objParser');
      return mod.parseObjMesh(bytes, scaleMm);
    }
    case 'ply': {
      const mod = await import('./parsers/plyParser');
      return mod.parsePlyMesh(bytes, scaleMm);
    }
    case 'gltf':
    case 'glb': {
      const mod = await import('./parsers/gltfParser');
      return mod.parseGltfMesh(bytes, scaleMm);
    }
  }
}

async function importKernelSolidFormat(
  runtime: AppRuntime,
  kind: 'step' | 'iges',
  fileName: string,
  bytes: Uint8Array,
  units: ImportUnit,
  unitsOverridden: boolean,
): Promise<number> {
  const handle = runtime.model.kernelHandle;
  await handle.init();
  if (handle.getStatus() !== 'ready') {
    throw new Error(handle.getErrorMessage() ?? 'Model kernel is not ready.');
  }
  const unitScale = unitsOverridden ? IMPORT_UNIT_TO_MM[units] : undefined;
  const result =
    kind === 'step'
      ? await handle.kernel.importStep({ bytes, fileName, unitScale }, { lane: 'job' })
      : await handle.kernel.importIges({ bytes, fileName, unitScale }, { lane: 'job' });
  if (result.shapes.length === 0) {
    throw new Error(`The ${kind.toUpperCase()} file did not contain a solid.`);
  }
  for (const shape of result.shapes) {
    const tess = await handle.kernel.tessellate({ handleId: shape.handleId, quality: 'standard' });
    addImportedSolidBody(
      runtime,
      kind,
      fileName,
      meshFromTessellation(tess.mesh.positionsMm, tess.mesh.indices),
      bytes,
      shape.handleId,
      tess.mesh,
    );
  }
  return result.shapes.length;
}

async function frameImportedViewport(runtime: AppRuntime): Promise<void> {
  const doc = runtime.store.getDocument();
  if (doc.activeSketchId !== null) {
    runtime.store.applyTransient(setActiveSketchCommand(null));
  }
  if (runtime.modeView.getSnapshot().mode !== 'part') {
    runtime.modeView.setMode('part');
  }
  const cam = runtime.store.getCamera();
  const dx = Math.abs(cam.position.x - cam.target.x);
  const dy = Math.abs(cam.position.y - cam.target.y);
  if (dx < 1e-3 && dy < 1e-3) {
    const { defaultIsoCamera } = await import('../../../../features/view-cube/src/index');
    runtime.store.setCamera(defaultIsoCamera(cam));
  }
  const [{ applyFitAll }, { toWorldSolids }, { getMeshRegistryRevision }] = await Promise.all([
    import('../../sketchViewCubeHandlers'),
    import('../../model/partSketchInput'),
    import('../../meshMode/meshRegistry'),
  ]);
  const worldSolids = toWorldSolids(
    runtime.store.getDocument(),
    runtime.model.rebuild.getMeshes(),
    false,
    getImportedBodies(),
    getMeshRegistryRevision(),
  );
  applyFitAll(runtime, worldSolids);
}

/** Imports any supported 3D mesh or OCCT solid file using lazy per-format decoders. */
export async function import3dModelBytes(
  runtime: AppRuntime,
  fileName: string,
  bytes: Uint8Array,
  showToast: ShowToast,
  options?: Import3dOptions,
): Promise<void> {
  assertInputSize(bytes, 'file');
  const info = inspectImport3dHeader(fileName, bytes);
  const units = options?.units ?? 'mm';
  const unitsOverridden = options?.unitsOverridden === true;
  if (info.kind === 'step' || info.kind === 'iges') {
    await importKernelSolidFormat(runtime, info.kind, fileName, bytes, units, unitsOverridden);
  } else {
    const mesh = await parseMeshFormatLazy(info.kind, bytes, units, unitsOverridden);
    const weldTol = mesh.triangleCount <= 25_000 ? 1e-4 : 0;
    const [{ polygonMeshFromTessellation }, { createAndCommitMeshBody }] = await Promise.all([
      import('@3da/mesh'),
      import('../../meshMode/meshSessionHelpers'),
    ]);
    const poly = polygonMeshFromTessellation(mesh.positionsMm, mesh.indices, weldTol);
    const label = bodyNameFromFile(fileName, runtime.store.getDocument());
    createAndCommitMeshBody(runtime, label, poly, 'import');
  }
  if (options?.frameCamera) {
    await frameImportedViewport(runtime);
  }
  showToast(`Imported ${fileName}`);
}
