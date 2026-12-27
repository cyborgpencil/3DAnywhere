import type { Vec3Mm } from '@3da/core';
import type { ScanMeshData } from './scanTypes';
import type {
  ScanPartCheckSource,
  ScanPartValidationReport,
  ScanStepExportKind,
  ScanValidationChecklistSummary,
  ScanValidationIssue,
} from './scanValidationTypes';

export {
  buildHistoryParamEditCommand,
  collectLinkedReHistory,
  runSafeHistoryRebuild,
} from './scanHistoryUtils';

const WELD_GRID_MM = 1e-4;

type EdgeStats = {
  undirCount: number;
  dirFwd: number;
  dirRev: number;
  a: number;
  b: number;
  mx: number;
  my: number;
  mz: number;
};

type MeshTopologyResult = {
  triangleCount: number;
  shellCount: number;
  openBoundaryEdges: number;
  nonManifoldEdges: number;
  inconsistentEdges: number;
  signedVolumeMm3: number;
  openFocus: Vec3Mm | null;
  nonManifoldFocus: Vec3Mm | null;
  flippedFocus: Vec3Mm | null;
  centroid: Vec3Mm;
};

function countConnectedShells(vertexCount: number, usedTriVerts: readonly number[]): number {
  if (usedTriVerts.length < 3 || vertexCount === 0) return 0;
  const parent = new Int32Array(vertexCount);
  const used = new Uint8Array(vertexCount);
  for (let i = 0; i < vertexCount; i += 1) parent[i] = i;
  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r] ?? r;
    let c = x;
    while (parent[c] !== r) {
      const next = parent[c] ?? r;
      parent[c] = r;
      c = next;
    }
    return r;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };
  for (let t = 0; t + 2 < usedTriVerts.length; t += 3) {
    const a = usedTriVerts[t] ?? 0;
    const b = usedTriVerts[t + 1] ?? 0;
    const c = usedTriVerts[t + 2] ?? 0;
    used[a] = 1;
    used[b] = 1;
    used[c] = 1;
    union(a, b);
    union(b, c);
  }
  const roots = new Set<number>();
  for (let i = 0; i < vertexCount; i += 1) {
    if (used[i] === 1) roots.add(find(i));
  }
  return roots.size;
}

function weldPositions(pos: Float32Array): {
  readonly remap: Uint32Array;
  readonly coords: Float64Array;
  readonly centroid: Vec3Mm;
} {
  const vCount = Math.floor(pos.length / 3);
  const remap = new Uint32Array(vCount);
  const map = new Map<string, number>();
  const coordsList: number[] = [];
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (let i = 0; i < vCount; i += 1) {
    const x = pos[i * 3] ?? 0;
    const y = pos[i * 3 + 1] ?? 0;
    const z = pos[i * 3 + 2] ?? 0;
    sx += x;
    sy += y;
    sz += z;
    const key = `${String(Math.round(x / WELD_GRID_MM))},${String(Math.round(y / WELD_GRID_MM))},${String(Math.round(z / WELD_GRID_MM))}`;
    const existing = map.get(key);
    if (existing !== undefined) {
      remap[i] = existing;
    } else {
      const next = coordsList.length / 3;
      map.set(key, next);
      coordsList.push(x, y, z);
      remap[i] = next;
    }
  }
  const denom = Math.max(1, vCount);
  return {
    remap,
    coords: Float64Array.from(coordsList),
    centroid: { x: sx / denom, y: sy / denom, z: sz / denom },
  };
}

function addEdge(edges: Map<string, EdgeStats>, coords: Float64Array, u: number, v: number): void {
  if (u === v) return;
  const a = u < v ? u : v;
  const b = u < v ? v : u;
  const key = `${String(a)}:${String(b)}`;
  let st = edges.get(key);
  if (!st) {
    st = {
      undirCount: 0,
      dirFwd: 0,
      dirRev: 0,
      a,
      b,
      mx: ((coords[a * 3] ?? 0) + (coords[b * 3] ?? 0)) * 0.5,
      my: ((coords[a * 3 + 1] ?? 0) + (coords[b * 3 + 1] ?? 0)) * 0.5,
      mz: ((coords[a * 3 + 2] ?? 0) + (coords[b * 3 + 2] ?? 0)) * 0.5,
    };
    edges.set(key, st);
  }
  st.undirCount += 1;
  if (u < v) st.dirFwd += 1;
  else st.dirRev += 1;
}

