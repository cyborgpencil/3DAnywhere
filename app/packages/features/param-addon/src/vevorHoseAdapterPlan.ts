import type {
  DisplayUnit,
  ParametricContourBuildSpec,
  ParametricRoundedRectBuildSpec,
  ParametricValues,
} from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import { formatParamLength } from './paramUnits';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import {
  BEAD_OFFSET_FROM_TIP_MM,
  computeVevorHoseAdapterGeometry,
  readVevorHoseAdapterDims,
  validateVevorHoseAdapterDims,
  type VevorHoseAdapterGeometry,
} from './vevorHoseAdapterDims';

export {
  computeVevorHoseAdapterGeometry,
  readVevorHoseAdapterDims,
  validateVevorHoseAdapterDims,
  type VevorHoseAdapterDims,
  type VevorHoseAdapterGeometry,
  type VevorHoseEndShape,
  type VevorHoseHoleSpec,
} from './vevorHoseAdapterDims';

const POS = 'positive' as const;

function centeredRoundedRect(w: number, h: number, r: number): ParametricRoundedRectBuildSpec {
  const clampedR = r3(Math.max(0.2, Math.min(r, w / 2 - 0.1, h / 2 - 0.1)));
  return { x: r3(-w / 2), y: r3(-h / 2), w: r3(w), h: r3(h), r: clampedR };
}

function appendSpigotOuterProfile(
  pts: { readonly x: number; readonly y: number }[],
  g: VevorHoseAdapterGeometry,
): void {
  const zTop = g.zTotal;
  const zChamferStart = r3(zTop - g.chamferMm);
  pts.push({ x: r3(g.rSpigotOut - g.chamferMm), y: zTop });
  pts.push({ x: g.rSpigotOut, y: zChamferStart });
  if (g.dims.clampBeadHeight <= 0.05) return;
  const zBeadTop = r3(g.zBeadCenter + g.beadCrestHalfZ);
  const zBeadBot = r3(g.zBeadCenter - g.beadCrestHalfZ);
  const zRampTop = r3(Math.min(zChamferStart - 0.5, zBeadTop + g.beadRampHalfZ));
  const zRampBot = r3(Math.max(g.zLoftTop + 0.5, zBeadBot - g.beadRampHalfZ));
  if (zRampTop > zBeadTop && zBeadBot > zRampBot) {
    pts.push({ x: g.rSpigotOut, y: zRampTop });
    pts.push({ x: g.beadPeakR, y: zBeadTop });
    pts.push({ x: g.beadPeakR, y: zBeadBot });
    pts.push({ x: g.rSpigotOut, y: zRampBot });
  }
}

function contourFromPoints(
  pts: readonly { readonly x: number; readonly y: number }[],
): ParametricContourBuildSpec {
  const first = pts[0] ?? { x: 0, y: 0 };
  return {
    start: first,
    segments: [
      ...pts.slice(1).map((to) => ({ kind: 'line' as const, to })),
      { kind: 'line' as const, to: first },
    ],
  };
}

function emitM5FlangeHoles(b: RuggedPlanBuilder, g: VevorHoseAdapterGeometry): void {
  if (g.holes.length === 0) return;
  b.step({
    body: 'adapter',
    name: 'M5 Flange Holes',
    op: 'cut',
    base: 'XY',
    planeId: b.plane('XY', -1.0, 'Flange hole cut plane'),
    circles: g.holes.map((h) => ({ x: h.x, y: h.y, d: h.d })),
    distance: r3(g.zFlangeTop + 2.0),
    direction: POS,
  });
}

