import type { ApplyParametricObjectInput, DisplayUnit } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import { emitGripCylinderLoft } from './gripPatternPlan';
import { formatParamLength } from './paramUnits';
import { RuggedPlanBuilder, type LoftProfileSpec, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import {
  readRuggedJarDims,
  resolveRuggedJarGeometry,
  validateRuggedJar,
  type RuggedJarDims,
  type RuggedJarGeometry,
} from './ruggedJarDims';

function planeAt(b: RuggedPlanBuilder, zMm: number, label: string) {
  return Math.abs(zMm) < 1e-4 ? undefined : b.plane('XY', r3(zMm), label);
}

function ringProfile(
  b: RuggedPlanBuilder,
  cx: number,
  cy: number,
  zMm: number,
  diameterMm: number,
  label: string,
): LoftProfileSpec {
  return {
    name: label,
    base: 'XY',
    planeId: planeAt(b, zMm, label),
    circles: [{ x: r3(cx), y: r3(cy), d: r3(diameterMm) }],
  };
}

function emitLoftChain(
  b: RuggedPlanBuilder,
  bodyKey: string,
  op: 'new' | 'add' | 'cut',
  name: string,
  profiles: readonly LoftProfileSpec[],
): void {
  const first = profiles[0];
  const last = profiles[profiles.length - 1];
  if (!first || !last || profiles.length < 2) return;
  b.loftStep({
    body: bodyKey,
    name,
    op,
    ruled: true,
    profileA: first,
    midProfiles: profiles.length > 2 ? profiles.slice(1, -1) : undefined,
    profileB: last,
  });
}

type RingStation = { readonly zMm: number; readonly dMm: number; readonly label: string };

function buildMonotonicProfiles(
  b: RuggedPlanBuilder,
  cx: number,
  cy: number,
  stepDir: 1 | -1,
  rawStations: readonly RingStation[],
): LoftProfileSpec[] {
  const out: LoftProfileSpec[] = [];
  let prevZ: number | null = null;
  for (const st of rawStations) {
    const z = r3(st.zMm);
    if (prevZ !== null) {
      if (stepDir === 1 && z < prevZ + 0.02) continue;
      if (stepDir === -1 && z > prevZ - 0.02) continue;
    }
    prevZ = z;
    out.push(ringProfile(b, cx, cy, z, st.dMm, st.label));
  }
  return out;
}

function appendThreadStations(
  stations: RingStation[],
  opts: {
    readonly prefix: string;
    readonly startZ: number;
    readonly stepDir: 1 | -1;
    readonly pitch: number;
    readonly turns: number;
    readonly rootD: number;
    readonly crestD: number;
  },
): void {
  stations.push({ zMm: opts.startZ, dMm: opts.rootD, label: `${opts.prefix} Start` });
  const pattern: readonly [number, number][] = [
    [0.16, opts.rootD],
    [0.36, opts.crestD],
    [0.64, opts.crestD],
    [0.84, opts.rootD],
  ];
  for (let t = 0; t < opts.turns; t += 1) {
    const z0 = opts.startZ + opts.stepDir * t * opts.pitch;
    for (let s = 0; s < pattern.length; s += 1) {
      const [frac, dia] = pattern[s] as readonly [number, number];
      stations.push({
        zMm: z0 + opts.stepDir * frac * opts.pitch,
        dMm: dia,
        label: `${opts.prefix} T${String(t + 1)}_${String(s)}`,
      });
    }
  }
  stations.push({
    zMm: opts.startZ + opts.stepDir * opts.turns * opts.pitch,
    dMm: opts.rootD,
    label: `${opts.prefix} End`,
  });
}

function emitJarBody(b: RuggedPlanBuilder, dims: RuggedJarDims, g: RuggedJarGeometry): void {
  emitGripCylinderLoft(b, {
    spec: g.jarGripSpec,
    bodyKey: 'jar',
    featureName: `Jar Grip Body (${g.jarGripSpec.tile.label})`,
  });

  const neckStations: RingStation[] = [
    { zMm: g.jarBodyHeight - 0.3, dMm: g.jarThreadMinorD, label: 'Jar Neck Base' },
  ];
  appendThreadStations(neckStations, {
    prefix: 'Jar Thread',
    startZ: r3(g.jarBodyHeight + 0.6),
    stepDir: 1,
    pitch: g.actualPitch,
    turns: g.effectiveTurns,
    rootD: g.jarThreadMinorD,
    crestD: g.jarThreadMajorD,
  });
  if (g.rimBevelEff >= 0.05) {
    neckStations.push({
      zMm: g.jarTotalHeight - g.rimBevelEff,
      dMm: g.jarThreadMinorD,
      label: 'Jar Neck Shoulder',
    });
    neckStations.push({ zMm: g.jarTotalHeight, dMm: g.bevelTopD, label: 'Jar Beveled Rim' });
  } else {
    neckStations.push({ zMm: g.jarTotalHeight, dMm: g.jarThreadMinorD, label: 'Jar Neck Rim' });
  }
  emitLoftChain(
    b,
    'jar',
    'add',
    'Jar Threaded Neck & Rim',
    buildMonotonicProfiles(b, 0, 0, 1, neckStations),
  );

  const cavStations: RingStation[] = [
    { zMm: g.jarTotalHeight + 0.2, dMm: g.jarInnerD, label: 'Jar Cavity Top' },
  ];
  if (dims.floorDomeHeight >= 0.05) {
    const wallEndZ = r3(dims.floorThickness + dims.floorDomeHeight);
    const h = dims.floorDomeHeight;
    cavStations.push({ zMm: wallEndZ, dMm: g.jarInnerD, label: 'Jar Cavity Wall Floor' });
    cavStations.push({
      zMm: dims.floorThickness + h * 0.65,
      dMm: r3(g.jarInnerD * 0.78),
      label: 'Jar Floor Dome 1',
    });
    cavStations.push({
      zMm: dims.floorThickness + h * 0.25,
      dMm: r3(g.jarInnerD * 0.48),
      label: 'Jar Floor Dome 2',
    });
    cavStations.push({
      zMm: dims.floorThickness,
      dMm: r3(Math.max(2.0, g.jarInnerD * 0.18)),
      label: 'Jar Floor Dome Rim',
    });
  } else {
    cavStations.push({ zMm: dims.floorThickness, dMm: g.jarInnerD, label: 'Jar Cavity Bottom' });
  }
  emitLoftChain(
    b,
    'jar',
    'cut',
    'Jar Cavity & Floor Dome',
    buildMonotonicProfiles(b, 0, 0, -1, cavStations),
  );
}

function emitLidBody(b: RuggedPlanBuilder, dims: RuggedJarDims, g: RuggedJarGeometry): void {
  const isPlate = dims.layout === 'plate';
  const cx = isPlate ? r3(dims.outerDiameter + 10) : 0;
  const baseZ = isPlate ? 0 : g.jarBodyHeight;
  const mouthZ = isPlate ? r3(baseZ + dims.lidHeight) : baseZ;
  const ceilingZ = isPlate ? r3(baseZ + g.lidCapT) : r3(baseZ + dims.lidHeight - g.lidCapT);
  const mouthOutDir: 1 | -1 = isPlate ? 1 : -1;
  const cutStepDir: 1 | -1 = isPlate ? -1 : 1;
  const awayFromCapDir = isPlate ? 'positive' : 'negative';

  emitGripCylinderLoft(b, {
    spec: g.lidGripSpec,
    bodyKey: 'lid',
    featureName: `Lid Grip Body (${g.lidGripSpec.tile.label})`,
    baseZMm: baseZ,
    centerMm: { x: cx, y: 0 },
  });

  const lidCutStations: RingStation[] = [
    {
      zMm: mouthZ + mouthOutDir * 0.08,
      dMm: r3(g.lidThreadMajorD + 0.4),
      label: 'Lid Lead-In Outer',
    },
    {
      zMm: mouthZ - mouthOutDir * 0.45,
      dMm: g.lidThreadMinorD,
      label: 'Lid Lead-In Inner',
    },
  ];
  appendThreadStations(lidCutStations, {
    prefix: 'Lid Thread',
    startZ: r3(mouthZ - mouthOutDir * 0.6),
    stepDir: cutStepDir,
    pitch: g.actualPitch,
    turns: g.effectiveTurns,
    rootD: g.lidThreadMinorD,
    crestD: g.lidThreadMajorD,
  });
  lidCutStations.push({ zMm: ceilingZ, dMm: g.lidThreadMinorD, label: 'Lid Ceiling Bore' });
  lidCutStations.push({
    zMm: ceilingZ - mouthOutDir * 0.05,
    dMm: g.gasketOuterD,
    label: 'Lid Gasket Rim Step',
  });
  lidCutStations.push({
    zMm: ceilingZ - mouthOutDir * dims.gasketGrooveDepth,
    dMm: g.gasketOuterD,
    label: 'Lid Gasket Groove Floor',
  });
  emitLoftChain(
    b,
    'lid',
    'cut',
    'Lid Cavity, Threads & Groove',
    buildMonotonicProfiles(b, cx, 0, cutStepDir, lidCutStations),
  );

  b.step({
    body: 'lid',
    name: 'Lid Gasket Center Island',
    op: 'add',
    base: 'XY',
    planeId: planeAt(
      b,
      ceilingZ - mouthOutDir * (dims.gasketGrooveDepth + 0.15),
      'Lid Island Base',
    ),
    circles: [{ x: cx, y: 0, d: g.gasketInnerD }],
    distance: r3(dims.gasketGrooveDepth + 0.15),
    direction: awayFromCapDir,
  });
}

function emitGasketBody(b: RuggedPlanBuilder, dims: RuggedJarDims, g: RuggedJarGeometry): void {
  if (!dims.includeGasket) return;
  const isPlate = dims.layout === 'plate';
  const cx = isPlate ? r3(dims.outerDiameter * 2 + 12) : 0;
  const baseZ = isPlate ? 0 : r3(dims.height - g.lidCapT - 0.4);
  b.step({
    body: 'gasket',
    name: 'TPU Gasket Ring',
    op: 'new',
    base: 'XY',
    planeId: planeAt(b, baseZ, 'Gasket Base'),
    circles: [{ x: cx, y: 0, d: g.ringOuterD }],
    distance: g.ringHeight,
    direction: 'positive',
  });
  b.step({
    body: 'gasket',
    name: 'TPU Gasket Inner Bore',
    op: 'cut',
    base: 'XY',
    planeId: planeAt(b, baseZ - 0.1, 'Gasket Bore Base'),
    circles: [{ x: cx, y: 0, d: g.ringInnerD }],
    distance: r3(g.ringHeight + 0.2),
    direction: 'positive',
  });
}

/** Validates parameters and builds the 3-body `Rugged Jar` parametric feature plan. */
export function buildRuggedJarPlan(
  v: Readonly<Record<string, number | string | boolean>>,
  meta: PlanMeta,
  displayUnit: DisplayUnit = 'mm',
): ParametricPlanResult {
  const dims = readRuggedJarDims(v);
  const g = resolveRuggedJarGeometry(dims);
  const errors = validateRuggedJar(dims, g);
  if (errors.length > 0) {
    return { valid: false, errors, warnings: g.warnings, summaryLines: [], input: null };
  }

  const b = new RuggedPlanBuilder(meta.idGen);
  emitJarBody(b, dims, g);
  emitLidBody(b, dims, g);
  emitGasketBody(b, dims, g);

  const diaTxt = formatParamLength(dims.outerDiameter, displayUnit, 2, 2);
  const hTxt = formatParamLength(dims.height, displayUnit, 2, 2);
  const pitchTxt = formatParamLength(g.actualPitch, displayUnit, 2, 2);
  const clearTxt = formatParamLength(dims.threadClearance, displayUnit, 2, 2);
  const bodyLabel = dims.includeGasket ? '3 bodies (Jar + Lid + Gasket)' : '2 bodies (Jar + Lid)';

  const summaryLines = [
    `${diaTxt} × ${hTxt} (${dims.layout === 'plate' ? 'Print plate' : 'Assembled'}) · ${bodyLabel}`,
    `Threads ${String(g.effectiveTurns)} turns @ ${pitchTxt} pitch · ${clearTxt} clearance`,
    g.jarGripSpec.tile.id === 'none'
      ? 'Grip: None (smooth body and lid)'
      : `Grip: ${g.jarGripSpec.tile.label} (${dims.grip.relief}) · ${String(g.jarGripSpec.countAround)}×${String(g.jarGripSpec.rows)}`,
  ];

  const input: ApplyParametricObjectInput = {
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

  return {
    valid: true,
    errors: [],
    warnings: g.warnings,
    summaryLines,
    input,
  };
}
