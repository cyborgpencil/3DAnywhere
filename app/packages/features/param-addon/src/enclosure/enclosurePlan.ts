import type { ParametricValues } from '@3da/core';
import type { ParametricPlanResult } from '../buildParametricPlan';
import { RuggedPlanBuilder, type PlanMeta, type ProfileShapes } from '../ruggedBoxBuilder';
import { buildBomSummary, buildCutList, formatCutListCsv } from './enclosureOutputs';
import { generateEnclosurePanels } from './enclosurePanels';
import { formatDimPair, r3, readEnclosureParams } from './enclosureParams';
import { formatParamLength, formatParamWeight } from '../paramUnits';
import type {
  EnclosureEvaluation,
  EnclosureParams,
  PanelCutout,
  PanelSpec,
  PanelWorldPlacement,
} from './enclosureTypes';
import { validateEnclosure } from './enclosureValidate';

/** Pure single-source evaluation used by UI preview, Cut List CSV, BOM, and 3D emission. */
export function evaluateParametricEnclosure(raw: ParametricValues): EnclosureEvaluation {
  const params = readEnclosureParams(raw);
  const { carcassDims, panels, doorMeta, drawerMeta } = generateEnclosurePanels(params);
  const cutList = buildCutList(panels);
  const bom = buildBomSummary(params, panels, carcassDims, doorMeta, drawerMeta);
  const issues = validateEnclosure(params, panels, carcassDims, doorMeta, drawerMeta, bom);
  const csvText = formatCutListCsv(cutList, bom, params.units);

  const errCount = issues.filter((i) => i.level === 'error').length;
  const warnCount = issues.filter((i) => i.level === 'warning').length;
  const summaryLines = [
    `Outside: ${formatDimPair(carcassDims.W, params.units)} × ${formatDimPair(carcassDims.D, params.units)} × ${formatDimPair(carcassDims.H, params.units)}`,
    `t = ${formatParamLength(params.t, params.units, 3, 3)} · ${String(panels.length)} panel groups · ${String(bom.sheetCount)} sheet(s) (${String(bom.wastePct)}% waste) · ${formatParamWeight(bom.totalWeightKg, params.units)}`,
    `Validation: ${String(errCount)} error(s), ${String(warnCount)} warning(s)`,
  ];

  return {
    params,
    carcassDims,
    panels,
    doorMeta,
    drawerMeta,
    issues,
    cutList,
    bom,
    csvText,
    summaryLines,
  };
}

function panelUvCenter(pl: PanelWorldPlacement, cx: number, cy: number): { u: number; v: number } {
  const u = r3(pl.u0 + cx);
  // XZ plane uses v = -Z so panel local bottom-to-top (cy) goes toward +Z (more positive Z -> less negative v).
  const v = pl.base === 'XZ' ? r3(pl.v0 + pl.vSize - cy) : r3(pl.v0 + cy);
  return { u, v };
}

function collectCutoutShapes(
  pl: PanelWorldPlacement,
  cutouts: readonly PanelCutout[],
): ProfileShapes {
  const rects: { x: number; y: number; w: number; h: number }[] = [];
  const roundedRects: { x: number; y: number; w: number; h: number; r: number }[] = [];
  const circles: { x: number; y: number; d: number }[] = [];

  for (const c of cutouts) {
    const center = panelUvCenter(pl, c.cx, c.cy);
    if (c.kind === 'window') {
      const rr = Math.min(c.cornerR ?? 0, c.w / 2 - 0.5, c.h / 2 - 0.5);
      if (rr >= 0.5)
        roundedRects.push({
          x: r3(center.u - c.w / 2),
          y: r3(center.v - c.h / 2),
          w: c.w,
          h: c.h,
          r: rr,
        });
      else rects.push({ x: r3(center.u - c.w / 2), y: r3(center.v - c.h / 2), w: c.w, h: c.h });
      continue;
    }
    if (c.dia && c.dia > 0) circles.push({ x: center.u, y: center.v, d: c.dia });
    if (c.circles) {
      for (const hc of c.circles) {
        const sub = panelUvCenter(pl, c.cx + hc.dx, c.cy + hc.dy);
        circles.push({ x: sub.u, y: sub.v, d: hc.d });
      }
    }
    if (c.rects) {
      for (const hr of c.rects) {
        const sub = panelUvCenter(pl, c.cx + hr.dx, c.cy + hr.dy);
        rects.push({ x: r3(sub.u - hr.w / 2), y: r3(sub.v - hr.h / 2), w: hr.w, h: hr.h });
      }
    }
  }
  return {
    ...(rects.length > 0 ? { rects } : {}),
    ...(roundedRects.length > 0 ? { roundedRects } : {}),
    ...(circles.length > 0 ? { circles } : {}),
  };
}

