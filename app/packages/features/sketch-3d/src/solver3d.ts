import type {
  NodeId,
  SketchConstraint,
  SketchDimension,
  SketchEntity,
  SketchNode,
  Vec3,
  Vec3Mm,
} from '@3da/core';
import { computeThreePointArc3D, getSketchPoint3D } from '@3da/sketch';

export type Sketch3DPlaneRef = {
  readonly origin: Vec3Mm;
  readonly normal: Vec3;
};

export type Sketch3DSolveDragTarget = {
  readonly pointId: NodeId;
  readonly targetMm: Vec3Mm;
};

export type Sketch3DSolveInput = {
  readonly entities: Readonly<Record<NodeId, SketchEntity>>;
  readonly constraints: Readonly<Record<NodeId, SketchConstraint>>;
  readonly dimensions: Readonly<Record<NodeId, SketchDimension>>;
  readonly dragTarget?: Sketch3DSolveDragTarget | undefined;
  readonly referencePlane?: Sketch3DPlaneRef | undefined;
  readonly maxIterations?: number | undefined;
  readonly timeoutMs?: number | undefined;
};

export type Sketch3DSolveConflict = {
  readonly id: NodeId;
  readonly source: 'constraint' | 'dimension';
  readonly reason: string;
};

export type Sketch3DSolveResult = {
  readonly status: 'solved' | 'under-constrained' | 'over-constrained' | 'failed';
  readonly ok: boolean;
  readonly dof: number;
  readonly positions: Readonly<Record<NodeId, Vec3Mm>>;
  readonly conflicts: readonly Sketch3DSolveConflict[];
  readonly maxResidualMm: number;
  readonly error?: string | undefined;
};

type EvalContext = {
  readonly entities: Readonly<Record<NodeId, SketchEntity>>;
  readonly constraints: Readonly<Record<NodeId, SketchConstraint>>;
  readonly dimensions: Readonly<Record<NodeId, SketchDimension>>;
  readonly pidToIdx: ReadonlyMap<NodeId, number>;
  readonly initial: Float64Array;
  readonly dragTarget?: Sketch3DSolveDragTarget | undefined;
  readonly referencePlane: Sketch3DPlaneRef;
};

type ResidualEntry = {
  readonly source: 'constraint' | 'dimension' | 'drag';
  readonly id: NodeId;
  readonly value: number;
};

function at(arr: Float64Array, i: number): number {
  return arr[i] ?? 0;
}

function readVec3(x: Float64Array, pid: NodeId, map: ReadonlyMap<NodeId, number>): Vec3Mm | null {
  const idx = map.get(pid);
  if (idx === undefined) return null;
  return { x: at(x, idx), y: at(x, idx + 1), z: at(x, idx + 2) };
}

function lineEndpoints(
  ent: SketchEntity | undefined,
  x: Float64Array,
  map: ReadonlyMap<NodeId, number>,
): { readonly a: Vec3Mm; readonly b: Vec3Mm } | null {
  if (ent?.kind !== 'line') return null;
  const a = readVec3(x, ent.startPointId, map);
  const b = readVec3(x, ent.endPointId, map);
  return a && b ? { a, b } : null;
}