function summarizeEdgeStats(
  edges: Map<string, EdgeStats>,
  triangleCount: number,
  shellCount: number,
  signedVolumeMm3: number,
  centroid: Vec3Mm,
): MeshTopologyResult {
  let openCount = 0;
  let nonManifoldCount = 0;
  let inconsistentCount = 0;
  let ox = 0;
  let oy = 0;
  let oz = 0;
  let nx = 0;
  let ny = 0;
  let nz = 0;
  let fx = 0;
  let fy = 0;
  let fz = 0;
  for (const st of edges.values()) {
    if (st.undirCount === 1) {
      openCount += 1;
      ox += st.mx;
      oy += st.my;
      oz += st.mz;
    } else if (st.undirCount > 2) {
      nonManifoldCount += 1;
      nx += st.mx;
      ny += st.my;
      nz += st.mz;
    } else if (st.dirFwd !== 1 || st.dirRev !== 1) {
      inconsistentCount += 1;
      fx += st.mx;
      fy += st.my;
      fz += st.mz;
    }
  }
  return {
    triangleCount,
    shellCount,
    openBoundaryEdges: openCount,
    nonManifoldEdges: nonManifoldCount,
    inconsistentEdges: inconsistentCount,
    signedVolumeMm3,
    openFocus: openCount > 0 ? { x: ox / openCount, y: oy / openCount, z: oz / openCount } : null,
    nonManifoldFocus:
      nonManifoldCount > 0
        ? { x: nx / nonManifoldCount, y: ny / nonManifoldCount, z: nz / nonManifoldCount }
        : null,
    flippedFocus:
      inconsistentCount > 0
        ? { x: fx / inconsistentCount, y: fy / inconsistentCount, z: fz / inconsistentCount }
        : signedVolumeMm3 < -1e-6
          ? centroid
          : null,
    centroid,
  };
}

