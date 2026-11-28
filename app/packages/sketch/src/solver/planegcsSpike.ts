import {
  make_gcs_wrapper,
  SolveStatus,
  type GcsWrapper,
  type SketchPrimitive,
} from '@salusoft89/planegcs';
import planegcsWasmUrl from '@salusoft89/planegcs/dist/planegcs_dist/planegcs.wasm?url';

export type PlanegcsSpikeResult = {
  readonly ok: boolean;
  readonly status: number;
  readonly initMs: number;
  readonly solveMs: number;
  readonly totalMs: number;
  readonly solvedWidthMm: number;
  readonly solvedHeightMm: number;
  readonly error?: string | undefined;
};

export type PlanegcsSpikeOptions = {
  readonly wasmUrl?: string | undefined;
  readonly useDefaultLocateFile?: boolean | undefined;
};

export const SPIKE_RECT_TARGET_WIDTH_MM = 50;
export const SPIKE_RECT_TARGET_HEIGHT_MM = 30;

/**
 * Builds a perturbed 4-line rectangle with horizontal, vertical, and two distance
 * constraints (50 mm x 30 mm) for the Phase 0 planegcs spike.
 */
export function buildRectangleSpikePrimitives(): SketchPrimitive[] {
  return [
    { id: 'p1', type: 'point', x: 0, y: 0, fixed: true },
    { id: 'p2', type: 'point', x: 42, y: 4, fixed: false },
    { id: 'p3', type: 'point', x: 46, y: 24, fixed: false },
    { id: 'p4', type: 'point', x: -3, y: 26, fixed: false },
    { id: 'l_bottom', type: 'line', p1_id: 'p1', p2_id: 'p2' },
    { id: 'l_right', type: 'line', p1_id: 'p2', p2_id: 'p3' },
    { id: 'l_top', type: 'line', p1_id: 'p3', p2_id: 'p4' },
    { id: 'l_left', type: 'line', p1_id: 'p4', p2_id: 'p1' },
    { id: 'c_bottom_h', type: 'horizontal_l', l_id: 'l_bottom' },
    { id: 'c_top_h', type: 'horizontal_l', l_id: 'l_top' },
    { id: 'c_right_v', type: 'vertical_l', l_id: 'l_right' },
    { id: 'c_left_v', type: 'vertical_l', l_id: 'l_left' },
    {
      id: 'c_width',
      type: 'p2p_distance',
      p1_id: 'p1',
      p2_id: 'p2',
      distance: SPIKE_RECT_TARGET_WIDTH_MM,
    },
    {
      id: 'c_height',
      type: 'p2p_distance',
      p1_id: 'p2',
      p2_id: 'p3',
      distance: SPIKE_RECT_TARGET_HEIGHT_MM,
    },
  ];
}

function isWithinTolerance(actual: number, expected: number, tolerance = 1e-3): boolean {
  return Math.abs(actual - expected) <= tolerance;
}

/**
 * Loads planegcs WASM, pushes the constrained rectangle sketch, solves it, and
 * reports init and solve timings along with solved dimensions.
 */
export async function runPlanegcsSpike(
  options: PlanegcsSpikeOptions = {},
): Promise<PlanegcsSpikeResult> {
  const startTotal = performance.now();
  let wrapper: GcsWrapper | null = null;
  let initMs = 0;

  try {
    const startInit = performance.now();
    const wasmLocation = options.useDefaultLocateFile
      ? undefined
      : (options.wasmUrl ?? planegcsWasmUrl);
    wrapper = await make_gcs_wrapper(wasmLocation);
    initMs = performance.now() - startInit;

    const startSolve = performance.now();
    wrapper.push_primitives_and_params(buildRectangleSpikePrimitives());
    const status = wrapper.solve();
    wrapper.apply_solution();
    const solveMs = performance.now() - startSolve;
    const totalMs = performance.now() - startTotal;

    const p1 = wrapper.sketch_index.get_sketch_point('p1');
    const p2 = wrapper.sketch_index.get_sketch_point('p2');
    const p3 = wrapper.sketch_index.get_sketch_point('p3');
    const solvedWidthMm = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const solvedHeightMm = Math.hypot(p3.x - p2.x, p3.y - p2.y);

    const statusOk = status === SolveStatus.Success || status === SolveStatus.Converged;
    const geometryOk =
      isWithinTolerance(solvedWidthMm, SPIKE_RECT_TARGET_WIDTH_MM) &&
      isWithinTolerance(solvedHeightMm, SPIKE_RECT_TARGET_HEIGHT_MM);

    return {
      ok: statusOk && geometryOk,
      status,
      initMs,
      solveMs,
      totalMs,
      solvedWidthMm,
      solvedHeightMm,
      error: statusOk && geometryOk ? undefined : `Unexpected solve status ${String(status)}`,
    };
  } catch (error: unknown) {
    const totalMs = performance.now() - startTotal;
    return {
      ok: false,
      status: SolveStatus.Failed,
      initMs,
      solveMs: 0,
      totalMs,
      solvedWidthMm: 0,
      solvedHeightMm: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    wrapper?.destroy_gcs_module();
  }
}