function appendConstraintResiduals(
  con: SketchConstraint,
  x: Float64Array,
  ctx: EvalContext,
  out: ResidualEntry[],
): void {
  const push = (val: number) => out.push({ source: 'constraint', id: con.id, value: val });
  const map = ctx.pidToIdx;
  if (con.kind === 'fix') {
    const pid = con.entityIds[0];
    const idx = pid ? map.get(pid) : undefined;
    if (idx === undefined) return;
    push(at(x, idx) - at(ctx.initial, idx));
    push(at(x, idx + 1) - at(ctx.initial, idx + 1));
    push(at(x, idx + 2) - at(ctx.initial, idx + 2));
    return;
  }
  if (con.kind === 'coincident') {
    const a = con.entityIds[0] ? readVec3(x, con.entityIds[0], map) : null;
    const b = con.entityIds[1] ? readVec3(x, con.entityIds[1], map) : null;
    if (!a || !b) return;
    push(a.x - b.x);
    push(a.y - b.y);
    push(a.z - b.z);
    return;
  }
  if (con.kind === 'on-plane') {
    const p = con.entityIds[0] ? readVec3(x, con.entityIds[0], map) : null;
    if (!p) return;
    const { origin, normal } = ctx.referencePlane;
    push((p.x - origin.x) * normal.x + (p.y - origin.y) * normal.y + (p.z - origin.z) * normal.z);
    return;
  }
  if (con.kind === 'midpoint') {
    const mid = con.entityIds[0] ? readVec3(x, con.entityIds[0], map) : null;
    const ln = con.entityIds[1] ? lineEndpoints(ctx.entities[con.entityIds[1]], x, map) : null;
    if (!mid || !ln) return;
    push(mid.x - (ln.a.x + ln.b.x) * 0.5);
    push(mid.y - (ln.a.y + ln.b.y) * 0.5);
    push(mid.z - (ln.a.z + ln.b.z) * 0.5);
    return;
  }
  appendLineConstraintResiduals(con, x, ctx, out);
}

function appendLineConstraintResiduals(
  con: SketchConstraint,
  x: Float64Array,
  ctx: EvalContext,
  out: ResidualEntry[],
): void {
  const push = (val: number) => out.push({ source: 'constraint', id: con.id, value: val });
  const map = ctx.pidToIdx;
  const ln0 = con.entityIds[0] ? lineEndpoints(ctx.entities[con.entityIds[0]], x, map) : null;
  if (con.kind === 'along-x' || con.kind === 'along-y' || con.kind === 'along-z') {
    const a = ln0 ? ln0.a : con.entityIds[0] ? readVec3(x, con.entityIds[0], map) : null;
    const b = ln0 ? ln0.b : con.entityIds[1] ? readVec3(x, con.entityIds[1], map) : null;
    if (!a || !b) return;
    if (con.kind === 'along-x') {
      push(b.y - a.y);
      push(b.z - a.z);
    } else if (con.kind === 'along-y') {
      push(b.x - a.x);
      push(b.z - a.z);
    } else {
      push(b.x - a.x);
      push(b.y - a.y);
    }
    return;
  }
  const ln1 = con.entityIds[1] ? lineEndpoints(ctx.entities[con.entityIds[1]], x, map) : null;
  if (!ln0 || !ln1) return;
  const d0 = { x: ln0.b.x - ln0.a.x, y: ln0.b.y - ln0.a.y, z: ln0.b.z - ln0.a.z };
  const d1 = { x: ln1.b.x - ln1.a.x, y: ln1.b.y - ln1.a.y, z: ln1.b.z - ln1.a.z };
  const l0 = Math.hypot(d0.x, d0.y, d0.z);
  const l1 = Math.hypot(d1.x, d1.y, d1.z);
  if (con.kind === 'equal') {
    push(l0 - l1);
    return;
  }
  const scale = Math.max(1e-4, Math.min(l0, l1));
  if (con.kind === 'perpendicular') {
    push((d0.x * d1.x + d0.y * d1.y + d0.z * d1.z) / Math.max(1e-6, Math.max(l0, l1)));
    return;
  }
  if (con.kind === 'parallel') {
    const norm = Math.max(1e-6, l0 * l1) / scale;
    push((d0.y * d1.z - d0.z * d1.y) / norm);
    push((d0.z * d1.x - d0.x * d1.z) / norm);
    push((d0.x * d1.y - d0.y * d1.x) / norm);
  }
}

