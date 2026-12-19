import type {
  CamFixturePresetId,
  CamStockBox,
  CamStockMesh,
  CamTool,
  CamToolpathSegment,
  Vec3Mm,
} from '@3da/core';
import type { FlatBvhDropCutter } from './bvhDropCutter';
import { buildBvhDropCutter, queryBvhDropCutterZ } from './bvhDropCutter';
import type { IndexedMeshData } from './camDefaults';
import { buildDropTriangles } from './dropCutter';
import { checkToolpathFixtureCollisions, computeFixtureKeepOuts } from './fixtures';
import { parseCamGcodeToSegments } from './gcodeParser';
import { getCachedDropBvh, getCachedPartEnvelope } from './partEnvelopeCache';
import { isVerticalUpwardRetract, pushRapidWarning, resolveExactGougeEnvZ } from './stockSimGuards';

export const CAM_SIM_MAX_CELLS = 16_000_000;

export type CamSimWarningKind =
  'gouge' | 'rapid-collision' | 'fixture-collision' | 'stickout-exceeded';

export type CamSimWarning = {
  readonly kind: CamSimWarningKind;
  readonly severity: 'warning' | 'error';
  readonly segmentIndex: number;
  readonly position: Vec3Mm;
  readonly depthMm?: number | undefined;
  readonly message: string;
};

export type CamHeightfieldDirtyBounds = {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
};

export type CamStockHeightfield = {
  readonly nx: number;
  readonly ny: number;
  readonly dx: number;
  readonly dy: number;
  readonly heights: Float32Array;
  readonly gougeMask: Uint8Array;
  readonly dirtyRect: CamHeightfieldDirtyBounds | null;
};

export type StockSimulationInput = {
  readonly stock: CamStockBox;
  readonly meshes: readonly IndexedMeshData[];
  readonly tool: CamTool;
  readonly tools?: readonly CamTool[] | undefined;
  readonly segments: readonly CamToolpathSegment[];
  readonly progress01: number;
  readonly gridSize?: number | undefined;
  readonly cellSizeMm?: number | undefined;
  readonly fixturePreset?: CamFixturePresetId | undefined;
  readonly gcodeText?: string | undefined;
};

export type CamSimBackend = 'cpu-worker' | 'webgl2-worker' | 'main-thread-fallback';

export type StockSimulationResult = {
  readonly stockMesh: CamStockMesh;
  readonly removedPct: number;
  readonly rapidCollisions: number;
  readonly gouges: number;
  readonly fixtureCollisions: number;
  readonly stickoutWarnings: number;
  readonly stepsSimulated: number;
  readonly warnings: readonly CamSimWarning[];
  readonly heightfield: CamStockHeightfield;
  readonly downsampled: boolean;
  readonly cellSizeMm: number;
  readonly simBackend?: CamSimBackend | undefined;
};

export type SimGridDims = {
  readonly nx: number;
  readonly ny: number;
  readonly dx: number;
  readonly dy: number;
  readonly totalCells: number;
  readonly downsampled: boolean;
  readonly cellSizeMm: number;
};

/** Computes Z-map grid dimensions capped at `CAM_SIM_MAX_CELLS` (16M cells). */
export function computeSimGridDims(
  stock: CamStockBox,
  requestedGridSize?: number,
  requestedCellSizeMm?: number,
): SimGridDims {
  const spanX = Math.max(1, stock.max.x - stock.min.x);
  const spanY = Math.max(1, stock.max.y - stock.min.y);
  let nx = Math.max(16, requestedGridSize ?? 48);
  let ny = nx;
  if (requestedCellSizeMm && requestedCellSizeMm > 0) {
    nx = Math.max(16, Math.ceil(spanX / requestedCellSizeMm) + 1);
    ny = Math.max(16, Math.ceil(spanY / requestedCellSizeMm) + 1);
  }
  let downsampled = false;
  if (nx * ny > CAM_SIM_MAX_CELLS) {
    const scale = Math.sqrt(CAM_SIM_MAX_CELLS / (nx * ny));
    nx = Math.max(16, Math.floor(nx * scale));
    ny = Math.max(16, Math.floor(ny * scale));
    downsampled = true;
  }
  const dx = Math.max(0.05, spanX / (nx - 1));
  const dy = Math.max(0.05, spanY / (ny - 1));
  return {
    nx,
    ny,
    dx,
    dy,
    totalCells: nx * ny,
    downsampled,
    cellSizeMm: Math.max(dx, dy),
  };
}

