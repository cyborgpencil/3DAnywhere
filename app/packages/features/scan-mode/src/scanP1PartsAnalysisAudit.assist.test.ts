import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC_DIR = dirname(fileURLToPath(import.meta.url));
const UI_DIR = join(SRC_DIR, 'ui');
const APP_SRC_DIR = resolve(SRC_DIR, '../../../app/src');
const REPO_ROOT = resolve(SRC_DIR, '../../../../..');

function readText(absPath: string): string {
  return readFileSync(absPath, 'utf8');
}

type Tri = readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
];

function buildUnweldedHollowCollar(outerR = 15, innerR = 8, height = 20, segs = 32) {
  const tris: Tri[] = [];
  const pushQuad = (
    a: readonly [number, number, number],
    b: readonly [number, number, number],
    c: readonly [number, number, number],
    d: readonly [number, number, number],
  ) => {
    tris.push([a, b, c], [a, c, d]);
  };
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const ox0 = Math.cos(a0) * outerR;
    const oy0 = Math.sin(a0) * outerR;
    const ox1 = Math.cos(a1) * outerR;
    const oy1 = Math.sin(a1) * outerR;
    const ix0 = Math.cos(a0) * innerR;
    const iy0 = Math.sin(a0) * innerR;
    const ix1 = Math.cos(a1) * innerR;
    const iy1 = Math.sin(a1) * innerR;
    pushQuad([ox0, oy0, 0], [ox1, oy1, 0], [ox1, oy1, height], [ox0, oy0, height]);
    pushQuad([ix1, iy1, 0], [ix0, iy0, 0], [ix0, iy0, height], [ix1, iy1, height]);
    pushQuad([ox0, oy0, height], [ox1, oy1, height], [ix1, iy1, height], [ix0, iy0, height]);
    pushQuad([ix0, iy0, 0], [ix1, iy1, 0], [ox1, oy1, 0], [ox0, oy0, 0]);
  }
  const positions = new Float32Array(tris.length * 9);
  const indices = new Uint32Array(tris.length * 3);
  tris.forEach((tri, t) => {
    for (let k = 0; k < 3; k += 1) {
      const v = t * 3 + k;
      const pt = tri[k];
      if (!pt) continue;
      positions[v * 3] = pt[0];
      positions[v * 3 + 1] = pt[1];
      positions[v * 3 + 2] = pt[2];
      indices[v] = v;
    }
  });
  return { positions, indices, triCount: tris.length };
}