function appendDimensionResidual(
  dim: SketchDimension,
  x: Float64Array,
  ctx: EvalContext,
  out: ResidualEntry[],
): void {
  if (dim.reference) return;
  const push = (val: number) => out.push({ source: 'dimension', id: dim.id, value: val });
  const map = ctx.pidToIdx;
  if (dim.kind === 'radius') {
    const arc = dim.entityIds[0] ? ctx.entities[dim.entityIds[0]] : undefined;
    if (arc?.kind !== 'arc') return;
    const s = readVec3(x, arc.startPointId, map);
    const m = readVec3(x, arc.midPointId, map);
    const e = readVec3(x, arc.endPointId, map);
    if (!s || !m || !e) return;
    const g = computeThreePointArc3D(s, m, e);
    if (!g.isCollinear) push(g.radiusMm - dim.value);
    return;
  }
  if (dim.kind === 'angle') {
    const ln0 = dim.entityIds[0] ? lineEndpoints(ctx.entities[dim.entityIds[0]], x, map) : null;
    const ln1 = dim.entityIds[1] ? lineEndpoints(ctx.entities[dim.entityIds[1]], x, map) : null;
    if (!ln0 || !ln1) return;
    const u0 = { x: ln0.b.x - ln0.a.x, y: ln0.b.y - ln0.a.y, z: ln0.b.z - ln0.a.z };
    const u1 = { x: ln1.b.x - ln1.a.x, y: ln1.b.y - ln1.a.y, z: ln1.b.z - ln1.a.z };
    const l0 = Math.hypot(u0.x, u0.y, u0.z);
    const l1 = Math.hypot(u1.x, u1.y, u1.z);
    if (l0 < 1e-6 || l1 < 1e-6) return;
    const dot = Math.max(-1, Math.min(1, (u0.x * u1.x + u0.y * u1.y + u0.z * u1.z) / (l0 * l1)));
    const targetCos = Math.cos((dim.value * Math.PI) / 180);
    push((dot - targetCos) * 10);
    return;
  }
  const ln = dim.entityIds[0] ? lineEndpoints(ctx.entities[dim.entityIds[0]], x, map) : null;
  const a = ln ? ln.a : dim.entityIds[0] ? readVec3(x, dim.entityIds[0], map) : null;
  const b = ln ? ln.b : dim.entityIds[1] ? readVec3(x, dim.entityIds[1], map) : null;
  if (!a || !b) return;
  if (dim.kind === 'distance-x') push(b.x - a.x - dim.value);
  else if (dim.kind === 'distance-y') push(b.y - a.y - dim.value);
  else if (dim.kind === 'distance-z') push(b.z - a.z - dim.value);
  else push(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) - dim.value);
}

function evaluateResiduals(x: Float64Array, ctx: EvalContext): ResidualEntry[] {
  const out: ResidualEntry[] = [];
  for (const con of Object.values(ctx.constraints)) {
    appendConstraintResiduals(con, x, ctx, out);
  }
  for (const dim of Object.values(ctx.dimensions)) {
    appendDimensionResidual(dim, x, ctx, out);
  }
  if (ctx.dragTarget) {
    const p = readVec3(x, ctx.dragTarget.pointId, ctx.pidToIdx);
    if (p) {
      const w = 0.05;
      out.push({
        source: 'drag',
        id: ctx.dragTarget.pointId,
        value: (p.x - ctx.dragTarget.targetMm.x) * w,
      });
      out.push({
        source: 'drag',
        id: ctx.dragTarget.pointId,
        value: (p.y - ctx.dragTarget.targetMm.y) * w,
      });
      out.push({
        source: 'drag',
        id: ctx.dragTarget.pointId,
        value: (p.z - ctx.dragTarget.targetMm.z) * w,
      });
    }
  }
  return out;
}

