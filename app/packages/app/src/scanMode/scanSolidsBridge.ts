import type { polygonMeshFromTessellation, triangulate } from '@3da/mesh';
import type * as MeshHelpersMod from '../meshMode/meshSessionHelpers';
import type * as MeshBoolJobMod from '../../../features/mesh-mode/src/meshBooleanJob';
import type * as ScanHybridBoolMod from '../../../features/scan-mode/src/scanHybridBoolean';
import {
  addFeatureCommand,
  setNodeVisibilityCommand,
  upsertScanReFeatureCommand,
  type BodyNode,
  type BooleanFeature,
  type Command,
} from '@3da/core';
import type {
  HybridBooleanBodyRef,
  HybridBooleanExecutionRequest,
  HybridBooleanExecutionResult,
} from '../../../features/scan-mode/src/scanSolidTypes';
import { collectActiveSolidMovesForBody } from '../model/importedBodyTransforms';
import type { AppRuntime } from '../runtime';
import { getScanRecordForNode } from './scanRegistry';

let activeJobCancel: (() => void) | null = null;

export function cancelActiveHybridBooleanJob(): void {
  activeJobCancel?.();
  activeJobCancel = null;
}

function nextHybridResultName(op: string): string {
  const label = op === 'union' ? 'Union' : op === 'subtract' ? 'Subtract' : 'Intersect';
  return `Hybrid ${label} (Mesh)`;
}

function runNativeBrepBoolean(
  runtime: AppRuntime,
  req: HybridBooleanExecutionRequest,
  onProgress?: (pct: number) => void,
): HybridBooleanExecutionResult {
  const doc = runtime.store.getDocument();
  const comp = doc.nodes[doc.activeComponentId];
  const count =
    comp?.kind === 'component' ? comp.features.filter((f) => f.kind === 'boolean').length + 1 : 1;
  const featureId = runtime.nextId();
  const name = `Boolean ${String(count)}`;
  const feature: BooleanFeature = {
    id: featureId,
    name,
    suppressed: false,
    kind: 'boolean',
    operation: req.operation,
    targetBodyId: req.target.featureId ?? '',
    toolBodyIds: [req.tool.featureId ?? ''],
    keepTools: req.keepTools,
  };
  runtime.store.dispatchBatch(name, [
    addFeatureCommand(doc.activeComponentId, feature),
    upsertScanReFeatureCommand({
      id: runtime.nextId(),
      kind: 'scan-hybrid-boolean',
      name,
      scanId: featureId,
      suppressed: false,
      params: {
        resultKind: 'brep',
        resultFeatureId: featureId,
        operation: req.operation,
        targetId: req.target.id,
        toolId: req.tool.id,
        clearanceMm: 0,
      },
    }),
  ]);
  onProgress?.(100);
  return {
    resultKind: 'brep',
    resultFeatureId: featureId,
    message: `Created ${name} (parametric B-rep solid; STEP-ready)`,
  };
}

type LoadedHybridDeps = {
  readonly polygonMeshFromTessellation: typeof polygonMeshFromTessellation;
  readonly triangulate: typeof triangulate;
  readonly createAndCommitMeshBody: typeof MeshHelpersMod.createAndCommitMeshBody;
  readonly ensureMeshBooleanWorkerRegistered: typeof MeshHelpersMod.ensureMeshBooleanWorkerRegistered;
  readonly getBodyMeshPolygon: typeof MeshHelpersMod.getBodyMeshPolygon;
  readonly MESH_BOOLEAN_JOB_KIND: string;
  readonly createMeshBooleanRunner: typeof MeshBoolJobMod.createMeshBooleanRunner;
  readonly scanBool: typeof ScanHybridBoolMod;
};

async function loadHybridDeps(): Promise<LoadedHybridDeps> {
  const [mesh, meshHelpers, boolJob, scanBool] = await Promise.all([
    import('@3da/mesh'),
    import('../meshMode/meshSessionHelpers'),
    import('../../../features/mesh-mode/src/meshBooleanJob'),
    import('../../../features/scan-mode/src/scanHybridBoolean'),
  ]);
  return {
    polygonMeshFromTessellation: mesh.polygonMeshFromTessellation,
    triangulate: mesh.triangulate,
    createAndCommitMeshBody: meshHelpers.createAndCommitMeshBody,
    ensureMeshBooleanWorkerRegistered: meshHelpers.ensureMeshBooleanWorkerRegistered,
    getBodyMeshPolygon: meshHelpers.getBodyMeshPolygon,
    MESH_BOOLEAN_JOB_KIND: boolJob.MESH_BOOLEAN_JOB_KIND,
    createMeshBooleanRunner: boolJob.createMeshBooleanRunner,
    scanBool,
  };
}

