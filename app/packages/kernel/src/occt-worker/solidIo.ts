import { exportSTEP, importSTEP } from 'replicad';
import { KernelError } from '../api/types';
import type {
  ExportMeshRequest,
  ExportMeshResult,
  ExportStepRequest,
  ExportStepResult,
  ImportStepRequest,
  ImportStepResult,
  KernelHandleId,
  KernelMeshData,
  TessellateBatchRequest,
  TessellateBatchResult,
  TessellateRequest,
  TessellateResult,
  TessellationQuality,
} from '../protocol/types';
import { boxFromShape, requireShape, summarizeShape, type SolidSession } from './solidSession';
import { transformMovedShape } from './solidRebuildFeatures';
import { prepareWorkerMesh } from './meshPrep';
import type { Shape3D } from 'replicad';

export const QUALITY_DEFLECTION_MM: Record<TessellationQuality, number> = {
  preview: 0.5,
  standard: 0.15,
  fine: 0.05,
};

function deflectionMm(
  quality: TessellationQuality | undefined,
  linearDeflectionMm?: number,
): number {
  if (linearDeflectionMm !== undefined) {
    return linearDeflectionMm;
  }
  return QUALITY_DEFLECTION_MM[quality ?? 'standard'];
}

export function tessellateStoredShape(
  session: SolidSession,
  handleId: KernelHandleId,
  quality: TessellationQuality | undefined,
  linearDeflectionMm?: number,
): KernelMeshData {
  const shape = requireShape(session, handleId, 'for tessellation');
  const summary = session.summaries.get(handleId);
  const tolerance = deflectionMm(quality, linearDeflectionMm);
  const mesh = shape.mesh({ tolerance, angularTolerance: tolerance });
  const edges = shape.meshEdges({ tolerance, angularTolerance: tolerance });
  const triangleCount = Math.floor(mesh.triangles.length / 3);
  const faceById = new Map((summary?.faces ?? []).map((f) => [f.faceId, f]));
  const edgeById = new Map((summary?.edges ?? []).map((e) => [e.edgeId, e]));
  const maxGroupEnd = mesh.faceGroups.reduce((m, g) => Math.max(m, g.start + g.count), 0);
  const groupDiv = maxGroupEnd > triangleCount ? 3 : 1;
  const faceGroups = mesh.faceGroups.map((g) => {
    const info = faceById.get(g.faceId);
    return {
      start: Math.floor(g.start / groupDiv),
      count: Math.floor(g.count / groupDiv),
      faceId: g.faceId,
      ...(info?.role !== undefined ? { role: info.role } : {}),
      ...(info !== undefined ? { planar: info.planar } : {}),
      ...(info?.plane !== undefined ? { plane: info.plane } : {}),
    };
  });
  const prepared = prepareWorkerMesh({
    positionsMm: new Float32Array(mesh.vertices),
    normals: new Float32Array(mesh.normals),
    indices: new Uint32Array(mesh.triangles),
    faceGroups,
  });
  return {
    handleId,
    meshVersion: `${handleId}:${quality ?? 'standard'}:${String(tolerance)}`,
    positionsMm: prepared.positionsMm,
    normals: prepared.normals,
    indices: prepared.indices,
    triangleCount,
    boundingBoxMm: summary?.boundingBoxMm ?? boxFromShape(shape),
    faceGroups,
    vertexFaceIds: prepared.vertexFaceIds,
    edgePositionsMm: new Float32Array(edges.lines),
    edgeGroups: edges.edgeGroups.map((g) => {
      const info = edgeById.get(g.edgeId);
      const ref =
        info?.featureId !== undefined && info.roleA !== undefined && info.roleB !== undefined
          ? { featureId: info.featureId, roleA: info.roleA, roleB: info.roleB }
          : undefined;
      const tangentChainRefs = (info?.tangentChainIds ?? [])
        .map((id) => edgeById.get(id))
        .filter(
          (t): t is NonNullable<typeof t> & { featureId: string; roleA: string; roleB: string } =>
            t?.featureId !== undefined && t.roleA !== undefined && t.roleB !== undefined,
        )
        .map((t) => ({ featureId: t.featureId, roleA: t.roleA, roleB: t.roleB }));
      return {
        start: g.start,
        count: g.count,
        edgeId: g.edgeId,
        ...(ref !== undefined ? { ref } : {}),
        ...(tangentChainRefs.length > 0 ? { tangentChainRefs } : {}),
      };
    }),
  };
}

export function runTessellate(session: SolidSession, request: TessellateRequest): TessellateResult {
  return {
    mesh: tessellateStoredShape(
      session,
      request.handleId,
      request.quality,
      request.linearDeflectionMm,
    ),
  };
}