export function toolZOffsetAtDist(d: number, tool: CamTool): number {
  if (tool.kind === 'flat' || tool.kind === 'drill' || tool.kind === 'thread') return 0;
  const r = Math.max(0.05, tool.diameterMm / 2);
  if (tool.kind === 'ball') return r - Math.sqrt(Math.max(0, r * r - d * d));
  if (tool.kind === 'bull') {
    const cornerR = Math.min(
      r,
      Math.max(
        0,
        tool.cornerRadiusMm !== undefined ? tool.cornerRadiusMm : Math.min(r * 0.25, 0.8),
      ),
    );
    const flatR = Math.max(0, r - cornerR);
    if (d <= flatR) return 0;
    const dd = Math.min(cornerR, d - flatR);
    return cornerR - Math.sqrt(Math.max(0, cornerR * cornerR - dd * dd));
  }
  if (tool.kind === 'tapered') {
    const tipR = Math.min(
      r,
      Math.max(
        0,
        tool.tipDiameterMm !== undefined && tool.tipDiameterMm > 0
          ? tool.tipDiameterMm / 2
          : Math.min(r * 0.35, 0.25),
      ),
    );
    const tanHalf = Math.max(0.05, Math.tan(((tool.taperAngleDeg ?? 5.4) * Math.PI) / 180));
    if (tipR > 0 && d <= tipR) return tipR - Math.sqrt(Math.max(0, tipR * tipR - d * d));
    return tipR + Math.max(0, d - tipR) / tanHalf;
  }
  const tipR = Math.max(0, (tool.tipDiameterMm ?? 0) / 2);
  const halfAngle = ((tool.tipAngleDeg ?? 60) * Math.PI) / 360;
  return Math.max(0, d - tipR) / Math.max(0.05, Math.tan(halfAngle));
}

type DirtyTracker = { minX: number; minY: number; maxX: number; maxY: number; touched: boolean };

function expandDirty(dirty: DirtyTracker, ix: number, iy: number): void {
  if (!dirty.touched) {
    dirty.minX = ix;
    dirty.maxX = ix;
    dirty.minY = iy;
    dirty.maxY = iy;
    dirty.touched = true;
    return;
  }
  if (ix < dirty.minX) dirty.minX = ix;
  if (ix > dirty.maxX) dirty.maxX = ix;
  if (iy < dirty.minY) dirty.minY = iy;
  if (iy > dirty.maxY) dirty.maxY = iy;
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
  dirty: DirtyTracker,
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
      if (cutZ < (grid[idx] ?? stock.max.z)) {
        grid[idx] = cutZ;
        expandDirty(dirty, ix, iy);
      }
    }
  }
}

