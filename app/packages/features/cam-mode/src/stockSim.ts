import type { CamStockBox, CamStockMesh, CamTool, CamToolpathSegment } from '@3da/core';
import type { IndexedMeshData } from './camDefaults';
import { buildDropTriangles, dropCutterZAt } from './dropCutter';

export type StockSimulationInput = {
  readonly stock: CamStockBox;
  readonly meshes: readonly IndexedMeshData[];
  readonly tool: CamTool;
  readonly segments: readonly CamToolpathSegment[];
  readonly progress01: number;
  readonly gridSize?: number | undefined;
};

export type StockSimulationResult = {
  readonly stockMesh: CamStockMesh;
  readonly removedPct: number;
  readonly rapidCollisions: number;
  readonly gouges: number;
  readonly stepsSimulated: number;
};

function toolZOffsetAtDist(d: number, tool: CamTool): number {
  if (tool.kind === 'flat' || tool.kind === 'drill') return 0;
  const r = Math.max(0.05, tool.diameterMm / 2);
  if (tool.kind === 'ball') return r - Math.sqrt(Math.max(0, r * r - d * d));
  const halfAngle = ((tool.tipAngleDeg ?? 60) * Math.PI) / 360;
  return d / Math.max(0.1, Math.tan(halfAngle));
}

function carvePoint(
  grid: Float32Array,
  nx: number,
  ny: number,
  stock: CamStockBox,
  dx: number,
  dy: number,
  px: number,
  py: number,
  pz: number,
  tool: CamTool,
): void {
  const r = Math.max(0.2, tool.diameterMm / 2);
  const ix0 = Math.max(0, Math.floor((px - r - stock.min.x) / dx));
  const ix1 = Math.min(nx - 1, Math.ceil((px + r - stock.min.x) / dx));
  const iy0 = Math.max(0, Math.floor((py - r - stock.min.y) / dy));
  const iy1 = Math.min(ny - 1, Math.ceil((py + r - stock.min.y) / dy));
  for (let iy = iy0; iy <= iy1; iy += 1) {
    const cy = stock.min.y + iy * dy;
    for (let ix = ix0; ix <= ix1; ix += 1) {
      const cx = stock.min.x + ix * dx;
      const d = Math.hypot(cx - px, cy - py);
      if (d > r) continue;
      const cutZ = Math.max(stock.min.z, pz + toolZOffsetAtDist(d, tool));
      const idx = iy * nx + ix;
      if (cutZ < (grid[idx] ?? stock.max.z)) grid[idx] = cutZ;
    }
  }
}

function buildHeightfieldMesh(
  grid: Float32Array,
  nx: number,
  ny: number,
  stock: CamStockBox,
  dx: number,
  dy: number,
): CamStockMesh {
  const pos = new Float32Array(nx * ny * 3);
  for (let iy = 0; iy < ny; iy += 1) {
    for (let ix = 0; ix < nx; ix += 1) {
      const i = iy * nx + ix;
      pos[i * 3] = stock.min.x + ix * dx;
      pos[i * 3 + 1] = stock.min.y + iy * dy;
      pos[i * 3 + 2] = grid[i] ?? stock.max.z;
    }
  }
  const indices = new Uint32Array((nx - 1) * (ny - 1) * 6);
  let k = 0;
  for (let iy = 0; iy < ny - 1; iy += 1) {
    for (let ix = 0; ix < nx - 1; ix += 1) {
      const a = iy * nx + ix;
      const b = a + 1;
      const c = a + nx;
      const d = c + 1;
      indices[k] = a;
      indices[k + 1] = b;
      indices[k + 2] = d;
      indices[k + 3] = a;
      indices[k + 4] = d;
      indices[k + 5] = c;
      k += 6;
    }
  }
  return { positions: pos, indices };
}

function computePartEnvelope(
  meshes: readonly IndexedMeshData[],
  stock: CamStockBox,
  tool: CamTool,
  nx: number,
  ny: number,
  dx: number,
  dy: number,
): Float32Array {
  const env = new Float32Array(nx * ny).fill(stock.min.z);
  if (meshes.length === 0) return env;
  const tris = buildDropTriangles(meshes);
  for (let iy = 0; iy < ny; iy += 1) {
    const y = stock.min.y + iy * dy;
    for (let ix = 0; ix < nx; ix += 1) {
      env[iy * nx + ix] = dropCutterZAt(stock.min.x + ix * dx, y, tool, tris, stock.min.z, 0);
    }
  }
  return env;
}

/** Runs 3D Z-map heightfield stock removal, gouge & rapid collision detection, and surface meshing. */
export function simulateStockRemoval(input: StockSimulationInput): StockSimulationResult {
  const nx = Math.max(16, input.gridSize ?? 48);
  const ny = nx;
  const { stock, tool } = input;
  const dx = Math.max(0.05, (stock.max.x - stock.min.x) / (nx - 1));
  const dy = Math.max(0.05, (stock.max.y - stock.min.y) / (ny - 1));
  const grid = new Float32Array(nx * ny).fill(stock.max.z);
  const env = computePartEnvelope(input.meshes, stock, tool, nx, ny, dx, dy);
  const p01 = Math.max(0, Math.min(1, input.progress01));
  const limit = Math.min(input.segments.length, Math.round(input.segments.length * p01));
  let rapidCollisions = 0;
  let gouges = 0;

  for (let s = 0; s < limit; s += 1) {
    const seg = input.segments[s];
    if (!seg) continue;
    const dist = Math.hypot(
      seg.end.x - seg.start.x,
      seg.end.y - seg.start.y,
      seg.end.z - seg.start.z,
    );
    const steps = Math.max(1, Math.ceil(dist / Math.max(0.5, tool.diameterMm * 0.4)));
    for (let t = 0; t <= steps; t += 1) {
      const u = t / steps;
      const px = seg.start.x + u * (seg.end.x - seg.start.x);
      const py = seg.start.y + u * (seg.end.y - seg.start.y);
      const pz = seg.start.z + u * (seg.end.z - seg.start.z);
      const ix = Math.max(0, Math.min(nx - 1, Math.round((px - stock.min.x) / dx)));
      const iy = Math.max(0, Math.min(ny - 1, Math.round((py - stock.min.y) / dy)));
      const cellIdx = iy * nx + ix;
      if (seg.kind === 'rapid') {
        if (pz < (grid[cellIdx] ?? stock.max.z) - 0.15) {
          rapidCollisions += 1;
          break;
        }
        continue;
      }
      if (input.meshes.length > 0 && pz < (env[cellIdx] ?? stock.min.z) - 0.25) {
        gouges += 1;
      }
      carvePoint(grid, nx, ny, stock, dx, dy, px, py, pz, tool);
    }
  }
  const initH = Math.max(0.1, stock.max.z - stock.min.z);
  let remainSum = 0;
  for (let i = 0; i < grid.length; i += 1)
    remainSum += Math.max(0, (grid[i] ?? stock.min.z) - stock.min.z);
  const removedPct = Math.max(0, Math.min(100, (1 - remainSum / (grid.length * initH)) * 100));
  return {
    stockMesh: buildHeightfieldMesh(grid, nx, ny, stock, dx, dy),
    removedPct,
    rapidCollisions,
    gouges,
    stepsSimulated: limit,
  };
}