function buildRoundAdapter(b: RuggedPlanBuilder, g: VevorHoseAdapterGeometry): void {
  const pts: { x: number; y: number }[] = [
    { x: g.rMouthIn, y: 0 },
    { x: g.rMouthIn, y: g.zFlangeTop },
    { x: g.rSpigotIn, y: g.zLoftTop },
    { x: g.rSpigotIn, y: g.zTotal },
  ];
  appendSpigotOuterProfile(pts, g);
  pts.push({ x: g.rSpigotOut, y: g.zLoftTop });
  pts.push({ x: g.rMouthOut, y: g.zFlangeTop });
  pts.push({ x: g.dims.flangeWidth > 0 ? g.rFlangeOut : g.rMouthOut, y: g.zFlangeTop });
  pts.push({ x: g.dims.flangeWidth > 0 ? g.rFlangeOut : g.rMouthOut, y: 0 });
  if (g.dims.flangeWidth <= 0) pts.splice(-2, 1);

  // Single watertight revolve profile in YZ plane (u = radial +Y, v = axial +Z) — zero boolean seams.
  b.revolveStep({
    body: 'adapter',
    name: 'Round Adapter Body',
    op: 'new',
    base: 'YZ',
    axis: 'z',
    contours: [contourFromPoints(pts)],
  });
  emitM5FlangeHoles(b, g);
}

function emitRectOuterShell(b: RuggedPlanBuilder, g: VevorHoseAdapterGeometry): void {
  const mouthOuterSpec = centeredRoundedRect(g.rectOuterW, g.rectOuterH, g.rectOuterR);
  const spigotOuterSpec = centeredRoundedRect(g.spigotOD, g.spigotOD, g.rSpigotOut);
  if (g.dims.flangeWidth > 0) {
    b.step({
      body: 'adapter',
      name: 'Mounting Flange Base',
      op: 'new',
      base: 'XY',
      roundedRects: [centeredRoundedRect(g.rectFlangeW, g.rectFlangeH, g.rectFlangeR)],
      distance: g.zFlangeTop,
      direction: POS,
    });
    b.loftStep({
      body: 'adapter',
      name: 'Transition Loft Outer',
      op: 'add',
      ruled: true,
      profileA: {
        name: 'Loft Base Overlap',
        base: 'XY',
        planeId: b.plane('XY', r3(Math.max(0.5, g.zFlangeTop - 0.5)), 'Loft base overlap'),
        roundedRects: [mouthOuterSpec],
      },
      midProfiles: [
        {
          name: 'Loft Base',
          base: 'XY',
          planeId: b.plane('XY', g.zFlangeTop, 'Loft base'),
          roundedRects: [mouthOuterSpec],
        },
      ],
      profileB: {
        name: 'Loft Top',
        base: 'XY',
        planeId: b.plane('XY', g.zLoftTop, 'Loft top'),
        roundedRects: [spigotOuterSpec],
      },
    });
    return;
  }
  b.loftStep({
    body: 'adapter',
    name: 'Base & Transition Loft Outer',
    op: 'new',
    ruled: true,
    profileA: { name: 'Mouth Base Z0', base: 'XY', roundedRects: [mouthOuterSpec] },
    midProfiles: [
      {
        name: 'Loft Start',
        base: 'XY',
        planeId: b.plane('XY', g.zFlangeTop, 'Loft start'),
        roundedRects: [mouthOuterSpec],
      },
    ],
    profileB: {
      name: 'Loft Top',
      base: 'XY',
      planeId: b.plane('XY', g.zLoftTop, 'Loft top'),
      roundedRects: [spigotOuterSpec],
    },
  });
}

function emitRectSpigotAndBore(b: RuggedPlanBuilder, g: VevorHoseAdapterGeometry): void {
  // Revolved spigot avoids r=0 pole singularities while adding the retention bead & 2x45° chamfer.
  const rInnerTemp = r3(Math.max(5.0, g.rSpigotIn - 2.0));
  const spigotPts: { x: number; y: number }[] = [
    { x: rInnerTemp, y: r3(g.zLoftTop - 0.5) },
    { x: rInnerTemp, y: g.zTotal },
  ];
  appendSpigotOuterProfile(spigotPts, g);
  spigotPts.push({ x: g.rSpigotOut, y: r3(g.zLoftTop - 0.5) });
  b.revolveStep({
    body: 'adapter',
    name: 'Hose Spigot & Bead',
    op: 'add',
    base: 'YZ',
    axis: 'z',
    contours: [contourFromPoints(spigotPts)],
  });

  const mouthInnerSpec = centeredRoundedRect(g.rectInnerW, g.rectInnerH, g.rectInnerR);
  const spigotInnerSpec = centeredRoundedRect(g.spigotID, g.spigotID, g.rSpigotIn);
  b.step({
    body: 'adapter',
    name: 'Mouth Bore Cut',
    op: 'cut',
    base: 'XY',
    planeId: b.plane('XY', -1.0, 'Mouth bore cut plane'),
    roundedRects: [mouthInnerSpec],
    distance: r3(g.zFlangeTop + 1.5),
    direction: POS,
  });
  b.loftStep({
    body: 'adapter',
    name: 'Transition Bore Cut',
    op: 'cut',
    ruled: true,
    profileA: {
      name: 'Bore Loft Base',
      base: 'XY',
      planeId: b.plane('XY', g.zFlangeTop, 'Bore loft base'),
      roundedRects: [mouthInnerSpec],
    },
    profileB: {
      name: 'Bore Loft Top',
      base: 'XY',
      planeId: b.plane('XY', g.zLoftTop, 'Bore loft top'),
      roundedRects: [spigotInnerSpec],
    },
  });
  b.step({
    body: 'adapter',
    name: 'Spigot Bore Cut',
    op: 'cut',
    base: 'XY',
    planeId: b.plane('XY', r3(g.zLoftTop - 0.5), 'Spigot bore cut plane'),
    circles: [{ x: 0, y: 0, d: g.spigotID }],
    distance: r3(g.dims.hoseSpigotLength + 1.5),
    direction: POS,
  });
}