function solveLinearSystem(aIn: Float64Array, bIn: Float64Array, n: number): Float64Array {
  const a = new Float64Array(aIn);
  const b = new Float64Array(bIn);
  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let pivotVal = Math.abs(at(a, col * n + col));
    for (let r = col + 1; r < n; r += 1) {
      const v = Math.abs(at(a, r * n + col));
      if (v > pivotVal) {
        pivotVal = v;
        pivotRow = r;
      }
    }
    if (pivotVal < 1e-12) continue;
    if (pivotRow !== col) {
      for (let c = col; c < n; c += 1) {
        const tmp = at(a, col * n + c);
        a[col * n + c] = at(a, pivotRow * n + c);
        a[pivotRow * n + c] = tmp;
      }
      const bt = at(b, col);
      b[col] = at(b, pivotRow);
      b[pivotRow] = bt;
    }
    const diag = at(a, col * n + col);
    for (let r = col + 1; r < n; r += 1) {
      const factor = at(a, r * n + col) / diag;
      if (factor === 0) continue;
      for (let c = col; c < n; c += 1)
        a[r * n + c] = at(a, r * n + c) - factor * at(a, col * n + c);
      b[r] = at(b, r) - factor * at(b, col);
    }
  }
  const out = new Float64Array(n);
  for (let r = n - 1; r >= 0; r -= 1) {
    let sum = at(b, r);
    for (let c = r + 1; c < n; c += 1) sum -= at(a, r * n + c) * at(out, c);
    const diag = at(a, r * n + r);
    out[r] = Math.abs(diag) < 1e-12 ? 0 : sum / diag;
  }
  return out;
}

function stepLevenbergMarquardt(
  x: Float64Array,
  ctx: EvalContext,
  lambda: number,
): { readonly nextX: Float64Array; readonly cost: number; readonly maxHardResidual: number } {
  const n = x.length;
  const r0 = evaluateResiduals(x, ctx);
  const m = r0.length;
  if (m === 0 || n === 0) return { nextX: x, cost: 0, maxHardResidual: 0 };
  const jac = new Float64Array(m * n);
  const eps = 1e-5;
  const probe = new Float64Array(x);
  for (let j = 0; j < n; j += 1) {
    const orig = at(x, j);
    probe[j] = orig + eps;
    const rPlus = evaluateResiduals(probe, ctx);
    probe[j] = orig;
    for (let i = 0; i < m; i += 1) {
      jac[i * n + j] = ((rPlus[i]?.value ?? 0) - (r0[i]?.value ?? 0)) / eps;
    }
  }
  const h = new Float64Array(n * n);
  const g = new Float64Array(n);
  for (let i = 0; i < m; i += 1) {
    const ri = r0[i]?.value ?? 0;
    for (let j = 0; j < n; j += 1) {
      const jij = at(jac, i * n + j);
      g[j] = at(g, j) - jij * ri;
      for (let k = j; k < n; k += 1) h[j * n + k] = at(h, j * n + k) + jij * at(jac, i * n + k);
    }
  }
  for (let j = 0; j < n; j += 1) {
    h[j * n + j] = at(h, j * n + j) + lambda + 1e-7;
    for (let k = 0; k < j; k += 1) h[j * n + k] = at(h, k * n + j);
  }
  const delta = solveLinearSystem(h, g, n);
  const nextX = new Float64Array(x);
  for (let j = 0; j < n; j += 1) nextX[j] = at(x, j) + at(delta, j);
  const nextRes = evaluateResiduals(nextX, ctx);
  let cost = 0;
  let maxHard = 0;
  for (const e of nextRes) {
    cost += e.value * e.value;
    if (e.source !== 'drag') maxHard = Math.max(maxHard, Math.abs(e.value));
  }
  return { nextX, cost, maxHardResidual: maxHard };
}

function cleanCoord(v: number): number {
  const r = Math.round(v * 1e6) / 1e6;
  return Object.is(r, -0) ? 0 : r;
}

