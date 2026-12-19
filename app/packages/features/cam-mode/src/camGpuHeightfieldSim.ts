import type { CamStockBox, CamTool, CamToolpathSegment } from '@3da/core';
import type { FlatBvhDropCutter } from './bvhDropCutter';
import {
  applyGpuToolUniforms,
  createGpuHeightfieldResources,
  decodeRgbaHeightsToGrid,
  disposeGpuHeightfieldResources,
  encodeNormalizedDepth24,
  flushGpuStamps,
  prepareGpuPass,
  readGpuHeightfieldGrid,
  type GpuHeightfieldResources,
  type OffscreenScopeLike,
} from './camGpuHeightfieldGl';
import { parseCamGcodeToSegments } from './gcodeParser';
import { getCachedDropBvh, getCachedPartEnvelope } from './partEnvelopeCache';
import {
  appendFixtureWarnings,
  buildHeightfieldMesh,
  computeSimGridDims,
  type CamSimWarning,
  type SimGridDims,
  type StockSimulationInput,
  type StockSimulationResult,
} from './stockSim';
import { isVerticalUpwardRetract, resolveExactGougeEnvZ } from './stockSimGuards';

export { decodeRgbaHeightsToGrid, encodeNormalizedDepth24 };

export type CamSimWebGL2Support = {
  readonly supported: boolean;
  readonly reason?: string | undefined;
};

export type CamGpuHeightfieldSession = {
  readonly simulate: (input: StockSimulationInput) => StockSimulationResult | null;
  readonly dispose: () => void;
};

/** Probes whether `OffscreenCanvas` with a `webgl2` context is available in the current scope. */
export function detectWebGL2OffscreenSupport(
  scope: OffscreenScopeLike = globalThis,
): CamSimWebGL2Support {
  if (typeof scope.OffscreenCanvas !== 'function') {
    return { supported: false, reason: 'OffscreenCanvas unavailable' };
  }
  try {
    const canvas = new scope.OffscreenCanvas(1, 1);
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      depth: true,
      stencil: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) return { supported: false, reason: 'WebGL2 context unavailable on OffscreenCanvas' };
    if (typeof gl.getExtension === 'function') {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    return { supported: true };
  } catch (err) {
    return {
      supported: false,
      reason: err instanceof Error ? err.message : 'OffscreenCanvas WebGL2 probe failed',
    };
  }
}

function recordRapidCollisions(
  seg: CamToolpathSegment,
  segIdx: number,
  steps: number,
  grid: Float32Array,
  dims: SimGridDims,
  stock: CamStockBox,
  warnings: CamSimWarning[],
  counts: { rapid: number },
): void {
  let rapidHit = false;
  for (let t = 0; t <= steps; t += 1) {
    const u = t / steps;
    const px = seg.start.x + u * (seg.end.x - seg.start.x);
    const py = seg.start.y + u * (seg.end.y - seg.start.y);
    const pz = seg.start.z + u * (seg.end.z - seg.start.z);
    const ix = Math.max(0, Math.min(dims.nx - 1, Math.round((px - stock.min.x) / dims.dx)));
    const iy = Math.max(0, Math.min(dims.ny - 1, Math.round((py - stock.min.y) / dims.dy)));
    const curZ = grid[iy * dims.nx + ix] ?? stock.max.z;
    if (!rapidHit && pz < curZ - 0.15) {
      counts.rapid += 1;
      rapidHit = true;
      warnings.push({
        kind: 'rapid-collision',
        severity: 'warning',
        segmentIndex: segIdx,
        position: { x: px, y: py, z: pz },
        message: `Rapid move below uncut stock at seg ${String(segIdx)} (${px.toFixed(1)}, ${py.toFixed(1)}, ${pz.toFixed(1)})`,
      });
    }
  }
}

function sampleCutSegmentAndQueueStamps(
  seg: CamToolpathSegment,
  segIdx: number,
  steps: number,
  env: Float32Array,
  bvh: FlatBvhDropCutter | null,
  gougeMask: Uint8Array,
  dims: SimGridDims,
  input: StockSimulationInput,
  tool: CamTool,
  stamps: number[],
  warnings: CamSimWarning[],
  counts: { gouges: number; stickout: number },
  stickoutChecked: { warned: boolean },
): void {
  const { stock } = input;
  const maxStickout = tool.holder?.gaugeLengthMm ?? Math.max(tool.fluteLengthMm * 1.5, 18);
  let gougeHit = false;
  for (let t = 0; t <= steps; t += 1) {
    const u = t / steps;
    const px = seg.start.x + u * (seg.end.x - seg.start.x);
    const py = seg.start.y + u * (seg.end.y - seg.start.y);
    const pz = seg.start.z + u * (seg.end.z - seg.start.z);
    const ix = Math.max(0, Math.min(dims.nx - 1, Math.round((px - stock.min.x) / dims.dx)));
    const iy = Math.max(0, Math.min(dims.ny - 1, Math.round((py - stock.min.y) / dims.dy)));
    const cellIdx = iy * dims.nx + ix;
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
    stamps.push(px, py, pz);
  }
}