function inspectTopology(mesh: ScanMeshData): MeshTopologyResult {
  const { remap, coords, centroid } = weldPositions(mesh.positions);
  const edges = new Map<string, EdgeStats>();
  const triCount = Math.floor(mesh.indices.length / 3);
  let validTris = 0;
  let signedVol6 = 0;
  const usedTriVerts: number[] = [];
  for (let t = 0; t < triCount; t += 1) {
    const i0 = remap[mesh.indices[t * 3] ?? 0] ?? 0;
    const i1 = remap[mesh.indices[t * 3 + 1] ?? 0] ?? 0;
    const i2 = remap[mesh.indices[t * 3 + 2] ?? 0] ?? 0;
    if (i0 === i1 || i1 === i2 || i2 === i0) continue;
    validTris += 1;
    usedTriVerts.push(i0, i1, i2);
    addEdge(edges, coords, i0, i1);
    addEdge(edges, coords, i1, i2);
    addEdge(edges, coords, i2, i0);
    const ax = coords[i0 * 3] ?? 0;
    const ay = coords[i0 * 3 + 1] ?? 0;
    const az = coords[i0 * 3 + 2] ?? 0;
    const bx = coords[i1 * 3] ?? 0;
    const by = coords[i1 * 3 + 1] ?? 0;
    const bz = coords[i1 * 3 + 2] ?? 0;
    const cx = coords[i2 * 3] ?? 0;
    const cy = coords[i2 * 3 + 1] ?? 0;
    const cz = coords[i2 * 3 + 2] ?? 0;
    signedVol6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  const shells = countConnectedShells(coords.length / 3, usedTriVerts);
  return summarizeEdgeStats(edges, validTris, shells, signedVol6 / 6, centroid);
}

function buildBodyIssues(
  src: ScanPartCheckSource,
  topo: MeshTopologyResult,
): readonly ScanValidationIssue[] {
  const issues: ScanValidationIssue[] = [];
  if (topo.openBoundaryEdges > 0) {
    issues.push({
      id: `${src.id}:open`,
      bodyId: src.id,
      bodyName: src.name,
      kind: 'open-boundary',
      severity: 'error',
      message: `${src.name}: ${String(topo.openBoundaryEdges)} open boundary edge(s).`,
      count: topo.openBoundaryEdges,
      focusPointMm: topo.openFocus,
    });
  }
  if (topo.nonManifoldEdges > 0) {
    issues.push({
      id: `${src.id}:non-manifold`,
      bodyId: src.id,
      bodyName: src.name,
      kind: 'non-manifold',
      severity: 'error',
      message: `${src.name}: ${String(topo.nonManifoldEdges)} non-manifold edge(s).`,
      count: topo.nonManifoldEdges,
      focusPointMm: topo.nonManifoldFocus,
    });
  }
  const invertedVol = topo.openBoundaryEdges === 0 && topo.signedVolumeMm3 < -1e-6;
  if (topo.inconsistentEdges > 0 || invertedVol) {
    issues.push({
      id: `${src.id}:orientation`,
      bodyId: src.id,
      bodyName: src.name,
      kind: 'flipped-normal',
      severity: 'error',
      message: invertedVol
        ? `${src.name}: inverted winding (negative volume).`
        : `${src.name}: ${String(topo.inconsistentEdges)} inconsistently oriented edge(s).`,
      count: Math.max(1, topo.inconsistentEdges),
      focusPointMm: topo.flippedFocus,
    });
  }
  if (src.kind === 'mesh-body' || src.kind === 'imported-mesh') {
    issues.push({
      id: `${src.id}:mesh-only`,
      bodyId: src.id,
      bodyName: src.name,
      kind: 'mesh-only',
      severity: 'warning',
      message: `${src.name}: mesh-only body (export STL/3MF, not smooth CAD STEP).`,
      count: 1,
      focusPointMm: topo.centroid,
    });
  }
  return issues;
}

function classifyStepExport(sources: readonly ScanPartCheckSource[]): {
  readonly kind: ScanStepExportKind;
  readonly message: string;
  readonly names: string[];
} {
  const brepCount = sources.filter((s) => s.kind === 'brep').length;
  const meshNames = sources
    .filter((s) => s.kind === 'mesh-body' || s.kind === 'imported-mesh')
    .map((s) => s.name);
  if (brepCount === 0 && meshNames.length === 0) {
    return { kind: 'empty', message: 'No finished part bodies to export.', names: [] };
  }
  if (brepCount === 0) {
    return {
      kind: 'mesh-only',
      message: 'Mesh-only part cannot export as smooth CAD STEP. Export STL or 3MF instead.',
      names: meshNames,
    };
  }
  if (meshNames.length > 0) {
    return {
      kind: 'mixed',
      message: `STEP exports smooth B-rep solids only (omits mesh-only: ${meshNames.slice(0, 2).join(', ')}).`,
      names: meshNames,
    };
  }
  return {
    kind: 'brep',
    message: 'Smooth B-rep solid(s) ready for STEP, STL, and 3MF export.',
    names: [],
  };
}

/** Validates finished part bodies for watertightness, manifoldness, winding, body count, and STEP suitability (F6.3, F6.4). */
export function validateFinishedPartBodies(
  sources: readonly ScanPartCheckSource[],
  expectedBodyCount = Math.max(1, sources.length),
): ScanValidationChecklistSummary {
  const reports: ScanPartValidationReport[] = [];
  const allIssues: ScanValidationIssue[] = [];
  let totalShellCount = 0;
  for (const src of sources) {
    const topo = inspectTopology(src.mesh);
    totalShellCount += topo.shellCount;
    const issues = buildBodyIssues(src, topo);
    const closed = topo.triangleCount > 0 && topo.openBoundaryEdges === 0;
    const manifold = topo.nonManifoldEdges === 0;
    const consistentlyOriented =
      topo.inconsistentEdges === 0 && !(closed && topo.signedVolumeMm3 < -1e-6);
    reports.push({
      bodyId: src.id,
      bodyName: src.name,
      kind: src.kind,
      triangleCount: topo.triangleCount,
      openBoundaryEdges: topo.openBoundaryEdges,
      nonManifoldEdges: topo.nonManifoldEdges,
      inconsistentEdges: topo.inconsistentEdges,
      signedVolumeMm3: topo.signedVolumeMm3,
      closed,
      manifold,
      consistentlyOriented,
      issues,
    });
    allIssues.push(...issues);
  }
  const bodyCountOk = totalShellCount === expectedBodyCount;
  if (!bodyCountOk) {
    allIssues.push({
      id: 'summary:body-count',
      bodyId: '',
      bodyName: 'Project',
      kind: 'body-count',
      severity: 'warning',
      message: `Shell/body count ${String(totalShellCount)} does not match expected ${String(expectedBodyCount)}.`,
      count: Math.abs(totalShellCount - expectedBodyCount),
      focusPointMm: reports[0]?.issues[0]?.focusPointMm ?? null,
    });
  }
  const closed = reports.length > 0 && reports.every((r) => r.closed);
  const manifold = reports.length > 0 && reports.every((r) => r.manifold);
  const consistentlyOriented = reports.length > 0 && reports.every((r) => r.consistentlyOriented);
  const stepInfo = classifyStepExport(sources);
  return {
    bodyCount: totalShellCount,
    expectedBodyCount,
    bodyCountOk,
    closed,
    manifold,
    consistentlyOriented,
    allReadyForPrint: closed && manifold && consistentlyOriented && bodyCountOk,
    stepExportKind: stepInfo.kind,
    stepMessage: stepInfo.message,
    meshOnlyBodyNames: stepInfo.names,
    reports,
    issues: allIssues,
  };
}