function extractHybridOperand(
  runtime: AppRuntime,
  deps: LoadedHybridDeps,
  req: HybridBooleanExecutionRequest,
  ref: HybridBooleanBodyRef,
): { readonly positions: Float32Array; readonly indices: Uint32Array } {
  const doc = runtime.store.getDocument();
  if (ref.kind === 'brep') {
    const view = runtime.model.rebuild
      .getMeshes()
      .find((m) => m.featureId === ref.featureId || m.handleId === ref.featureId);
    if (!view) throw new Error(`Solid body "${ref.name}" has no tessellated geometry yet.`);
    const welded = deps.scanBool.weldTriangleMesh(view.mesh.positionsMm, view.mesh.indices);
    const moves = ref.bodyId ? collectActiveSolidMovesForBody(doc, ref.bodyId, view.handleId) : [];
    const moved =
      moves.length > 0
        ? deps.scanBool.applySolidMovesToPositions(welded.positions, moves)
        : welded.positions;
    return { positions: moved, indices: welded.indices };
  }
  if (ref.kind === 'mesh') {
    const node = ref.bodyId ? doc.nodes[ref.bodyId] : undefined;
    if (node?.kind !== 'body' || node.geometry !== 'mesh') {
      throw new Error(`Mesh body "${ref.name}" was not found.`);
    }
    const poly = deps.getBodyMeshPolygon(node);
    if (!poly) throw new Error(`Mesh data for "${ref.name}" is unavailable.`);
    const tri = deps.triangulate(poly);
    const welded = deps.scanBool.weldTriangleMesh(poly.positionsMm, tri.indices);
    const moves = collectActiveSolidMovesForBody(doc, node.id, node.id);
    const moved =
      moves.length > 0
        ? deps.scanBool.applySolidMovesToPositions(welded.positions, moves)
        : welded.positions;
    return { positions: moved, indices: welded.indices };
  }
  const scanNode = ref.scanId ? doc.nodes[ref.scanId] : undefined;
  if (scanNode?.kind !== 'scan') throw new Error(`Scan "${ref.name}" was not found.`);
  const rec = getScanRecordForNode(scanNode);
  if (!rec?.cloud.mesh) {
    throw new Error(
      `Scan "${ref.name}" has no surface mesh yet. Reconstruct or import an STL/OBJ/PLY mesh first.`,
    );
  }
  const worldPos = deps.scanBool.applyScanTransformToPositions(
    rec.cloud.mesh.positions,
    scanNode.transform,
    scanNode.scaleFactor ?? 1,
  );
  const diag = deps.scanBool.inspectTriangleMeshWatertight(worldPos, rec.cloud.mesh.indices);
  if (!diag.watertight) {
    if (!req.buildClosedCutter) {
      throw new Error(
        `Scan "${ref.name}" is open (${String(diag.boundaryEdgeCount)} boundary edges). Enable "Build closed cutter from open scan" before Boolean.`,
      );
    }
    const closed = deps.scanBool.buildClosedCutterFromOpenMesh(
      worldPos,
      rec.cloud.mesh.indices,
      req.cutterThicknessMm ?? 4,
      req.flipCutter ?? false,
    );
    return { positions: closed.positions, indices: closed.indices };
  }
  const welded = deps.scanBool.weldTriangleMesh(worldPos, rec.cloud.mesh.indices);
  return { positions: welded.positions, indices: welded.indices };
}

