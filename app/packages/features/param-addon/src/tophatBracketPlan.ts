import type {
  DisplayUnit,
  ParametricContourBuildSpec,
  ParametricContourSegment,
  ParametricValues,
} from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import { formatParamLength } from './paramUnits';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import {
  BODY,
  POS,
  arc,
  emitSideHoles,
  emitThreads,
  emitZHoles,
  line,
  polyContour,
} from './tophatBracketHoles';
import { r3 } from './ruggedBoxDims';
import {
  boreRadiusAt,
  computeTophatGeometry,
  readTophatDims,
  sideThreadRow,
  validateTophatDims,
  type TophatGeometry,
} from './tophatBracketDims';

export {
  TOPHAT_METRIC_SIZES,
  TOPHAT_NPT_SIZES,
  TOPHAT_SIDE_THREAD_SIZES,
  TOPHAT_UNC_SIZES,
  computeTophatGeometry,
  readTophatDims,
  resolveTophatBoreThread,
  validateTophatDims,
  type TophatDims,
  type TophatGeometry,
} from './tophatBracketDims';

const C45 = Math.SQRT1_2;

/** Hub profile points from the neck fillet up to the hub top (r = radial, z = axial). */
function hubSegments(g: TophatGeometry): ParametricContourSegment[] {
  const { rHubBase: hr, rHubTop: ht, zFlangeTop: t, zTotal: h, neckFillet: f } = g;
  const segs: ParametricContourSegment[] = [];
  if (f > 0) {
    segs.push(line(hr + f, t));
    segs.push(arc(hr + f - f * C45, t + f - f * C45, hr, t + f));
  } else {
    segs.push(line(hr, t));
  }
  segs.push(line(ht, h));
  return segs;
}

/** One closed revolve profile (flange + fillets + hub + bore): zero boolean seams for round parts. */
function roundBodyContour(g: TophatGeometry): ParametricContourBuildSpec {
  const { rFlange: r, zFlangeTop: t, zTotal: h, edgeFillet: e, bore } = g;
  const blind = !g.dims.boreThrough;
  const start = blind ? { x: 0, y: 0 } : { x: bore.rBottom, y: 0 };
  const segs: ParametricContourSegment[] = [line(r, 0)];
  if (e > 0) {
    segs.push(line(r, t - e));
    segs.push(arc(r - e + e * C45, t - e + e * C45, r - e, t));
  } else {
    segs.push(line(r, t));
  }
  segs.push(...hubSegments(g));
  segs.push(line(bore.rTop, h));
  if (blind) {
    segs.push(line(bore.rBottom, bore.zBottom));
    segs.push(line(0, bore.zBottom));
    segs.push(line(0, 0));
  } else {
    segs.push(line(bore.rBottom, 0));
  }
  return { start, segments: segs };
}

function hubSolidContour(g: TophatGeometry): ParametricContourBuildSpec {
  const { rHubBase: hr, zFlangeTop: t, zTotal: h, neckFillet: f } = g;
  const baseR = f > 0 ? hr + f : hr;
  const segs: ParametricContourSegment[] = [line(baseR, t - 0.6)];
  segs.push(...hubSegments(g));
  segs.push(line(0, h));
  segs.push(line(0, t - 0.6));
  return { start: { x: 0, y: r3(t - 0.6) }, segments: segs };
}

function boreCutContour(g: TophatGeometry): ParametricContourBuildSpec {
  const b = g.bore;
  const zLo = g.dims.boreThrough ? -1 : b.zBottom;
  const zHi = g.zTotal + 1;
  return polyContour([
    [0, zLo],
    [boreRadiusAt(b, zLo), zLo],
    [boreRadiusAt(b, zHi), zHi],
    [0, zHi],
  ]);
}

function emitFlangeAndHub(b: RuggedPlanBuilder, g: TophatGeometry): void {
  const d = g.dims;
  if (d.bottomShape === 'round') {
    b.revolveStep({
      body: BODY,
      name: 'Tophat Body',
      op: 'new',
      base: 'YZ',
      axis: 'z',
      contours: [roundBodyContour(g)],
    });
    return;
  }
  const w = g.rFlange * 2;
  if (d.bottomShape === 'square') {
    b.step({
      body: BODY,
      name: 'Bottom Flange',
      op: 'new',
      base: 'XY',
      rects: [{ x: r3(-w / 2), y: r3(-w / 2), w: r3(w), h: r3(w) }],
      distance: g.zFlangeTop,
      direction: POS,
    });
  } else {
    b.step({
      body: BODY,
      name: 'Bottom Flange',
      op: 'new',
      base: 'XY',
      roundedRects: [
        {
          x: r3(-w / 2),
          y: r3(-w / 2),
          w: r3(w),
          h: r3(w),
          r: r3(Math.max(0.5, Math.min(d.bottomCornerRadius, w / 2 - 0.1))),
        },
      ],
      distance: g.zFlangeTop,
      direction: POS,
    });
  }
  b.revolveStep({
    body: BODY,
    name: 'Top Hub',
    op: 'add',
    base: 'YZ',
    axis: 'z',
    contours: [hubSolidContour(g)],
  });
  b.revolveStep({
    body: BODY,
    name: 'Inside Bore',
    op: 'cut',
    base: 'YZ',
    axis: 'z',
    contours: [boreCutContour(g)],
  });
}