function weldTopology(positions: Float32Array, indices: Uint32Array) {
  const map = new Map<string, number>();
  const remap = new Uint32Array(Math.floor(positions.length / 3));
  const wPos: number[] = [];
  for (let i = 0; i < remap.length; i += 1) {
    const x = positions[i * 3] ?? 0;
    const y = positions[i * 3 + 1] ?? 0;
    const z = positions[i * 3 + 2] ?? 0;
    const key = `${String(Math.round(x * 1e4))}:${String(Math.round(y * 1e4))}:${String(Math.round(z * 1e4))}`;
    const hit = map.get(key);
    if (hit !== undefined) {
      remap[i] = hit;
    } else {
      const id = wPos.length / 3;
      wPos.push(x, y, z);
      map.set(key, id);
      remap[i] = id;
    }
  }
  const edgeCounts = new Map<string, number>();
  const addEdge = (u: number, v: number) => {
    const k = u < v ? `${String(u)}:${String(v)}` : `${String(v)}:${String(u)}`;
    edgeCounts.set(k, (edgeCounts.get(k) ?? 0) + 1);
  };
  let signedVol = 0;
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = remap[indices[i] ?? 0] ?? 0;
    const b = remap[indices[i + 1] ?? 0] ?? 0;
    const c = remap[indices[i + 2] ?? 0] ?? 0;
    if (a === b || b === c || a === c) continue;
    addEdge(a, b);
    addEdge(b, c);
    addEdge(c, a);
    const ax = wPos[a * 3] ?? 0;
    const ay = wPos[a * 3 + 1] ?? 0;
    const az = wPos[a * 3 + 2] ?? 0;
    const bx = wPos[b * 3] ?? 0;
    const by = wPos[b * 3 + 1] ?? 0;
    const bz = wPos[b * 3 + 2] ?? 0;
    const cx = wPos[c * 3] ?? 0;
    const cy = wPos[c * 3 + 1] ?? 0;
    const cz = wPos[c * 3 + 2] ?? 0;
    signedVol +=
      (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  let boundary = 0;
  let nonManifold = 0;
  for (const count of edgeCounts.values()) {
    if (count === 1) boundary += 1;
    else if (count > 2) nonManifold += 1;
  }
  return {
    weldedVertexCount: Math.floor(wPos.length / 3),
    boundary,
    nonManifold,
    signedVol,
  };
}

function rayIntersectsTriZ(
  rx: number,
  ry: number,
  rz: number,
  dz: 1 | -1,
  pos: Float32Array,
  idx: Uint32Array,
  triIndex: number,
): boolean {
  const i0 = idx[triIndex * 3] ?? 0;
  const i1 = idx[triIndex * 3 + 1] ?? 0;
  const i2 = idx[triIndex * 3 + 2] ?? 0;
  const v0x = pos[i0 * 3] ?? 0;
  const v0y = pos[i0 * 3 + 1] ?? 0;
  const v0z = pos[i0 * 3 + 2] ?? 0;
  const e1x = (pos[i1 * 3] ?? 0) - v0x;
  const e1y = (pos[i1 * 3 + 1] ?? 0) - v0y;
  const e1z = (pos[i1 * 3 + 2] ?? 0) - v0z;
  const e2x = (pos[i2 * 3] ?? 0) - v0x;
  const e2y = (pos[i2 * 3 + 1] ?? 0) - v0y;
  const e2z = (pos[i2 * 3 + 2] ?? 0) - v0z;
  // Moller-Trumbore specialized for ray dir = (0, 0, dz)
  const px = -dz * e2y;
  const py = dz * e2x;
  const det = e1x * px + e1y * py;
  if (Math.abs(det) < 1e-9) return false;
  const invDet = 1 / det;
  const tx = rx - v0x;
  const ty = ry - v0y;
  const tz = rz - v0z;
  const u = (tx * px + ty * py) * invDet;
  if (u < -1e-7 || u > 1 + 1e-7) return false;
  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;
  const v = dz * qz * invDet;
  if (v < -1e-7 || u + v > 1 + 1e-7) return false;
  const t = (e2x * qx + e2y * qy + e2z * qz) * invDet;
  return t > 1e-6;
}

describe('Scan Mode P1 Parts Carry-Over & Analysis Sibling Audits', () => {
  it('enforces zero raw numeric inputs across draft-buffered and P1 scan UI panels', () => {
    const strictPanels = new Set([
      'ScanAlignPanel.tsx',
      'ScanAnalysisPanel.tsx',
      'ScanAnalysisQualitySection.tsx',
      'ScanHybridBooleanPanel.tsx',
      'ScanLayersPanel.tsx',
      'ScanMeshOpsPanel.tsx',
      'ScanPrimitivesPanel.tsx',
      'ScanRegisterPanel.tsx',
      'ScanSketchFitPanel.tsx',
      'ScanSlicePanel.tsx',
      'ScanSolidsCarrySections.tsx',
      'ScanSolidsJoinSections.tsx',
      'ScanSolidsPanel.tsx',
      'ScanSolidsReliefSection.tsx',
      'ScanSolidsSections.tsx',
      'ScanSurfacePanel.tsx',
      'ScanValidateExportPanel.tsx',
    ]);
    const uiFiles = readdirSync(UI_DIR).filter((f) => f.endsWith('.tsx') && strictPanels.has(f));
    expect(uiFiles.length).toBeGreaterThanOrEqual(14);
    const violations = uiFiles.filter((file) =>
      /type=["']number["']/.test(readText(join(UI_DIR, file))),
    );
    expect(violations).toEqual([]);
  });

  it('keeps session preview-overlay allowlist guarding existing overlay owners', () => {
    const sessionText = readText(join(SRC_DIR, 'useScanModeSession.tsx'));
    expect(sessionText).toContain('bridgeRef.current.setPreviewOverlay(null)');
    for (const tool of ['select', 'clean', 'repair', 'analyze', 'mesh-ops']) {
      expect(sessionText, `expected overlay guard for '${tool}'`).toContain(
        `s.activeTool !== '${tool}'`,
      );
    }
  });

  it('keeps native Parts tool handoff entry points present in the app controller', () => {
    const controllerText = readText(join(APP_SRC_DIR, 'cam/useCamAndMaterialsController.ts'));
    expect(controllerText).toContain('function createOpenPartsToolHandler(');
    expect(controllerText).toContain("ws.solidTools.openTool('loft')");
    expect(controllerText).toContain('ws.modelUi.booleanSession.openBoolean()');
    expect(controllerText).toContain('ws.solidTools.openTool(');
  });

  it('enforces fail-fast viewport projector hooks and handle attributes on overlays', () => {
    const solidsText = readText(join(APP_SRC_DIR, 'scanMode/ScanSolidsOverlay.tsx'));
    const analysisText = readText(join(APP_SRC_DIR, 'scanMode/ScanAnalysisOverlay.tsx'));
    expect(solidsText).toContain('useViewportProjector(');
    expect(analysisText).toContain('useViewportProjector(');
    expect(analysisText).toContain('data-gizmo-handle="true"');
    expect(analysisText).toContain('scan-gizmo-handle');
  });

  it('keeps AGENTS.md under 24,000 bytes and scan-mode index.ts within 500 lines', () => {
    const agentsBytes = Buffer.byteLength(readText(join(REPO_ROOT, 'AGENTS.md')), 'utf8');
    expect(agentsBytes).toBeLessThan(24_000);
    const indexLines = readText(join(SRC_DIR, 'index.ts')).split(/\r?\n/).length;
    expect(indexLines).toBeLessThanOrEqual(500);
  });

  it('verifies open-bore hollow collar topology and unwelded STL vertex-count mismatch', () => {
    const collar = buildUnweldedHollowCollar(15, 8, 20, 32);
    const unweldedVerts = Math.floor(collar.positions.length / 3);
    const topo = weldTopology(collar.positions, collar.indices);
    expect(collar.triCount).toBe(256);
    expect(unweldedVerts).toBe(768);
    expect(topo.weldedVertexCount).toBe(128);
    // Proves welded per-vertex color arrays cannot be sliced 1:1 onto unwelded STL meshes.
    expect(unweldedVerts).toBeGreaterThan(topo.weldedVertexCount);
    expect(topo.boundary).toBe(0);
    expect(topo.nonManifold).toBe(0);
    const expectedVol = Math.PI * (15 * 15 - 8 * 8) * 20;
    expect(Math.abs(topo.signedVol - expectedVol)).toBeLessThan(150);

    // Axial rays through the open bore from +Z (top-down) and -Z (underside) must all miss.
    let topHits = 0;
    let botHits = 0;
    const probePts: readonly (readonly [number, number])[] = [
      [0, 0],
      [2, 0],
      [-2, 0],
      [0, 2],
      [0, -2],
      [4, 0],
      [-4, 0],
      [0, 4],
      [0, -4],
      [3.5, 3.5],
    ];
    for (const [x, y] of probePts) {
      for (let t = 0; t < collar.triCount; t += 1) {
        if (rayIntersectsTriZ(x, y, 50, -1, collar.positions, collar.indices, t)) topHits += 1;
        if (rayIntersectsTriZ(x, y, -30, 1, collar.positions, collar.indices, t)) botHits += 1;
      }
    }
    expect(topHits).toBe(0);
    expect(botHits).toBe(0);
  });
});