function emitBlindCutoutGroup(
  b: RuggedPlanBuilder,
  panel: PanelSpec,
  pl: PanelWorldPlacement,
  body: string,
  group: readonly PanelCutout[],
  labelSuffix: string,
  defaultDepth: number,
  cutFromFrontFace = false,
): void {
  if (group.length === 0) return;
  const rawDepth = Math.max(...group.map((c) => c.blindDepthMm ?? defaultDepth));
  const depth = Math.min(rawDepth, Math.max(0.8, pl.thicknessMm - 0.5));
  const innerAtLow = cutFromFrontFace || panel.id === 'side-right' || panel.id === 'top';
  const blindOffset = innerAtLow ? pl.planeOffsetMm : r3(pl.planeOffsetMm + pl.thicknessMm);
  const blindDir = innerAtLow ? ('positive' as const) : ('negative' as const);
  const blindPlaneId = b.plane(pl.base, blindOffset, `${panel.name} ${labelSuffix}`);
  const rects: { x: number; y: number; w: number; h: number }[] = [];
  const circles: { x: number; y: number; d: number }[] = [];
  for (const c of group) {
    const ctr = panelUvCenter(pl, c.cx, c.cy);
    if (c.dia) circles.push({ x: ctr.u, y: ctr.v, d: c.dia });
    else rects.push({ x: r3(ctr.u - c.w / 2), y: r3(ctr.v - c.h / 2), w: c.w, h: c.h });
  }
  b.step({
    body,
    name: `${panel.name} ${labelSuffix}`,
    op: 'cut',
    base: pl.base,
    planeId: blindPlaneId,
    ...(rects.length > 0 ? { rects } : {}),
    ...(circles.length > 0 ? { circles } : {}),
    distance: r3(depth),
    direction: blindDir,
  });
}

function emitPanelToBuilder(
  b: RuggedPlanBuilder,
  panel: PanelSpec,
  pl: PanelWorldPlacement,
  idx: number,
): void {
  const body = idx === 0 ? panel.id : `${panel.id}-${String(idx)}`;
  const basePlaneId =
    pl.planeOffsetMm !== 0 ? b.plane(pl.base, pl.planeOffsetMm, `${panel.name} Plane`) : undefined;
  b.step({
    body,
    name: idx === 0 ? panel.name : `${panel.name} ${String(idx + 1)}`,
    op: 'new',
    base: pl.base,
    planeId: basePlaneId,
    rects: [{ x: pl.u0, y: pl.v0, w: pl.uSize, h: pl.vSize }],
    distance: pl.thicknessMm,
    direction: pl.direction,
  });

  const throughCuts = panel.cutouts.filter(
    (c) =>
      c.kind !== 'hingeCup' &&
      c.kind !== 'windowRabbet' &&
      c.kind !== 'trackGroove' &&
      c.kind !== 'fingerPullCup',
  );
  if (throughCuts.length > 0) {
    const shapes = collectCutoutShapes(pl, throughCuts);
    const cutPlaneId = b.plane(pl.base, r3(pl.planeOffsetMm - 0.5), `${panel.name} Cutouts`);
    b.step({
      body,
      name: `${panel.name} Cutouts`,
      op: 'cut',
      base: pl.base,
      planeId: cutPlaneId,
      ...shapes,
      distance: r3(pl.thicknessMm + 1),
      direction: 'positive',
    });
  }

  emitBlindCutoutGroup(
    b,
    panel,
    pl,
    body,
    panel.cutouts.filter((c) => c.kind === 'hingeCup'),
    'Hinge Cups',
    13,
  );
  emitBlindCutoutGroup(
    b,
    panel,
    pl,
    body,
    panel.cutouts.filter((c) => c.kind === 'windowRabbet'),
    'Window Rabbet',
    6,
  );
  emitBlindCutoutGroup(
    b,
    panel,
    pl,
    body,
    panel.cutouts.filter((c) => c.kind === 'trackGroove'),
    'Sliding Track Grooves',
    6,
  );
  emitBlindCutoutGroup(
    b,
    panel,
    pl,
    body,
    panel.cutouts.filter((c) => c.kind === 'fingerPullCup'),
    'Finger Pull Cup',
    2.5,
    true,
  );
}