export function runTessellateBatch(
  session: SolidSession,
  request: TessellateBatchRequest,
): TessellateBatchResult {
  return {
    meshes: request.items.map((item) =>
      tessellateStoredShape(session, item.handleId, item.quality, item.linearDeflectionMm),
    ),
  };
}

export async function runImportStep(
  session: SolidSession,
  request: ImportStepRequest,
): Promise<ImportStepResult> {
  if (request.bytes.byteLength === 0) {
    throw new KernelError('invalid-input', 'The STEP file is empty.');
  }
  const copy = new Uint8Array(request.bytes);
  const blob = new Blob([copy]);
  let imported: Shape3D | Shape3D[];
  try {
    imported = (await importSTEP(blob)) as Shape3D | Shape3D[];
  } catch {
    throw new KernelError('invalid-input', 'Could not read STEP geometry.');
  }
  const rawShapes = Array.isArray(imported) ? imported : [imported];
  const scaleFactor = request.unitScale;
  const shapes = rawShapes.map((shape) =>
    scaleFactor !== undefined && scaleFactor > 0 && Math.abs(scaleFactor - 1) > 1e-6
      ? shape.scale(scaleFactor, [0, 0, 0])
      : shape,
  );
  const summaries = shapes.map((shape) => summarizeShape(session, shape, null));
  return { shapes: summaries };
}

export async function runExportStep(
  session: SolidSession,
  request: ExportStepRequest,
): Promise<ExportStepResult> {
  if (request.handleIds.length === 0) {
    throw new KernelError('invalid-input', 'At least one handle is required to export STEP.');
  }
  const tempShapes: Shape3D[] = [];
  try {
    const configs = request.handleIds.map((id) => {
      let shape = requireShape(session, id, 'for STEP export');
      const transforms = request.transformsByHandle?.[id];
      if (transforms && transforms.length > 0) {
        for (const t of transforms) {
          const { moved } = transformMovedShape(
            shape,
            boxFromShape(shape),
            t.deltaMm,
            t.rotationDeg,
            t.scale,
            undefined,
            t.pivotMm,
          );
          tempShapes.push(moved);
          shape = moved;
        }
      }
      return { shape, name: id };
    });
    const blob = exportSTEP(configs);
    const buffer = await blob.arrayBuffer();
    return { bytes: new Uint8Array(buffer) };
  } finally {
    for (const s of tempShapes) {
      s.delete();
    }
  }
}

function asciiStl(meshes: readonly KernelMeshData[]): { bytes: Uint8Array; triangleCount: number } {
  const lines: string[] = ['solid 3danywhere'];
  let triangleCount = 0;
  for (const mesh of meshes) {
    const p = mesh.positionsMm;
    const idx = mesh.indices;
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const ia = idx[t];
      const ib = idx[t + 1];
      const ic = idx[t + 2];
      if (ia === undefined || ib === undefined || ic === undefined) {
        continue;
      }
      const ax = p[ia * 3] ?? 0;
      const ay = p[ia * 3 + 1] ?? 0;
      const az = p[ia * 3 + 2] ?? 0;
      const bx = p[ib * 3] ?? 0;
      const by = p[ib * 3 + 1] ?? 0;
      const bz = p[ib * 3 + 2] ?? 0;
      const cx = p[ic * 3] ?? 0;
      const cy = p[ic * 3 + 1] ?? 0;
      const cz = p[ic * 3 + 2] ?? 0;
      const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
      const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      lines.push(
        `  facet normal ${String(nx)} ${String(ny)} ${String(nz)}`,
        '    outer loop',
        `      vertex ${String(ax)} ${String(ay)} ${String(az)}`,
        `      vertex ${String(bx)} ${String(by)} ${String(bz)}`,
        `      vertex ${String(cx)} ${String(cy)} ${String(cz)}`,
        '    endloop',
        '  endfacet',
      );
      triangleCount += 1;
    }
  }
  lines.push('endsolid 3danywhere');
  return { bytes: new TextEncoder().encode(lines.join('\n')), triangleCount };
}

export function runExportMesh(session: SolidSession, request: ExportMeshRequest): ExportMeshResult {
  if (request.handleIds.length === 0) {
    throw new KernelError('invalid-input', 'At least one handle is required to export a mesh.');
  }
  if (request.format !== 'stl') {
    throw new KernelError('invalid-input', 'Only STL mesh export is available in this step.');
  }
  const meshes = request.handleIds.map((id) =>
    tessellateStoredShape(session, id, request.quality ?? 'standard'),
  );
  const encoded = asciiStl(meshes);
  return { format: request.format, bytes: encoded.bytes, triangleCount: encoded.triangleCount };
}
