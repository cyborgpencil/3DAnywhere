import type { ApplyParametricObjectInput, IdGenerator, NodeId, ParametricValues } from '@3da/core';
import {
  annularBandProfile,
  effectiveSealDims,
  emitBoxSeal,
  readBoxSealParams,
  validateBoxSeal,
  type BoxSealParams,
  type BoxSealRimGeometry,
} from './boxSealHelper';
import {
  emitBoxWindow,
  readBoxWindowParams,
  validateBoxWindow,
  type BoxWindowParams,
  type BoxWindowWallTarget,
} from './boxWindowHelper';
import type { ParametricPlanResult } from './buildParametricPlan';
import { emitCaseHardwareBolts } from './caseBoltsHelper';
import { RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

const round2 = (n: number): number => Math.round(n * 100) / 100;

export type CaseDims = {
  readonly L: number;
  readonly W: number;
  readonly H_base: number;
  readonly t_wall: number;
  readonly t_floor: number;
  readonly H_in: number;
  readonly cols: number;
  readonly rows: number;
  readonly t_div: number;
  readonly H_lid: number;
  readonly lid_top: number;
  readonly clearance: number;
  readonly W_in: number;
  readonly D_in: number;
  readonly cellW: number;
  readonly cellH: number;
  readonly ox: number;
  readonly oy: number;
  readonly lidY: number;
  readonly gap: number;
  readonly totalW: number;
  readonly totalH: number;
};

function readCaseDims(v: Readonly<Record<string, number>>): CaseDims {
  const L = v.L ?? 110;
  const W = v.W ?? 76;
  const t_wall = v.t_wall ?? 2.4;
  const clearance = v.clearance ?? 0.5;
  const cols = Math.max(1, Math.round(v.cols ?? 2));
  const rows = Math.max(1, Math.round(v.rows ?? 2));
  const t_div = v.t_div ?? 2.0;
  const W_in = round2(L - 2 * t_wall - 2 * clearance);
  const D_in = round2(W - 2 * t_wall - 2 * clearance);
  const gap = 14;
  const totalW = round2(L + gap + D_in);
  const totalH = round2(Math.max(2 * W + gap, W_in));
  const ox = round2(-totalW / 2);
  const oy = round2(-totalH / 2);
  return {
    L,
    W,
    H_base: v.H_base ?? 32,
    t_wall,
    t_floor: v.t_floor ?? 2.0,
    H_in: v.H_in ?? 26,
    cols,
    rows,
    t_div,
    H_lid: v.H_lid ?? 10,
    lid_top: v.lid_top ?? 2.2,
    clearance,
    W_in,
    D_in,
    cellW: (D_in - 2 * t_div - (rows - 1) * t_div) / rows,
    cellH: (W_in - 2 * t_div - (cols - 1) * t_div) / cols,
    ox,
    oy,
    lidY: round2(oy + W + gap),
    gap,
    totalW,
    totalH,
  };
}

function caseGridRects(c: CaseDims, x0: number, y0: number) {
  const cellW = (c.D_in - 2 * c.t_div - (c.rows - 1) * c.t_div) / c.rows;
  const cellH = (c.W_in - 2 * c.t_div - (c.cols - 1) * c.t_div) / c.cols;
  const rects: { x: number; y: number; w: number; h: number }[] = [];
  for (let r = 0; r < c.rows; r += 1) {
    for (let col = 0; col < c.cols; col += 1) {
      rects.push({
        x: r3(x0 + c.t_div + r * (cellW + c.t_div)),
        y: r3(y0 + c.t_div + col * (cellH + c.t_div)),
        w: r3(cellW),
        h: r3(cellH),
      });
    }
  }
  return rects;
}

function caseWindowTarget(c: CaseDims, w: BoxWindowParams): BoxWindowWallTarget {
  const pad = r3(c.t_wall + 1.5);
  if (w.side === 'lid') {
    return {
      body: 'lid',
      shellLabel: 'lid top',
      base: 'XY',
      outerPlaneOffset: -0.5,
      extrudeDirToInner: 'positive',
      innerPlaneOffset: c.lid_top,
      extrudeDirToOuter: 'negative',
      wallThickness: c.lid_top,
      minU: r3(c.ox + pad),
      maxU: r3(c.ox + c.L - pad),
      minV: r3(c.lidY + pad),
      maxV: r3(c.lidY + c.W - pad),
    };
  }
  if (w.side === 'bottom') {
    return {
      body: 'base',
      shellLabel: 'bottom floor',
      base: 'XY',
      outerPlaneOffset: -0.5,
      extrudeDirToInner: 'positive',
      innerPlaneOffset: c.t_floor,
      extrudeDirToOuter: 'negative',
      wallThickness: c.t_floor,
      minU: r3(c.ox + pad),
      maxU: r3(c.ox + c.L - pad),
      minV: r3(c.oy + pad),
      maxV: r3(c.oy + c.W - pad),
    };
  }
  if (w.side === 'front' || w.side === 'back') {
    const isFront = w.side === 'front';
    return {
      body: 'base',
      shellLabel: isFront ? 'front' : 'back',
      base: 'XZ',
      outerPlaneOffset: isFront ? r3(c.oy - 0.5) : r3(c.oy + c.W + 0.5),
      extrudeDirToInner: isFront ? 'positive' : 'negative',
      innerPlaneOffset: isFront ? r3(c.oy + c.t_wall) : r3(c.oy + c.W - c.t_wall),
      extrudeDirToOuter: isFront ? 'negative' : 'positive',
      wallThickness: c.t_wall,
      minU: r3(c.ox + pad),
      maxU: r3(c.ox + c.L - pad),
      minV: r3(-(c.H_base - 2)),
      maxV: r3(-(c.t_floor + 1)),
    };
  }
  const isLeft = w.side === 'left';
  return {
    body: 'base',
    shellLabel: isLeft ? 'left' : 'right',
    base: 'YZ',
    outerPlaneOffset: isLeft ? r3(c.ox - 0.5) : r3(c.ox + c.L + 0.5),
    extrudeDirToInner: isLeft ? 'positive' : 'negative',
    innerPlaneOffset: isLeft ? r3(c.ox + c.t_wall) : r3(c.ox + c.L - c.t_wall),
    extrudeDirToOuter: isLeft ? 'negative' : 'positive',
    wallThickness: c.t_wall,
    minU: r3(c.oy + pad),
    maxU: r3(c.oy + c.W - pad),
    minV: r3(c.t_floor + 1),
    maxV: r3(c.H_base - 2),
  };
}

function caseSealRim(
  c: CaseDims,
  s: BoxSealParams,
): { rim: BoxSealRimGeometry; collarExtra: number } {
  const needWidth =
    s.profile === 'foam-channel' ? Math.max(s.grooveWidth, s.thickness * 1.25) : s.grooveWidth;
  const collarExtra = s.profile === 'none' ? 0 : Math.max(0, r3(needWidth + 1.2 - c.t_wall));
  return {
    collarExtra,
    rim: {
      bottomBody: 'base',
      lidBody: 'lid',
      Ow: c.L,
      Ol: c.W,
      bottomOriginX: c.ox,
      bottomOriginY: c.oy,
      lidOriginX: c.ox,
      lidOriginY: c.lidY,
      cornerStyle: 'square',
      cornerSize: 0,
      rimOuterExpand: collarExtra,
      rimInnerInset: c.t_wall,
      bottomRimZ: c.H_base,
      lidRimZ: c.H_lid,
      lidCutDirection: 'negative',
      lidTongueDirection: 'positive',
      maxGrooveDepth: Math.max(
        0.5,
        r3(Math.min(c.H_base - c.t_floor - 1, c.H_lid - c.lid_top - 0.8)),
      ),
    },
  };
}

function emitBaseCaseSolids(b: RuggedPlanBuilder, c: CaseDims): void {
  const hingeW = Math.min(36, Math.max(12, round2(c.L * 0.3)));
  const latchW = Math.min(28, Math.max(10, round2(c.L * 0.24)));
  const cutW = round2(c.L - 2 * c.t_wall);
  const cutH = round2(c.W - 2 * c.t_wall);
  const trayX = round2(c.ox + c.L + c.gap);
  b.step({
    body: 'base',
    name: 'Case Base',
    op: 'new',
    base: 'XY',
    rects: [{ x: c.ox, y: c.oy, w: c.L, h: c.W }],
    distance: c.H_base,
    direction: 'positive',
  });
  b.step({
    body: 'base',
    name: 'Hinge & Latch',
    op: 'add',
    base: 'XY',
    rects: [
      { x: round2(c.ox + c.L / 2 - hingeW / 2), y: round2(c.oy + c.W - 0.5), w: hingeW, h: 7.5 },
      { x: round2(c.ox + c.L / 2 - latchW / 2), y: round2(c.oy - 5.5), w: latchW, h: 6.0 },
    ],
    distance: round2(c.H_base * 0.55),
    direction: 'positive',
  });
  b.step({
    body: 'base',
    name: 'Base Cavity Cut',
    op: 'cut',
    base: 'XY',
    planeId: b.plane('XY', c.H_base, 'Case Base Top'),
    rects: [{ x: round2(c.ox + c.t_wall), y: round2(c.oy + c.t_wall), w: cutW, h: cutH }],
    distance: round2(c.H_base - c.t_floor),
    direction: 'negative',
  });
  b.step({
    body: 'tray',
    name: 'Insert Tray',
    op: 'new',
    base: 'XY',
    rects: [{ x: trayX, y: c.oy, w: c.D_in, h: c.W_in }],
    distance: c.H_in,
    direction: 'positive',
  });
  b.step({
    body: 'tray',
    name: 'Insert Pockets Cut',
    op: 'cut',
    base: 'XY',
    planeId: b.plane('XY', c.H_in, 'Insert Top'),
    rects: caseGridRects(c, trayX, c.oy),
    distance: round2(c.H_in - c.t_floor),
    direction: 'negative',
  });
  b.step({
    body: 'lid',
    name: 'Case Lid',
    op: 'new',
    base: 'XY',
    rects: [{ x: c.ox, y: c.lidY, w: c.L, h: c.W }],
    distance: c.H_lid,
    direction: 'positive',
  });
  b.step({
    body: 'lid',
    name: 'Lid Recess Cut',
    op: 'cut',
    base: 'XY',
    planeId: b.plane('XY', c.H_lid, 'Lid Top'),
    rects: [{ x: round2(c.ox + c.t_wall), y: round2(c.lidY + c.t_wall), w: cutW, h: cutH }],
    distance: round2(c.H_lid - c.lid_top),
    direction: 'negative',
  });
}

function emitCaseSealCollars(
  b: RuggedPlanBuilder,
  c: CaseDims,
  s: BoxSealParams,
  collarExtra: number,
): void {
  if (s.profile === 'none' || collarExtra <= 0) return;
  const eff = effectiveSealDims(s, r3(collarExtra + c.t_wall));
  const bandBotH = Math.min(c.H_base - 1, Math.max(eff.d + 1.8, 3.8));
  const bandLidH = Math.min(c.H_lid - 0.8, Math.max(eff.d + 1.6, 3.4));
  if (s.placement === 'bottom' || s.placement === 'both' || s.profile === 'tongue-groove') {
    b.step({
      body: 'base',
      name: 'Base Seal Rim Collar',
      op: 'add',
      base: 'XY',
      planeId: b.plane('XY', r3(c.H_base - bandBotH), 'Base seal collar'),
      ...annularBandProfile(c.ox, c.oy, c.L, c.W, 'square', 0, -collarExtra, c.t_wall),
      distance: bandBotH,
      direction: 'positive',
    });
  }
  if (s.placement === 'lid' || s.placement === 'both' || s.profile === 'tongue-groove') {
    b.step({
      body: 'lid',
      name: 'Lid Seal Rim Collar',
      op: 'add',
      base: 'XY',
      planeId: b.plane('XY', r3(c.H_lid - bandLidH), 'Lid seal collar'),
      ...annularBandProfile(c.ox, c.lidY, c.L, c.W, 'square', 0, -collarExtra, c.t_wall),
      distance: bandLidH,
      direction: 'positive',
    });
  }
}

/** Builds Parametric Case with Inserts plus optional bolts, window inserts, and case/lid seal. */
export function buildCaseWithInserts(
  v: Readonly<Record<string, number>>,
  meta: {
    instanceId: NodeId;
    definitionId: string;
    name: string;
    componentId: NodeId;
    values: ParametricValues;
    idGen: IdGenerator;
  },
): ParametricPlanResult {
  const c = readCaseDims(v);
  const w = readBoxWindowParams(meta.values, { width: 44, height: 28 });
  const s = readBoxSealParams(meta.values);
  const winTarget = caseWindowTarget(c, w);
  const { rim, collarExtra } = caseSealRim(c, s);
  const errors: string[] = [];
  if (c.W_in < 10 || c.D_in < 10)
    errors.push('Wall and clearance leave too little room for the insert.');
  if (c.cellW < 3 || c.cellH < 3) errors.push('Insert compartments are narrower than 3 mm.');
  if (c.t_floor >= c.H_base || c.t_floor >= c.H_in) {
    errors.push('Floor thickness must be less than base and insert heights.');
  }
  if (c.lid_top >= c.H_lid) errors.push('Lid top thickness must be less than lid height.');
  errors.push(...validateBoxWindow(w, winTarget), ...validateBoxSeal(s, rim));
  if (errors.length > 0) {
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  }

  const b = new RuggedPlanBuilder(meta.idGen);
  emitBaseCaseSolids(b, c);
  emitCaseSealCollars(b, c, s, collarExtra);
  const winRes = emitBoxWindow(b, w, winTarget, {
    x: round2(c.ox + c.L + c.gap),
    y: round2(c.oy + c.W_in + c.gap),
  });
  const sealRes = emitBoxSeal(b, s, rim, {
    x: c.ox,
    y: round2(c.oy + 2 * c.W + 2 * c.gap + 6),
  });

  const extraCount = winRes.extraBodies + sealRes.extraBodies;
  const extrasText = [winRes.summaryText, sealRes.summaryText]
    .filter((t) => t.length > 0)
    .join('; ');
  const totalBodies = 3 + extraCount;
  const warnings =
    c.totalW > 256 || c.totalH + 12 > 256
      ? [
          `Plate footprint ${String(c.totalW)} × ${String(round2(c.totalH + 6))} mm exceeds 256 × 256 mm build plate.`,
        ]
      : [];
  const summaryLines = [
    `Insert: ${String(c.W_in)} × ${String(c.D_in)} × ${String(c.H_in)} mm (${String(c.cols)}×${String(c.rows)}, ${String(round2(c.clearance))} mm clearance)`,
    `Plate footprint: ${String(c.totalW)} × ${String(round2(c.totalH + 6))} mm · ${String(totalBodies)} bodies${extrasText ? ` (${extrasText})` : ''}`,
  ];
  const baseInput: ApplyParametricObjectInput = {
    instanceId: meta.instanceId,
    definitionId: meta.definitionId,
    name: meta.name,
    componentId: meta.componentId,
    values: meta.values,
    updatedAt: Date.now(),
    planes: b.planes,
    sketches: b.sketches,
    features: b.features,
  };
  if (meta.values.hardwareBolts !== true) {
    return { valid: true, errors: [], warnings, summaryLines, input: baseInput };
  }
  const boltRes = emitCaseHardwareBolts(
    c,
    c.totalW,
    c.totalH,
    meta,
    baseInput,
    summaryLines[0] ?? '',
    extraCount,
  );
  return { ...boltRes, warnings };
}