function buildFinalSolveResult(
  pids: readonly NodeId[],
  cur: Float64Array,
  ctx: EvalContext,
): Sketch3DSolveResult {
  const finalRes = evaluateResiduals(cur, ctx);
  let maxResidualMm = 0;
  const conflicts: Sketch3DSolveConflict[] = [];
  const seenConflict = new Set<string>();
  let hardEqCount = 0;
  for (const e of finalRes) {
    if (e.source === 'drag') continue;
    hardEqCount += 1;
    maxResidualMm = Math.max(maxResidualMm, Math.abs(e.value));
    if (Math.abs(e.value) > 0.05 && !seenConflict.has(e.id)) {
      seenConflict.add(e.id);
      conflicts.push({ id: e.id, source: e.source, reason: `Residual ${e.value.toFixed(2)} mm` });
    }
  }
  const positions: Record<NodeId, Vec3Mm> = {};
  for (let i = 0; i < pids.length; i += 1) {
    const pid = pids[i];
    if (!pid) continue;
    positions[pid] = {
      x: cleanCoord(at(cur, i * 3)),
      y: cleanCoord(at(cur, i * 3 + 1)),
      z: cleanCoord(at(cur, i * 3 + 2)),
    };
  }
  const dof = Math.max(0, pids.length * 3 - hardEqCount);
  const ok = conflicts.length === 0;
  const status: Sketch3DSolveResult['status'] = !ok
    ? 'over-constrained'
    : dof === 0
      ? 'solved'
      : 'under-constrained';
  return { status, ok, dof, positions, conflicts, maxResidualMm };
}

/**
 * MIT pure-TypeScript 3D geometric constraint solver (damped Levenberg-Marquardt).
 * Solves `(x, y, z)` coordinates for points in a 3D sketch without external copyleft dependencies.
 */
export function solveSketch3D(input: Sketch3DSolveInput): Sketch3DSolveResult {
  const pids: NodeId[] = [];
  const pidToIdx = new Map<NodeId, number>();
  for (const ent of Object.values(input.entities)) {
    if (ent.kind !== 'point') continue;
    pidToIdx.set(ent.id, pids.length * 3);
    pids.push(ent.id);
  }
  const x = new Float64Array(pids.length * 3);
  for (let i = 0; i < pids.length; i += 1) {
    const pid = pids[i];
    const pt = pid ? input.entities[pid] : undefined;
    if (pt?.kind === 'point') {
      const p3 = getSketchPoint3D(pt);
      x[i * 3] = p3.x;
      x[i * 3 + 1] = p3.y;
      x[i * 3 + 2] = p3.z;
    }
  }
  const ctx: EvalContext = {
    entities: input.entities,
    constraints: input.constraints,
    dimensions: input.dimensions,
    pidToIdx,
    initial: new Float64Array(x),
    dragTarget: input.dragTarget,
    referencePlane: input.referencePlane ?? {
      origin: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
    },
  };
  let cur: Float64Array = new Float64Array(x);
  let curCost = evaluateResiduals(cur, ctx).reduce((s, e) => s + e.value * e.value, 0);
  let lambda = 1e-3;
  const maxIter = input.maxIterations ?? 40;
  const startMs = Date.now();
  const timeoutMs = input.timeoutMs ?? 20;
  for (let iter = 0; iter < maxIter; iter += 1) {
    if (Date.now() - startMs > timeoutMs) break;
    const trial = stepLevenbergMarquardt(cur, ctx, lambda);
    if (trial.cost <= curCost) {
      const improve = curCost - trial.cost;
      cur = trial.nextX;
      curCost = trial.cost;
      lambda = Math.max(1e-6, lambda * 0.4);
      if (trial.maxHardResidual < 1e-4 && improve < 1e-8) break;
    } else {
      lambda = Math.min(1e4, lambda * 4);
    }
  }
  return buildFinalSolveResult(pids, cur, ctx);
}

/** Counts constraint equations to estimate degrees of freedom for a 3D sketch. */
export function estimateSketch3DDof(sketch: SketchNode): number {
  return solveSketch3D({
    entities: sketch.entities,
    constraints: sketch.constraints,
    dimensions: sketch.dimensions,
    maxIterations: 1,
  }).dof;
}