function commitHybridBooleanResult(
  runtime: AppRuntime,
  deps: LoadedHybridDeps,
  req: HybridBooleanExecutionRequest,
  out: {
    readonly positionsMm: Float32Array;
    readonly indices: Uint32Array;
    readonly triangleCount: number;
  },
): HybridBooleanExecutionResult {
  const resultPoly = deps.polygonMeshFromTessellation(out.positionsMm, out.indices);
  const resultName = nextHybridResultName(req.operation);
  const resultBodyId = deps.createAndCommitMeshBody(runtime, resultName, resultPoly, 'converted');
  const followCmds: Command[] = [];
  if (req.target.bodyId) {
    const tNode = runtime.store.getDocument().nodes[req.target.bodyId] as BodyNode | undefined;
    if (tNode) followCmds.push(setNodeVisibilityCommand(tNode.id, false));
  }
  if (!req.keepTools && req.tool.bodyId) {
    const toolNode = runtime.store.getDocument().nodes[req.tool.bodyId] as BodyNode | undefined;
    if (toolNode) followCmds.push(setNodeVisibilityCommand(toolNode.id, false));
  }
  followCmds.push(
    upsertScanReFeatureCommand({
      id: runtime.nextId(),
      kind: 'scan-hybrid-boolean',
      name: resultName,
      scanId: req.tool.scanId ?? req.target.scanId ?? resultBodyId,
      suppressed: false,
      params: {
        resultBodyId,
        resultKind: 'mesh',
        operation: req.operation,
        targetId: req.target.id,
        toolId: req.tool.id,
        clearanceMm: req.clearanceMm,
        triangleCount: out.triangleCount,
      },
    }),
  );
  runtime.store.dispatchBatch(`Record ${resultName}`, followCmds);
  const diag = deps.scanBool.inspectTriangleMeshWatertight(out.positionsMm, out.indices);
  const clearanceNote =
    req.operation === 'subtract' && req.clearanceMm > 0
      ? ` (+${String(req.clearanceMm)} mm clearance)`
      : '';
  return {
    resultKind: 'mesh',
    resultBodyId,
    triangleCount: out.triangleCount,
    watertight: diag.watertight,
    volumeMm3: Math.abs(diag.signedVolumeMm3),
    message: `Created ${resultName}${clearanceNote} — ${String(out.triangleCount)} tris (Mesh-only; export STL/3MF, not smooth STEP)`,
  };
}

/**
 * Dynamically executes a Hybrid Boolean (`F5.5`) across B-rep solids, mesh bodies, and scans
 * inside the `manifold-3d` compute worker without eagerly bundling `@3da/mesh` or `manifold-3d`.
 */
export async function executeHybridBooleanDynamic(
  runtime: AppRuntime,
  req: HybridBooleanExecutionRequest,
  onProgress?: (pct: number) => void,
): Promise<HybridBooleanExecutionResult> {
  if (
    req.target.kind === 'brep' &&
    req.tool.kind === 'brep' &&
    req.target.featureId &&
    req.tool.featureId &&
    (req.operation !== 'subtract' || req.clearanceMm <= 0)
  ) {
    return runNativeBrepBoolean(runtime, req, onProgress);
  }
  const deps = await loadHybridDeps();
  onProgress?.(10);
  const targetRaw = extractHybridOperand(runtime, deps, req, req.target);
  let toolRaw = extractHybridOperand(runtime, deps, req, req.tool);
  if (req.operation === 'subtract' && req.clearanceMm > 0) {
    const expanded = deps.scanBool.offsetWatertightMeshOutward(
      toolRaw.positions,
      toolRaw.indices,
      req.clearanceMm,
    );
    toolRaw = { positions: expanded.positions, indices: expanded.indices };
  }
  const targetPoly = deps.polygonMeshFromTessellation(targetRaw.positions, targetRaw.indices);
  const toolPoly = deps.polygonMeshFromTessellation(toolRaw.positions, toolRaw.indices);
  deps.ensureMeshBooleanWorkerRegistered(runtime, deps.MESH_BOOLEAN_JOB_KIND);
  const job = deps.createMeshBooleanRunner(runtime.compute).run(
    `hybrid-bool:${req.target.id}:${req.tool.id}:${req.operation}`,
    {
      op: req.operation,
      targetPositionsMm: targetPoly.positionsMm,
      targetFaceOffsets: targetPoly.faceOffsets,
      targetFaceIndices: targetPoly.faceIndices,
      toolPositionsMm: toolPoly.positionsMm,
      toolFaceOffsets: toolPoly.faceOffsets,
      toolFaceIndices: toolPoly.faceIndices,
    },
    (p) => {
      onProgress?.(p.total > 0 ? Math.round((p.done / p.total) * 100) : 50);
    },
  );
  activeJobCancel = () => {
    job.cancel();
  };
  try {
    return commitHybridBooleanResult(runtime, deps, req, await job.promise);
  } finally {
    activeJobCancel = null;
  }
}