function emitDoorPullHandles(
  b: RuggedPlanBuilder,
  p: EnclosureParams,
  panels: readonly PanelSpec[],
): void {
  if (!p.doorHandle || p.doorStyle === 'none' || p.doorStyle === 'sliding') return;
  const doorPanels = panels.filter((pan) => pan.role === 'door');
  for (const pan of doorPanels) {
    const pl = pan.placements[0];
    if (!pl) continue;
    const isLeftLeaf = pan.id === 'door-left';
    const onRightEdge = doorPanels.length === 2 ? isLeftLeaf : p.hingeSide === 'left';
    const pullX = onRightEdge
      ? r3(pl.u0 + pl.uSize - Math.min(26, pl.uSize * 0.12))
      : r3(pl.u0 + Math.min(26, pl.uSize * 0.12));
    const pullH = Math.min(120, Math.max(40, r3(pl.vSize * 0.2)));
    const pullV = r3(pl.v0 + (pl.vSize - pullH) / 2);
    const pullPlaneId = b.plane('XZ', pl.planeOffsetMm, `${pan.name} Handle Plane`);
    b.step({
      body: `${pan.id}-pull`,
      name: `${pan.name} Pull`,
      op: 'new',
      base: 'XZ',
      planeId: pullPlaneId,
      rects: [{ x: r3(pullX - 7), y: pullV, w: 14, h: pullH }],
      distance: 16,
      direction: 'negative',
    });
  }
}

function emitBaseCasters(b: RuggedPlanBuilder, p: EnclosureParams, W: number, D: number): void {
  if (!p.baseEnabled || p.casterCount <= 0) return;
  const inset = 55;
  const positions: readonly [number, number][] = [
    [inset, inset],
    [r3(W - inset), inset],
    [inset, r3(D - inset)],
    [r3(W - inset), r3(D - inset)],
  ];
  positions.slice(0, p.casterCount).forEach(([x, y], idx) => {
    b.step({
      body: `caster-${String(idx + 1)}`,
      name: `Base Caster ${String(idx + 1)}`,
      op: 'new',
      base: 'XY',
      circles: [{ x, y, d: 52 }],
      distance: 75,
      direction: 'positive',
    });
  });
}

/** Validates and emits native 3DA multi-body geometry for Parametric Enclosure. */
export function buildParametricEnclosurePlan(
  rawValues: ParametricValues,
  meta: PlanMeta,
): ParametricPlanResult & { readonly enclosure: EnclosureEvaluation } {
  const enclosure = evaluateParametricEnclosure(rawValues);
  const errors = enclosure.issues
    .filter((i) => i.level === 'error')
    .map((i) => `${i.rule}: ${i.message}`);
  const warnings = enclosure.issues
    .filter((i) => i.level === 'warning')
    .map((i) => `${i.rule}: ${i.message}`);

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      warnings,
      summaryLines: enclosure.summaryLines,
      input: null,
      enclosure,
    };
  }

  const b = new RuggedPlanBuilder(meta.idGen);
  for (const panel of enclosure.panels) {
    panel.placements.forEach((pl, idx) => {
      emitPanelToBuilder(b, panel, pl, idx);
    });
  }
  emitDoorPullHandles(b, enclosure.params, enclosure.panels);
  emitBaseCasters(b, enclosure.params, enclosure.carcassDims.W, enclosure.carcassDims.D);

  return {
    valid: true,
    errors: [],
    warnings,
    summaryLines: enclosure.summaryLines,
    enclosure,
    input: {
      instanceId: meta.instanceId,
      definitionId: meta.definitionId,
      name: meta.name,
      componentId: meta.componentId,
      values: meta.values,
      updatedAt: Date.now(),
      planes: b.planes,
      sketches: b.sketches,
      features: b.features,
    },
  };
}
