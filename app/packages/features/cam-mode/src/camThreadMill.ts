import type { CamTool, Vec3Mm } from '@3da/core';
import type { Cam25dInput } from './cam25dOps';
import type { CamEngineHooks } from './computeEngine';
import { summarizeCamSegments, type CamToolpathResult } from './dropCutter';
import { CamToolpathIrBuilder, toolpathIrToSegments, type CamToolpathIR } from './toolpathIr';

export type CamThreadKind = 'internal' | 'external';

/** Radial single-point 60-degree ISO thread engagement depth factor (`5/8 * H = 0.54127`, or full `0.61343 * P`). */
export const ISO_THREAD_DEPTH_FACTOR = 0.61343;

export type CamThreadMillParams = {
  readonly threadKind: CamThreadKind;
  readonly majorDiaMm: number;
  readonly pitchMm: number;
  readonly depthMm: number;
  readonly startZMm: number;
  readonly endZMm: number;
  readonly passes: number;
  readonly climb: boolean;
  readonly centerXMm: number;
  readonly centerYMm: number;
  readonly safeZMm: number;
};

export type CamThreadHelixPlan = {
  readonly clockwise: boolean;
  readonly bottomUp: boolean;
  readonly radialDepthMm: number;
  readonly orbitRadiiMm: readonly number[];
  readonly turns: number;
  readonly passStartZMm: number;
  readonly passEndZMm: number;
};

function clampPasses(raw: number | undefined): number {
  if (raw === undefined || !Number.isFinite(raw)) return 2;
  return Math.max(1, Math.min(10, Math.round(raw)));
}

/** Resolves normalized thread-milling parameters from a 2.5D CAM operation input. */
export function resolveThreadMillParams(input: Cam25dInput): CamThreadMillParams {
  const threadKind: CamThreadKind = input.threadKind === 'external' ? 'external' : 'internal';
  const majorDiaMm = Math.max(1, input.threadMajorDiaMm ?? 10);
  const pitchMm = Math.max(0.2, input.threadPitchMm ?? 1.5);
  const startZMm =
    input.startZMm !== undefined && Number.isFinite(input.startZMm)
      ? input.startZMm
      : input.stock.max.z;
  const rawEnd = input.threadEndZMm;
  const depthMm =
    rawEnd !== undefined && Number.isFinite(rawEnd)
      ? Math.max(0.2, Math.abs(startZMm - rawEnd))
      : Math.max(0.2, input.threadDepthMm ?? input.cutDepthMm);
  const endZMm =
    rawEnd !== undefined && Number.isFinite(rawEnd)
      ? rawEnd
      : Number((startZMm - depthMm).toFixed(4));
  return {
    threadKind,
    majorDiaMm,
    pitchMm,
    depthMm,
    startZMm,
    endZMm,
    passes: clampPasses(input.threadPasses),
    climb: input.climb ?? true,
    centerXMm: input.threadCenterXMm ?? 0,
    centerYMm: input.threadCenterYMm ?? 0,
    safeZMm: Number((Math.max(input.stock.max.z, startZMm, endZMm) + 5).toFixed(4)),
  };
}

/** Computes helix direction, axial travel direction, and radial pass orbit radii for single-point thread milling. */
export function computeThreadMillPlan(
  params: CamThreadMillParams,
  tool: Pick<CamTool, 'diameterMm'>,
): CamThreadHelixPlan {
  const radialDepthMm = Number((ISO_THREAD_DEPTH_FACTOR * params.pitchMm).toFixed(5));
  const majorRadius = params.majorDiaMm / 2;
  const minorRadius = majorRadius - radialDepthMm;
  const toolRadius = Math.max(0.1, tool.diameterMm / 2);
  if (minorRadius <= 0.2) {
    throw new Error('Thread pitch is too large for the specified major diameter.');
  }
  if (params.threadKind === 'internal' && toolRadius >= minorRadius - 0.05) {
    throw new Error(
      `Thread mill Ø${String(tool.diameterMm)} mm is too large for internal M${String(params.majorDiaMm)}x${String(params.pitchMm)} bore.`,
    );
  }

  const orbitRadiiMm: number[] = [];
  for (let pass = 1; pass <= params.passes; pass += 1) {
    const frac = pass / params.passes;
    const rOrbit =
      params.threadKind === 'internal'
        ? minorRadius + radialDepthMm * frac - toolRadius
        : majorRadius - radialDepthMm * frac + toolRadius;
    if (params.threadKind === 'internal' && rOrbit <= 0.05) {
      throw new Error(
        `Thread mill Ø${String(tool.diameterMm)} mm is too large for internal M${String(params.majorDiaMm)}x${String(params.pitchMm)} bore.`,
      );
    }
    orbitRadiiMm.push(Number(rOrbit.toFixed(5)));
  }

  // Right-hand thread with CW spindle (M3):
  // Internal climb -> G3 CCW bottom-up (+Z); internal conv -> G2 CW top-down (-Z).
  // External climb -> G2 CW top-down (-Z); external conv -> G3 CCW bottom-up (+Z).
  const isInternal = params.threadKind === 'internal';
  const bottomUp = isInternal ? params.climb : !params.climb;
  const clockwise = !bottomUp;
  const highZ = Math.max(params.startZMm, params.endZMm);
  const lowZ = Math.min(params.startZMm, params.endZMm);
  return {
    clockwise,
    bottomUp,
    radialDepthMm,
    orbitRadiiMm,
    turns: params.depthMm / params.pitchMm,
    passStartZMm: bottomUp ? lowZ : highZ,
    passEndZMm: bottomUp ? highZ : lowZ,
  };
}