function buildGpuResult(args: {
  readonly segs: readonly CamToolpathSegment[];
  readonly limit: number;
  readonly dims: SimGridDims;
  readonly input: StockSimulationInput;
  readonly heights: Float32Array;
  readonly dirtyRect: ReturnType<typeof readGpuHeightfieldGrid>['dirtyRect'];
  readonly gougeMask: Uint8Array;
  readonly warnings: CamSimWarning[];
  readonly counts: { rapid: number; gouges: number; stickout: number };
  readonly activeToolId: string;
}): StockSimulationResult {
  const {
    segs,
    limit,
    dims,
    input,
    heights,
    dirtyRect,
    gougeMask,
    warnings,
    counts,
    activeToolId,
  } = args;
  const fixtureCollisions = appendFixtureWarnings(segs.slice(0, limit), input, warnings);
  const initH = Math.max(0.1, input.stock.max.z - input.stock.min.z);
  let remainSum = 0;
  for (let i = 0; i < heights.length; i += 1) {
    remainSum += Math.max(0, (heights[i] ?? input.stock.max.z) - input.stock.min.z);
  }
  const removedPct = Math.max(0, Math.min(100, (1 - remainSum / (heights.length * initH)) * 100));
  return {
    stockMesh: buildHeightfieldMesh(heights, dims.nx, dims.ny, input.stock, dims.dx, dims.dy),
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
      heights,
      gougeMask,
      dirtyRect,
    },
    downsampled: dims.downsampled,
    cellSizeMm: dims.cellSizeMm,
    simBackend: 'webgl2-worker',
    activeToolId,
    activeToolTipMm: limit > 0 ? segs[limit - 1]?.end : undefined,
  };
}

function resolveSimProgram(input: StockSimulationInput) {
  return typeof input.gcodeText === 'string' && input.gcodeText.trim().length > 0
    ? parseCamGcodeToSegments(input.gcodeText, input.stock.wcsOriginMm, input.stock.max.z + 5)
    : { segments: input.segments, toolChanges: [] };
}

function readVerifiedGpuHeightfield(res: GpuHeightfieldResources, stock: CamStockBox) {
  const result = readGpuHeightfieldGrid(res, stock);
  if (typeof res.gl.isContextLost === 'function' && res.gl.isContextLost()) {
    throw new Error('WebGL2 context lost during heightfield readback.');
  }
  return result;
}

function resolveGpuSegmentTool(
  s: number,
  toolChanges: readonly { readonly segmentIndex: number; readonly toolNumber: number }[],
  cursor: { idx: number },
  tools: readonly CamTool[] | undefined,
  currentTool: CamTool,
  res: GpuHeightfieldResources,
  dims: SimGridDims,
  stamps: number[],
): CamTool {
  let activeTool = currentTool;
  while (cursor.idx < toolChanges.length && (toolChanges[cursor.idx]?.segmentIndex ?? 1e9) <= s) {
    const tc = toolChanges[cursor.idx];
    cursor.idx += 1;
    if (tc && tools) {
      const nextTool = tools.find((t) => t.toolNumber === tc.toolNumber);
      if (nextTool && nextTool.id !== activeTool.id) {
        flushGpuStamps(res, stamps);
        activeTool = nextTool;
        applyGpuToolUniforms(res, dims, activeTool);
      }
    }
  }
  return activeTool;
}