const Z_HOLE_LABEL: Readonly<Record<string, string>> = {
  none: 'no holes',
  through: 'through',
  countersunk: 'countersunk',
  counterbore: 'counterbore',
  slotted: 'slotted',
  keyhole: 'keyhole',
};

function buildSummary(g: TophatGeometry, unit: DisplayUnit): readonly string[] {
  const d = g.dims;
  const fmt = (mm: number) => formatParamLength(mm, unit, 3, 3);
  const shape = d.bottomShape === 'round' ? 'Ø' : d.bottomShape === 'square' ? '□' : '▢';
  const zHoles =
    d.bottomHoleType === 'none' || d.bottomHoleCount === 0
      ? 'Z holes: none'
      : `${String(d.bottomHoleCount)}× ${Z_HOLE_LABEL[d.bottomHoleType] ?? d.bottomHoleType} Ø${fmt(d.bottomHoleDia)} @ BCD ${fmt(g.boltRadius * 2)}`;
  const sideLabel =
    d.topSideHoleType === 'threaded'
      ? `${String(d.topSideHoleCount)}× ${d.topSideThread} threaded`
      : `${String(d.topSideHoleCount)}× ${d.topSideHoleType} Ø${fmt(d.topSideHoleDia)}`;
  const sideHoles =
    d.topSideHoleType === 'none' || d.topSideHoleCount === 0 ? 'Side holes: none' : sideLabel;
  const boreText = g.bore.thread
    ? `${g.bore.thread.label} bore`
    : `smooth Ø${fmt(d.boreDiameter)} bore`;
  return [
    `Tophat Bracket · flange ${shape}${fmt(d.bottomDiameter)} × ${fmt(d.bottomThickness)} · hub Ø${fmt(d.topOuterDiameter)} × ${fmt(d.topHeight)} · total H ${fmt(g.zTotal)}`,
    `${zHoles} · ${sideHoles} · ${boreText} ${d.boreThrough ? '(open)' : '(blind)'} · 1 body`,
  ];
}

/** Builds a watertight, upright (Z=0) black-iron-pipe style Tophat Bracket floor flange. */
export function buildTophatBracketPlan(
  values: ParametricValues,
  meta: PlanMeta,
  displayUnit: DisplayUnit = 'mm',
): ParametricPlanResult {
  const dims = readTophatDims(values);
  const errors = validateTophatDims(dims);
  if (errors.length > 0) {
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  }
  const g = computeTophatGeometry(dims);
  const b = new RuggedPlanBuilder(meta.idGen);
  emitFlangeAndHub(b, g);
  emitZHoles(b, g);
  const sideThreads = emitSideHoles(b, g);
  emitThreads(b, g, sideThreads);

  const warnings: string[] = [];
  if (dims.bottomDiameter > 256) {
    warnings.push(
      `Bottom flange (${formatParamLength(dims.bottomDiameter, displayUnit, 3, 3)}) exceeds the 256 × 256 mm Bambu Lab X1C build plate.`,
    );
  }
  const requested = dims.bottomBoltCircle > 0 ? dims.bottomBoltCircle / 2 : null;
  if (requested !== null && Math.abs(requested - g.boltRadius) > 0.05) {
    warnings.push(
      `Bolt circle was auto-clamped to ${formatParamLength(g.boltRadius * 2, displayUnit, 3, 3)} so the Z holes stay inside the flange.`,
    );
  }
  if (dims.topSideHoleType === 'threaded') {
    const row = sideThreadRow(dims.topSideThread);
    if (row.dMm + 3 > g.rHubTop - Math.max(g.bore.rBottom, g.bore.rTop)) {
      warnings.push('Threaded side hole leaves a thin hub wall; consider a larger hub.');
    }
  }
  return {
    valid: true,
    errors: [],
    warnings,
    summaryLines: buildSummary(g, displayUnit),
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