function appendHelicalPass(
  builder: CamToolpathIrBuilder,
  params: CamThreadMillParams,
  plan: CamThreadHelixPlan,
  rOrbit: number,
  tool: CamTool,
): void {
  const cx = params.centerXMm;
  const cy = params.centerYMm;
  const zDir = plan.bottomUp ? 1 : -1;
  const isInternal = params.threadKind === 'internal';
  const leadClockwise = isInternal ? plan.clockwise : !plan.clockwise;
  const clearance = isInternal ? rOrbit : Math.max(2, tool.diameterMm / 2);
  const entryX = isInternal ? cx : cx + rOrbit + clearance;

  builder.appendRapid({ x: entryX, y: cy, z: params.safeZMm });
  builder.appendPlunge({ x: entryX, y: cy, z: plan.passStartZMm }, tool.plungeMmMin);
  const leadInI = isInternal ? rOrbit / 2 : -clearance / 2;
  builder.appendArc(
    { x: cx + rOrbit, y: cy, z: plan.passStartZMm },
    leadInI,
    0,
    leadClockwise,
    tool.feedMmMin,
  );

  const halfTurns = Math.floor(plan.turns * 2 + 1e-9);
  let curX = cx + rOrbit;
  let curY = cy;
  let curZ = plan.passStartZMm;
  for (let h = 1; h <= halfTurns; h += 1) {
    const nextX = h % 2 === 1 ? cx - rOrbit : cx + rOrbit;
    const nextZ = Number((plan.passStartZMm + zDir * ((h * params.pitchMm) / 2)).toFixed(4));
    builder.appendArc({ x: nextX, y: cy, z: nextZ }, cx - curX, 0, plan.clockwise, tool.feedMmMin);
    curX = nextX;
    curZ = nextZ;
  }

  const remZ = Math.abs(plan.passEndZMm - curZ);
  if (remZ > 1e-4) {
    const baseAngle = halfTurns % 2 === 1 ? Math.PI : 0;
    const remAngle = (remZ / params.pitchMm) * Math.PI * 2;
    const endAngle = plan.clockwise ? baseAngle - remAngle : baseAngle + remAngle;
    const endX = Number((cx + rOrbit * Math.cos(endAngle)).toFixed(4));
    const endY = Number((cy + rOrbit * Math.sin(endAngle)).toFixed(4));
    builder.appendArc(
      { x: endX, y: endY, z: plan.passEndZMm },
      cx - curX,
      cy - curY,
      plan.clockwise,
      tool.feedMmMin,
    );
    curX = endX;
    curY = endY;
  }

  if (isInternal) {
    builder.appendArc(
      { x: cx, y: cy, z: plan.passEndZMm },
      (cx - curX) / 2,
      (cy - curY) / 2,
      leadClockwise,
      tool.feedMmMin,
    );
    builder.appendRapid({ x: cx, y: cy, z: params.safeZMm });
    return;
  }

  const ux = (curX - cx) / rOrbit;
  const uy = (curY - cy) / rOrbit;
  const outX = Number((curX + ux * clearance).toFixed(4));
  const outY = Number((curY + uy * clearance).toFixed(4));
  builder.appendArc(
    { x: outX, y: outY, z: plan.passEndZMm },
    (ux * clearance) / 2,
    (uy * clearance) / 2,
    leadClockwise,
    tool.feedMmMin,
  );
  builder.appendRapid({ x: outX, y: outY, z: params.safeZMm });
}

/** Builds arc-aware helical thread-milling `CamToolpathIR` and linearized preview segments. */
export function buildThreadMillToolpath(
  params: CamThreadMillParams,
  tool: CamTool,
  operationId = 'op-25d-thread-mill',
  hooks?: CamEngineHooks,
): { readonly ir: CamToolpathIR; readonly result: CamToolpathResult } {
  const plan = computeThreadMillPlan(params, tool);
  const startXyz: Vec3Mm = { x: params.centerXMm, y: params.centerYMm, z: params.safeZMm };
  const builder = new CamToolpathIrBuilder({
    toolId: tool.id,
    operationId,
    passCount: plan.orbitRadiiMm.length,
    startXyz,
  });
  for (let i = 0; i < plan.orbitRadiiMm.length; i += 1) {
    if (hooks?.isCancelled()) break;
    hooks?.onProgress(i + 1, plan.orbitRadiiMm.length);
    const rOrbit = plan.orbitRadiiMm[i];
    if (rOrbit !== undefined) appendHelicalPass(builder, params, plan, rOrbit, tool);
  }
  const ir = builder.build();
  const segments = toolpathIrToSegments(ir, 0.05);
  return {
    ir,
    result: { ...summarizeCamSegments(segments, tool.feedMmMin, ir.passCount), ir },
  };
}

/** Runs single-point helical thread milling inside the CAM 2.5D worker dispatch. */
export function generateThreadMill25d(
  input: Cam25dInput,
  hooks?: CamEngineHooks,
): CamToolpathResult {
  const params = resolveThreadMillParams(input);
  return buildThreadMillToolpath(params, input.tool, 'op-25d-thread-mill', hooks).result;
}