function stepGpuSimulationSegment(args: {
  readonly seg: CamToolpathSegment;
  readonly segIdx: number;
  readonly res: GpuHeightfieldResources;
  readonly dims: SimGridDims;
  readonly input: StockSimulationInput;
  readonly activeTool: CamTool;
  readonly env: Float32Array;
  readonly bvh: FlatBvhDropCutter | null;
  readonly gougeMask: Uint8Array;
  readonly stamps: number[];
  readonly warnings: CamSimWarning[];
  readonly counts: { rapid: number; gouges: number; stickout: number };
  readonly stickoutChecked: { warned: boolean };
  readonly cachedGrid: { grid: Float32Array | null };
}): void {
  const { seg, segIdx, res, dims, input, activeTool, stamps, warnings, counts, cachedGrid } = args;
  const dist = Math.hypot(
    seg.end.x - seg.start.x,
    seg.end.y - seg.start.y,
    seg.end.z - seg.start.z,
  );
  const steps = Math.max(1, Math.ceil(dist / Math.max(0.5, activeTool.diameterMm * 0.4)));
  if (seg.kind === 'rapid') {
    if (isVerticalUpwardRetract(seg)) return;
    if (Math.min(seg.start.z, seg.end.z) >= input.stock.max.z - 0.15) return;
    if (stamps.length > 0 || cachedGrid.grid === null) {
      flushGpuStamps(res, stamps);
      cachedGrid.grid = readGpuHeightfieldGrid(res, input.stock).heights;
    }
    recordRapidCollisions(seg, segIdx, steps, cachedGrid.grid, dims, input.stock, warnings, counts);
    return;
  }
  cachedGrid.grid = null;
  sampleCutSegmentAndQueueStamps(
    seg,
    segIdx,
    steps,
    args.env,
    args.bvh,
    args.gougeMask,
    dims,
    input,
    activeTool,
    stamps,
    warnings,
    counts,
    args.stickoutChecked,
  );
}

function resolveGpuStepEnvelope(
  s: number,
  program: ReturnType<typeof resolveSimProgram>,
  tcCursor: { idx: number },
  input: StockSimulationInput,
  activeTool: CamTool,
  env: Float32Array,
  res: GpuHeightfieldResources,
  dims: SimGridDims,
  stamps: number[],
): { readonly activeTool: CamTool; readonly env: Float32Array } {
  const nextTool = resolveGpuSegmentTool(
    s,
    program.toolChanges,
    tcCursor,
    input.tools,
    activeTool,
    res,
    dims,
    stamps,
  );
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

function runGpuSimulationPass(
  res: GpuHeightfieldResources,
  input: StockSimulationInput,
): StockSimulationResult {
  const program = resolveSimProgram(input);
  const segs = program.segments;
  const dims = computeSimGridDims(input.stock, input.gridSize, input.cellSizeMm);
  let activeTool = input.tool;
  prepareGpuPass(res, input.stock, dims, activeTool);
  const gougeMask = new Uint8Array(dims.totalCells);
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
  const warnings: CamSimWarning[] = [];
  const counts = { rapid: 0, gouges: 0, stickout: 0 };
  const stickoutChecked = { warned: false };
  const stamps: number[] = [];
  const cachedGrid: { grid: Float32Array | null } = { grid: null };
  const tcCursor = { idx: 0 };

  for (let s = 0; s < limit; s += 1) {
    const resolved = resolveGpuStepEnvelope(
      s,
      program,
      tcCursor,
      input,
      activeTool,
      env,
      res,
      dims,
      stamps,
    );
    activeTool = resolved.activeTool;
    env = resolved.env;
    const seg = segs[s];
    if (!seg) continue;
    stepGpuSimulationSegment({
      seg,
      segIdx: s,
      res,
      dims,
      input,
      activeTool,
      env,
      bvh,
      gougeMask,
      stamps,
      warnings,
      counts,
      stickoutChecked,
      cachedGrid,
    });
  }
  flushGpuStamps(res, stamps);
  const { heights, dirtyRect } = readVerifiedGpuHeightfield(res, input.stock);
  res.gl.bindFramebuffer(res.gl.FRAMEBUFFER, null);
  return buildGpuResult({
    segs,
    limit,
    dims,
    input,
    heights,
    dirtyRect,
    gougeMask,
    warnings,
    counts,
    activeToolId: activeTool.id,
  });
}

/** Creates a retained WebGL2 OffscreenCanvas heightfield simulation session inside a worker or test scope. */
export function createWebGL2HeightfieldSession(
  scope: OffscreenScopeLike = globalThis,
): CamGpuHeightfieldSession {
  let res: GpuHeightfieldResources | null = null;
  const dispose = (): void => {
    if (!res) return;
    try {
      disposeGpuHeightfieldResources(res);
    } catch {
      // Ignore cleanup errors when context is already lost.
    }
    res = null;
  };
  const simulate = (input: StockSimulationInput): StockSimulationResult | null => {
    if (typeof scope.OffscreenCanvas !== 'function') return null;
    if (res && typeof res.gl.isContextLost === 'function' && res.gl.isContextLost()) {
      dispose();
    }
    try {
      res ??= createGpuHeightfieldResources(new scope.OffscreenCanvas(1, 1));
      return runGpuSimulationPass(res, input);
    } catch {
      dispose();
      return null;
    }
  };
  return { simulate, dispose };
}