function buildRectangularAdapter(b: RuggedPlanBuilder, g: VevorHoseAdapterGeometry): void {
  emitRectOuterShell(b, g);
  emitRectSpigotAndBore(b, g);
  emitM5FlangeHoles(b, g);
}

/** Builds a watertight, upright Z=0 parametric 6 in VEVOR VV-GDFJ-AC6 fume extractor hose adapter. */
export function buildVevorHoseAdapterPlan(
  values: ParametricValues,
  meta: PlanMeta,
  displayUnit: DisplayUnit = 'mm',
): ParametricPlanResult {
  const dims = readVevorHoseAdapterDims(values);
  const errors = validateVevorHoseAdapterDims(dims);
  if (errors.length > 0) {
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  }
  const g = computeVevorHoseAdapterGeometry(dims);
  const b = new RuggedPlanBuilder(meta.idGen);
  if (dims.endShape === 'round') buildRoundAdapter(b, g);
  else buildRectangularAdapter(b, g);

  const fmt = (mm: number) => formatParamLength(mm, displayUnit);
  const mouthLabel =
    dims.endShape === 'round'
      ? `Round Ø${fmt(dims.roundEndID)} ID`
      : `Rect ${fmt(g.rectInnerW)}×${fmt(g.rectInnerH)} (R${fmt(g.rectInnerR)})`;
  const angleText =
    g.loftHalfAngleMinDeg === g.loftHalfAngleMaxDeg
      ? `${String(g.loftHalfAngleMaxDeg)}°`
      : `${String(g.loftHalfAngleMinDeg)}°–${String(g.loftHalfAngleMaxDeg)}°`;
  const beadText =
    dims.clampBeadHeight > 0
      ? `Bead +${fmt(dims.clampBeadHeight)} @ ${fmt(BEAD_OFFSET_FROM_TIP_MM)}`
      : 'Bead OFF';
  const flangeText =
    dims.flangeWidth > 0
      ? `Flange ${fmt(dims.flangeWidth)}×${fmt(dims.flangeThickness)}`
      : 'Flange OFF';
  const warnings =
    g.loftHalfAngleMaxDeg > 45
      ? [
          `Loft half-angle (${String(g.loftHalfAngleMaxDeg)}°) exceeds 45° — increase transition length for support-free printing.`,
        ]
      : [];

  return {
    valid: true,
    errors: [],
    warnings,
    summaryLines: [
      `VEVOR 6in ${dims.endShape === 'round' ? 'Round' : 'Rect'} · ${mouthLabel} → Ø${fmt(g.spigotOD)} OD × ${fmt(dims.hoseSpigotLength)} spigot · Total H: ${fmt(g.zTotal)}`,
      `Wall ${fmt(dims.wallThickness)} · ${beadText} · ${fmt(g.chamferMm)}×45° chamfer · Loft ${angleText} · ${flangeText} · M5 holes ${g.holes.length > 0 ? 'ON (4× Ø5.5)' : 'OFF'} · 1 body`,
    ],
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
