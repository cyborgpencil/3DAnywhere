import type { ScanTransform } from '@3da/core';
import type {
  QuadControlCage,
  QuadControlEdge,
  QuadControlFace,
  QuadControlVertex,
} from './scanQuadFreeform';
import { edgeKey } from './scanQuadFreeformMath';
import { evaluateSurfaceGridPoint, fitOrganicSurfacePatch } from './scanSurfaceFit';
import type { ScanFittedSurfaceResult, ScanSurfaceControlGrid } from './scanSurfaceTypes';
import type { ScanMeshData } from './scanTypes';

export type AutoSurfaceDensity = 'coarse' | 'medium' | 'fine';

export const AUTO_SURFACE_DENSITY_PRESETS: Record<
  AutoSurfaceDensity,
  {
    readonly label: string;
    readonly tessU: number;
    readonly tessV: number;
    readonly smoothness: number;
  }
> = {
  coarse: { label: 'Coarse', tessU: 6, tessV: 6, smoothness: 55 },
  medium: { label: 'Medium', tessU: 10, tessV: 10, smoothness: 35 },
  fine: { label: 'Fine', tessU: 14, tessV: 14, smoothness: 20 },
};

export type AutoSurfaceInput = {
  readonly mesh: ScanMeshData;
  readonly transform?: ScanTransform | undefined;
  readonly triangleIndices?: readonly number[] | undefined;
  readonly density: AutoSurfaceDensity;
  readonly targetTolMm?: number | undefined;
};

export type AutoSurfaceResult = {
  readonly fitted: ScanFittedSurfaceResult;
  readonly editableCage: QuadControlCage;
  readonly density: AutoSurfaceDensity;
  readonly gridU: number;
  readonly gridV: number;
  readonly patchCount: number;
  readonly quadCount: number;
  readonly triangleCount: number;
  readonly rmsMm: number;
  readonly p95Mm: number;
  readonly maxMm: number;
  readonly withinTolPct: number;
};

/** Converts a fitted surface control grid into an editable QuadControlCage (non-capping). */
export function quadCageFromSurfaceGrid(
  grid: ScanSurfaceControlGrid,
  cageU = 4,
  cageV = 4,
): QuadControlCage {
  const nu = Math.max(2, Math.min(8, Math.round(cageU)));
  const nv = Math.max(2, Math.min(8, Math.round(cageV)));
  const vertices: QuadControlVertex[] = [];
  for (let i = 0; i < nu; i += 1) {
    const u = i / (nu - 1);
    for (let j = 0; j < nv; j += 1) {
      const v = j / (nv - 1);
      vertices.push({
        id: `auto-v${String(i)}-${String(j)}`,
        position: evaluateSurfaceGridPoint(grid, u, v),
      });
    }
  }
  const faces: QuadControlFace[] = [];
  const edgeSeen = new Set<string>();
  const edges: QuadControlEdge[] = [];
  for (let i = 0; i < nu - 1; i += 1) {
    for (let j = 0; j < nv - 1; j += 1) {
      const a = i * nv + j;
      const b = (i + 1) * nv + j;
      const c = (i + 1) * nv + (j + 1);
      const d = i * nv + (j + 1);
      faces.push([a, b, c, d]);
      for (const [p, q] of [
        [a, b],
        [b, c],
        [c, d],
        [d, a],
      ] as const) {
        const k = edgeKey(p, q);
        if (edgeSeen.has(k)) continue;
        edgeSeen.add(k);
        edges.push({ a: Math.min(p, q), b: Math.max(p, q), crease: false });
      }
    }
  }
  return {
    vertices,
    edges,
    faces,
    symmetryAxis: 'none',
    symmetryPlaneOffsetMm: 0,
    subdivLevels: 2,
  };
}

/** Runs density-controlled automatic surfacing (F4.5) and returns an editable QuadControlCage. */
export function runAutoSurfaceFit(input: AutoSurfaceInput): AutoSurfaceResult {
  const preset = AUTO_SURFACE_DENSITY_PRESETS[input.density];
  const fitted = fitOrganicSurfacePatch({
    mesh: input.mesh,
    transform: input.transform,
    triangleIndices: input.triangleIndices,
    smoothness: preset.smoothness,
    autoFit: true,
    targetTolMm: input.targetTolMm ?? 0.15,
    tessU: preset.tessU,
    tessV: preset.tessV,
  });
  const cageRes = input.density === 'coarse' ? 3 : input.density === 'medium' ? 4 : 5;
  const editableCage = quadCageFromSurfaceGrid(fitted.grid, cageRes, cageRes);
  const quadCount = (preset.tessU - 1) * (preset.tessV - 1);
  return {
    fitted,
    editableCage,
    density: input.density,
    gridU: preset.tessU,
    gridV: preset.tessV,
    patchCount: editableCage.faces.length,
    quadCount,
    triangleCount: fitted.triangleCount,
    rmsMm: fitted.rmsMm,
    p95Mm: fitted.p95Mm,
    maxMm: fitted.maxMm,
    withinTolPct: fitted.withinTolPct,
  };
}