export function buildHeightfieldMesh(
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

export function computePartEnvelope(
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
  const bvh = buildBvhDropCutter(buildDropTriangles(meshes));
  for (let iy = 0; iy < ny; iy += 1) {
    const y = stock.min.y + iy * dy;
    for (let ix = 0; ix < nx; ix += 1) {
      env[iy * nx + ix] = queryBvhDropCutterZ(bvh, stock.min.x + ix * dx, y, tool, stock.min.z, 0);
    }
  }
  return env;
}

function checkSegmentPhysics(
  seg: CamToolpathSegment,
  segIdx: number,
  grid: Float32Array,
  env: Float32Array,
  bvh: FlatBvhDropCutter | null,
  gougeMask: Uint8Array,
  dims: SimGridDims,
  input: StockSimulationInput,
  tool: CamTool,
  dirty: DirtyTracker,
  warnings: CamSimWarning[],
  counts: { rapid: number; gouges: number; stickout: number },
  stickoutChecked: { warned: boolean },
): void {
  const { stock } = input;
  const maxStickout = tool.holder?.gaugeLengthMm ?? Math.max(tool.fluteLengthMm * 1.5, 18);
  const dist = Math.hypot(
    seg.end.x - seg.start.x,
    seg.end.y - seg.start.y,
    seg.end.z - seg.start.z,
  );
  const steps = Math.max(1, Math.ceil(dist / Math.max(0.5, tool.diameterMm * 0.4)));
  let rapidHit = false;
  let gougeHit = false;

  for (let t = 0; t <= steps; t += 1) {
    const u = t / steps;
    const px = seg.start.x + u * (seg.end.x - seg.start.x);
    const py = seg.start.y + u * (seg.end.y - seg.start.y);
    const pz = seg.start.z + u * (seg.end.z - seg.start.z);
    const ix = Math.max(0, Math.min(dims.nx - 1, Math.round((px - stock.min.x) / dims.dx)));
    const iy = Math.max(0, Math.min(dims.ny - 1, Math.round((py - stock.min.y) / dims.dy)));
    const cellIdx = iy * dims.nx + ix;
    if (seg.kind === 'rapid') {
      if (isVerticalUpwardRetract(seg)) return;
      if (!rapidHit && pz < (grid[cellIdx] ?? stock.max.z) - 0.15) {
        counts.rapid += 1;
        rapidHit = true;
        pushRapidWarning(warnings, segIdx, px, py, pz);
      }
      continue;
    }
    const envZ = env[cellIdx] ?? stock.min.z;
    const exactEnvZ = resolveExactGougeEnvZ(bvh, px, py, pz, envZ, tool, stock.min.z);
    if (input.meshes.length > 0 && pz < exactEnvZ - 0.25) {
      gougeMask[cellIdx] = 1;
      counts.gouges += 1;
      if (!gougeHit) {
        gougeHit = true;
        warnings.push({
          kind: 'gouge',
          severity: 'error',
          segmentIndex: segIdx,
          position: { x: px, y: py, z: pz },
          depthMm: exactEnvZ - pz,
          message: `Gouge ${(exactEnvZ - pz).toFixed(2)} mm below target at seg ${String(segIdx)}`,
        });
      }
    }
    const cutDepth = stock.max.z - pz;
    if (!stickoutChecked.warned && cutDepth > maxStickout) {
      stickoutChecked.warned = true;
      counts.stickout += 1;
      warnings.push({
        kind: 'stickout-exceeded',
        severity: 'warning',
        segmentIndex: segIdx,
        position: { x: px, y: py, z: pz },
        depthMm: cutDepth - maxStickout,
        message: `Cut depth ${cutDepth.toFixed(1)} mm exceeds stick-out (${maxStickout.toFixed(1)} mm)`,
      });
    }
    carvePoint(grid, dims.nx, dims.ny, stock, dims.dx, dims.dy, px, py, pz, tool, dirty);
  }
}

export function appendFixtureWarnings(
  segments: readonly CamToolpathSegment[],
  input: StockSimulationInput,
  warnings: CamSimWarning[],
): number {
  if (!input.fixturePreset || input.fixturePreset === 'none') return 0;
  const keepOuts = computeFixtureKeepOuts(input.fixturePreset, input.stock);
  const hits = checkToolpathFixtureCollisions(segments, keepOuts, input.tool.diameterMm / 2);
  for (const hit of hits) {
    const seg = segments[hit.segmentIndex];
    const position = seg?.end ?? input.stock.wcsOriginMm;
    warnings.push({
      kind: 'fixture-collision',
      severity: 'error',
      segmentIndex: hit.segmentIndex,
      position,
      message: `Tool/holder collision with ${hit.fixtureName} at seg ${String(hit.segmentIndex)}`,
    });
  }
  return hits.length;
}

function resolveActiveToolAtSegment(
  s: number,
  toolChanges: readonly { readonly segmentIndex: number; readonly toolNumber: number }[],
  cursor: { idx: number },
  tools: readonly CamTool[] | undefined,
  currentTool: CamTool,
): CamTool {
  let activeTool = currentTool;
  while (cursor.idx < toolChanges.length && (toolChanges[cursor.idx]?.segmentIndex ?? 1e9) <= s) {
    const tc = toolChanges[cursor.idx];
    cursor.idx += 1;
    if (tc && tools) {
      activeTool = tools.find((t) => t.toolNumber === tc.toolNumber) ?? activeTool;
    }
  }
  return activeTool;
}

function computeRemovedPct(grid: Float32Array, stock: CamStockBox): number {
  const initH = Math.max(0.1, stock.max.z - stock.min.z);
  let remainSum = 0;
  for (let i = 0; i < grid.length; i += 1) {
    remainSum += Math.max(0, (grid[i] ?? stock.min.z) - stock.min.z);
  }
  return Math.max(0, Math.min(100, (1 - remainSum / (grid.length * initH)) * 100));
}

function stepCpuToolEnvelope(
  s: number,
  toolChanges: readonly { readonly segmentIndex: number; readonly toolNumber: number }[],
  tcCursor: { idx: number },
  input: StockSimulationInput,
  dims: SimGridDims,
  activeTool: CamTool,
  env: Float32Array,
): { readonly activeTool: CamTool; readonly env: Float32Array } {
  const nextTool = resolveActiveToolAtSegment(s, toolChanges, tcCursor, input.tools, activeTool);
  if (nextTool.id === activeTool.id) return { activeTool, env };
  return {
    activeTool: nextTool,
    env: getCachedPartEnvelope(
      input.meshes,
      input.stock,
      nextTool,
      dims.nx,
      dims.ny,
      dims.dx,
      dims.dy,
    ),
  };
}

/** Runs 3D Z-map heightfield stock removal, gouge/rapid/fixture/stick-out warnings, and surface meshing. */
export function simulateStockRemoval(input: StockSimulationInput): StockSimulationResult {
  const parsed =
    typeof input.gcodeText === 'string' && input.gcodeText.trim().length > 0
      ? parseCamGcodeToSegments(input.gcodeText, input.stock.wcsOriginMm, input.stock.max.z + 5)
      : null;
  const segs = parsed ? parsed.segments : input.segments;
  const toolChanges = parsed?.toolChanges ?? [];
  const dims = computeSimGridDims(input.stock, input.gridSize, input.cellSizeMm);
  const grid = new Float32Array(dims.totalCells).fill(input.stock.max.z);
  const gougeMask = new Uint8Array(dims.totalCells);
  let activeTool = input.tool;
  const bvh = input.meshes.length > 0 ? getCachedDropBvh(input.meshes) : null;
  let env = getCachedPartEnvelope(
    input.meshes,
    input.stock,
    activeTool,
    dims.nx,
    dims.ny,
    dims.dx,
    dims.dy,
  );
  const limit = Math.min(
    segs.length,
    Math.round(segs.length * Math.max(0, Math.min(1, input.progress01))),
  );
  const dirty: DirtyTracker = { minX: 0, minY: 0, maxX: 0, maxY: 0, touched: false };
  const warnings: CamSimWarning[] = [];
  const counts = { rapid: 0, gouges: 0, stickout: 0 };
  const stickoutChecked = { warned: false };
  const tcCursor = { idx: 0 };

  for (let s = 0; s < limit; s += 1) {
    const resolved = stepCpuToolEnvelope(s, toolChanges, tcCursor, input, dims, activeTool, env);
    activeTool = resolved.activeTool;
    env = resolved.env;
    const seg = segs[s];
    if (!seg) continue;
    checkSegmentPhysics(
      seg,
      s,
      grid,
      env,
      bvh,
      gougeMask,
      dims,
      input,
      activeTool,
      dirty,
      warnings,
      counts,
      stickoutChecked,
    );
  }
  const fixtureCollisions = appendFixtureWarnings(segs.slice(0, limit), input, warnings);
  const removedPct = computeRemovedPct(grid, input.stock);
  return {
    stockMesh: buildHeightfieldMesh(grid, dims.nx, dims.ny, input.stock, dims.dx, dims.dy),
    removedPct,
    rapidCollisions: counts.rapid,
    gouges: counts.gouges,
    fixtureCollisions,
    stickoutWarnings: counts.stickout,
    stepsSimulated: limit,
    warnings,
    heightfield: {
      nx: dims.nx,
      ny: dims.ny,
      dx: dims.dx,
      dy: dims.dy,
      heights: grid,
      gougeMask,
      dirtyRect: dirty.touched
        ? { minX: dirty.minX, minY: dirty.minY, maxX: dirty.maxX, maxY: dirty.maxY }
        : null,
    },
    downsampled: dims.downsampled,
    cellSizeMm: dims.cellSizeMm,
    simBackend: 'cpu-worker',
  };
}
